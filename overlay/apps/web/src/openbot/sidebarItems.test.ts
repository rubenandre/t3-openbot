import { expect, it } from "vite-plus/test";

import { groupTiles, itemName, menuGroups, type SidebarItem } from "./sidebarItems";

const channel = (name: string, folderId: string | null, pinned = false): SidebarItem => ({
  kind: "channel",
  channel: {
    id: name,
    name,
    folderId,
    pinned,
    preview: "",
    updatedAt: null,
    unreadCount: 0,
    activeTasks: 0,
  },
});

it("keeps pinned and unknown-folder items loose and drops empty folders", () => {
  const folders = ["work", "empty"].map((id) => ({ id, name: id, depth: 0 }));
  const { groups, loose } = groupTiles(
    [
      channel("pinned", "work", true),
      channel("filed", "work"),
      channel("free", null),
      channel("lost", "gone"),
    ],
    folders,
  );
  expect(groups.map(({ folder, items }) => [folder.id, items.map(itemName)])).toEqual([
    ["work", ["filed"]],
  ]);
  expect(loose.map(itemName)).toEqual(["pinned", "free", "lost"]);
});

it("lists everything by folder and name, with the rest last", () => {
  const folders = ["work", "empty"].map((id) => ({ id, name: id, depth: 0 }));
  const groups = menuGroups(
    [
      channel("lost", "gone"),
      channel("b", "work"),
      channel("free", null),
      channel("a", "work", true),
    ],
    folders,
  );
  expect(groups.map(({ folder, items }) => [folder?.id, items.map(itemName)])).toEqual([
    ["work", ["a", "b"]],
    [undefined, ["free", "lost"]],
  ]);
});
