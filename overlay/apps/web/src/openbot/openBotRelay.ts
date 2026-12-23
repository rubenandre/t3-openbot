/* oxlint-disable t3code/no-untranslated-copy -- agents read these replies; no screen shows them */
import type { OpenBotBridge, OpenBotSnapshot, OpenBotTaskState } from "./openbot-api.types";
import { findOpenBot, openBotMentions } from "./openBotMentions";

/** One tool call from an agent in a T3 Code thread, passed on by the connector. */
export interface BotCall {
  readonly id: string;
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface BotCallResult {
  readonly text: string;
  readonly isError?: boolean;
}

const WAIT_MS = 45_000;
const POLL_MS = 2_000;
// A thread can look idle for a moment before its turn starts.
const START_GRACE_MS = 12_000;

const stringArg = (call: BotCall, name: string) => {
  const value = call.args[name];
  return typeof value === "string" ? value.trim() : "";
};

function waitingForPerson(
  snapshot: OpenBotSnapshot,
  agentId: string,
  threadId: string | null,
): string | null {
  const here = (entry: { readonly agentId: string; readonly threadId: string }) =>
    entry.agentId === agentId && entry.threadId === threadId;
  const prompt = snapshot.pendingPrompts.find(here);
  if (prompt) {
    const questions = prompt.questions.map((entry) => entry.question).join(" ");
    return `It asked the user a question: ${questions}`;
  }
  if (snapshot.pendingApprovals.some(here)) return "It needs the user's approval.";
  if (snapshot.pendingTakeovers.some(here)) return "It needs the user in its browser.";
  return null;
}

export async function answerBotCall(
  bridge: Pick<OpenBotBridge, "getSnapshot" | "features">,
  call: BotCall,
  clock = {
    now: () => Date.now(),
    sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  },
): Promise<BotCallResult> {
  const { status, agents } = bridge.getSnapshot();
  if (status !== "ready") {
    return { text: "T3 Code is open but not connected to OpenBot right now.", isError: true };
  }
  if (call.name === "list_bots") {
    const bots = openBotMentions(agents).map(({ agent, slug }) => ({
      name: agent.name,
      mention: `model:openbot/${slug}`,
      about: agent.title ?? "",
      status: agent.status,
    }));
    return { text: JSON.stringify({ bots }) };
  }

  const bot = findOpenBot(agents, stringArg(call, "bot"));
  if (!bot) {
    const names = agents.map((agent) => agent.name).join(", ");
    return { text: `There is no such bot. Available: ${names || "none"}.`, isError: true };
  }
  let taskId = stringArg(call, "task_id");
  if (call.name === "ask_bot") {
    const task = stringArg(call, "task");
    if (!task) return { text: "The task is empty.", isError: true };
    taskId = await bridge.features.sendBotTask(bot.id, task, taskId || null);
  } else if (!taskId) return { text: "task_id is missing.", isError: true };

  const started = clock.now();
  const answered = (state: OpenBotTaskState) => {
    const files =
      state.files.length > 0 ? `\n\nFiles in its OpenBot thread: ${state.files.join(", ")}` : "";
    return { text: `${state.answer}${files}\n\n(${bot.name}, task_id: ${taskId})`.trim() };
  };
  for (;;) {
    const state = await bridge.features.readBotTask(bot.id, taskId);
    if (state.failed) {
      return {
        text: `${bot.name} could not finish: ${state.error ?? "unknown error"} (task_id: ${taskId})`,
        isError: true,
      };
    }
    const waiting = waitingForPerson(bridge.getSnapshot(), bot.id, state.threadId);
    if (waiting) {
      return {
        text: `${bot.name} is waiting. ${waiting} Tell the user to answer it in OpenBot, then call wait_for_bot with task_id: ${taskId}`,
      };
    }
    const waited = clock.now() - started;
    if (!state.busy && (state.answer || state.files.length > 0)) return answered(state);
    if (!state.busy && waited > START_GRACE_MS) {
      return { text: `${bot.name} finished without an answer. (task_id: ${taskId})` };
    }
    if (waited >= WAIT_MS) {
      const why = state.hold ? ` It has not started yet: ${state.hold}.` : "";
      const progress = state.progress ? ` Now: ${state.progress}` : "";
      return {
        text: `${bot.name} is still working.${why}${progress} Call wait_for_bot with task_id: ${taskId}`,
      };
    }
    await clock.sleep(POLL_MS);
  }
}

/** Splits an event stream into the calls it carries, keeping an unfinished tail. */
export function readBotCalls(buffer: string): { calls: BotCall[]; rest: string } {
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  const calls = blocks.flatMap((block): BotCall[] => {
    if (!block.startsWith("data: ")) return [];
    try {
      return [JSON.parse(block.slice("data: ".length)) as BotCall];
    } catch {
      return [];
    }
  });
  return { calls, rest };
}

const RETRY_MS = 5_000;

/** Keeps this window linked to the connector and answers its calls until stopped. */
export function linkBotRelay(
  base: string,
  token: string,
  bridge: Pick<OpenBotBridge, "getSnapshot" | "features">,
): () => void {
  const abort = new AbortController();
  const headers = { Authorization: `Bearer ${token}` };

  const answer = async (call: BotCall) => {
    const result = await answerBotCall(bridge, call).catch((error: unknown): BotCallResult => ({
      text: error instanceof Error ? error.message : "OpenBot did not answer.",
      isError: true,
    }));
    await fetch(`${base}/t3/result`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ id: call.id, ...result }),
      signal: abort.signal,
    });
  };

  const listen = async () => {
    const response = await fetch(`${base}/t3/link`, { headers, signal: abort.signal });
    if (!response.ok || !response.body) throw new Error("The OpenBot connector is too old.");
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const { calls, rest } = readBotCalls(buffer + value);
      buffer = rest;
      for (const call of calls) void answer(call).catch(() => undefined);
    }
  };

  void (async () => {
    while (!abort.signal.aborted) {
      await listen().catch(() => undefined);
      if (!abort.signal.aborted) await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  })();
  return () => abort.abort();
}
