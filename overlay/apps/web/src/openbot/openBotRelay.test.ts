import { describe, expect, it, vi } from "vite-plus/test";

import type { OpenBotAgentSummary, OpenBotBridge, OpenBotTaskState } from "./openbot-api.types";
import { findOpenBot, openBotMentions } from "./openBotMentions";
import { answerBotCall, readBotCalls } from "./openBotRelay";

const bot = (id: string, name: string) =>
  ({ id, name, title: "", status: "idle" }) as unknown as OpenBotAgentSummary;
const bots = [bot("a1", "Ops"), bot("b2", "Release Notes"), bot("c3", "Twin"), bot("d4", "twin")];

const IDLE: OpenBotTaskState = {
  threadId: "t",
  busy: false,
  hold: null,
  failed: false,
  error: null,
  progress: null,
  answer: "",
  files: [],
};

function fake(states: OpenBotTaskState[], extra: object = {}) {
  let now = 0;
  let read = 0;
  const sendBotTask = vi.fn(async () => "task-1");
  const bridge = {
    getSnapshot: () => ({
      status: "ready",
      agents: bots,
      pendingPrompts: [],
      pendingApprovals: [],
      pendingTakeovers: [],
      ...extra,
    }),
    features: {
      sendBotTask,
      readBotTask: async () => states[Math.min(read++, states.length - 1)]!,
    },
  } as unknown as OpenBotBridge;
  const clock = {
    now: () => now,
    sleep: async (ms: number) => {
      now += ms;
    },
  };
  const call = (name: string, args: Record<string, unknown>) =>
    answerBotCall(bridge, { id: "1", name, args }, clock);
  return { call, sendBotTask };
}

describe("bot names in mentions", () => {
  it("makes a mention without spaces and tells twins apart", () => {
    expect(openBotMentions(bots).map(({ slug }) => slug)).toEqual([
      "Ops",
      "Release-Notes",
      "Twin-c3",
      "twin-d4",
    ]);
  });
  it("finds a bot by mention, name or id", () => {
    expect(findOpenBot(bots, "model:openbot/Release-Notes")?.id).toBe("b2");
    expect(findOpenBot(bots, "release notes")?.id).toBe("b2");
    expect(findOpenBot(bots, "@ops")?.id).toBe("a1");
    expect(findOpenBot(bots, "a1")?.id).toBe("a1");
    expect(findOpenBot(bots, "nobody")).toBeNull();
  });
});

describe("answering an agent", () => {
  it("waits for the bot and returns its answer", async () => {
    const { call, sendBotTask } = fake([
      IDLE,
      { ...IDLE, busy: true, answer: "Half" },
      { ...IDLE, answer: "Done.", files: ["a.png"] },
    ]);
    const result = await call("ask_bot", { bot: "Ops", task: "Check it" });
    expect(sendBotTask).toHaveBeenCalledWith("a1", "Check it", null);
    expect(result.isError).toBeUndefined();
    expect(result.text).toContain("Done.");
    expect(result.text).toContain("a.png");
    expect(result.text).toContain("task-1");
  });
  it("hands back a task id when the bot takes longer", async () => {
    const { call } = fake([{ ...IDLE, busy: true }]);
    expect((await call("ask_bot", { bot: "Ops", task: "Long" })).text).toContain("wait_for_bot");
  });
  it("says when the bot waits for the user", async () => {
    const { call } = fake([{ ...IDLE, busy: true }], {
      pendingPrompts: [{ agentId: "a1", threadId: "t", questions: [{ question: "Which one?" }] }],
    });
    expect((await call("wait_for_bot", { bot: "Ops", task_id: "x" })).text).toContain("Which one?");
  });
  it("reports failures and unknown bots", async () => {
    const { call, sendBotTask } = fake([{ ...IDLE, failed: true, error: "No credits" }]);
    expect(await call("wait_for_bot", { bot: "Ops", task_id: "x" })).toMatchObject({
      isError: true,
    });
    expect((await call("ask_bot", { bot: "Zed", task: "Hi" })).isError).toBe(true);
    expect(sendBotTask).not.toHaveBeenCalled();
  });
});

it("reads calls from a stream cut anywhere", () => {
  const first = readBotCalls(
    ': linked\n\ndata: {"id":"1","name":"list_bots","args":{}}\n\ndata: {"i',
  );
  expect(first.calls.map(({ id }) => id)).toEqual(["1"]);
  expect(readBotCalls(`${first.rest}d":"2","name":"x","args":{}}\n\n`).calls[0]?.id).toBe("2");
});
