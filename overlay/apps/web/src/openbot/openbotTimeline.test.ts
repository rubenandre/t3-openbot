import { describe, expect, it } from "vite-plus/test";

import { buildOpenBotTimeline } from "./openbotTimeline";

describe("buildOpenBotTimeline", () => {
  it("shows one sign-in card for each MCP server, at its latest request", () => {
    const request = (id: string, server: string, minute: number) => ({
      id,
      author: "system" as const,
      itemType: `mcp-sign-in:${server}`,
      text: "",
      createdAt: `2026-12-23T10:0${minute}:00.000Z`,
      status: "completed" as const,
    });
    const items = buildOpenBotTimeline(
      [request("1", "a", 0), request("2", "b", 1), request("3", "a", 2)],
      {},
    ).filter((item) => item.kind === "mcp-sign-in");
    expect(items.map((item) => [item.key, item.serverId])).toEqual([
      ["2", "b"],
      ["3", "a"],
    ]);
  });
});
