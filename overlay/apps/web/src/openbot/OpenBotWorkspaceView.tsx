/* oxlint-disable t3code/no-unreasoned-state-sync -- OpenBot runs in an external Solid store; this view bridges URL search params and optional Shadow DOM settings screens. */
/* oxlint-disable react/exhaustive-effect-dependencies -- embed mounts once per bridge/mode; theme is updated via setColorScheme */
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  CheckIcon,
  ChevronDownIcon,
  CircleCheckIcon,
  EllipsisIcon,
  HashIcon,
  LogOutIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SettingsIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../components/WorkspaceBreadcrumb";
import { WorkspacePageHeader } from "../components/WorkspacePageHeader";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../components/ui/menu";
import { Spinner } from "../components/ui/spinner";
import { requestConfirmDialog } from "../confirmDialog";
import { isElectron } from "../env";
import { useRenderedAppearance } from "../hooks/useTheme";
import { cn } from "../lib/utils";
import { OpenBotAvatar } from "./OpenBotAvatar";
import { OpenBotBrowserPanel } from "./OpenBotBrowserPanel";
import { OpenBotChatView } from "./OpenBotChatView";
import { OpenBotDashboard } from "./OpenBotDashboard";
import { OpenBotFilesPanel } from "./OpenBotFilesPanel";
import { OpenBotPins, OpenBotSearch } from "./OpenBotFind";
import { OpenBotHome } from "./OpenBotHome";
import { OpenBotMail } from "./OpenBotMail";
import { OpenBotMarket } from "./OpenBotMarket";
import { OpenBotMemoryPanel } from "./OpenBotMemoryPanel";
import { OpenBotPills, showOpenBotError } from "./OpenBotPanel";
import { useOpenBotBridge, useOpenBotSnapshot } from "./OpenBotProvider";
import { OpenBotRoutinesPanel } from "./OpenBotRoutinesPanel";
import { OpenBotSettings } from "./OpenBotSettings";
import { OpenBotSignInCard } from "./OpenBotSignInCard";
import { OpenBotSkillsPanel } from "./OpenBotSkillsPanel";
import { loadOpenBotEmbed } from "./loadOpenBotEmbed";
import type {
  OpenBotActiveChat,
  OpenBotBridge,
  OpenBotOwner,
  OpenBotSnapshot,
} from "./openbot-api.types";
import "./vendor/openbot-embed-host.css";

export const OPENBOT_TABS = ["chat", "routines", "memory", "skills", "files", "browser"] as const;
export type OpenBotTab = (typeof OPENBOT_TABS)[number];

export interface OpenBotWorkspaceSearch {
  kind?: "agent" | "channel";
  id?: string;
  task?: string;
  tab?: OpenBotTab;
  /** The message to scroll to. */
  message?: string;
  view?:
    | "sign-in"
    | "settings"
    | "new-agent"
    | "new-channel"
    | "agent-settings"
    /** Its page is in `id`. */
    | "dashboard"
    | "email"
    /** `id` says whether it lists agents or skills. In `settings` it names the page. */
    | "marketplace";
}

interface OpenBotWorkspaceViewProps {
  readonly search: OpenBotWorkspaceSearch;
}

const MAX_MENU_THREADS = 12;

export function OpenBotWorkspaceView({ search }: OpenBotWorkspaceViewProps) {
  const gt = useGT();
  const bridge = useOpenBotBridge();
  const snapshot = useOpenBotSnapshot();
  const hostRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef<{
    setColorScheme: (scheme: "light" | "dark") => void;
    dispose: () => void;
  } | null>(null);
  const appearance = useRenderedAppearance();
  const navigate = useNavigate();
  const searchKey = [search.view ?? "", search.kind ?? "", search.id ?? "", search.task ?? ""].join(
    "|",
  );
  const lastSearchKey = useRef("");

  const { status } = snapshot;
  const showSignIn = status === "signed_out" || status === "proxy_offline";
  const settingsPage =
    search.view === "settings" && status === "ready"
      ? search.id === "app"
        ? "app"
        : "server"
      : null;
  const isUtilityView =
    search.view === "settings" ||
    search.view === "new-agent" ||
    search.view === "new-channel" ||
    search.view === "agent-settings";
  const appView =
    search.view === "dashboard" || search.view === "email" || search.view === "marketplace"
      ? search.view
      : null;
  const showShadowUtility =
    status === "empty" ||
    (status === "ready" && isUtilityView && (settingsPage === null || settingsPage === "app"));

  const mode = search.kind === "channel" ? "channel" : "agent";
  const chat = mode === "agent" ? snapshot.activeChat : null;
  const agent = snapshot.agents.find((entry) => entry.id === search.id) ?? null;
  const channel = snapshot.channels.find((entry) => entry.id === search.id) ?? null;
  const conversationOpen = mode === "agent" ? chat !== null : snapshot.activeChannel !== null;
  const owner: OpenBotOwner | null =
    !isUtilityView && !appView && status === "ready" && (agent ?? channel) && search.id
      ? { kind: mode, id: search.id }
      : null;
  const { capabilities } = snapshot;
  const tabs = OPENBOT_TABS.filter((entry) => {
    if (entry === "skills" || entry === "browser") return mode === "agent";
    if (entry === "files") {
      return mode === "agent" ? capabilities?.files : capabilities?.channelFiles;
    }
    return true;
  });
  const tab = owner && search.tab && tabs.includes(search.tab) ? search.tab : "chat";
  const goHome = () => void navigate({ to: "/openbot", search: {} });

  useEffect(() => {
    if (!bridge || lastSearchKey.current === searchKey) return;
    lastSearchKey.current = searchKey;
    if (search.view === "sign-in") bridge.openSignIn();
    else if (search.view === "settings" && search.id === "app") bridge.openSettings();
    else if (search.view === "new-agent") bridge.openNewAgent();
    else if (search.view === "new-channel") bridge.openNewChannel();
    else if (search.view === "agent-settings" && search.id) bridge.openAgentSettings(search.id);
    else if (search.kind === "channel" && search.id) bridge.openChannel(search.id);
    else if (search.kind === "agent" && search.id) bridge.openAgent(search.id, search.task ?? null);
    else bridge.closeConversation();
  }, [bridge, search, searchKey]);

  // Leaving OpenBot stops following the chat; otherwise its new replies would be marked as read unseen.
  useEffect(
    () => () => {
      lastSearchKey.current = "";
      bridge?.closeConversation();
    },
    [bridge],
  );

  // Closing one of OpenBot's own screens (settings, new agent) returns to T3 Code's chat view.
  useEffect(() => {
    if (!bridge || !showShadowUtility || status !== "ready") return;
    const view = bridge.getSnapshot().activeView;
    if (view.kind === "agent") {
      void navigate({
        to: "/openbot",
        search: {
          kind: "agent",
          id: view.agentId,
          ...(view.taskId ? { task: view.taskId } : {}),
        },
        replace: true,
      });
    } else if (view.kind === "channel") {
      void navigate({
        to: "/openbot",
        search: { kind: "channel", id: view.channelId },
        replace: true,
      });
    } else if (view.kind === "home") {
      void navigate({ to: "/openbot", search: {}, replace: true });
    }
  }, [bridge, showShadowUtility, navigate, snapshot.activeView, status]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !bridge || !showShadowUtility) return;
    const initialScheme = appearance;
    let disposed = false;
    const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    void (async () => {
      const mod = await loadOpenBotEmbed();
      if (disposed) return;
      mountedRef.current = mod.mountOpenBotView(shadowRoot, {
        bridge,
        colorScheme: initialScheme,
        onOpenExternal: (url) => {
          if (isElectron && window.desktopBridge?.openExternal)
            window.desktopBridge.openExternal(url);
          else window.open(url, "_blank", "noopener");
        },
      });
    })();
    return () => {
      disposed = true;
      mountedRef.current?.dispose();
      mountedRef.current = null;
    };
  }, [bridge, showShadowUtility]);

  useEffect(() => {
    mountedRef.current?.setColorScheme(appearance);
  }, [appearance]);

  const title =
    search.view === "settings"
      ? gt`Settings`
      : search.view === "new-agent"
        ? gt`New agent`
        : search.view === "new-channel"
          ? gt`New channel`
          : appView === "dashboard"
            ? gt`Dashboard`
            : appView === "email"
              ? gt`Email`
              : appView === "marketplace"
                ? gt`Marketplace`
                : (agent?.name ?? channel?.name ?? null);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <WorkspacePageHeader
        electron={isElectron}
        data-chat-header
        className="relative bg-background"
      >
        <WorkspaceBreadcrumb ariaLabel={gt`OpenBot location`} className="flex-1 overflow-hidden">
          <WorkspaceBreadcrumbItem current={title === null} className="shrink-0">
            {title === null ? (
              "OpenBot"
            ) : (
              <button
                type="button"
                onClick={goHome}
                className="cursor-pointer rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                OpenBot
              </button>
            )}
          </WorkspaceBreadcrumbItem>
          {title !== null && !showSignIn ? (
            <>
              <WorkspaceBreadcrumbSeparator />
              <WorkspaceBreadcrumbItem current className="gap-2">
                {agent && (!isUtilityView || search.view === "agent-settings") ? (
                  <OpenBotAvatar agent={agent} size={20} showStatusBadge={false} />
                ) : channel && !isUtilityView ? (
                  <HashIcon className="size-4 shrink-0 text-muted-foreground" />
                ) : null}
                <h1 className="min-w-0 truncate">{title}</h1>
              </WorkspaceBreadcrumbItem>
              {search.view === "agent-settings" ? (
                <>
                  <WorkspaceBreadcrumbSeparator />
                  <WorkspaceBreadcrumbItem current>{gt`Settings`}</WorkspaceBreadcrumbItem>
                </>
              ) : null}
              {!isUtilityView && status === "ready" && tab === "chat" && chat?.threads ? (
                <>
                  <WorkspaceBreadcrumbSeparator />
                  <WorkspaceBreadcrumbItem className="min-w-0 shrink">
                    <ThreadMenu
                      bridge={bridge}
                      chat={chat}
                      canChange={capabilities?.threads ?? false}
                    />
                  </WorkspaceBreadcrumbItem>
                </>
              ) : null}
            </>
          ) : null}
        </WorkspaceBreadcrumb>
        {settingsPage ? (
          <OpenBotPills
            label={gt`Settings`}
            items={[
              { id: "server", label: gt`Server` },
              { id: "app", label: gt`App` },
            ]}
            current={settingsPage}
            onSelect={(id) => void navigate({ to: "/openbot", search: { view: "settings", id } })}
          />
        ) : null}
        {owner ? (
          <TabStrip
            tabs={tabs}
            current={tab}
            onSelect={(next) =>
              void navigate({
                to: "/openbot",
                search: {
                  kind: owner.kind,
                  id: owner.id,
                  ...(search.task ? { task: search.task } : {}),
                  ...(next === "chat" ? {} : { tab: next }),
                },
              })
            }
          />
        ) : null}
        {bridge && status === "ready" && !isUtilityView ? (
          <span className="flex shrink-0 items-center">
            {owner?.kind === "agent" && capabilities?.pins ? (
              <OpenBotPins bridge={bridge} snapshot={snapshot} agentId={owner.id} />
            ) : null}
            {capabilities?.search ? <OpenBotSearch bridge={bridge} snapshot={snapshot} /> : null}
          </span>
        ) : null}
        {status === "loading" || showSignIn ? null : (
          <OpenBotMenu
            bridge={bridge}
            snapshot={snapshot}
            agentId={mode === "agent" && !isUtilityView ? (agent?.id ?? null) : null}
          />
        )}
      </WorkspacePageHeader>
      {showSignIn ? (
        <OpenBotSignInCard bridge={bridge} snapshot={snapshot} />
      ) : showShadowUtility ? (
        <div ref={hostRef} className="min-h-0 flex-1 overflow-hidden" />
      ) : bridge && settingsPage === "server" ? (
        <OpenBotSettings key={snapshot.activeHostId} bridge={bridge} />
      ) : status === "failed" ? (
        <CenteredNotice>
          <p className="text-base font-medium text-foreground">
            <T>Could not connect to OpenBot</T>
          </p>
          {snapshot.error ? <p className="max-w-md wrap-anywhere">{snapshot.error}</p> : null}
          <Button type="button" size="sm" variant="outline" onClick={() => void bridge?.retry()}>
            <RefreshCwIcon />
            <T>Try again</T>
          </Button>
        </CenteredNotice>
      ) : status !== "ready" ? (
        <CenteredNotice>
          <span className="flex items-center gap-2">
            <Spinner size="sm" />
            {snapshot.activeHostName
              ? gt`Connecting to ${{ name: snapshot.activeHostName }}…`
              : gt`Connecting to OpenBot…`}
          </span>
        </CenteredNotice>
      ) : bridge && appView ? (
        <AppView bridge={bridge} snapshot={snapshot} view={appView} id={search.id ?? null} />
      ) : bridge && owner && tab !== "chat" ? (
        <TabPanel
          key={`${owner.kind}:${owner.id}`}
          bridge={bridge}
          snapshot={snapshot}
          owner={owner}
          tab={tab}
        />
      ) : search.id && conversationOpen ? (
        <OpenBotChatView
          bridge={bridge}
          snapshot={snapshot}
          mode={mode}
          messageId={search.message ?? null}
        />
      ) : bridge && !search.id ? (
        <OpenBotHome bridge={bridge} snapshot={snapshot} />
      ) : null}
    </div>
  );
}

function AppView({
  bridge,
  snapshot,
  view,
  id,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly view: "dashboard" | "email" | "marketplace";
  readonly id: string | null;
}) {
  const { capabilities } = snapshot;
  // Another server starts these screens over.
  const key = snapshot.activeHostId;
  if (view === "dashboard" && capabilities?.dashboard) {
    return <OpenBotDashboard key={key} bridge={bridge} snapshot={snapshot} pageId={id} />;
  }
  if (view === "email" && capabilities?.email) {
    return <OpenBotMail key={key} bridge={bridge} snapshot={snapshot} />;
  }
  if (view === "marketplace" && (capabilities?.installAgents || capabilities?.installSkills)) {
    return (
      <OpenBotMarket
        key={key}
        bridge={bridge}
        snapshot={snapshot}
        kind={id === "skill" ? "skill" : "agent"}
      />
    );
  }
  return (
    <CenteredNotice>
      <T>This OpenBot server does not offer this screen, or your account may not use it.</T>
    </CenteredNotice>
  );
}

function TabStrip({
  tabs,
  current,
  onSelect,
}: {
  readonly tabs: readonly OpenBotTab[];
  readonly current: OpenBotTab;
  readonly onSelect: (tab: OpenBotTab) => void;
}) {
  const gt = useGT();
  const labels: Record<OpenBotTab, string> = {
    chat: gt`Chat`,
    routines: gt`Routines`,
    memory: gt`Memory`,
    skills: gt`Skills`,
    files: gt`Files`,
    browser: gt`Browser`,
  };
  return (
    <nav
      aria-label={gt`Sections`}
      className="flex min-w-0 shrink items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
    >
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          aria-current={tab === current ? "page" : undefined}
          onClick={() => onSelect(tab)}
          className={cn(
            "h-7 shrink-0 cursor-pointer rounded-md px-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            tab === current
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {labels[tab]}
        </button>
      ))}
    </nav>
  );
}

function TabPanel({
  tab,
  ...props
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly owner: OpenBotOwner;
  readonly tab: Exclude<OpenBotTab, "chat">;
}) {
  const { bridge, snapshot, owner } = props;
  switch (tab) {
    case "routines":
      return <OpenBotRoutinesPanel {...props} />;
    case "memory":
      return <OpenBotMemoryPanel {...props} />;
    case "files":
      return <OpenBotFilesPanel {...props} />;
    case "skills":
      return <OpenBotSkillsPanel bridge={bridge} snapshot={snapshot} agentId={owner.id} />;
    case "browser":
      return <OpenBotBrowserPanel bridge={bridge} snapshot={snapshot} agentId={owner.id} />;
  }
}

function CenteredNotice({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function ThreadMenu({
  bridge,
  chat,
  canChange,
}: {
  readonly bridge: OpenBotBridge | null;
  readonly chat: OpenBotActiveChat;
  readonly canChange: boolean;
}) {
  const gt = useGT();
  const [renaming, setRenaming] = useState(false);
  const navigate = useNavigate();
  const threads = chat.threads ?? [];
  const current = threads.find((thread) => thread.id === chat.taskId);
  const open = (taskId: string | null) => {
    bridge?.openAgent(chat.agentId, taskId);
    void navigate({
      to: "/openbot",
      search: { kind: "agent", id: chat.agentId, ...(taskId ? { task: taskId } : {}) },
    });
  };
  const close = async () => {
    if (!bridge || !current) return;
    try {
      await bridge.features.closeThread(chat.agentId, current.id);
      open(null);
    } catch (error) {
      showOpenBotError(gt`Could not close the thread`, error);
    }
  };
  const remove = async () => {
    if (!bridge || !current) return;
    const { title } = current;
    const sure = await requestConfirmDialog(gt`Delete the thread “${{ title }}”?`, {
      variant: "destructive",
    });
    if (!sure) return;
    try {
      await bridge.features.deleteThread(chat.agentId, current.id);
      open(null);
    } catch (error) {
      showOpenBotError(gt`Could not delete the thread`, error);
    }
  };
  const label = chat.draftThread
    ? gt`New thread`
    : chat.taskId === null
      ? gt`Main chat`
      : (current?.title ?? gt`Thread`);
  return (
    <>
      <Menu>
        <MenuTrigger
          render={
            <button
              type="button"
              className="inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-popup-open:text-foreground"
            />
          }
        >
          <span className="min-w-0 truncate">{label}</span>
          <ChevronDownIcon className="size-3.5 shrink-0" />
        </MenuTrigger>
        <MenuPopup align="start" className="w-72">
          <MenuItem onClick={() => bridge?.newThread(chat.agentId)}>
            <PlusIcon />
            <T>New thread</T>
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={() => open(null)}>
            <span className="min-w-0 flex-1 truncate">{gt`Main chat`}</span>
            {chat.taskId === null && !chat.draftThread ? <CheckIcon /> : null}
          </MenuItem>
          {threads.length > 0 ? (
            <MenuGroup>
              <MenuGroupLabel>{gt`Threads`}</MenuGroupLabel>
              {threads.slice(0, MAX_MENU_THREADS).map((thread) => (
                <MenuItem key={thread.id} onClick={() => open(thread.id)}>
                  <span className="min-w-0 flex-1 truncate">{thread.title}</span>
                  {thread.working ? <Spinner size="sm" aria-label={gt`Working`} /> : null}
                  {thread.id === chat.taskId ? <CheckIcon /> : null}
                </MenuItem>
              ))}
            </MenuGroup>
          ) : null}
          {current ? (
            <>
              <MenuSeparator />
              {canChange ? (
                <MenuItem onClick={() => setRenaming(true)}>
                  <PencilIcon />
                  <T>Rename thread</T>
                </MenuItem>
              ) : null}
              <MenuItem onClick={() => void close()}>
                <CircleCheckIcon />
                <T>Close thread</T>
              </MenuItem>
              {canChange ? (
                <MenuItem variant="destructive" onClick={() => void remove()}>
                  <Trash2Icon />
                  <T>Delete thread</T>
                </MenuItem>
              ) : null}
            </>
          ) : null}
        </MenuPopup>
      </Menu>
      {renaming && current && bridge ? (
        <RenameThreadDialog
          title={current.title}
          onSave={(title) => bridge.features.renameThread(chat.agentId, current.id, title)}
          onClose={() => setRenaming(false)}
        />
      ) : null}
    </>
  );
}

function RenameThreadDialog({
  title,
  onSave,
  onClose,
}: {
  readonly title: string;
  readonly onSave: (title: string) => Promise<void>;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [draft, setDraft] = useState(title);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const next = draft.trim();
    if (!next || saving) return;
    setSaving(true);
    try {
      await onSave(next);
      onClose();
    } catch (error) {
      showOpenBotError(gt`Could not rename the thread`, error);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-sm">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{gt`Rename thread`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <Input
              autoFocus
              value={draft}
              maxLength={120}
              aria-label={gt`Thread name`}
              onChange={(event) => setDraft(event.target.value)}
            />
          </DialogPanel>
          <DialogFooter>
            <Button type="submit" disabled={!draft.trim() || saving}>
              <T>Save</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

function OpenBotMenu({
  bridge,
  snapshot,
  agentId,
}: {
  readonly bridge: OpenBotBridge | null;
  readonly snapshot: OpenBotSnapshot;
  readonly agentId: string | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`OpenBot options`}
          />
        }
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end" className="w-60">
        {snapshot.status === "ready" ? (
          <>
            {agentId ? (
              <MenuItem
                onClick={() =>
                  void navigate({ to: "/openbot", search: { view: "agent-settings", id: agentId } })
                }
              >
                <SlidersHorizontalIcon />
                <T>Agent settings</T>
              </MenuItem>
            ) : null}
            <MenuItem
              onClick={() => void navigate({ to: "/openbot", search: { view: "settings" } })}
            >
              <SettingsIcon />
              <T>OpenBot settings</T>
            </MenuItem>
            <MenuSeparator />
          </>
        ) : null}
        {snapshot.hosts.length > 1 ? (
          <>
            <MenuGroup>
              <MenuGroupLabel>{gt`Server`}</MenuGroupLabel>
              {snapshot.hosts.map((host) => (
                <MenuItem
                  key={host.hostId}
                  onClick={() => {
                    if (host.hostId === snapshot.activeHostId) return;
                    // Agents belong to one server, so the open chat does not carry over.
                    bridge?.closeConversation();
                    void bridge?.selectHost(host.hostId);
                    void navigate({ to: "/openbot", search: {} });
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">{host.name}</span>
                  {host.hostId === snapshot.activeHostId ? <CheckIcon /> : null}
                </MenuItem>
              ))}
            </MenuGroup>
            <MenuSeparator />
          </>
        ) : null}
        {snapshot.userEmail ? (
          <p className="truncate px-2 py-1 text-xs text-muted-foreground">{snapshot.userEmail}</p>
        ) : null}
        <MenuItem onClick={() => void bridge?.signOut()}>
          <LogOutIcon />
          <T>Sign out</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
