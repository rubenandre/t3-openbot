import { avatarHeadColor } from "@openbot/brand/bloub-avatar";
import type {
  AgentApproval,
  AttachmentSummary,
  BrowserTakeoverRequest,
  CentralAuthState,
  ChannelSummary,
  ClientAgentSummary,
  ConversationMessage,
} from "@openbot/contracts/ipc";
import { canAdministerServer, MCP_SIGN_IN_ITEM_TYPE_PREFIX } from "@openbot/contracts/ipc";
import { runTeamEffect } from "@openbot/team-client";
import {
  agentTaskControl,
  interruptAgentTurn,
  readPendingApproval,
  respondToApproval,
  respondToBrowserTakeover,
} from "@openbot/team-client/team-api-requests";
import type { RemoteTeamHost } from "@openbot/team-client/remote-directory";
import type { RemoteTeamEvent } from "@openbot/team-client/remote-peer";
import { currentText } from "@openbot/ui/text";
import { createEffect, createRoot } from "solid-js";
import {
  endSession,
  readAccount,
  SignInIssue,
  startEmailSignIn,
  verifyEmailCode as verifyEmailSignInCode,
} from "@openbot-ext/account";
import {
  clearSession,
  forgetHostList,
  readServerId,
  readSession,
  saveServerId,
  saveSession,
  type ExtensionSession,
} from "@openbot-ext/extension-storage";
import { createHostConnection, type HostConnection } from "@openbot-ext/host-connection";
import { hostProblem } from "@openbot-ext/host-connection-error";
import { createReconnectLoop } from "@openbot-ext/reconnect-loop";
import { createWorkspace, isChatMessage, type Workspace } from "@openbot-ext/workspace";

import { createFeatures, readCapabilities } from "./features";
import { addTurnMark, isThought, liveSteps, type TurnMark } from "./live-steps";
import type {
  OpenBotActiveChannel,
  OpenBotActiveChat,
  OpenBotActiveView,
  OpenBotAttachment,
  OpenBotAgentSummary,
  OpenBotBridge,
  OpenBotCapabilities,
  OpenBotChangeTopic,
  OpenBotChannelSummary,
  OpenBotChatMessage,
  OpenBotConnectionStatus,
  OpenBotFolderSummary,
  OpenBotHostSummary,
  OpenBotLoginState,
  OpenBotModelOption,
  OpenBotPendingApproval,
  OpenBotPendingPrompt,
  OpenBotPendingTakeover,
  OpenBotSnapshot,
} from "./types";

const DEFAULT_API = "http://127.0.0.1:28425";
const PROXY_RETRY_MS = 5_000;
const EMAIL_START_KEY_LIFE_MS = 10 * 60_000;

type PushedScreen =
  | { kind: "chat" | "channel" | "new-agent" | "new-channel" | "settings" }
  | { kind: "agent-settings"; agentId: string };

interface ServerViewState {
  hosts: RemoteTeamHost[];
  hostId: string | null;
  status: "listing" | "connecting" | "ready" | "failed" | "empty";
  message: string | null;
  offline: boolean;
}

const NO_CHANGES: Readonly<Record<OpenBotChangeTopic, number>> = {
  routines: 0,
  memories: 0,
  skills: 0,
  files: 0,
  browser: 0,
  queue: 0,
  pins: 0,
  workflows: 0,
  dashboard: 0,
  email: 0,
  mcp: 0,
};

/** Which open screens an event makes out of date. */
const CHANGED_BY: Readonly<Record<string, readonly OpenBotChangeTopic[]>> = {
  "routines-changed": ["routines"],
  "channel-routines-changed": ["routines"],
  "memories-changed": ["memories"],
  "channel-memories-changed": ["memories"],
  "skills-changed": ["skills"],
  "browser-changed": ["browser"],
  "queue-changed": ["queue"],
  "queue-invalidated": ["queue"],
  "message-pins-changed": ["pins"],
  "workflows-changed": ["workflows"],
  "dashboard-changed": ["dashboard"],
  "dashboard-pages-changed": ["dashboard"],
  "email-changed": ["email"],
  "turn-started": ["queue"],
  "turn-completed": ["queue", "files"],
  "runtime-snapshot": ["queue"],
};

function mapHosts(hosts: RemoteTeamHost[]): OpenBotHostSummary[] {
  return hosts.map((host) => ({
    hostId: host.hostId,
    name: host.name,
    hosted: host.hosted,
    role: host.role,
  }));
}

function mapAgents(
  agents: ClientAgentSummary[],
  workspace: Workspace | null,
  pins: ReadonlySet<string>,
  folderOf: Record<string, string>,
  statusOf: (agentId: string) => OpenBotAgentSummary["status"],
): OpenBotAgentSummary[] {
  const state = workspace?.state;
  return agents.map((agent) => {
    const unread = state?.unread[agent.id] ?? 0;
    const picture = state?.pictures[agent.id];
    const color = state?.colors[agent.id] ?? null;
    const colorHex = avatarHeadColor(agent.avatarSeed, agent.avatarHue, color);
    const prompts = state?.prompts.filter((p) => p.agentId === agent.id).length ?? 0;
    const avatarUrl = picture && picture.source === agent.avatarUrl ? picture.url : null;
    return {
      id: agent.id,
      name: agent.name,
      title: agent.title,
      provider: String(agent.provider ?? ""),
      model: String(agent.model ?? ""),
      reasoningEffort: String(agent.reasoningEffort ?? ""),
      status: statusOf(agent.id),
      preview: agent.preview ?? "",
      updatedAt: agent.updatedAt ?? null,
      unreadCount: unread,
      pinned: pins.has(agent.id),
      folderId: folderOf[agent.id] ?? null,
      avatarUrl,
      avatarSeed: agent.avatarSeed ?? null,
      color,
      colorHex,
      pendingPromptCount: prompts,
    };
  });
}

function mapChannels(
  channels: ChannelSummary[],
  pins: ReadonlySet<string>,
  folderOf: Record<string, string>,
): OpenBotChannelSummary[] {
  return channels.map((channel) => ({
    id: channel.id,
    name: channel.name,
    preview: channel.lastMessage?.text ?? "",
    updatedAt: channel.lastMessage?.at ?? channel.createdAt ?? null,
    unreadCount: channel.unreadCount ?? 0,
    activeTasks: channel.activeTasks ?? 0,
    pinned: pins.has(channel.id),
    folderId: folderOf[channel.id] ?? null,
  }));
}

function mapFolders(workspace: Workspace | null): OpenBotFolderSummary[] {
  return (workspace?.state.folders ?? []).map((folder) => ({
    id: folder.id,
    name: folder.name,
    depth: folder.depth,
  }));
}

const SHOWN_SYSTEM_ITEM_PREFIXES = [
  "routine-run-event:",
  "routine-event:",
  "model-switch:",
  "sign-in-failure:",
  MCP_SIGN_IN_ITEM_TYPE_PREFIX,
] as const;

const SHOWN_SYSTEM_ITEM_TYPES = new Set([
  "context-reset",
  "no-answer-notice",
  "turn-failure-notice",
  "plan-continuation",
  "channel-change",
  "vault-change",
]);

function isSystemTimelineNotice(message: {
  author: string;
  itemType?: string | undefined;
}): boolean {
  if (message.author !== "system") return false;
  const itemType = message.itemType;
  if (!itemType) return false;
  return (
    SHOWN_SYSTEM_ITEM_TYPES.has(itemType) ||
    SHOWN_SYSTEM_ITEM_PREFIXES.some((prefix) => itemType.startsWith(prefix))
  );
}

const withText = (text: string | undefined) => (text ? { text } : {});

type AttachmentMapper = (attachment: AttachmentSummary) => OpenBotAttachment;

function mapMessage(
  message: ConversationMessage,
  attachment: AttachmentMapper,
  thoughts?: ReadonlyMap<string, string>,
): OpenBotChatMessage {
  return {
    id: message.id,
    author: message.author,
    ...(message.source !== undefined ? { source: message.source } : {}),
    ...(message.itemType !== undefined ? { itemType: message.itemType } : {}),
    ...(message.routine !== undefined
      ? {
          routine: {
            routineId: message.routine.routineId,
            runId: message.routine.runId,
            name: message.routine.name,
            scheduledFor: message.routine.scheduledFor,
          },
        }
      : {}),
    ...(message.trace !== undefined
      ? {
          trace: {
            startedAt: message.trace.startedAt,
            endedAt: message.trace.endedAt,
            steps: message.trace.steps.map((step) => ({
              id: step.id,
              kind: step.kind,
              ...withText(step.text ?? thoughts?.get(step.id)),
              ...(step.command ? { command: step.command } : {}),
              ...(step.error ? { error: step.error } : {}),
              ...(step.failed ? { failed: true } : {}),
            })),
          },
        }
      : {}),
    ...(message.attachments?.length ? { attachments: message.attachments.map(attachment) } : {}),
    text: message.text,
    createdAt: message.createdAt,
    status: message.status,
  };
}

type OpenChat = NonNullable<Workspace["state"]["chat"]>;

/** Only the main chat can repeat an answer, and only its newest one. */
function failedTurnId(chat: OpenChat): string | null {
  if (chat.taskId !== null || chat.draftThread || chat.activeTurnId || chat.sending) return null;
  const last = chat.messages.findLast((message) => message.turnId !== undefined);
  const later = last ? chat.messages.indexOf(last) + 1 : 0;
  if (chat.messages.slice(later).some((message) => message.author === "user")) return null;
  return last?.status === "failed" ? (last.turnId ?? null) : null;
}

function mapApproval(approval: AgentApproval): OpenBotPendingApproval {
  const { requestId, agentId, threadId, kind, command, cwd, reason } = approval;
  return { requestId, agentId, threadId, kind, command, cwd, reason };
}

function mapActiveChat(
  workspace: Workspace | null,
  attachments: AttachmentMapper,
  routineRunErrors: Readonly<Record<string, string>>,
  marks: ReadonlyMap<string, readonly TurnMark[]>,
): OpenBotActiveChat | null {
  const chat = workspace?.state.chat;
  if (!chat) return null;
  const shown = new Set(
    chat.messages.filter(
      (message) =>
        message.routine !== undefined ||
        message.source === "routine" ||
        isSystemTimelineNotice(message) ||
        isChatMessage(message),
    ),
  );
  // A trace names each thought but leaves its text out.
  const thoughts = new Map(
    chat.messages.filter(isThought).map((message) => [message.id, message.text]),
  );
  const messages = [...shown].map((message) => mapMessage(message, attachments, thoughts));
  const shownIds = new Set(messages.map((message) => message.id));
  const turnId = chat.activeTurnId;
  return {
    agentId: chat.agentId,
    taskId: chat.taskId,
    draftThread: chat.draftThread,
    threads: workspace.threadsAvailable()
      ? (workspace.state.threads[chat.agentId] ?? [])
          .filter((task) => task.state !== "closed")
          .map((task) => ({
            id: task.id,
            title: task.title,
            working: task.state === "running",
          }))
      : null,
    takesFiles: workspace.chatTakesImages(chat),
    threadId: chat.threadId,
    status: chat.status,
    messages,
    routineRunErrors,
    activeTurnId: turnId,
    liveSteps: turnId
      ? liveSteps(chat.messages, marks.get(turnId) ?? [], turnId, ({ id }) => shownIds.has(id))
      : [],
    failedTurnId: failedTurnId(chat),
    sending: chat.sending,
    error: chat.error,
  };
}

function mapActiveChannel(
  workspace: Workspace | null,
  attachments: AttachmentMapper,
): OpenBotActiveChannel | null {
  const channel = workspace?.state.channel;
  if (!channel) return null;
  const messages: OpenBotChatMessage[] = channel.messages.map((entry) => {
    const { author } = entry;
    const mine = author.kind === "member" && author.id === (workspace.state.memberId ?? "");
    const agent =
      author.kind === "agent"
        ? workspace.state.agents.find((candidate) => candidate.id === author.id)
        : undefined;
    return {
      ...mapMessage(entry.message, attachments),
      id: entry.id,
      author: mine ? "user" : "assistant",
      ...(mine ? {} : { authorName: agent?.name ?? author.name }),
      ...(agent ? { authorAgentId: agent.id } : {}),
    };
  });
  return {
    channelId: channel.channelId,
    status: channel.status,
    messages,
    sending: channel.sending,
    error: channel.error,
  };
}

function mapPendingPrompts(workspace: Workspace | null): OpenBotPendingPrompt[] {
  return (workspace?.state.prompts ?? []).map((prompt) => ({
    requestId: prompt.requestId,
    agentId: prompt.agentId,
    threadId: prompt.threadId,
    questions: (prompt.questions ?? []).map((q) => ({
      id: q.id,
      ...(q.header ? { header: q.header } : {}),
      question: q.question,
      ...(q.options
        ? {
            options: q.options.map((opt) => ({
              label: opt.label,
              ...(opt.description ? { description: opt.description } : {}),
            })),
          }
        : {}),
      ...(q.multiSelect ? { multiSelect: q.multiSelect } : {}),
    })),
  }));
}

export class BridgeController implements OpenBotBridge {
  private listeners = new Set<() => void>();
  private snapshot: OpenBotSnapshot;
  private started = false;
  private disposed = false;
  private proxyOffline = false;
  private session: ExtensionSession | null = null;
  private login: CentralAuthState = { status: "loading" };
  private server: ServerViewState = {
    hosts: [],
    hostId: null,
    status: "listing",
    message: null,
    offline: false,
  };
  private workspace: Workspace | null = null;
  private models: OpenBotModelOption[] = [];
  private routineRunErrors: Record<string, string> = {};
  private lookedUpRoutineRuns = new Set<string>();
  private disposeWorkspaceSync: (() => void) | null = null;
  private screen: PushedScreen = { kind: "chat" };
  private pushed = false;
  private activeView: OpenBotActiveView = { kind: "sign-in" };
  /** What the user last asked for; opened once a server is ready, and again after a reconnect. */
  private wanted: OpenBotActiveView | null = null;
  private activeTurns = new Map<string, string>();
  private failedAgents = new Set<string>();
  /** What each running turn did besides writing, by turn. */
  private turnMarks = new Map<string, readonly TurnMark[]>();
  private granted: readonly string[] = [];
  private capabilities: OpenBotCapabilities | null = null;
  private changes = NO_CHANGES;
  private approvals: readonly OpenBotPendingApproval[] = [];
  private takeovers: readonly OpenBotPendingTakeover[] = [];
  private attachments = new Map<string, AttachmentSummary>();
  private proxyTimer: ReturnType<typeof setTimeout> | null = null;
  private connection: HostConnection | null = null;
  private attempt = 0;
  private emailStart: { email: string; key: string; at: number } | null = null;
  private readonly apiBaseUrl: string;
  private disposeHooks: Array<() => void> = [];
  private reconnects = createReconnectLoop({
    connectAgain: async (hostId, connected) => {
      const target = this.server.hosts.find((entry) => entry.hostId === hostId);
      if (!target || !this.connection) return;
      const current = this.attempt;
      const granted = await this.connection.connect(target);
      if (current !== this.attempt) return;
      connected();
      const opened = this.workspace;
      if (!opened) {
        await this.showWorkspace(this.connection, target, granted, current);
        return;
      }
      if (opened.syncAvailable()) return;
      await opened.load();
      await opened.reloadChannel();
    },
    fail: (hostId, error) => {
      const target = this.server.hosts.find((entry) => entry.hostId === hostId);
      this.server = {
        ...this.server,
        status: "failed",
        message:
          error instanceof Error ? error.message : `Could not reach ${target?.name ?? "server"}`,
      };
      this.publish();
    },
  });

  readonly features = createFeatures({
    connected: () => {
      if (!this.workspace) throw new Error("OpenBot is not connected.");
      return { workspace: this.workspace, granted: this.granted };
    },
    apiBaseUrl: () => this.apiBaseUrl,
    attachment: (file) => this.mapAttachment(file),
    hosted: () =>
      this.server.hosts.find((host) => host.hostId === this.server.hostId)?.hosted === true,
    mcpChanged: () => {
      this.changes = { ...this.changes, mcp: this.changes.mcp + 1 };
      this.publish();
    },
  });

  private readonly eventListeners = new Set<(event: RemoteTeamEvent) => void>();

  constructor(apiBaseUrl?: string) {
    this.apiBaseUrl = apiBaseUrl ?? DEFAULT_API;
    this.snapshot = this.buildSnapshot();
  }

  /** The connected server as OpenBot's settings pages use it, until closed. */
  settingsConnection() {
    const { connection, workspace, session } = this;
    const host = this.server.hosts.find((entry) => entry.hostId === this.server.hostId);
    if (!connection || !workspace || !session || !host)
      throw new Error("OpenBot is not connected.");
    const stops = new Set<() => void>();
    return {
      host,
      session,
      granted: [...this.granted],
      agents: () => workspace.state.agents.map((agent) => ({ ...agent })),
      request: (method: string, path: string, body?: unknown, upload?: unknown) =>
        // Data from the settings frame has that frame's types; this window's checks need its own.
        workspace.request(
          method,
          path,
          (value) => value,
          structuredClone(body) as never,
          structuredClone(upload) as never,
        ),
      download: (attachmentId: string) => connection.download(attachmentId),
      onHostEvent: (listener: (event: RemoteTeamEvent) => void) => {
        this.eventListeners.add(listener);
        const stop = () => void this.eventListeners.delete(listener);
        stops.add(stop);
        return stop;
      },
      close: () => {
        for (const stop of stops) stop();
      },
    };
  }

  /** Reads the server's name and picture again after they changed. */
  async refreshHosts(): Promise<void> {
    const hosts = await this.connection?.listHosts();
    if (!hosts?.length) return;
    this.server = { ...this.server, hosts };
    this.publish();
  }

  getSnapshot(): OpenBotSnapshot {
    return this.snapshot;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private publish(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) listener();
  }

  private buildSnapshot(): OpenBotSnapshot {
    const connectionStatus = this.deriveConnectionStatus();
    const ws = this.workspace;
    const pinIds = new Set((ws?.state.pins ?? []).map((pin) => pin.id));
    const folderOf = ws?.state.folderOf ?? {};
    const agents = mapAgents(ws?.state.agents ?? [], ws, pinIds, folderOf, (id) =>
      this.activeTurns.has(id) ? "working" : this.failedAgents.has(id) ? "failed" : "idle",
    );
    const channels = mapChannels(ws?.state.channels ?? [], pinIds, folderOf);
    const totalUnread =
      agents.reduce((sum, a) => sum + a.unreadCount, 0) +
      channels.reduce((sum, c) => sum + c.unreadCount, 0);
    const attachment = (file: AttachmentSummary) => this.mapAttachment(file);
    const activeHost = this.server.hosts.find((h) => h.hostId === this.server.hostId);
    return {
      status: connectionStatus,
      error: this.server.message,
      offline: this.server.offline,
      userEmail: this.session?.user.email ?? null,
      login: this.mapLoginState(),
      hosts: mapHosts(this.server.hosts),
      activeHostId: this.server.hostId,
      activeHostName: activeHost?.name ?? null,
      folders: mapFolders(ws),
      agents,
      channels,
      models: this.models,
      activeChat: mapActiveChat(ws, attachment, this.routineRunErrors, this.turnMarks),
      activeChannel: mapActiveChannel(ws, attachment),
      pendingPrompts: mapPendingPrompts(ws),
      pendingApprovals: this.approvals,
      pendingTakeovers: this.takeovers,
      capabilities: ws ? this.capabilities : null,
      changes: this.changes,
      totalUnread,
      activeView: this.activeView,
    };
  }

  private mapAttachment(file: AttachmentSummary): OpenBotAttachment {
    this.attachments.set(file.id, file);
    return {
      id: file.id,
      name: file.name,
      size: file.size,
      mimeType: file.mimeType,
      kind: file.kind,
      url: this.workspace?.media.url(file.id) ?? null,
      ...(file.width ? { width: file.width } : {}),
      ...(file.height ? { height: file.height } : {}),
    };
  }

  private mapLoginState(): OpenBotLoginState {
    const login = this.login;
    if (login.status === "loading" || login.status === "signed_out") {
      return { status: login.status };
    }
    if (login.status === "code_sent") {
      return {
        status: "code_sent",
        challengeId: login.challengeId,
        email: login.email,
        expiresAt: login.expiresAt,
        resendAvailableAt: login.resendAvailableAt,
        ...(login.issue
          ? {
              issue: {
                code: login.issue.code,
                message: login.issue.message,
                ...(login.issue.suggestion ? { suggestion: login.issue.suggestion } : {}),
                ...(login.issue.retryAfterSeconds
                  ? { retryAfterSeconds: login.issue.retryAfterSeconds }
                  : {}),
              },
            }
          : {}),
      };
    }
    if (login.status === "error") {
      return {
        status: "error",
        issue: {
          code: login.issue.code,
          message: login.issue.message,
          ...(login.issue.suggestion ? { suggestion: login.issue.suggestion } : {}),
          ...(login.issue.retryAfterSeconds
            ? { retryAfterSeconds: login.issue.retryAfterSeconds }
            : {}),
        },
      };
    }
    return { status: "signed_out" };
  }

  private deriveConnectionStatus(): OpenBotConnectionStatus {
    if (this.proxyOffline) return "proxy_offline";
    if (!this.session && this.login.status === "loading") return "loading";
    if (!this.session) return "signed_out";
    if (this.server.status === "empty") return "empty";
    if (this.server.status === "failed") return "failed";
    if (this.server.status === "listing" || this.server.status === "connecting")
      return "connecting";
    if (this.server.status === "ready") return "ready";
    return "listing";
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    (globalThis as { __T3_OPENBOT_API_URL__?: string }).__T3_OPENBOT_API_URL__ = this.apiBaseUrl;
    const proxyOk = await this.checkProxy();
    if (this.disposed) return;
    this.proxyOffline = !proxyOk;
    if (!proxyOk) {
      // Not started, so both Retry and the timer below can try again.
      this.started = false;
      this.activeView = { kind: "sign-in" };
      this.publish();
      if (this.proxyTimer) clearTimeout(this.proxyTimer);
      this.proxyTimer = setTimeout(() => void this.start(), PROXY_RETRY_MS);
      return;
    }
    this.wireLifecycle();
    await this.checkSession();
  }

  async retry(): Promise<void> {
    if (!this.started) return this.start();
    if (!this.session) return this.checkSession();
    await this.retryHost();
  }

  async selectHost(hostId: string): Promise<void> {
    await this.open(hostId);
  }

  openAgent(agentId: string, taskId: string | null = null): void {
    this.show({ kind: "agent", agentId, taskId });
  }

  openChannel(channelId: string): void {
    this.show({ kind: "channel", channelId });
  }

  openAgentSettings(agentId: string): void {
    this.show({ kind: "agent-settings", agentId });
  }

  openNewAgent(): void {
    this.show({ kind: "new-agent" });
  }

  openNewChannel(): void {
    this.show({ kind: "new-channel" });
  }

  openSettings(): void {
    this.show({ kind: "settings" });
  }

  newThread(agentId: string): void {
    if (!this.workspace) return;
    this.wanted = { kind: "agent", agentId, taskId: null };
    this.activeView = this.wanted;
    this.screen = { kind: "chat" };
    this.workspace.newThread(agentId);
    this.publish();
  }

  closeConversation(): void {
    this.wanted = null;
    const ws = this.workspace;
    if (!ws) return;
    if (ws.state.chat) ws.closeChat();
    if (ws.state.channel) ws.closeChannel();
    if (this.activeView.kind !== "sign-in" && this.activeView.kind !== "connecting") {
      this.activeView = { kind: "home" };
    }
  }

  /** Remembers the view, and opens it now when a server is ready. */
  private show(view: OpenBotActiveView): void {
    this.wanted = view;
    if (this.workspace && this.server.status === "ready") this.applyWanted(this.workspace);
    this.publish();
  }

  private applyWanted(ws: Workspace): void {
    const view = this.wanted ?? { kind: "home" };
    this.activeView = view;
    this.pushed = view.kind !== "home";
    if (view.kind === "agent") {
      this.screen = { kind: "chat" };
      if (ws.state.channel) ws.closeChannel();
      const chat = ws.state.chat;
      if (
        chat?.agentId !== view.agentId ||
        chat.taskId !== view.taskId ||
        chat.draftThread ||
        chat.status === "failed"
      ) {
        ws.openChat(view.agentId, view.taskId);
      }
      this.failedAgents.delete(view.agentId);
    } else if (view.kind === "channel") {
      this.screen = { kind: "channel" };
      if (ws.state.chat) ws.closeChat();
      const channel = ws.state.channel;
      if (channel?.channelId !== view.channelId || channel.status === "failed") {
        ws.openChannel(view.channelId);
      }
    } else if (view.kind === "agent-settings") {
      this.screen = view;
    } else if (
      view.kind === "new-agent" ||
      view.kind === "new-channel" ||
      view.kind === "settings"
    ) {
      this.screen = { kind: view.kind };
    }
  }

  openSignIn(): void {
    if (this.activeView.kind === "sign-in") return;
    this.activeView = { kind: "sign-in" };
    this.publish();
  }

  async sendMessage(text: string, attachmentIds: readonly string[]): Promise<boolean> {
    const ws = this.workspace;
    if (!ws?.state.chat || ws.state.chat.sending) return false;
    return this.sent(ws.send(text, this.pickAttachments(attachmentIds)));
  }

  async sendChannelMessage(text: string, attachmentIds: readonly string[]): Promise<boolean> {
    const ws = this.workspace;
    if (!ws?.state.channel || ws.state.channel.sending) return false;
    return this.sent(ws.sendToChannel(text, this.pickAttachments(attachmentIds)));
  }

  /** The workspace puts the reason in `chat.error`, so a failure only needs to be reported. */
  private async sent(sending: Promise<void>): Promise<boolean> {
    try {
      await sending;
      return true;
    } catch {
      return false;
    } finally {
      this.publish();
    }
  }

  private pickAttachments(ids: readonly string[]): AttachmentSummary[] {
    return ids.flatMap((id) => this.attachments.get(id) ?? []);
  }

  async uploadFile(file: File): Promise<string> {
    if (!this.workspace) throw new Error("OpenBot is not connected.");
    // The server refuses a file without a type, which browsers leave empty for ones they do not know.
    const typed = file.type
      ? file
      : new File([file], file.name, { type: "application/octet-stream" });
    const attachment = await this.workspace.uploadImage(typed);
    this.attachments.set(attachment.id, { ...attachment, previewUrl: null });
    return attachment.id;
  }

  discardFile(attachmentId: string): void {
    this.attachments.delete(attachmentId);
    this.workspace?.discardImage(attachmentId);
  }

  async loadAttachment(attachmentId: string): Promise<boolean> {
    const file = this.attachments.get(attachmentId);
    if (!file || !this.workspace) return false;
    return this.workspace.media.load(file, "generated");
  }

  attachmentUrl(attachmentId: string): string | null {
    return this.workspace?.media.url(attachmentId) ?? null;
  }

  async saveAttachment(attachmentId: string): Promise<void> {
    const file = this.attachments.get(attachmentId);
    if (!file || !this.workspace) throw new Error("OpenBot is not connected.");
    await this.workspace.media.save(file);
  }

  async stopTurn(): Promise<void> {
    const ws = this.workspace;
    const chat = ws?.state.chat;
    if (!ws || !chat?.activeTurnId) return;
    await runTeamEffect(
      chat.taskId === null
        ? interruptAgentTurn(ws.request, chat.agentId, chat.activeTurnId)
        : agentTaskControl(ws.request, "stop", { agentId: chat.agentId, taskId: chat.taskId }),
    );
    await ws.reloadChat();
  }

  async setAgentModel(
    agentId: string,
    provider: string,
    model: string,
    reasoningEffort?: string,
  ): Promise<void> {
    if (!this.workspace) return;
    const agent = this.workspace.state.agents.find((entry) => entry.id === agentId);
    const nextEffort = reasoningEffort ?? agent?.reasoningEffort;
    await this.workspace.settings.updateAgent({
      agentId,
      provider: provider as Parameters<Workspace["settings"]["updateAgent"]>[0]["provider"],
      model,
      ...(nextEffort
        ? {
            reasoningEffort: nextEffort as Parameters<
              Workspace["settings"]["updateAgent"]
            >[0]["reasoningEffort"],
          }
        : {}),
    });
    await this.workspace.load();
    this.publish();
  }

  async answerPrompt(
    requestId: string | number,
    answers: Record<string, string[]>,
  ): Promise<boolean> {
    if (!this.workspace) return false;
    const ok = await this.workspace.answerPrompt(requestId, answers);
    this.publish();
    return ok;
  }

  async answerApproval(requestId: string | number, accept: boolean): Promise<boolean> {
    const ws = this.workspace;
    if (!ws) return false;
    try {
      await runTeamEffect(
        respondToApproval(ws.request, { requestId, decision: accept ? "accept" : "decline" }),
      );
    } catch {
      return false;
    }
    this.approvals = this.approvals.filter((entry) => entry.requestId !== requestId);
    this.publish();
    return true;
  }

  async answerTakeover(requestId: string | number, done: boolean): Promise<boolean> {
    const ws = this.workspace;
    if (!ws) return false;
    try {
      await runTeamEffect(
        respondToBrowserTakeover(ws.request, { requestId, decision: done ? "complete" : "cancel" }),
      );
    } catch {
      return false;
    }
    this.takeovers = this.takeovers.filter((entry) => entry.requestId !== requestId);
    this.publish();
    return true;
  }

  clearChatError(): void {
    this.workspace?.clearChatError();
    this.publish();
  }

  clearChannelError(): void {
    this.workspace?.clearChannelError();
    this.publish();
  }

  async signOut(): Promise<void> {
    const current = this.session;
    this.session = null;
    this.login = { status: "signed_out" };
    await clearSession();
    if (current) await endSession(current.token);
    this.wanted = null;
    this.clearWorkspace();
    this.connection?.dispose();
    this.connection = null;
    this.server = { hosts: [], hostId: null, status: "listing", message: null, offline: false };
    this.activeView = { kind: "sign-in" };
    this.publish();
  }

  dispose(): void {
    this.disposed = true;
    if (this.proxyTimer) clearTimeout(this.proxyTimer);
    for (const hook of this.disposeHooks) hook();
    this.disposeHooks = [];
    this.disposeWorkspaceSync?.();
    this.disposeWorkspaceSync = null;
    this.reconnects.stop();
    this.workspace?.dispose();
    void this.connection?.dispose();
    this.listeners.clear();
  }

  // --- Auth (used by EmbedApp) ---

  getLogin(): CentralAuthState {
    return this.login;
  }

  async requestEmailCode(email: string): Promise<void> {
    const attempt =
      this.emailStart?.email === email && Date.now() - this.emailStart.at < EMAIL_START_KEY_LIFE_MS
        ? this.emailStart
        : { email, key: crypto.randomUUID(), at: Date.now() };
    this.emailStart = attempt;
    try {
      const challenge = await startEmailSignIn(email, attempt.key);
      this.emailStart = null;
      this.login = {
        status: "code_sent",
        challengeId: challenge.challengeId,
        email,
        expiresAt: challenge.expiresAt,
        resendAvailableAt: challenge.resendAt,
        ...(challenge.developmentCode ? { developmentCode: challenge.developmentCode } : {}),
      };
      this.publish();
    } catch (error) {
      this.showAuthIssue(error);
    }
  }

  async verifyEmailCode(challengeId: string, code: string, referralCode?: string): Promise<void> {
    try {
      const session = await verifyEmailSignInCode(challengeId, code, referralCode);
      await forgetHostList();
      await saveSession(session);
      this.session = session;
      this.login = { status: "signed_out" };
      await this.bootServerView();
      this.publish();
    } catch (error) {
      this.showAuthIssue(error);
    }
  }

  async resetSignIn(): Promise<void> {
    this.emailStart = null;
    this.login = { status: "signed_out" };
    this.publish();
  }

  getSession(): ExtensionSession | null {
    return this.session;
  }

  getServerState(): ServerViewState {
    return this.server;
  }

  getWorkspace(): Workspace | null {
    return this.workspace;
  }

  getScreen(): PushedScreen {
    return this.screen;
  }

  isPushed(): boolean {
    return this.pushed;
  }

  /** Leaving a settings or create screen returns to the open conversation, if there is one. */
  back(): void {
    const chat = this.workspace?.state.chat;
    const channel = this.workspace?.state.channel;
    if (chat) this.show({ kind: "agent", agentId: chat.agentId, taskId: chat.taskId });
    else if (channel) this.show({ kind: "channel", channelId: channel.channelId });
    else {
      this.wanted = null;
      this.show({ kind: "home" });
    }
  }

  // --- internals ---

  private async checkProxy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.apiBaseUrl}/healthz`, {
        signal: AbortSignal.timeout(4000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  private showAuthIssue(error: unknown): void {
    const issue =
      error instanceof SignInIssue
        ? error.issue
        : {
            code: "sign_in_failed",
            message: error instanceof Error ? error.message : "Sign-in failed. Please try again.",
          };
    const current = this.login;
    this.login =
      current.status === "code_sent" ? { ...current, issue } : { status: "error", issue };
    this.publish();
  }

  private async checkSession(): Promise<void> {
    this.login = { status: "loading" };
    this.publish();
    const saved = await readSession();
    if (!saved) {
      this.login = { status: "signed_out" };
      this.activeView = { kind: "sign-in" };
      this.publish();
      return;
    }
    try {
      const user = await readAccount(saved.token);
      if (!user) {
        await clearSession();
        this.login = { status: "signed_out" };
        this.activeView = { kind: "sign-in" };
        this.publish();
        return;
      }
      this.session = { token: saved.token, user };
      await saveSession(this.session);
      await this.bootServerView();
    } catch (error) {
      this.login = {
        status: "error",
        issue:
          error instanceof SignInIssue
            ? error.issue
            : { code: "auth_api_unavailable", message: "OpenBot sign-in is unreachable." },
      };
      this.activeView = { kind: "sign-in" };
      this.publish();
      // The saved sign-in is still there: try it again unless the person starts a new one.
      if (this.proxyTimer) clearTimeout(this.proxyTimer);
      this.proxyTimer = setTimeout(() => {
        if (!this.disposed && !this.session && this.login.status === "error")
          void this.checkSession();
      }, PROXY_RETRY_MS);
    }
  }

  private async bootServerView(): Promise<void> {
    if (!this.session) return;
    this.activeView = { kind: "connecting" };
    this.publish();
    await this.startConnection();
  }

  private wireLifecycle(): void {
    if (this.disposeHooks.length > 0) return;
    const networkBack = () => {
      // A start without network leaves the saved session unchecked.
      if (!this.session && this.login.status === "error") void this.checkSession();
      else this.reconnects.networkRestored(this.server.hostId);
    };
    const leave = () => void this.connection?.abandon();
    window.addEventListener("online", networkBack);
    window.addEventListener("pagehide", leave);
    this.disposeHooks.push(() => {
      window.removeEventListener("online", networkBack);
      window.removeEventListener("pagehide", leave);
    });
  }

  private clearWorkspace(): void {
    this.disposeWorkspaceSync?.();
    this.disposeWorkspaceSync = null;
    this.workspace?.dispose();
    this.workspace = null;
    this.pushed = false;
  }

  private async startConnection(): Promise<void> {
    if (!this.session) return;
    try {
      this.connection = await createHostConnection(this.session, {
        event: (event) => {
          this.trackTurns(event);
          this.trackRequests(event);
          this.trackSteps(event);
          this.trackChanges(event);
          this.workspace?.handleEvent(event);
          for (const listener of [...this.eventListeners]) listener(event);
          this.publish();
        },
        sync: (message) => this.workspace?.receiveSync(message),
        state: (update) => {
          if (update.hostId !== this.server.hostId) return;
          this.workspace?.connection(update);
          this.server = { ...this.server, offline: update.state === "offline" };
          if (update.state === "offline" && !update.code && this.server.status === "ready")
            void this.reconnects.reconnect(update.hostId);
          if (update.state === "online") {
            this.reconnects.reset();
            void this.workspace?.reloadChat();
          }
          this.publish();
        },
        sessionEnded: () => void this.signOut(),
      });
      await this.listServers(this.connection);
    } catch (error) {
      this.server = {
        ...this.server,
        status: "failed",
        message: error instanceof Error ? error.message : "Connection failed",
      };
      this.activeView = { kind: "connecting" };
      this.publish();
    }
  }

  /** Agents carry no status of their own; working and failed come from turn events. */
  private trackTurns(event: RemoteTeamEvent): void {
    if (event.type === "runtime-snapshot") {
      this.activeTurns = new Map(
        event.snapshot.activeTurns.map((turn) => [turn.agentId, turn.turnId]),
      );
      this.failedAgents = new Set(event.snapshot.failedTurns.map((turn) => turn.agentId));
    } else if (event.type === "turn-started") {
      this.activeTurns.set(event.agentId, event.turnId);
      this.failedAgents.delete(event.agentId);
    } else if (event.type === "turn-completed") {
      if (this.activeTurns.get(event.agentId) === event.turnId) {
        this.activeTurns.delete(event.agentId);
      }
      if (event.status === "failed") this.failedAgents.add(event.agentId);
    }
  }

  private trackSteps(event: RemoteTeamEvent): void {
    if (event.type === "turn-completed") this.turnMarks.delete(event.turnId);
    if (event.type === "thread-turn-completed") this.turnMarks.delete(event.turn.turnId);
    if (event.type !== "turn-progress") return;
    const { turnId, detail, activity = null, error = null } = event;
    const { sourceText } = currentText();
    const messages = this.workspace?.state.chat?.messages ?? [];
    this.turnMarks.set(
      turnId,
      addTurnMark(
        this.turnMarks.get(turnId) ?? [],
        { detail: sourceText(detail), activity, error: error && sourceText(error) },
        messages.filter((message) => message.turnId === turnId),
      ),
    );
  }

  private trackRequests(event: RemoteTeamEvent): void {
    const same = (requestId: string | number) => (entry: { requestId: string | number }) =>
      String(entry.requestId) === String(requestId);
    const takeover = (request: BrowserTakeoverRequest): OpenBotPendingTakeover => ({
      requestId: request.requestId,
      agentId: request.agentId,
      threadId: request.threadId,
      tabId: request.tabId,
    });
    if (event.type === "runtime-snapshot") {
      const known = this.approvals;
      this.approvals = event.snapshot.pendingApprovals.map(
        // The snapshot shortens long commands; keep the full text that is already here.
        (entry) => known.find(same(entry.requestId)) ?? mapApproval(entry),
      );
      this.takeovers = event.snapshot.pendingBrowserTakeovers.map(takeover);
      for (const entry of event.snapshot.pendingApprovals) {
        if (entry.truncated && !known.some(same(entry.requestId))) this.readFullApproval(entry);
      }
    } else if (event.type === "approval") {
      const { approval } = event;
      this.approvals = [
        ...this.approvals.filter((entry) => !same(approval.requestId)(entry)),
        mapApproval(approval),
      ];
    } else if (event.type === "agent-input-resolved" && event.kind === "approval") {
      this.approvals = this.approvals.filter((entry) => !same(event.requestId)(entry));
    } else if (event.type === "browser-takeover-requested") {
      const { request } = event;
      this.takeovers = [
        ...this.takeovers.filter((entry) => !same(request.requestId)(entry)),
        takeover(request),
      ];
    } else if (event.type === "browser-takeover-resolved") {
      this.takeovers = this.takeovers.filter((entry) => !same(event.requestId)(entry));
    }
  }

  /** Nobody should approve a command they can only see the start of. */
  private readFullApproval(entry: AgentApproval): void {
    const ws = this.workspace;
    const { agentId, requestId } = entry;
    // Hidden until the whole text is here.
    this.approvals = this.approvals.filter((known) => known.requestId !== requestId);
    if (!ws) return;
    void runTeamEffect(readPendingApproval(ws.request, { agentId, requestId }))
      .then((approval) => {
        if (this.workspace !== ws) return;
        this.approvals = [
          ...this.approvals.filter((known) => known.requestId !== requestId),
          mapApproval(approval),
        ];
        this.publish();
      })
      .catch(() => undefined);
  }

  private trackChanges(event: RemoteTeamEvent): void {
    const topics = CHANGED_BY[event.type];
    if (!topics) return;
    const next = { ...this.changes };
    for (const topic of topics) next[topic] += 1;
    this.changes = next;
  }

  private async listServers(current: HostConnection): Promise<void> {
    await forgetHostList();
    const hosts = await current.listHosts();
    this.server = { ...this.server, hosts, status: hosts.length ? "connecting" : "empty" };
    this.publish();
    if (!hosts.length) return;
    const saved = await readServerId();
    const shown = hosts.filter((entry) => entry.hidden !== true);
    const initial = shown.find((entry) => entry.hostId === saved) ?? shown[0] ?? hosts[0];
    if (initial) await this.openFirstServer(initial, shown);
  }

  private async openFirstServer(initial: RemoteTeamHost, shown: RemoteTeamHost[]): Promise<void> {
    if ((await this.open(initial.hostId)) !== "off") return;
    const others = shown.filter((entry) => entry.hostId !== initial.hostId);
    for (const entry of others) {
      const result = await this.open(entry.hostId, "fallback");
      if (result === "open" || result === "stale") return;
    }
    this.server = {
      ...this.server,
      hostId: initial.hostId,
      status: "failed",
      offline: true,
      message: this.server.message,
    };
    await this.connection?.disconnect();
    this.reconnects.waitForServer(initial.hostId);
    this.publish();
  }

  private async open(
    hostId: string,
    choice: "chosen" | "fallback" = "chosen",
  ): Promise<"open" | "off" | "failed" | "stale"> {
    const current = ++this.attempt;
    this.reconnects.stop();
    const target = this.server.hosts.find((entry) => entry.hostId === hostId);
    if (!target || !this.connection) return "failed";
    this.clearWorkspace();
    this.activeTurns.clear();
    this.failedAgents.clear();
    this.turnMarks.clear();
    this.attachments.clear();
    this.approvals = [];
    this.takeovers = [];
    this.server = {
      ...this.server,
      hostId,
      status: "connecting",
      message: null,
      offline: false,
    };
    this.activeView = { kind: "connecting" };
    this.publish();
    if (choice === "chosen") await saveServerId(hostId);
    try {
      const granted = await this.connection.connect(target);
      if (current !== this.attempt) return "stale";
      return await this.showWorkspace(this.connection, target, granted, current);
    } catch (error) {
      if (current !== this.attempt) return "stale";
      this.server = {
        ...this.server,
        status: "failed",
        message: error instanceof Error ? error.message : "Offline",
      };
      const off = hostProblem(error) === "server_off";
      if (off && choice === "chosen") this.reconnects.waitForServer(hostId);
      this.publish();
      return off ? "off" : "failed";
    }
  }

  private async showWorkspace(
    current: HostConnection,
    target: RemoteTeamHost,
    granted: readonly string[],
    started: number,
  ): Promise<"open" | "stale"> {
    const next = createWorkspace(current.request, granted, current.download, current.transcribe, {
      role: target.role,
      send: current.sendSync,
    });
    this.workspace = next;
    this.granted = granted;
    this.capabilities = {
      ...readCapabilities(granted, canAdministerServer(target.role)),
      channels: next.channelsAvailable(),
    };
    this.models = [];
    this.routineRunErrors = {};
    this.lookedUpRoutineRuns.clear();
    this.disposeWorkspaceSync?.();
    let publishQueued = false;
    const schedulePublish = () => {
      if (publishQueued) return;
      publishQueued = true;
      queueMicrotask(() => {
        publishQueued = false;
        if (this.workspace === next) this.publish();
      });
    };
    this.disposeWorkspaceSync = createRoot((dispose) => {
      createEffect(
        () => {
          const state = next.state;
          const chat = state.chat;
          const lastMsg = chat?.messages.at(-1);
          const channel = state.channel;
          const lastChMsg = channel?.messages.at(-1);
          return [
            state.status,
            state.agents
              .map(
                (a) =>
                  `${a.id}:${a.name}:${a.title}:${a.provider}:${a.model}:${a.reasoningEffort}:${a.updatedAt ?? ""}:${a.preview ?? ""}:${a.avatarUrl ?? ""}`,
              )
              .join(","),
            state.folders.map((f) => `${f.id}:${f.name}:${f.depth}`).join(","),
            Object.entries(state.folderOf)
              .map(([k, v]) => `${k}=${v}`)
              .join(","),
            state.pins.map((p) => `${p.kind}:${p.id}`).join(","),
            Object.values(state.pictures)
              .map((picture) => picture.url)
              .join(","),
            JSON.stringify(state.colors),
            Object.entries(state.unread)
              .map(([k, v]) => `${k}=${v}`)
              .join(","),
            state.prompts.map((prompt) => prompt.requestId).join(","),
            state.channels
              .map(
                (c) =>
                  `${c.id}:${c.name}:${c.unreadCount}:${c.activeTasks}:${c.lastMessage?.at ?? ""}`,
              )
              .join(","),
            chat
              ? (state.threads[chat.agentId] ?? [])
                  .map((task) => `${task.id}:${task.title}:${task.state}`)
                  .join(",")
              : "",
            [...(chat?.messages ?? []), ...(channel?.messages.map((m) => m.message) ?? [])]
              .flatMap((m) => m.attachments ?? [])
              .map((file) => next.media.url(file.id) ?? "")
              .join(","),
            chat
              ? `${chat.draftThread}:${chat.agentId}:${chat.taskId ?? ""}:${chat.status}:${chat.revision}:${chat.sending}:${chat.activeTurnId ?? ""}:${chat.error ?? ""}:${chat.messages.length}:${chat.messages.reduce((sum, m) => sum + (m.status === "streaming" ? m.text.length : 0), 0)}:${lastMsg?.text.length ?? 0}:${lastMsg?.status ?? ""}`
              : "",
            channel
              ? `${channel.channelId}:${channel.status}:${channel.sending}:${channel.error ?? ""}:${channel.messages.length}:${lastChMsg?.id ?? ""}`
              : "",
          ].join("||");
        },
        () => {
          this.loadRoutineRunErrors(current, next, started);
          schedulePublish();
        },
      );
      return dispose;
    });
    this.server = { ...this.server, status: "ready", message: null };
    await next.load();
    if (started !== this.attempt) return "stale";
    void next.settings
      .catalog()
      .then(({ models }) => {
        if (started !== this.attempt) return;
        this.models = models.map((m) => ({
          id: m.id,
          name: m.name,
          provider: String(m.provider),
          defaultReasoningEffort: String(m.defaultReasoningEffort),
          supportedReasoningEfforts: (m.supportedReasoningEfforts ?? []).map(String),
        }));
        this.publish();
      })
      .catch(() => undefined);
    this.applyWanted(next);
    this.publish();
    return "open";
  }

  private loadRoutineRunErrors(
    connection: HostConnection,
    workspace: Workspace,
    started: number,
  ): void {
    const chat = workspace.state.chat;
    if (!chat) return;
    const routinesToFetch = new Map<string, string[]>();
    for (const message of chat.messages) {
      if (
        message.author !== "system" ||
        !message.itemType?.startsWith("routine-run-event:failed:")
      ) {
        continue;
      }
      const [, routineId, runId] = message.itemType.slice("routine-run-event:".length).split(":");
      if (!routineId || !runId) continue;
      if (this.lookedUpRoutineRuns.has(runId)) continue;
      this.lookedUpRoutineRuns.add(runId);
      const list = routinesToFetch.get(routineId) ?? [];
      list.push(runId);
      routinesToFetch.set(routineId, list);
    }
    const agentId = chat.agentId;
    for (const [routineId, runIds] of routinesToFetch) {
      const path = `/v1/agents/${encodeURIComponent(agentId)}/routines/${encodeURIComponent(routineId)}/runs?limit=50`;
      void connection
        .request("GET", path, (value) => value)
        .then((payload) => {
          if (started !== this.attempt || this.workspace !== workspace || !Array.isArray(payload)) {
            return;
          }
          let changed = false;
          for (const entry of payload) {
            if (
              entry &&
              typeof entry === "object" &&
              "id" in entry &&
              "status" in entry &&
              "error" in entry &&
              typeof entry.id === "string" &&
              entry.status === "failed" &&
              typeof entry.error === "string" &&
              entry.error.trim().length > 0 &&
              this.routineRunErrors[entry.id] !== entry.error
            ) {
              this.routineRunErrors = { ...this.routineRunErrors, [entry.id]: entry.error };
              changed = true;
            }
          }
          if (changed) this.publish();
        })
        .catch(() => {
          if (started === this.attempt) {
            for (const runId of runIds) this.lookedUpRoutineRuns.delete(runId);
          }
        });
    }
  }

  async retryHost(): Promise<void> {
    const hostId = this.server.hostId;
    if (hostId) await this.open(hostId);
    else if (this.connection) await this.listServers(this.connection);
    else await this.bootServerView();
  }

  listServersAgain(): Promise<void> {
    return this.connection ? this.listServers(this.connection) : this.bootServerView();
  }

  touch(): void {
    this.publish();
  }
}

export function createOpenBotBridge(options?: { readonly apiBaseUrl?: string }): OpenBotBridge {
  return new BridgeController(options?.apiBaseUrl);
}
