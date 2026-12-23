import { useNavigate, useRouterState } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import {
  BotIcon,
  CalendarClockIcon,
  LayoutDashboardIcon,
  MailIcon,
  SettingsIcon,
  StoreIcon,
  ChevronDownIcon,
  Hash,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { T, useGT, useMessages } from "gt-react";

import { cn } from "../lib/utils";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useNowMinute } from "../hooks/useNowMinute";
import { Button } from "../components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../components/ui/menu";
import { SidebarGroup } from "../components/ui/sidebar";
import { OpenBotAvatar } from "./OpenBotAvatar";
import { useOpenBotBridge, useOpenBotSnapshot } from "./OpenBotProvider";
import type { OpenBotConnectionStatus } from "./openbot-api.types";
import { observeResize } from "~/lib/observeResize";
import { OpenBotTile, OpenBotTileFolder } from "./OpenBotTiles";
import {
  groupTiles,
  itemFolderId,
  itemKey,
  itemName,
  itemPinned,
  itemTime,
  itemUnread,
  stripPreviewMarkdown,
  type SidebarItem,
} from "./sidebarItems";
import { TILE_GAP, tileRowSizes } from "./tileRows";
import { useBotsInThreads } from "./useBotsInThreads";

const COLLAPSED_KEY = "t3-openbot:sidebar-collapsed";
const COLLAPSED_FOLDERS_KEY = "t3-openbot:collapsed-folders";
const HIDDEN_ITEMS_KEY = "t3-openbot:hidden-items";
const LAYOUT_KEY = "t3-openbot:sidebar-layout";
const TILE_NAMES_KEY = "t3-openbot:tile-names";

const HiddenItems = Schema.Array(Schema.String);
const Layout = Schema.Literals(["list", "tiles", "folder-strip", "folder-grid"]);
const NOTHING_HIDDEN: readonly string[] = [];

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function readCollapsedFolders(): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_FOLDERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((entry): entry is string => typeof entry === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeCollapsedFolders(next: ReadonlySet<string>): void {
  try {
    localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify([...next]));
  } catch {
    /* ignore */
  }
}

function statusDotClass(status: OpenBotConnectionStatus): string | null {
  if (status === "ready") return null;
  if (status === "proxy_offline" || status === "failed") return "bg-destructive";
  return "bg-warning animate-pulse";
}

interface OpenBotSidebarRowProps {
  readonly icon: ReactNode;
  readonly name: string;
  readonly subtitle: string;
  readonly updatedAt: string | null;
  readonly unreadCount: number;
  readonly active: boolean;
  /** Working, or waiting for an answer. */
  readonly needsAttention: boolean;
  readonly onOpen: () => void;
}

function OpenBotSidebarRow(props: OpenBotSidebarRowProps) {
  const m = useMessages();
  const nowMinute = useNowMinute();
  const unread = props.unreadCount > 0;
  // As in SidebarThreadRow: rows that are idle and read recede; the rest stand out.
  const recede = !props.active && !unread && !props.needsAttention;
  const time =
    props.updatedAt && !Number.isNaN(Date.parse(props.updatedAt))
      ? formatCompactRelativeTime(props.updatedAt, m, Date.parse(`${nowMinute}:00.000Z`))
      : "";
  return (
    <button
      type="button"
      onClick={props.onOpen}
      aria-current={props.active ? "page" : undefined}
      className={cn(
        "group/sidebar-row flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.active
          ? "bg-sidebar-row-active light:ring-1 light:ring-inset light:ring-sidebar-border/70"
          : "hover:bg-sidebar-row-hover",
      )}
    >
      {props.icon}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "truncate text-sm leading-tight",
              recede
                ? "font-normal text-sidebar-foreground/75 group-hover/sidebar-row:text-sidebar-foreground group-focus-visible/sidebar-row:text-sidebar-foreground"
                : "font-medium text-sidebar-foreground",
            )}
          >
            {props.name}
          </span>
          <span
            className={cn(
              "shrink-0 text-xs tabular-nums",
              recede ? "text-sidebar-muted-foreground/75" : "text-sidebar-muted-foreground",
            )}
          >
            {time}
          </span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span
            className={cn(
              "truncate text-xs leading-tight",
              recede
                ? "text-sidebar-muted-foreground/75 group-hover/sidebar-row:text-sidebar-muted-foreground"
                : "text-sidebar-muted-foreground",
            )}
          >
            {props.subtitle || "\u00a0"}
          </span>
          {unread ? (
            <span className="shrink-0 rounded-full bg-primary px-1.5 text-3xs font-semibold text-primary-foreground tabular-nums">
              {Math.min(props.unreadCount, 99)}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function ChannelIcon() {
  return (
    <span className="flex size-[38px] shrink-0 items-center justify-center rounded-xl border border-border/60 bg-secondary text-sidebar-muted-foreground">
      <Hash className="size-4" />
    </span>
  );
}

interface OpenBotSidebarSectionProps {
  readonly hidden?: boolean;
}

export function OpenBotSidebarSection({ hidden }: OpenBotSidebarSectionProps) {
  const botsInThreads = useBotsInThreads();
  const gt = useGT();
  const snapshot = useOpenBotSnapshot();
  const bridge = useOpenBotBridge();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [collapsedFolders, setCollapsedFolders] =
    useState<ReadonlySet<string>>(readCollapsedFolders);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [hiddenItems, setHiddenItems] = useLocalStorage(
    HIDDEN_ITEMS_KEY,
    NOTHING_HIDDEN,
    HiddenItems,
  );
  const [layout, setLayout] = useLocalStorage(LAYOUT_KEY, "list", Layout);
  const [tileNames, setTileNames] = useLocalStorage(TILE_NAMES_KEY, false, Schema.Boolean);
  const search = useRouterState({
    select: (state) => state.location.search as Record<string, unknown>,
  });
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  const isOpenBotRoute = pathname === "/openbot";
  const activeAgentId =
    isOpenBotRoute && search.kind === "agent" && typeof search.id === "string" ? search.id : null;
  const activeChannelId =
    isOpenBotRoute && search.kind === "channel" && typeof search.id === "string" ? search.id : null;

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const toggleFolder = (folderId: string) => {
    setCollapsedFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      writeCollapsedFolders(next);
      return next;
    });
  };

  const everyItem: SidebarItem[] = [
    ...snapshot.agents.map((agent): SidebarItem => ({ kind: "agent", agent })),
    ...snapshot.channels.map((channel): SidebarItem => ({ kind: "channel", channel })),
  ];
  const combinedItems = everyItem.filter((item) => !hiddenItems.includes(itemKey(item)));
  const totalUnread = combinedItems.reduce((sum, item) => sum + itemUnread(item), 0);
  // Tiles keep their places, so they are not sorted by time.
  const tiles = combinedItems.toSorted(
    (left, right) =>
      Number(itemPinned(right)) - Number(itemPinned(left)) ||
      itemName(left).localeCompare(itemName(right)),
  );
  const [tilesWidth, setTilesWidth] = useState(0);
  const tilesRef = (element: HTMLDivElement | null) => {
    if (!element) return;
    setTilesWidth(element.clientWidth);
    return observeResize(element, () => setTilesWidth(element.clientWidth));
  };
  const folderLayout =
    layout === "folder-strip" ? "strip" : layout === "folder-grid" ? "grid" : null;
  const { groups: tileFolders, loose: looseTiles } = groupTiles(
    tiles,
    folderLayout ? snapshot.folders : [],
  );
  const rowSizes = tileRowSizes(looseTiles.length, tilesWidth);
  const allItems = (
    filter === "unread" ? combinedItems.filter((item) => itemUnread(item) > 0) : combinedItems
  ).sort((left, right) => itemTime(right).localeCompare(itemTime(left)));

  const folderIds = new Set(snapshot.folders.map((folder) => folder.id));
  const pinnedItems = allItems.filter((item) => itemPinned(item));
  const folderGroups = snapshot.folders
    .map((folder) => ({
      folder,
      items: allItems.filter((item) => !itemPinned(item) && itemFolderId(item) === folder.id),
    }))
    .filter((group) => filter === "all" || group.items.length > 0);
  const unfiledItems = allItems.filter((item) => {
    if (itemPinned(item)) return false;
    const folderId = itemFolderId(item);
    return !folderId || !folderIds.has(folderId);
  });

  if (hidden) return null;

  const goOpenBot = (searchParams: Record<string, string>) => {
    void navigate({
      to: "/openbot",
      search: searchParams,
    });
  };

  const openSignIn = () => {
    bridge?.openSignIn();
    goOpenBot({ view: "sign-in" });
  };

  const openAgent = (agentId: string) => {
    bridge?.openAgent(agentId);
    goOpenBot({ kind: "agent", id: agentId });
  };

  const openChannel = (channelId: string) => {
    bridge?.openChannel(channelId);
    goOpenBot({ kind: "channel", id: channelId });
  };

  const isActive = (item: SidebarItem) =>
    item.kind === "agent" ? item.agent.id === activeAgentId : item.channel.id === activeChannelId;
  const openItem = (item: SidebarItem) =>
    item.kind === "agent" ? openAgent(item.agent.id) : openChannel(item.channel.id);

  const renderItem = (item: SidebarItem) => {
    if (item.kind === "agent") {
      const { agent } = item;
      const working = agent.status === "working";
      return (
        <OpenBotSidebarRow
          key={`agent:${agent.id}`}
          icon={<OpenBotAvatar agent={agent} size={38} />}
          name={agent.name}
          subtitle={
            working
              ? gt`Working…`
              : stripPreviewMarkdown(agent.preview) || (agent.title ?? "").trim()
          }
          updatedAt={agent.updatedAt}
          unreadCount={agent.unreadCount}
          active={activeAgentId === agent.id}
          needsAttention={agent.pendingPromptCount > 0 || working}
          onOpen={() => openAgent(agent.id)}
        />
      );
    }
    const { channel } = item;
    const working = channel.activeTasks > 0;
    return (
      <OpenBotSidebarRow
        key={`channel:${channel.id}`}
        icon={<ChannelIcon />}
        name={channel.name}
        subtitle={working ? gt`Working…` : stripPreviewMarkdown(channel.preview)}
        updatedAt={channel.updatedAt}
        unreadCount={channel.unreadCount}
        active={activeChannelId === channel.id}
        needsAttention={working}
        onOpen={() => openChannel(channel.id)}
      />
    );
  };

  const dotClass = statusDotClass(snapshot.status);

  return (
    <SidebarGroup role="presentation">
      <div className="flex h-8 items-center gap-1 px-2 text-xs font-medium text-sidebar-muted-foreground">
        <button
          type="button"
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
        >
          {dotClass ? <span className={cn("size-1.5 shrink-0 rounded-full", dotClass)} /> : null}
          <span className="truncate">
            <T>OpenBot</T>
          </span>
          {snapshot.activeHostName ? (
            <span className="truncate rounded-md bg-accent px-1.5 py-0.5 text-3xs font-medium text-sidebar-muted-foreground">
              {snapshot.activeHostName}
            </span>
          ) : null}
          {totalUnread > 0 && collapsed ? (
            <span className="ml-auto rounded-full bg-primary px-1.5 text-3xs font-semibold text-primary-foreground tabular-nums">
              {totalUnread}
            </span>
          ) : null}
          <ChevronDownIcon
            aria-hidden
            className={cn(
              "size-3 shrink-0 text-sidebar-muted-foreground transition-transform",
              !(totalUnread > 0 && collapsed) && "ml-auto",
              collapsed && "-rotate-90",
            )}
          />
        </button>
        {snapshot.status === "ready" && everyItem.length > 0 ? (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Sidebar view`}
                />
              }
            >
              <SlidersHorizontal className="size-3.5" />
            </MenuTrigger>
            <MenuPopup align="end" className="w-56">
              {snapshot.capabilities?.dashboard ? (
                <MenuItem onClick={() => goOpenBot({ view: "dashboard" })}>
                  <LayoutDashboardIcon />
                  <T>Dashboard</T>
                </MenuItem>
              ) : null}
              {snapshot.capabilities?.email ? (
                <MenuItem onClick={() => goOpenBot({ view: "email" })}>
                  <MailIcon />
                  <T>Email</T>
                </MenuItem>
              ) : null}
              {snapshot.capabilities?.calendar || snapshot.capabilities?.workflows ? (
                <MenuItem onClick={() => goOpenBot({})}>
                  <CalendarClockIcon />
                  <T>Up next and workflows</T>
                </MenuItem>
              ) : null}
              {snapshot.capabilities?.installAgents || snapshot.capabilities?.installSkills ? (
                <MenuItem onClick={() => goOpenBot({ view: "marketplace" })}>
                  <StoreIcon />
                  <T>Marketplace</T>
                </MenuItem>
              ) : null}
              <MenuItem onClick={() => goOpenBot({ view: "settings" })}>
                <SettingsIcon />
                <T>OpenBot settings</T>
              </MenuItem>
              <MenuSeparator />
              <MenuRadioGroup
                value={layout}
                onValueChange={(value: typeof Layout.Type) => setLayout(value)}
              >
                <MenuRadioItem value="list">
                  <T>List</T>
                </MenuRadioItem>
                <MenuRadioItem value="tiles">
                  <T>Tiles</T>
                </MenuRadioItem>
                <MenuRadioItem value="folder-strip">
                  <T>Tiles, folder strip</T>
                </MenuRadioItem>
                <MenuRadioItem value="folder-grid">
                  <T>Tiles, folders in grid</T>
                </MenuRadioItem>
              </MenuRadioGroup>
              {layout !== "list" ? (
                <MenuCheckboxItem
                  checked={tileNames}
                  onCheckedChange={(checked) => setTileNames(checked)}
                >
                  <T>Names under tiles</T>
                </MenuCheckboxItem>
              ) : null}
              {botsInThreads.available ? (
                <>
                  <MenuSeparator />
                  <MenuCheckboxItem
                    checked={botsInThreads.enabled}
                    onCheckedChange={botsInThreads.setEnabled}
                  >
                    <T>@ bots in threads</T>
                  </MenuCheckboxItem>
                </>
              ) : null}
              <MenuSeparator />
              <MenuGroup>
                <MenuGroupLabel>
                  <T>Show in sidebar</T>
                </MenuGroupLabel>
                {everyItem.map((item) => {
                  const key = itemKey(item);
                  return (
                    <MenuCheckboxItem
                      key={key}
                      checked={!hiddenItems.includes(key)}
                      onCheckedChange={(checked) =>
                        setHiddenItems((current) =>
                          checked
                            ? current.filter((entry) => entry !== key)
                            : [...current.filter((entry) => entry !== key), key],
                        )
                      }
                    >
                      <span className="block truncate">{itemName(item)}</span>
                    </MenuCheckboxItem>
                  );
                })}
              </MenuGroup>
            </MenuPopup>
          </Menu>
        ) : null}
        {snapshot.status === "ready" ? (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`New in OpenBot`}
                />
              }
            >
              <Plus className="size-3.5" />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => goOpenBot({ view: "new-agent" })}>
                <BotIcon />
                <T>New agent</T>
              </MenuItem>
              {snapshot.capabilities?.channels ? (
                <MenuItem onClick={() => goOpenBot({ view: "new-channel" })}>
                  <Hash />
                  <T>New channel</T>
                </MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
        ) : null}
      </div>

      {!collapsed ? (
        <div className="mt-0.5 flex flex-col gap-1.5 px-1">
          {snapshot.status === "failed" || snapshot.status === "proxy_offline" ? (
            <div className="flex items-center gap-2 px-2 py-1 text-xs text-sidebar-muted-foreground">
              <span className="min-w-0 flex-1 wrap-anywhere">
                {snapshot.status === "proxy_offline"
                  ? gt`The OpenBot connector is not running. Trying again…`
                  : (snapshot.error ?? gt`Could not connect to OpenBot`)}
              </span>
              {bridge ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Try again`}
                  onClick={() => void bridge.retry()}
                >
                  <RefreshCw className="size-3" />
                </Button>
              ) : null}
            </div>
          ) : null}

          {snapshot.status === "loading" ||
          snapshot.status === "listing" ||
          snapshot.status === "connecting" ? (
            <p role="status" className="px-2 py-1 text-xs text-sidebar-muted-foreground">
              {gt`Connecting…`}
            </p>
          ) : null}

          {snapshot.status === "signed_out" || snapshot.status === "empty" ? (
            <button
              type="button"
              onClick={snapshot.status === "empty" ? () => goOpenBot({}) : openSignIn}
              className="flex w-full cursor-pointer items-center rounded-md px-2 py-1.5 text-left text-sm font-medium text-sidebar-foreground outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {snapshot.status === "empty" ? gt`No OpenBot server yet` : gt`Connect OpenBot`}
            </button>
          ) : null}

          {snapshot.status === "ready" && layout !== "list" ? (
            <div ref={tilesRef} className="flex flex-col pt-0.5" style={{ gap: TILE_GAP }}>
              {folderLayout && tileFolders.length > 0 ? (
                <div className="flex flex-wrap" style={{ gap: TILE_GAP }}>
                  {tileFolders.map(({ folder, items }) => (
                    <OpenBotTileFolder
                      key={folder.id}
                      folder={folder}
                      items={items}
                      layout={folderLayout}
                      width={tilesWidth}
                      isActive={isActive}
                      onOpen={openItem}
                    />
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap empty:hidden" style={{ gap: TILE_GAP }}>
                {looseTiles.map((item, index) => (
                  <OpenBotTile
                    key={itemKey(item)}
                    item={item}
                    showName={tileNames}
                    perRow={rowSizes[index] ?? 1}
                    active={isActive(item)}
                    onOpen={() => openItem(item)}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {snapshot.status === "ready" && layout === "list" ? (
            <>
              <div className="flex items-center gap-3 border-b border-sidebar-border/60 px-2 pb-1 text-xs">
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className={cn(
                    "-mb-1 cursor-pointer border-b-2 pb-1 font-medium transition-colors",
                    filter === "all"
                      ? "border-sidebar-foreground text-sidebar-foreground"
                      : "border-transparent text-sidebar-muted-foreground hover:text-sidebar-foreground",
                  )}
                >
                  <T>All</T>
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("unread")}
                  className={cn(
                    "-mb-1 cursor-pointer border-b-2 pb-1 font-medium transition-colors",
                    filter === "unread"
                      ? "border-sidebar-foreground text-sidebar-foreground"
                      : "border-transparent text-sidebar-muted-foreground hover:text-sidebar-foreground",
                  )}
                >
                  <T>Unread</T>
                  {totalUnread > 0 ? ` (${totalUnread})` : ""}
                </button>
              </div>

              {pinnedItems.length > 0 ? (
                <div className="flex flex-col gap-0.5">{pinnedItems.map(renderItem)}</div>
              ) : null}

              {folderGroups.map(({ folder, items }) => {
                const isFolderClosed = collapsedFolders.has(folder.id);
                const hasActiveChild = items.some((entry) =>
                  entry.kind === "agent"
                    ? entry.agent.id === activeAgentId
                    : entry.channel.id === activeChannelId,
                );
                const hasAttention =
                  isFolderClosed &&
                  items.some(
                    (entry) => entry.kind === "agent" && (entry.agent.pendingPromptCount ?? 0) > 0,
                  );
                const hasFailed =
                  isFolderClosed &&
                  items.some((entry) => entry.kind === "agent" && entry.agent.status === "failed");
                const hasUnread = isFolderClosed && items.some((entry) => itemUnread(entry) > 0);
                const hasWorking =
                  isFolderClosed &&
                  items.some((entry) =>
                    entry.kind === "agent"
                      ? entry.agent.status === "working"
                      : entry.channel.activeTasks > 0,
                  );
                const folderDotClass = hasAttention
                  ? "bg-warning"
                  : hasFailed
                    ? "bg-error"
                    : hasUnread
                      ? "bg-success"
                      : hasWorking
                        ? "bg-info"
                        : null;
                // Matches T3 Code's SidebarThreadGroup header + SidebarThreadRow outline connector verbatim.
                return (
                  <div
                    key={folder.id}
                    className="flex flex-col"
                    style={folder.depth > 0 ? { paddingLeft: folder.depth * 12 } : undefined}
                  >
                    <div className="group/thread-group relative flex h-8 shrink-0 items-center pt-0.5">
                      <button
                        type="button"
                        aria-expanded={!isFolderClosed}
                        onClick={() => toggleFolder(folder.id)}
                        className={cn(
                          "flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md ps-1.5 pe-2.5 text-left text-sm font-medium outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          hasActiveChild
                            ? "text-sidebar-foreground"
                            : "text-sidebar-foreground/75 hover:text-sidebar-foreground",
                        )}
                      >
                        <ChevronDownIcon
                          aria-hidden
                          className={cn(
                            "size-3 shrink-0 text-icon-muted transition-transform",
                            isFolderClosed && "-rotate-90",
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                        {folderDotClass ? (
                          <span className={cn("size-1.5 shrink-0 rounded-full", folderDotClass)} />
                        ) : null}
                        {items.length > 0 ? (
                          <span className="flex min-w-3 justify-center text-xs font-normal text-secondary-label tabular-nums">
                            {items.length}
                          </span>
                        ) : null}
                      </button>
                    </div>

                    {!isFolderClosed && items.length > 0 ? (
                      <ul className="flex flex-col">
                        {items.map((entry, idx) => {
                          const isLast = idx === items.length - 1;
                          return (
                            <li
                              key={
                                entry.kind === "agent"
                                  ? `folder-agent:${entry.agent.id}`
                                  : `folder-channel:${entry.channel.id}`
                              }
                              className="relative list-none ps-5"
                            >
                              <span
                                aria-hidden
                                className={cn(
                                  "pointer-events-none absolute start-3 -top-px bottom-0 w-2 text-sidebar-foreground",
                                  hasActiveChild ? "opacity-40" : "opacity-20",
                                )}
                              >
                                {isLast ? null : (
                                  <span className="absolute inset-y-0 start-0 w-px bg-current" />
                                )}
                                <span className="absolute start-0 top-0 h-[calc(--spacing(5)+1px)] w-full rounded-es border-s border-b border-current" />
                              </span>
                              {renderItem(entry)}
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </div>
                );
              })}

              {unfiledItems.length > 0 ? (
                <div className="flex flex-col gap-0.5">{unfiledItems.map(renderItem)}</div>
              ) : null}

              {allItems.length === 0 && filter === "unread" ? (
                <p className="px-2 py-2 text-xs text-sidebar-muted-foreground">
                  <T>All caught up.</T>
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      <div className="mx-3 mt-2 border-b border-sidebar-border" />
    </SidebarGroup>
  );
}
