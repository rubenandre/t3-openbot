export type OpenBotConnectionStatus =
  | "loading"
  | "signed_out"
  | "proxy_offline"
  | "listing"
  | "connecting"
  | "ready"
  | "empty"
  | "failed";

export interface OpenBotHostSummary {
  readonly hostId: string;
  readonly name: string;
  readonly hosted?: boolean;
  readonly role: "owner" | "admin" | "member";
}

export interface OpenBotFolderSummary {
  readonly id: string;
  readonly name: string;
  readonly depth: number;
}

export interface OpenBotModelOption {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly defaultReasoningEffort: string;
  readonly supportedReasoningEfforts: readonly string[];
}

export interface OpenBotAgentSummary {
  readonly id: string;
  readonly name: string;
  readonly title?: string | null;
  readonly provider: string;
  readonly model: string;
  readonly reasoningEffort: string;
  readonly status: "idle" | "working" | "failed";
  readonly preview: string;
  readonly updatedAt: string | null;
  readonly unreadCount: number;
  readonly pinned: boolean;
  readonly folderId: string | null;
  readonly avatarUrl: string | null;
  readonly avatarSeed: string | null;
  readonly color: string | null;
  readonly colorHex: string;
  readonly pendingPromptCount: number;
}

export interface OpenBotChannelSummary {
  readonly id: string;
  readonly name: string;
  readonly preview: string;
  readonly updatedAt: string | null;
  readonly unreadCount: number;
  readonly activeTasks: number;
  readonly pinned: boolean;
  readonly folderId: string | null;
}

export interface OpenBotRoutineMeta {
  readonly routineId: string;
  readonly runId: string;
  readonly name: string;
  readonly scheduledFor: string;
}

export interface OpenBotTraceStep {
  readonly id: string;
  readonly kind: "reasoning" | "tool" | "message";
  readonly text?: string;
  readonly command?: string;
  readonly error?: string;
  readonly failed?: boolean;
}

export interface OpenBotMessageTraceSummary {
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly steps: readonly OpenBotTraceStep[];
}

export interface OpenBotAttachment {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  readonly mimeType: string;
  readonly kind: "image" | "file";
  /** Object URL once `loadAttachment` has fetched the bytes. */
  readonly url: string | null;
  readonly width?: number;
  readonly height?: number;
}

export interface OpenBotThreadSummary {
  readonly id: string;
  readonly title: string;
  readonly working: boolean;
}

export interface OpenBotChatMessage {
  readonly id: string;
  readonly author: "user" | "assistant" | "agent" | "system";
  readonly authorName?: string;
  readonly source?: "user" | "assistant" | "agent" | "system" | "routine";
  readonly itemType?: string;
  readonly routine?: OpenBotRoutineMeta;
  readonly trace?: OpenBotMessageTraceSummary;
  readonly attachments?: readonly OpenBotAttachment[];
  readonly authorAgentId?: string;
  readonly text: string;
  readonly createdAt: string;
  readonly status: "streaming" | "completed" | "failed" | "interrupted";
}

/** A thought or a tool of the turn in progress; the finished answer has them in its `trace`. */
export interface OpenBotLiveStep {
  readonly id: string;
  readonly kind: "reasoning" | "tool";
  readonly text: string;
  /** Text is still being added. */
  readonly running: boolean;
  /** What a tool does, such as "running" or "searching". */
  readonly activity?: string;
  readonly error?: string;
  /** The message this step came before, or null at the end of the chat. */
  readonly beforeMessageId: string | null;
}

export interface OpenBotMcpSignIn {
  readonly name: string;
  readonly address: string;
  readonly signedIn: boolean;
}

export interface OpenBotActiveChat {
  readonly agentId: string;
  readonly taskId: string | null;
  readonly draftThread: boolean;
  /** Null when the server has no thread support. */
  readonly threads: readonly OpenBotThreadSummary[] | null;
  readonly takesFiles: boolean;
  readonly threadId: string | null;
  readonly status: "loading" | "ready" | "failed";
  readonly messages: readonly OpenBotChatMessage[];
  readonly routineRunErrors: Readonly<Record<string, string>>;
  readonly activeTurnId: string | null;
  readonly liveSteps: readonly OpenBotLiveStep[];
  /** The last answer when it failed, so it can be tried again. */
  readonly failedTurnId: string | null;
  readonly sending: boolean;
  readonly error: string | null;
}

export interface OpenBotActiveChannel {
  readonly channelId: string;
  readonly status: "loading" | "ready" | "failed";
  readonly messages: readonly OpenBotChatMessage[];
  readonly sending: boolean;
  readonly error: string | null;
}

export interface OpenBotPromptOption {
  readonly label: string;
  readonly description?: string;
}

export interface OpenBotPromptQuestion {
  readonly id: string;
  readonly header?: string;
  readonly question: string;
  readonly options?: readonly OpenBotPromptOption[];
  readonly multiSelect?: boolean;
}

export interface OpenBotPendingPrompt {
  readonly requestId: string | number;
  readonly agentId: string;
  readonly threadId: string;
  readonly questions: readonly OpenBotPromptQuestion[];
}

export type OpenBotActiveView =
  | { readonly kind: "sign-in" }
  | { readonly kind: "connecting" }
  | { readonly kind: "home" }
  | { readonly kind: "agent"; readonly agentId: string; readonly taskId: string | null }
  | { readonly kind: "channel"; readonly channelId: string }
  | { readonly kind: "agent-settings"; readonly agentId: string }
  | { readonly kind: "new-agent" }
  | { readonly kind: "new-channel" }
  | { readonly kind: "settings" };

export interface OpenBotLoginIssue {
  readonly code: string;
  readonly message: string;
  readonly suggestion?: string;
  readonly retryAfterSeconds?: number;
}

export type OpenBotLoginState =
  | { readonly status: "loading" | "signed_out" }
  | { readonly status: "error"; readonly issue: OpenBotLoginIssue }
  | {
      readonly status: "code_sent";
      readonly challengeId: string;
      readonly email: string;
      readonly expiresAt: number;
      readonly resendAvailableAt: number;
      readonly issue?: OpenBotLoginIssue;
    };

/** What the connected server supports; a screen or action without its flag is not shown. */
export interface OpenBotCapabilities {
  readonly routinesOnce: boolean;
  readonly skills: boolean;
  readonly files: boolean;
  readonly channelFiles: boolean;
  readonly pins: boolean;
  readonly search: boolean;
  readonly workflows: boolean;
  readonly workflowPause: boolean;
  readonly calendar: boolean;
  readonly dictation: boolean;
  readonly retry: boolean;
  readonly threads: boolean;
  readonly threadBranches: boolean;
  readonly channels: boolean;
  readonly dashboard: boolean;
  readonly dashboardPages: boolean;
  readonly email: boolean;
  readonly emailDrafts: boolean;
  readonly emailFiles: boolean;
  readonly emailSuggest: boolean;
  readonly emailBcc: boolean;
  /** Adding from the marketplace is for people who manage the server. */
  readonly installAgents: boolean;
  readonly installSkills: boolean;
  /** Signing the server in to an MCP server, from here. */
  readonly mcpSignIn: boolean;
}

/** Counts up whenever the server reports a change, so an open screen knows to read again. */
export type OpenBotChangeTopic =
  | "routines"
  | "memories"
  | "skills"
  | "files"
  | "browser"
  | "queue"
  | "pins"
  | "workflows"
  | "dashboard"
  | "email"
  | "mcp";

export interface OpenBotOwner {
  readonly kind: "agent" | "channel";
  readonly id: string;
}

export type OpenBotSchedule =
  | { readonly kind: "hourly"; readonly minute: number }
  | { readonly kind: "daily"; readonly time: string }
  | { readonly kind: "weekdays"; readonly time: string }
  | { readonly kind: "weekly"; readonly weekday: number; readonly time: string }
  | { readonly kind: "monthly"; readonly day: number; readonly time: string }
  | { readonly kind: "once"; readonly date: string; readonly time: string }
  | { readonly kind: "custom"; readonly expression: string }
  | {
      readonly kind: "interval";
      readonly amount: number;
      readonly unit: string;
      readonly anchorAt: string;
    }
  | { readonly kind: "advanced" };

export interface OpenBotRoutine {
  readonly id: string;
  readonly name: string;
  readonly instruction: string;
  readonly active: boolean;
  readonly schedule: OpenBotSchedule;
  readonly nextRunAt: string | null;
}

export interface OpenBotRoutineDraft {
  readonly name: string;
  readonly instruction: string;
  /** Left out when an edit keeps the schedule. */
  readonly schedule?: OpenBotSchedule;
}

export interface OpenBotRoutineRun {
  readonly id: string;
  readonly status: string;
  readonly scheduledFor: string;
  readonly error: string | null;
}

export interface OpenBotMemory {
  readonly id: string;
  readonly text: string;
  /** Written by the bot itself. */
  readonly automatic: boolean;
  readonly updatedAt: string;
}

export interface OpenBotSkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly problem: string | null;
}

export interface OpenBotStoredFile extends OpenBotAttachment {
  readonly createdAt: string;
  readonly fromUser: boolean;
  readonly deletable: boolean;
}

export interface OpenBotBrowserTab {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly loading: boolean;
}

export interface OpenBotQueuedMessage {
  readonly id: string;
  readonly text: string;
  readonly attachments: number;
  /** The bot or routine that sent it; null for a message from a person. */
  readonly from: string | null;
}

export interface OpenBotPin {
  readonly messageId: string;
  readonly taskId: string | null;
  readonly threadTitle: string | null;
  readonly fromUser: boolean;
  readonly text: string;
  readonly createdAt: string;
}

export interface OpenBotSearchHit {
  readonly agentId: string;
  readonly taskId: string | null;
  readonly messageId: string;
  readonly text: string;
  readonly createdAt: string;
  readonly fromUser: boolean;
}

export interface OpenBotWorkflow {
  readonly id: string;
  readonly title: string;
  readonly steps: number;
  readonly paused: boolean;
  readonly lastRun: { readonly status: string; readonly at: string } | null;
  /** The run in progress, which can be stopped. */
  readonly activeRunId: string | null;
  /** The step waiting for a person to approve it. */
  readonly approvalStepId: string | null;
}

export interface OpenBotUpcomingRun {
  readonly id: string;
  readonly name: string;
  readonly owner: OpenBotOwner;
  readonly at: string;
}

export type OpenBotDashboardCardBody =
  /** Drawn by the embed; see `mountOpenBotChart`. */
  | { readonly kind: "chart"; readonly source: string }
  | {
      readonly kind: "stat";
      readonly value: string;
      readonly caption?: string;
      readonly change?: {
        readonly text: string;
        readonly direction: "up" | "down" | "flat";
        readonly tone: "good" | "bad" | "neutral";
      };
      readonly trend?: readonly number[];
      readonly progress?: { readonly value: number; readonly max: number };
    }
  | {
      readonly kind: "numbers";
      readonly items: readonly { readonly value: string; readonly label: string }[];
    }
  | { readonly kind: "text"; readonly text: string };

export interface OpenBotDashboardSize {
  readonly cols: number;
  readonly rows: number;
}

export interface OpenBotDashboardCard extends OpenBotDashboardSize {
  readonly id: string;
  readonly agentId: string;
  readonly title: string;
  readonly body: OpenBotDashboardCardBody;
  readonly updatedAt: string;
  /** The last automatic refresh did not work. */
  readonly stale: boolean;
  /** The sizes this content fits in, smallest first. */
  readonly sizes: readonly OpenBotDashboardSize[];
}

export type OpenBotDashboardChange =
  | { readonly type: "move"; readonly cardId: string; readonly beforeCardId: string | null }
  | {
      readonly type: "resize";
      readonly cardId: string;
      readonly cols: number;
      readonly rows: number;
    }
  | { readonly type: "remove"; readonly cardId: string };

export interface OpenBotDashboardPage {
  readonly id: string;
  readonly agentId: string;
  readonly title: string;
  /** The page OpenBot opens first. */
  readonly main: boolean;
  readonly sources: readonly string[];
  readonly nextRefreshAt: string | null;
  readonly publicUrl: string | null;
  readonly updatedAt: string;
}

export interface OpenBotPageAction {
  readonly id: string;
  readonly label: string;
  readonly primary: boolean;
}

export type OpenBotPagePart =
  | { readonly kind: "markdown"; readonly id: string; readonly text: string }
  | {
      readonly kind: "stats";
      readonly id: string;
      readonly tiles: readonly {
        readonly value: string;
        readonly label: string;
        readonly note: string;
        readonly tone: "good" | "bad" | null;
      }[];
    }
  | {
      readonly kind: "chart";
      readonly id: string;
      readonly title: string;
      readonly source: string;
    }
  | {
      /** Something the bot asks about, with a button for each answer. */
      readonly kind: "item";
      readonly id: string;
      readonly text: string;
      readonly actions: readonly OpenBotPageAction[];
      readonly context: string;
    };

export interface OpenBotDashboardPageContent {
  readonly page: OpenBotDashboardPage;
  /** Set when the bot wrote a web page instead of text. */
  readonly html: string | null;
  readonly parts: readonly OpenBotPagePart[];
}

export interface OpenBotMailAccount {
  readonly id: string;
  readonly address: string;
  readonly name: string;
  readonly addresses: readonly string[];
  /** Why the mail server could not be read. */
  readonly problem: string | null;
}

export interface OpenBotMailFolder {
  readonly accountId: string;
  readonly path: string;
  readonly name: string;
  readonly depth: number;
  readonly unread: number;
}

export interface OpenBotMailTag {
  readonly id: string;
  readonly name: string;
  readonly hue: number;
}

export interface OpenBotMailbox {
  /** Off until someone turns Email on in OpenBot. */
  readonly enabled: boolean;
  readonly accounts: readonly OpenBotMailAccount[];
  readonly defaultAccountId: string | null;
  /** The folders a person made. */
  readonly folders: readonly OpenBotMailFolder[];
  readonly tags: readonly OpenBotMailTag[];
  readonly unread: Readonly<Record<string, number>>;
}

export type OpenBotMailPlace =
  | {
      readonly kind: "inbox" | "unread" | "starred" | "drafts" | "sent" | "archive";
    }
  | { readonly kind: "folder"; readonly path: string }
  | { readonly kind: "tag"; readonly tagId: string };

export interface OpenBotMailRef {
  readonly folderPath: string;
  readonly uid: number;
}

export interface OpenBotMailPerson {
  readonly name: string;
  readonly address: string;
}

export interface OpenBotMailThread {
  readonly id: string;
  readonly accountId: string;
  readonly subject: string;
  readonly from: OpenBotMailPerson;
  readonly preview: string;
  readonly at: string;
  readonly unread: boolean;
  readonly starred: boolean;
  readonly attachments: boolean;
  readonly tagIds: readonly string[];
  readonly count: number;
  readonly refs: readonly OpenBotMailRef[];
}

export interface OpenBotMailPage {
  readonly threads: readonly OpenBotMailThread[];
  /** Hand back to read older mail; null at the end. */
  readonly next: Readonly<Record<string, number>> | null;
}

export interface OpenBotMailMessage {
  readonly ref: OpenBotMailRef;
  readonly from: OpenBotMailPerson;
  readonly to: readonly OpenBotMailPerson[];
  readonly cc: readonly OpenBotMailPerson[];
  readonly bcc: readonly OpenBotMailPerson[];
  readonly subject: string;
  readonly at: string;
  readonly text: string;
  readonly html: string | null;
  readonly truncated: boolean;
  readonly outgoing: boolean;
  readonly draft: boolean;
  readonly attachments: readonly {
    readonly name: string;
    readonly size: number;
    /** Null when the file cannot be downloaded. */
    readonly part: string | null;
  }[];
  readonly pictures: readonly { readonly contentId: string; readonly part: string }[];
}

export type OpenBotMailChange =
  | { readonly kind: "flags"; readonly seen?: boolean; readonly flagged?: boolean }
  | { readonly kind: "archive" }
  | { readonly kind: "trash" }
  | { readonly kind: "move"; readonly to: string }
  | { readonly kind: "tags"; readonly add: readonly string[]; readonly remove: readonly string[] };

export interface OpenBotMailDraft {
  readonly accountId: string;
  readonly from: string;
  readonly to: readonly string[];
  readonly cc: readonly string[];
  readonly bcc: readonly string[];
  readonly subject: string;
  readonly text: string;
  readonly replyTo: OpenBotMailRef | null;
}

export interface OpenBotMailReply {
  readonly label: string;
  readonly text: string;
}

export type OpenBotMarketKind = "agent" | "skill";

export interface OpenBotMarketItem {
  readonly kind: OpenBotMarketKind;
  readonly id: string;
  readonly name: string;
  readonly summary: string;
  readonly creator: string;
  readonly installs: number;
  readonly verified: boolean;
  readonly pictureUrl: string | null;
  /** Draws the plush of an agent without a picture. */
  readonly avatar: { readonly seed: string; readonly hue: number | null } | null;
}

export interface OpenBotMarketPage {
  readonly items: readonly OpenBotMarketItem[];
  readonly next: string | null;
}

export interface OpenBotMarketDetail {
  readonly item: OpenBotMarketItem;
  readonly versionId: string;
  /** What the agent or skill is told to do. */
  readonly instructions: string;
  readonly examplePrompt: string | null;
  readonly skills: readonly string[];
  readonly routines: readonly { readonly name: string; readonly active: boolean }[];
}

/** A bot's own thread, as another agent waiting for its answer sees it. */
export interface OpenBotTaskState {
  readonly threadId: string | null;
  readonly busy: boolean;
  /** Why a queued task has not started, for example "usage-limit". */
  readonly hold: string | null;
  readonly failed: boolean;
  readonly error: string | null;
  readonly progress: string | null;
  /** What the bot said since it was last asked something. */
  readonly answer: string;
  readonly files: readonly string[];
}

/** Everything beyond chatting. Each call rejects with a readable error. */
export interface OpenBotFeatures {
  /** Asks in a new thread, or in the one with `taskId`, without opening it. Returns its id. */
  sendBotTask(agentId: string, text: string, taskId: string | null): Promise<string>;
  readBotTask(agentId: string, taskId: string): Promise<OpenBotTaskState>;

  /** Null when the server is gone. */
  readMcpSignIn(serverId: string): Promise<OpenBotMcpSignIn | null>;
  /** Returns the page to approve on, or null when no page was needed. */
  startMcpSignIn(serverId: string): Promise<string | null>;
  /** `address` is where the browser ended up after the approval. */
  finishMcpSignIn(serverId: string, address: string): Promise<void>;

  listRoutines(owner: OpenBotOwner): Promise<OpenBotRoutine[]>;
  /** Creates a routine, or changes the one with `routineId`. */
  saveRoutine(
    owner: OpenBotOwner,
    routineId: string | null,
    draft: OpenBotRoutineDraft,
  ): Promise<void>;
  setRoutineActive(owner: OpenBotOwner, routineId: string, active: boolean): Promise<void>;
  deleteRoutine(owner: OpenBotOwner, routineId: string): Promise<void>;
  runRoutine(owner: OpenBotOwner, routineId: string): Promise<void>;
  listRoutineRuns(owner: OpenBotOwner, routineId: string): Promise<OpenBotRoutineRun[]>;

  listMemories(owner: OpenBotOwner): Promise<OpenBotMemory[]>;
  saveMemory(owner: OpenBotOwner, memoryId: string | null, text: string): Promise<void>;
  deleteMemory(owner: OpenBotOwner, memoryId: string): Promise<void>;

  listSkills(agentId: string): Promise<OpenBotSkill[]>;
  setSkillEnabled(agentId: string, skillId: string, enabled: boolean): Promise<void>;

  listFiles(owner: OpenBotOwner): Promise<OpenBotStoredFile[]>;
  deleteFile(fileId: string): Promise<void>;

  listBrowserTabs(agentId: string): Promise<OpenBotBrowserTab[]>;
  /** A picture of the page as a data URL. */
  previewBrowserTab(tabId: string): Promise<string>;
  controlBrowserTab(tabId: string, action: "back" | "forward" | "reload" | "close"): Promise<void>;

  listQueue(agentId: string): Promise<OpenBotQueuedMessage[]>;
  /** Hands a waiting message to the answer in progress. */
  sendQueuedNow(agentId: string, deliveryId: string, turnId: string): Promise<void>;
  cancelQueued(agentId: string, deliveryId: string): Promise<void>;

  listPins(agentId: string): Promise<OpenBotPin[]>;
  setPinned(
    agentId: string,
    taskId: string | null,
    messageId: string,
    pinned: boolean,
  ): Promise<void>;
  search(query: string, agentId: string | null): Promise<OpenBotSearchHit[]>;

  retryTurn(agentId: string, turnId: string): Promise<void>;
  renameThread(agentId: string, taskId: string, title: string): Promise<void>;
  closeThread(agentId: string, taskId: string): Promise<void>;
  deleteThread(agentId: string, taskId: string): Promise<void>;
  /** Starts a new thread that continues from one message; resolves to its id. */
  branchThread(agentId: string, taskId: string | null, messageId: string): Promise<string>;

  listWorkflows(): Promise<OpenBotWorkflow[]>;
  startWorkflow(workflowId: string): Promise<void>;
  stopWorkflowRun(runId: string): Promise<void>;
  decideWorkflowStep(stepId: string, approved: boolean): Promise<void>;
  setWorkflowPaused(workflowId: string, paused: boolean): Promise<void>;
  /** Routine runs planned for the next days, soonest first. */
  listUpcoming(): Promise<OpenBotUpcomingRun[]>;

  listDashboardCards(): Promise<OpenBotDashboardCard[]>;
  changeDashboard(change: OpenBotDashboardChange): Promise<void>;
  /** Asks the card's bot for current data. */
  refreshDashboardCard(card: OpenBotDashboardCard): Promise<void>;
  listDashboardPages(): Promise<OpenBotDashboardPage[]>;
  /** Null when the page is gone. */
  readDashboardPage(pageId: string): Promise<OpenBotDashboardPageContent | null>;
  removeDashboardPage(pageId: string): Promise<void>;
  setMainDashboardPage(pageId: string): Promise<void>;
  /** Tells the page's bot what to do with it; `choice` is a pressed button. */
  askAboutDashboardPage(
    page: OpenBotDashboardPage,
    ask:
      | { readonly request: string }
      | { readonly choice: OpenBotPageAction; readonly context: string },
  ): Promise<void>;

  readMailbox(): Promise<OpenBotMailbox>;
  listMail(
    accountId: string,
    place: OpenBotMailPlace,
    query: string,
    next: OpenBotMailPage["next"],
  ): Promise<OpenBotMailPage>;
  readMail(thread: OpenBotMailThread): Promise<OpenBotMailMessage[]>;
  changeMail(thread: OpenBotMailThread, change: OpenBotMailChange): Promise<void>;
  /** `replaces` is the saved draft this message came from. */
  sendMail(
    draft: OpenBotMailDraft,
    attachmentIds: readonly string[],
    replaces: OpenBotMailRef | null,
  ): Promise<void>;
  saveMailDraft(draft: OpenBotMailDraft, replaces: OpenBotMailRef | null): Promise<void>;
  deleteMailDraft(accountId: string, ref: OpenBotMailRef): Promise<void>;
  mailSignature(accountId: string): Promise<string>;
  suggestMailReplies(
    thread: OpenBotMailThread,
    from: string,
    instruction: string,
    draft: string,
  ): Promise<OpenBotMailReply[]>;
  saveMailFile(accountId: string, ref: OpenBotMailRef, part: string): Promise<void>;
  /** A picture inside a message, as a data URL. */
  mailPicture(accountId: string, ref: OpenBotMailRef, part: string): Promise<string>;

  listMarket(
    kind: OpenBotMarketKind,
    query: string,
    category: string | null,
    next: string | null,
  ): Promise<OpenBotMarketPage>;
  readMarket(kind: OpenBotMarketKind, id: string): Promise<OpenBotMarketDetail>;
  /** Bots already added from the marketplace, by listing. */
  marketAgents(): Readonly<Record<string, string>>;
  /** Resolves to the new bot. The same `receiptId` never adds it twice. */
  installMarketAgent(listingId: string, receiptId: string): Promise<string>;
  agentsWithSkill(skillId: string): Promise<string[]>;
  installMarketSkill(skillId: string, versionId: string, agentId: string): Promise<void>;

  /** Turns a microphone recording into text. */
  transcribe(recording: Blob): Promise<string>;
}

export interface OpenBotPendingApproval {
  readonly requestId: string | number;
  readonly agentId: string;
  readonly threadId: string;
  readonly kind: "command" | "file-change" | "permissions";
  readonly command: string | null;
  readonly cwd: string | null;
  readonly reason: string | null;
}

/** The bot's browser needs a person, for example to sign in. */
export interface OpenBotPendingTakeover {
  readonly requestId: string | number;
  readonly agentId: string;
  readonly threadId: string;
  readonly tabId: string;
}

export interface OpenBotSnapshot {
  readonly status: OpenBotConnectionStatus;
  readonly error: string | null;
  readonly offline: boolean;
  readonly userEmail: string | null;
  readonly login: OpenBotLoginState;
  readonly hosts: readonly OpenBotHostSummary[];
  readonly activeHostId: string | null;
  readonly activeHostName: string | null;
  readonly folders: readonly OpenBotFolderSummary[];
  readonly agents: readonly OpenBotAgentSummary[];
  readonly channels: readonly OpenBotChannelSummary[];
  readonly models: readonly OpenBotModelOption[];
  readonly activeChat: OpenBotActiveChat | null;
  readonly activeChannel: OpenBotActiveChannel | null;
  readonly pendingPrompts: readonly OpenBotPendingPrompt[];
  readonly pendingApprovals: readonly OpenBotPendingApproval[];
  readonly pendingTakeovers: readonly OpenBotPendingTakeover[];
  /** Null until a server is connected. */
  readonly capabilities: OpenBotCapabilities | null;
  readonly changes: Readonly<Record<OpenBotChangeTopic, number>>;
  readonly totalUnread: number;
  readonly activeView: OpenBotActiveView;
}

export interface OpenBotBridge {
  readonly features: OpenBotFeatures;
  getSnapshot(): OpenBotSnapshot;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  retry(): Promise<void>;
  requestEmailCode(email: string): Promise<void>;
  verifyEmailCode(challengeId: string, code: string, referralCode?: string): Promise<void>;
  resetSignIn(): Promise<void>;
  selectHost(hostId: string): Promise<void>;
  openAgent(agentId: string, taskId?: string | null): void;
  openChannel(channelId: string): void;
  openAgentSettings(agentId: string): void;
  openNewAgent(): void;
  openNewChannel(): void;
  openSettings(): void;
  openSignIn(): void;
  /** Stops following the open chat, so replies count as unread again. */
  closeConversation(): void;
  newThread(agentId: string): void;
  stopTurn(): Promise<void>;
  /** Both resolve to false when the message was not sent, so the draft can be kept. */
  sendMessage(text: string, attachmentIds: readonly string[]): Promise<boolean>;
  sendChannelMessage(text: string, attachmentIds: readonly string[]): Promise<boolean>;
  uploadFile(file: File): Promise<string>;
  discardFile(attachmentId: string): void;
  loadAttachment(attachmentId: string): Promise<boolean>;
  /** The loaded bytes as an object URL, for a file outside the open chat. */
  attachmentUrl(attachmentId: string): string | null;
  saveAttachment(attachmentId: string): Promise<void>;
  setAgentModel(
    agentId: string,
    provider: string,
    model: string,
    reasoningEffort?: string,
  ): Promise<void>;
  answerPrompt(requestId: string | number, answers: Record<string, string[]>): Promise<boolean>;
  /** Both resolve to false when the answer did not reach the server. */
  answerApproval(requestId: string | number, accept: boolean): Promise<boolean>;
  answerTakeover(requestId: string | number, done: boolean): Promise<boolean>;
  clearChatError(): void;
  clearChannelError(): void;
  signOut(): Promise<void>;
  dispose(): void;
}

export interface OpenBotAvatarMountOptions {
  readonly bridge: OpenBotBridge;
  readonly agentId: string;
  readonly size?: number;
}

export interface OpenBotPlushMountOptions {
  readonly seed: string;
  readonly hue: number | null;
  readonly size: number;
}

export interface OpenBotChartMountOptions {
  readonly source: string;
  readonly title: string;
  readonly height: number;
  readonly legend: boolean;
  readonly narrow: boolean;
  readonly colorScheme: "light" | "dark";
}

export interface OpenBotMountOptions {
  readonly bridge: OpenBotBridge;
  readonly colorScheme: "light" | "dark";
  readonly onOpenExternal?: (url: string) => void;
  readonly onClose?: () => void;
}

export interface OpenBotSettingsMountOptions {
  readonly bridge: OpenBotBridge;
  readonly colorScheme: "light" | "dark";
  readonly onOpenAgent: (agentId: string) => void;
  readonly onOpenLink: (url: string) => void;
  readonly onFailed: (message: string) => void;
}

export interface OpenBotMountedView {
  setColorScheme(scheme: "light" | "dark"): void;
  dispose(): void;
}
