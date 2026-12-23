import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { Hash } from "lucide-react";
import { useGT, useMessages } from "gt-react";
import { type ReactElement, type ReactNode, useRef, useState } from "react";

import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "../components/ui/preview-card";
import { useNowMinute } from "../hooks/useNowMinute";
import { cn } from "../lib/utils";
import { OpenBotAvatar } from "./OpenBotAvatar";
import type { OpenBotFolderSummary } from "./openbot-api.types";
import {
  itemKey,
  itemName,
  itemTime,
  itemUnread,
  stripPreviewMarkdown,
  type SidebarItem,
} from "./sidebarItems";
import { folderBotWidth, type FolderLayout, folderWidth, TILE_GAP } from "./tileRows";

const CARD_GAP = 8;

/** What a tile leaves out: who it is and what it said last. */
function TileCard({ item }: { readonly item: SidebarItem }) {
  const gt = useGT();
  const m = useMessages();
  const nowMinute = useNowMinute();
  const updatedAt = itemTime(item);
  const time = Number.isNaN(Date.parse(updatedAt))
    ? ""
    : formatCompactRelativeTime(updatedAt, m, Date.parse(`${nowMinute}:00.000Z`));
  const agent = item.kind === "agent" ? item.agent : null;
  const working =
    item.kind === "agent" ? item.agent.status === "working" : item.channel.activeTasks > 0;
  const text = working
    ? gt`Working…`
    : stripPreviewMarkdown(item.kind === "agent" ? item.agent.preview : item.channel.preview);
  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="flex items-center gap-2.5">
        {agent ? (
          <OpenBotAvatar agent={agent} size={32} showStatusBadge={false} />
        ) : (
          <Hash className="size-4 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{itemName(item)}</span>
          {agent?.title ? (
            <span className="block truncate text-xs text-muted-foreground">{agent.title}</span>
          ) : null}
        </span>
        <span className="shrink-0 self-start text-xs text-muted-foreground tabular-nums">
          {time}
        </span>
      </div>
      {text ? (
        <p className="line-clamp-3 text-xs wrap-anywhere text-muted-foreground">{text}</p>
      ) : null}
    </div>
  );
}

/** Shows the card beside the sidebar, where it covers no other tile. */
function HoverCard({
  item,
  render,
  children,
}: {
  readonly item: SidebarItem;
  readonly render: ReactElement;
  readonly children: ReactNode;
}) {
  const triggerRef = useRef<HTMLAnchorElement>(null);
  const [offset, setOffset] = useState(CARD_GAP);
  const measure = () => {
    const tile = triggerRef.current;
    const sidebar = tile?.closest('[data-slot="sidebar-inner"], [data-slot="sidebar"]');
    if (!tile || !sidebar) return;
    const edge = sidebar.getBoundingClientRect().right - tile.getBoundingClientRect().right;
    setOffset(Math.max(0, edge) + CARD_GAP);
  };
  return (
    <PreviewCard onOpenChange={(open) => open && measure()}>
      <PreviewCardTrigger ref={triggerRef} delay={350} closeDelay={80} render={render}>
        {children}
      </PreviewCardTrigger>
      <PreviewCardPopup side="right" align="start" sideOffset={offset} className="w-64">
        <TileCard item={item} />
      </PreviewCardPopup>
    </PreviewCard>
  );
}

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
    <HoverCard
      item={item}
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
    </HoverCard>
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
            <HoverCard
              key={key}
              item={item}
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
            </HoverCard>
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
