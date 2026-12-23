import type {
  OpenBotAgentSummary,
  OpenBotChannelSummary,
  OpenBotFolderSummary,
} from "./openbot-api.types";

export type SidebarItem =
  | { readonly kind: "agent"; readonly agent: OpenBotAgentSummary }
  | { readonly kind: "channel"; readonly channel: OpenBotChannelSummary };

export function itemKey(item: SidebarItem): string {
  return item.kind === "agent" ? `agent:${item.agent.id}` : `channel:${item.channel.id}`;
}

export function itemName(item: SidebarItem): string {
  return item.kind === "agent" ? item.agent.name : item.channel.name;
}

export function itemTime(item: SidebarItem): string {
  return (item.kind === "agent" ? item.agent.updatedAt : item.channel.updatedAt) ?? "";
}

export function itemUnread(item: SidebarItem): number {
  return item.kind === "agent" ? item.agent.unreadCount : item.channel.unreadCount;
}

export function itemFolderId(item: SidebarItem): string | null {
  return item.kind === "agent" ? item.agent.folderId : item.channel.folderId;
}

export function itemPinned(item: SidebarItem): boolean {
  return item.kind === "agent" ? item.agent.pinned : item.channel.pinned;
}

/** Folders with something to show, and everything else. As in the list, pinned items leave their folder. */
export function groupTiles(
  tiles: readonly SidebarItem[],
  folders: readonly OpenBotFolderSummary[],
) {
  const groups = folders.flatMap((folder) => {
    const items = tiles.filter((item) => !itemPinned(item) && itemFolderId(item) === folder.id);
    return items.length > 0 ? [{ folder, items }] : [];
  });
  const filed = new Set(groups.flatMap((group) => group.items));
  return { groups, loose: tiles.filter((item) => !filed.has(item)) };
}

export function stripPreviewMarkdown(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`+/g, "")
    .replace(/\*\*|__|~~/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Everything by folder and name, for a list to pick from; what has no folder comes last. */
export function menuGroups(
  items: readonly SidebarItem[],
  folders: readonly OpenBotFolderSummary[],
): readonly { readonly folder: OpenBotFolderSummary | null; readonly items: SidebarItem[] }[] {
  const sorted = items.toSorted((left, right) => itemName(left).localeCompare(itemName(right)));
  const known = new Set(folders.map((folder) => folder.id));
  return [...folders, null]
    .map((folder) => ({
      folder,
      items: sorted.filter((item) => {
        const id = itemFolderId(item);
        return folder ? id === folder.id : id === null || !known.has(id);
      }),
    }))
    .filter((group) => group.items.length > 0);
}
