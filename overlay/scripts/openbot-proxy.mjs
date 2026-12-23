#!/usr/bin/env node
// Loopback CORS proxy: api.openbot.run sends no CORS headers, so t3code://app cannot call it.
// Forwards only the OpenBot auth/directory routes and the public marketplace catalog. WebRTC and the signal socket still go direct.
import * as NodeHttp from "node:http";

import { createRelay } from "./openbot-relay.mjs";

const HOST = process.env.OPENBOT_PROXY_HOST ?? "127.0.0.1";
const PORT = Number(process.env.OPENBOT_PROXY_PORT ?? 28425);
const UPSTREAM = (process.env.OPENBOT_UPSTREAM_ORIGIN ?? "https://api.openbot.run").replace(
  /\/+$/,
  "",
);
const MAX_BODY_BYTES = 1024 * 1024;
const ALLOWED_PREFIXES = [
  "/v1/auth/",
  "/v1/mobile-auth/",
  "/v1/remote/",
  "/v1/me/",
  "/v1/team-invitations/",
  "/v2/remote/",
];
// The public marketplace catalog: reading only.
const READ_ONLY_PREFIXES = ["/v1/skills/", "/v1/marketplace/agents/"];
const FORWARDED_REQUEST_HEADERS = [
  "content-type",
  "authorization",
  "idempotency-key",
  "accept",
  "x-openbot-bookmark",
  "x-openbot-d1-bookmark",
  "x-openbot-host-d1-bookmark",
  "x-openbot-browser",
];
const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "retry-after",
  "cache-control",
  "x-openbot-bookmark",
  "x-openbot-d1-bookmark",
  "x-openbot-host-d1-bookmark",
];

const isLoopbackHost = (host) => host === "127.0.0.1" || host === "::1" || host === "localhost";
if (!isLoopbackHost(HOST) && process.env.OPENBOT_PROXY_ALLOW_NON_LOOPBACK !== "1") {
  console.error(
    `Refusing to bind ${HOST}: the proxy is loopback-only. Set OPENBOT_PROXY_ALLOW_NON_LOOPBACK=1 to override.`,
  );
  process.exit(1);
}

const originAllowed = (origin) => {
  if (origin === "t3code://app" || origin === "t3code-dev://app") return true;
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);
};

const corsHeaders = (origin) => ({
  "Access-Control-Allow-Origin": origin ?? "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Idempotency-Key, X-OpenBot-Bookmark, X-OpenBot-D1-Bookmark, X-OpenBot-Host-D1-Bookmark, X-OpenBot-Browser",
  "Access-Control-Expose-Headers":
    "Retry-After, X-OpenBot-Bookmark, X-OpenBot-D1-Bookmark, X-OpenBot-Host-D1-Bookmark",
  "Access-Control-Max-Age": "600",
  Vary: "Origin",
});

const sendJson = (res, status, body, cors) => {
  res.writeHead(status, { "Content-Type": "application/json", ...cors });
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Request body too large"), { code: "too_large" }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

const relay = createRelay({ readBody, sendJson });

const server = NodeHttp.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin !== undefined && !originAllowed(origin)) {
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({ error: { code: "origin_not_allowed", message: "Origin not allowed" } }),
    );
    return;
  }
  const cors = corsHeaders(origin);
  const url = new URL(req.url ?? "/", "http://proxy.local");

  if (req.method === "GET" && url.pathname === "/healthz") {
    sendJson(res, 200, { ok: true, upstream: UPSTREAM }, cors);
    return;
  }
  try {
    if (await relay(req, res, url.pathname, cors)) return;
  } catch {
    // The body was too large or the caller went away mid-request.
    if (!res.headersSent) sendJson(res, 400, { error: { code: "bad_request" } }, cors);
    return;
  }
  const startsWith = (prefix) => url.pathname.startsWith(prefix);
  const readOnly = req.method === "GET" || req.method === "OPTIONS";
  if (!ALLOWED_PREFIXES.some(startsWith) && !(readOnly && READ_ONLY_PREFIXES.some(startsWith))) {
    sendJson(res, 404, { error: { code: "not_found", message: "Not found" } }, cors);
    return;
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }

  try {
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const body = hasBody ? await readBody(req) : undefined;
    const headers = {};
    for (const name of FORWARDED_REQUEST_HEADERS) {
      const value = req.headers[name];
      if (typeof value === "string") headers[name] = value;
    }
    const upstream = await fetch(`${UPSTREAM}${url.pathname}${url.search}`, {
      method: req.method,
      headers,
      body: body && body.length > 0 ? body : undefined,
      redirect: "manual",
    });
    const responseHeaders = { ...cors };
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value !== null) responseHeaders[name] = value;
    }
    res.writeHead(upstream.status, responseHeaders);
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (error) {
    if (error?.code === "too_large") {
      sendJson(
        res,
        413,
        { error: { code: "payload_too_large", message: "Request body too large" } },
        cors,
      );
      return;
    }
    const message = error instanceof Error ? error.message : "Upstream request failed";
    sendJson(res, 502, { error: { code: "proxy_upstream_error", message } }, cors);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`OpenBot proxy listening on http://${HOST}:${PORT} -> ${UPSTREAM}`);
});

const shutdown = () => {
  server.close(() => process.exit(0));
  // A linked T3 Code window keeps its stream open.
  server.closeAllConnections();
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
