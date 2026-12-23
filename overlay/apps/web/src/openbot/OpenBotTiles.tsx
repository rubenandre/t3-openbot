import { Hash } from "lucide-react";
import { useGT } from "gt-react";
import { useState } from "react";

import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { cn } from "../lib/utils";
import { OpenBotAvatar } from "./OpenBotAvatar";
import type { OpenBotFolderSummary } from "./openbot-api.types";
import { itemKey, itemName, itemUnread, type SidebarItem } from "./sidebarItems";
import { folderBotWidth, type FolderLayout, folderWidth, TILE_GAP } from "./tileRows";

/** One agent or channel as an icon, like a pinned tab in Arc. */
export function OpenBotTile({
  item,
  active,
  showName,
  perRow,
  onOpen,
}: {
  readonly item: SidebarItem;
  readonly active: boolean;
  readonly showName: boolean;
  readonly perRow: number;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const name = itemName(item);
  const unread = itemUnread(item);
  const count = Math.min(unread, 99);
  return (
    <SharedTooltipTrigger
      render={
        <button
          type="button"
          onClick={onOpen}
          aria-current={active ? "page" : undefined}
          aria-label={unread > 0 ? gt`${{ name }}, unread: ${{ count }}` : name}
          className="group/tile flex min-w-0 grow cursor-pointer flex-col gap-1 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          // A hair under the exact share, so rounding never wraps a tile early.
          style={{ flexBasis: `calc((100% - ${(perRow - 1) * TILE_GAP}px) / ${perRow} - 0.5px)` }}
        />
      }
      label={name}
    >
      <span
        className={cn(
          "relative flex h-12 w-full items-center justify-center rounded-xl transition-colors",
          active
            ? "bg-sidebar-row-active ring-1 ring-inset ring-sidebar-border"
            : "bg-sidebar-foreground/5 group-hover/tile:bg-sidebar-row-hover",
        )}
      >
        {item.kind === "agent" ? (
          <OpenBotAvatar agent={item.agent} size={28} />
        ) : (
          <Hash className="size-4 text-sidebar-muted-foreground" />
        )}
        {unread > 0 ? (
          <span className="absolute top-1 right-1 rounded-full bg-primary px-1.5 text-3xs font-semibold text-primary-foreground tabular-nums">
            {count}
          </span>
        ) : null}
      </span>
      {showName ? (
        <span
          className={cn(
            "w-full truncate text-center text-2xs",
            active ? "text-sidebar-foreground" : "text-sidebar-muted-foreground",
          )}
        >
          {name}
        </span>
      ) : null}
    </SharedTooltipTrigger>
  );
}

/** A folder as one outlined tile. Its name sits where a tile's name does, so it costs no extra height. */
export function OpenBotTileFolder({
  folder,
  items,
  layout,
  width,
  isActive,
  onOpen,
}: {
  readonly folder: OpenBotFolderSummary;
  readonly items: readonly SidebarItem[];
  readonly layout: FolderLayout;
  /** Width of the whole tile area. */
  readonly width: number;
  readonly isActive: (item: SidebarItem) => boolean;
  readonly onOpen: (item: SidebarItem) => void;
}) {
  const gt = useGT();
  const [pointedKey, setPointedKey] = useState<string | null>(null);
  const pointed = items.find((item) => itemKey(item) === pointedKey);
  const clear = () => setPointedKey(null);
  // Small strip folders are barely wider than their names, so spare width goes to them first.
  const grow = layout === "strip" ? 1 / items.length : items.length;
  return (
    <div
      role="group"
      aria-label={folder.name}
      className="flex min-w-0 flex-col gap-1"
      style={{ flex: `${grow} 1 ${folderWidth(items.length, width, layout)}px` }}
    >
      <div
        className="grid flex-1 rounded-xl border border-sidebar-foreground/15 bg-sidebar-foreground/3 p-0.75"
        style={{
          gridTemplateColumns: `repeat(auto-fit, minmax(${folderBotWidth(layout)}px, 1fr))`,
        }}
        onPointerLeave={clear}
      >
        {items.map((item) => {
          const key = itemKey(item);
          const name = itemName(item);
          const active = isActive(item);
          const unread = itemUnread(item);
          const count = Math.min(unread, 99);
          return (
            <SharedTooltipTrigger
              key={key}
              render={
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  onPointerEnter={() => setPointedKey(key)}
                  onFocus={() => setPointedKey(key)}
                  onBlur={clear}
                  aria-current={active ? "page" : undefined}
                  aria-label={unread > 0 ? gt`${{ name }}, unread: ${{ count }}` : name}
                  className={cn(
                    "relative flex h-10 min-w-0 cursor-pointer items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    active
                      ? "bg-sidebar-row-active ring-1 ring-inset ring-sidebar-border"
                      : "hover:bg-sidebar-row-hover",
                  )}
                />
              }
              label={name}
            >
              {item.kind === "agent" ? (
                <OpenBotAvatar agent={item.agent} size={layout === "strip" ? 24 : 28} />
              ) : (
                <Hash className="size-4 text-sidebar-muted-foreground" />
              )}
              {unread > 0 ? (
                <span className="absolute -top-1 -right-0.5 rounded-full bg-primary px-1 text-3xs font-semibold text-primary-foreground tabular-nums">
                  {count}
                </span>
              ) : null}
            </SharedTooltipTrigger>
          );
        })}
      </div>
      <span
        aria-hidden
        className={cn(
          "-mx-0.5 truncate text-center text-2xs",
          pointed ? "text-sidebar-muted-foreground" : "text-sidebar-foreground",
        )}
      >
        {pointed ? itemName(pointed) : folder.name}
      </span>
    </div>
  );
}
