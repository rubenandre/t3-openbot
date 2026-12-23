import { expect, it } from "vite-plus/test";

import { filterMemories, groupMemories } from "./memoryGroups";

const memory = (id: string, date: Date, automatic = true, text = id) => ({
  id,
  text,
  automatic,
  updatedAt: date.toISOString(),
});

it("groups by calendar day, not by hours passed", () => {
  const groups = groupMemories(
    [
      memory("just now", new Date(2026, 11, 23, 0, 5)),
      memory("ten minutes earlier", new Date(2026, 11, 22, 23, 55)),
      memory("week", new Date(2026, 11, 16, 12)),
      memory("month", new Date(2026, 11, 15, 12)),
      memory("older", new Date(2026, 10, 22, 12)),
    ],
    new Date(2026, 11, 23, 0, 10),
  );
  expect(groups.map(({ age, items }) => [age, items.map(({ id }) => id)])).toEqual([
    ["today", ["just now"]],
    ["yesterday", ["ten minutes earlier"]],
    ["week", ["week"]],
    ["month", ["month"]],
    ["older", ["older"]],
  ]);
});

it("filters by who wrote it and by every search word", () => {
  const now = new Date(2026, 11, 23);
  const items = [
    memory("a", now, true, "Staging deploys are manual"),
    memory("b", now, false, "Never restart staging"),
  ];
  const ids = (...args: [Parameters<typeof filterMemories>[1], string]) =>
    filterMemories(items, ...args).map(({ id }) => id);
  expect(ids("all", " staging ")).toEqual(["a", "b"]);
  expect(ids("all", "manual STAGING")).toEqual(["a"]);
  expect(ids("added", "")).toEqual(["b"]);
  expect(ids("learned", "restart")).toEqual([]);
});
