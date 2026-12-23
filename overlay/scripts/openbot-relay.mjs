// Lets agents in T3 Code threads reach OpenBot bots: a small MCP server whose calls are answered
// by the open T3 Code window, which already holds the OpenBot connection.
import * as NodeCrypto from "node:crypto";

const TOKEN = /^Bearer ([A-Za-z0-9_-]{32,128})$/;
const CALL_TIMEOUT_MS = 100_000;
const HEARTBEAT_MS = 20_000;
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS =
  "OpenBot bots are the user's own agents, separate from T3 Code's models and threads. " +
  "`model:openbot/<name>` in a message mentions one of them: hand it the work with ask_bot, " +
  "not delegate_task. Pass on only what the user asked for, then report the bot's answer.";

const text = (description) => ({ type: "string", description });
const TOOLS = [
  {
    name: "list_bots",
    description: "Lists the user's OpenBot bots: name, what each one does and whether it is busy.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "ask_bot",
    description:
      "Gives an OpenBot bot a task in a new thread and waits up to 45 seconds for the answer. " +
      "Use it when a message mentions `model:openbot/<name>`. The bot sees only `task`, so include " +
      "the context it needs. If the result says it is still working, call wait_for_bot.",
    inputSchema: {
      type: "object",
      properties: {
        bot: text("The bot's name, id or its `model:openbot/<name>` mention."),
        task: text("The complete, self-contained task."),
        task_id: text("Continue this earlier bot thread instead of starting a new one."),
      },
      required: ["bot", "task"],
      additionalProperties: false,
    },
  },
  {
    name: "wait_for_bot",
    description: "Waits up to 45 seconds more for a bot's answer. Repeat while it is working.",
    inputSchema: {
      type: "object",
      properties: { bot: text("The same bot."), task_id: text("The task_id ask_bot returned.") },
      required: ["bot", "task_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
];

const failed = (message) => ({ content: [{ type: "text", text: message }], isError: true });

export function createRelay({ readBody, sendJson, callTimeoutMs = CALL_TIMEOUT_MS }) {
  // Windows by token, newest last: the one opened last answers.
  const windows = new Map();
  const calls = new Map();

  const callWindow = (token, name, args) => {
    const target = windows.get(token)?.at(-1);
    if (!target) {
      return Promise.resolve(failed("OpenBot is not reachable: open T3 Code on this computer."));
    }
    const id = NodeCrypto.randomUUID();
    return new Promise((resolve) => {
      const finish = (result) => {
        clearTimeout(timer);
        calls.delete(id);
        resolve(result);
      };
      const timer = setTimeout(
        () => finish(failed("T3 Code did not answer in time.")),
        callTimeoutMs,
      );
      calls.set(id, { token, target, finish });
      target.write(`data: ${JSON.stringify({ id, name, args })}\n\n`);
    });
  };

  const answer = async (token, message) => {
    const { id, method, params } = message ?? {};
    const reply = (result) => ({ jsonrpc: "2.0", id, result });
    // Notifications and responses get no answer.
    if (id === undefined || typeof method !== "string") return null;
    if (method === "initialize") {
      return reply({
        protocolVersion: PROTOCOLS.includes(params?.protocolVersion)
          ? params.protocolVersion
          : PROTOCOLS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "openbot", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    if (method === "ping") return reply({});
    if (method === "tools/list") return reply({ tools: TOOLS });
    if (method === "tools/call" && TOOLS.some((tool) => tool.name === params?.name)) {
      return reply(await callWindow(token, params.name, params.arguments ?? {}));
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } };
  };

  const mcp = async (req, res, token) => {
    if (req.method !== "POST") {
      res.writeHead(405, { Allow: "POST" });
      res.end();
      return;
    }
    let message;
    try {
      message = JSON.parse((await readBody(req)).toString("utf8"));
    } catch {
      sendJson(res, 400, {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }
    const batch = Array.isArray(message);
    const replies = (
      await Promise.all((batch ? message : [message]).map((entry) => answer(token, entry)))
    ).filter((reply) => reply !== null);
    if (replies.length === 0) {
      res.writeHead(202);
      res.end();
      return;
    }
    sendJson(res, 200, batch ? replies : replies[0]);
  };

  const link = (req, res, token, cors) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      ...cors,
    });
    res.write(": linked\n\n");
    windows.set(token, [...(windows.get(token) ?? []), res]);
    const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
    res.on("close", () => {
      clearInterval(heartbeat);
      const left = (windows.get(token) ?? []).filter((entry) => entry !== res);
      if (left.length > 0) windows.set(token, left);
      else windows.delete(token);
      for (const call of calls.values()) {
        if (call.target === res) call.finish(failed("T3 Code was closed or reloaded. Try again."));
      }
    });
  };

  const result = async (req, res, token, cors) => {
    let body = null;
    try {
      body = JSON.parse((await readBody(req)).toString("utf8"));
    } catch {
      /* answered below */
    }
    const call = calls.get(body?.id);
    if (!call || call.token !== token || typeof body.text !== "string") {
      sendJson(res, 404, { ok: false }, cors);
      return;
    }
    call.finish(
      body.isError === true
        ? failed(body.text)
        : { content: [{ type: "text", text: body.text }], isError: false },
    );
    sendJson(res, 200, { ok: true }, cors);
  };

  /** Handles the relay's own paths; false for every other request. */
  return async (req, res, pathname, cors) => {
    const { origin } = req.headers;
    const ours = pathname === "/mcp" || pathname === "/t3/link" || pathname === "/t3/result";
    if (!ours) return false;
    // The proxy already refused foreign web pages, and no page may act as an agent. The desktop app
    // sends some requests without an Origin, so the token alone says which window is calling.
    if (pathname === "/mcp" && origin !== undefined) {
      sendJson(res, 403, { error: { code: "origin_not_allowed", message: "Origin not allowed" } });
      return true;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      res.end();
      return true;
    }
    const token = TOKEN.exec(req.headers.authorization ?? "")?.[1];
    if (!token) {
      sendJson(res, 401, { error: { code: "unauthorized", message: "Missing token" } }, cors);
      return true;
    }
    if (pathname === "/mcp") await mcp(req, res, token);
    else if (pathname === "/t3/link" && req.method === "GET") link(req, res, token, cors);
    else if (pathname === "/t3/result" && req.method === "POST")
      await result(req, res, token, cors);
    else sendJson(res, 405, { error: { code: "method", message: "Method not allowed" } }, cors);
    return true;
  };
}
