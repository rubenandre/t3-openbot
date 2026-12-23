import { T, useGT } from "gt-react";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  PlayIcon,
  RotateCcwIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { ScrollToEndButton } from "../components/chat/TimelineOverlays";
import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { useClientSettings } from "../hooks/useSettings";
import { observeResize } from "../lib/observeResize";
import { workspaceAreaProps } from "../lib/workspaceFocus";
import { cn } from "../lib/utils";
import { formatShortTimestamp } from "../timestampFormat";
import { OpenBotAvatar } from "./OpenBotAvatar";
import { OpenBotComposer } from "./OpenBotComposer";
import { OpenBotMcpSignInCard } from "./OpenBotMcpSignInCard";
import { OpenBotAssistantMessage, OpenBotUserMessage } from "./OpenBotMessage";
import { showOpenBotError } from "./OpenBotPanel";
import { OpenBotQuestionCard } from "./OpenBotQuestionCard";
import { OpenBotApprovalCard, OpenBotQueueStrip, OpenBotTakeoverCard } from "./OpenBotRequests";
import { OpenBotLiveSteps, OpenBotThinking } from "./OpenBotSteps";
import {
  buildOpenBotTimeline,
  type OpenBotTimelineItem,
  type RoutineRunStatus,
} from "./openbotTimeline";
import { useOpenBotData } from "./useOpenBotData";
import type { OpenBotBridge, OpenBotChatMessage, OpenBotSnapshot } from "./openbot-api.types";

/** How far from the end still counts as reading the newest message. */
const AT_END_PX = 48;

interface OpenBotChatViewProps {
  readonly bridge: OpenBotBridge | null;
  readonly snapshot: OpenBotSnapshot;
  readonly mode: "agent" | "channel";
  /** The message a search result or a pin points to. */
  readonly messageId: string | null;
}

function useMarkerTime(): (value: string) => string {
  const format = useClientSettings((settings) => settings.timestampFormat);
  return (value) => formatShortTimestamp(value, format);
}

function routineStatusLabel(status: RoutineRunStatus, gt: ReturnType<typeof useGT>): string {
  switch (status) {
    case "queued":
      return gt`Invoked routine`;
    case "running":
      return gt`Running routine`;
    case "needs-attention":
      return gt`Routine needs attention`;
    case "succeeded":
      return gt`Completed routine`;
    case "failed":
      return gt`Routine failed`;
    case "interrupted":
      return gt`Routine interrupted`;
    case "cancelled":
      return gt`Routine cancelled`;
  }
}

function transitionStatusLabel(status: RoutineRunStatus, gt: ReturnType<typeof useGT>): string {
  switch (status) {
    case "queued":
      return gt`Invoked`;
    case "running":
      return gt`Started`;
    case "needs-attention":
      return gt`Needs attention`;
    case "succeeded":
      return gt`Completed`;
    case "failed":
      return gt`Failed`;
    case "interrupted":
      return gt`Interrupted`;
    case "cancelled":
      return gt`Cancelled`;
  }
}

function TimeDivider({
  item,
}: {
  readonly item: Extract<OpenBotTimelineItem, { kind: "time-divider" }>;
}) {
  const gt = useGT();
  const time = useMarkerTime()(item.timestamp);
  const day =
    item.dayKind === "today"
      ? gt`Today`
      : item.dayKind === "yesterday"
        ? gt`Yesterday`
        : new Date(item.timestamp).toLocaleDateString([], { month: "short", day: "numeric" });
  return (
    <div className="pt-1 pb-4 text-center text-xs text-muted-foreground tabular-nums">
      {day} {time}
    </div>
  );
}

function RoutineLifecycleRow({
  item,
}: {
  readonly item: Extract<OpenBotTimelineItem, { kind: "routine-lifecycle" }>;
}) {
  const gt = useGT();
  const time = useMarkerTime()(item.timestamp);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 pb-4 text-xs text-muted-foreground">
      <span>
        {item.action === "created"
          ? gt`Created routine`
          : item.action === "updated"
            ? gt`Updated routine`
            : gt`Deleted routine`}
      </span>
      <span className="font-medium text-foreground/85">{item.routineName || gt`Routine`}</span>
      <span className="tabular-nums">{time}</span>
    </div>
  );
}

export function OpenBotChatView(props: OpenBotChatViewProps) {
  const { snapshot, mode } = props;
  const chat = mode === "agent" ? snapshot.activeChat : null;
  const channel = mode === "channel" ? snapshot.activeChannel : null;
  if (!chat && !channel) return null;
  const conversationKey = chat
    ? `agent:${chat.agentId}:${chat.draftThread ? "new" : (chat.taskId ?? "main")}`
    : `channel:${channel?.channelId}`;
  // Keyed, so scroll position, draft and attachments belong to one conversation.
  return <Conversation key={conversationKey} {...props} conversationKey={conversationKey} />;
}

function Conversation({
  bridge,
  snapshot,
  mode,
  messageId,
  conversationKey,
}: OpenBotChatViewProps & { readonly conversationKey: string }) {
  const gt = useGT();
  const scrollRef = useRef<HTMLDivElement>(null);
  const atEndRef = useRef(true);
  const [atEnd, setAtEnd] = useState(true);

  const chat = mode === "agent" ? snapshot.activeChat : null;
  const channel = mode === "channel" ? snapshot.activeChannel : null;
  const agent = chat ? (snapshot.agents.find((entry) => entry.id === chat.agentId) ?? null) : null;
  const channelInfo = channel
    ? (snapshot.channels.find((entry) => entry.id === channel.channelId) ?? null)
    : null;

  const messages = chat?.messages ?? channel?.messages ?? [];
  const timeline = buildOpenBotTimeline(messages, chat?.routineRunErrors ?? {});
  const status = chat?.status ?? channel?.status ?? "loading";
  const sending = chat?.sending ?? channel?.sending ?? false;
  const error = chat?.error ?? channel?.error ?? null;
  const running = Boolean(chat?.activeTurnId);
  const last = messages.at(-1);
  const liveSteps = chat?.liveSteps ?? [];
  const stepsBefore = (messageId: string | null) =>
    liveSteps.filter((step) => step.beforeMessageId === messageId);
  const latestSteps = stepsBefore(null);
  const working =
    (running || (channelInfo?.activeTasks ?? 0) > 0 || (sending && mode === "agent")) &&
    (latestSteps.length > 0 || !(last && last.author !== "user" && last.status === "streaming"));
  const inThisChat = (request: { readonly agentId: string; readonly threadId: string }) =>
    chat !== null &&
    request.agentId === chat.agentId &&
    (chat.threadId === null || request.threadId === chat.threadId);
  const prompts = snapshot.pendingPrompts.filter(inThisChat);
  const approvals = snapshot.pendingApprovals.filter(inThisChat);
  const takeovers = snapshot.pendingTakeovers.filter(inThisChat);
  const waiting = prompts.length + approvals.length + takeovers.length > 0;

  const { capabilities, changes } = snapshot;
  const pins = useOpenBotData(
    chat && bridge && capabilities?.pins ? chat.agentId : null,
    changes.pins,
    () => bridge?.features.listPins(chat?.agentId ?? "") ?? Promise.resolve([]),
  );
  const pinned = new Set(pins.data?.map((pin) => pin.messageId));
  const togglePin = async (message: OpenBotChatMessage) => {
    if (!bridge || !chat) return;
    try {
      const next = !pinned.has(message.id);
      await bridge.features.setPinned(chat.agentId, chat.taskId, message.id, next);
      pins.reload();
    } catch (cause) {
      showOpenBotError(gt`Could not change the pin`, cause);
    }
  };
  const navigate = useNavigate();
  const branch = async (message: OpenBotChatMessage) => {
    if (!bridge || !chat) return;
    try {
      const task = await bridge.features.branchThread(chat.agentId, chat.taskId, message.id);
      void navigate({ to: "/openbot", search: { kind: "agent", id: chat.agentId, task } });
    } catch (cause) {
      showOpenBotError(gt`Could not start a thread from here`, cause);
    }
  };
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    if (!bridge || !chat?.failedTurnId || retrying) return;
    setRetrying(true);
    try {
      await bridge.features.retryTurn(chat.agentId, chat.failedTurnId);
    } catch (cause) {
      showOpenBotError(gt`Could not try again`, cause);
    }
    setRetrying(false);
  };

  const messageCount = messages.length;
  const jumpedToRef = useRef<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the DOM to the linked message once it is rendered
  useEffect(() => {
    if (messageCount === 0 || messageId === null || jumpedToRef.current === messageId) return;
    const target = scrollRef.current?.querySelector(
      `[data-openbot-message="${CSS.escape(messageId)}"]`,
    );
    if (!target) return;
    jumpedToRef.current = messageId;
    atEndRef.current = false;
    setAtEnd(false);
    target.scrollIntoView({ block: "center" });
    target.animate([{ backgroundColor: "var(--accent)" }, { backgroundColor: "transparent" }], {
      duration: 1_600,
      easing: "ease-out",
    });
  }, [messageId, messageCount]);

  const scrollToEnd = () => {
    const element = scrollRef.current;
    if (!element) return;
    atEndRef.current = true;
    setAtEnd(true);
    element.scrollTop = element.scrollHeight;
  };
  const onScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const next = element.scrollHeight - element.scrollTop - element.clientHeight <= AT_END_PX;
    atEndRef.current = next;
    setAtEnd(next);
  };
  // Follows new text and late images only while the reader is at the end.
  const watchContent = (content: HTMLDivElement | null) => {
    // Not scrollRef: React attaches a parent's ref after its children's.
    const element = content?.parentElement;
    if (!content || !element) return;
    return observeResize([content, element], () => {
      if (atEndRef.current) element.scrollTop = element.scrollHeight;
    });
  };
  const [contentRef] = useState(() => watchContent);

  const messageActions = {
    pinned,
    onPin: chat && capabilities?.pins ? togglePin : null,
    onBranch: chat && capabilities?.threadBranches ? branch : null,
  };
  const name = agent?.name ?? channelInfo?.name ?? "OpenBot";

  const renderItem = (item: OpenBotTimelineItem): ReactNode => {
    switch (item.kind) {
      case "time-divider":
        return <TimeDivider key={item.key} item={item} />;
      case "routine-run":
        return <RoutineRunMarkerRow key={item.key} item={item} />;
      case "routine-lifecycle":
        return <RoutineLifecycleRow key={item.key} item={item} />;
      case "system-notice":
        return (
          <div
            key={item.key}
            className={cn(
              "pb-4 text-center text-xs wrap-anywhere",
              item.tone === "error" ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {item.text || gt`Context reset`}
          </div>
        );
      case "mcp-sign-in":
        return bridge ? (
          <OpenBotMcpSignInCard
            bridge={bridge}
            serverId={item.serverId}
            notice={item.text}
            version={`${changes.mcp}:${chat?.activeTurnId ?? ""}`}
            allowed={capabilities?.mcpSignIn ?? false}
            onContinue={chat ? (text) => bridge.sendMessage(text, []) : null}
          />
        ) : null;
      case "message":
        return item.message.author === "user" ? (
          <OpenBotUserMessage
            key={item.key}
            message={item.message}
            bridge={bridge}
            actions={messageActions}
          />
        ) : (
          <OpenBotAssistantMessage
            key={item.key}
            message={item.message}
            actions={messageActions}
            bridge={bridge}
            authorAgent={
              snapshot.agents.find((entry) => entry.id === item.message.authorAgentId) ?? null
            }
          />
        );
    }
  };

  return (
    // Themes style chats by these markers, so they are the same as in T3 Code's own.
    <div
      {...workspaceAreaProps("conversation", 1, gt`Conversation`)}
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background"
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="messages-timeline-scroll chat-composer-lane min-h-0 flex-1 overflow-y-auto overscroll-y-contain scrollbar-gutter-both pt-5"
        >
          <div
            ref={contentRef}
            className="mx-auto flex min-h-full w-full min-w-0 max-w-(--chat-content-max-width) flex-col"
          >
            {messages.length === 0 && status === "loading" ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
                <Spinner size="sm" />
                <T>Loading conversation…</T>
              </div>
            ) : null}
            {messages.length === 0 && status === "ready" ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 pb-12 text-center">
                {agent ? <OpenBotAvatar agent={agent} size={64} showStatusBadge={false} /> : null}
                <div>
                  <h2 className="text-lg font-medium text-foreground">
                    {chat?.draftThread ? gt`New thread with ${{ name }}` : name}
                  </h2>
                  {agent?.title ? (
                    <p className="mt-0.5 text-sm text-muted-foreground">{agent.title}</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {timeline.map((item) => {
              const before = stepsBefore(item.key);
              return (
                <Fragment key={item.key}>
                  {before.length > 0 ? <OpenBotLiveSteps steps={before} active={false} /> : null}
                  {renderItem(item)}
                </Fragment>
              );
            })}

            {latestSteps.length > 0 ? (
              <OpenBotLiveSteps steps={latestSteps} active={working && !waiting} />
            ) : null}
            {working && !waiting && latestSteps.length === 0 ? <OpenBotThinking /> : null}

            {chat?.failedTurnId && capabilities?.retry && !working ? (
              <div className="px-1 pb-4">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={retrying}
                  onClick={() => void retry()}
                >
                  <RotateCcwIcon />
                  <T>Try again</T>
                </Button>
              </div>
            ) : null}

            {bridge
              ? approvals.map((approval) => (
                  <OpenBotApprovalCard
                    key={String(approval.requestId)}
                    bridge={bridge}
                    approval={approval}
                  />
                ))
              : null}
            {bridge
              ? takeovers.map((takeover) => (
                  <OpenBotTakeoverCard
                    key={String(takeover.requestId)}
                    bridge={bridge}
                    takeover={takeover}
                  />
                ))
              : null}
            {prompts.map((prompt) => (
              <OpenBotQuestionCard
                key={String(prompt.requestId)}
                prompt={prompt}
                onAnswer={async (answers) =>
                  bridge ? bridge.answerPrompt(prompt.requestId, answers) : false
                }
              />
            ))}
          </div>
        </div>
        {atEnd ? null : <ScrollToEndButton bottom={4} summary={null} onScrollToEnd={scrollToEnd} />}
      </div>

      <div className="chat-composer-lane shrink-0 pt-1.5 pb-3 sm:pt-2 sm:pb-4">
        {error ? (
          <div
            role="alert"
            className="mx-auto mb-2 flex w-full max-w-(--chat-content-max-width) items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/8 py-1.5 ps-4 pe-2 text-sm text-destructive"
          >
            <span className="min-w-0 flex-1 wrap-anywhere">{error}</span>
            {status === "failed" ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  if (chat) bridge?.openAgent(chat.agentId, chat.taskId);
                  else if (channel) bridge?.openChannel(channel.channelId);
                }}
              >
                <T>Try again</T>
              </Button>
            ) : (
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={gt`Dismiss error`}
                onClick={() =>
                  mode === "channel" ? bridge?.clearChannelError() : bridge?.clearChatError()
                }
              >
                <XIcon />
              </Button>
            )}
          </div>
        ) : null}
        {bridge && chat && chat.taskId === null && !chat.draftThread ? (
          <OpenBotQueueStrip
            bridge={bridge}
            agentId={chat.agentId}
            turnId={chat.activeTurnId}
            version={`${changes.queue}:${sending}`}
          />
        ) : null}
        <OpenBotComposer
          bridge={bridge}
          conversationKey={conversationKey}
          mode={mode}
          agent={agent}
          models={snapshot.models}
          placeholder={mode === "channel" ? gt`Message #${{ name }}` : gt`Message ${{ name }}`}
          takesFiles={chat ? chat.takesFiles : true}
          dictation={capabilities?.dictation ?? false}
          sending={sending}
          running={running}
          onSend={scrollToEnd}
        />
      </div>
    </div>
  );
}

function RoutineRunMarkerRow({
  item,
}: {
  readonly item: Extract<OpenBotTimelineItem, { kind: "routine-run" }>;
}) {
  const gt = useGT();
  const markerTime = useMarkerTime();
  const [expanded, setExpanded] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const hasDetails = item.previousTransitions.length > 0 || Boolean(item.promptText);
  const statusIcon =
    item.status === "succeeded" ? (
      <CheckCircle2Icon className="size-3.5 shrink-0 text-success" />
    ) : item.status === "failed" ? (
      <XCircleIcon className="size-3.5 shrink-0 text-error" />
    ) : item.status === "running" || item.status === "queued" ? (
      <ClockIcon className="size-3.5 shrink-0 text-muted-foreground" />
    ) : null;

  return (
    <div className="flex flex-col items-center gap-1 pb-4">
      <button
        type="button"
        disabled={!hasDetails}
        aria-expanded={hasDetails ? expanded : undefined}
        onClick={() => setExpanded((value) => !value)}
        className={cn(
          "inline-flex max-w-full flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-(--control-radius) px-2 py-0.5 text-xs text-muted-foreground transition-colors",
          hasDetails && "cursor-pointer hover:bg-accent/60 hover:text-foreground",
        )}
      >
        <span>{routineStatusLabel(item.status, gt)}</span>
        <span className="inline-flex min-w-0 items-center gap-1 font-medium text-foreground/90">
          {statusIcon}
          <span className="truncate">{item.routineName || gt`Routine`}</span>
        </span>
        <span className="shrink-0 tabular-nums">{markerTime(item.timestamp)}</span>
        {hasDetails ? (
          <ChevronDownIcon
            className={cn("size-3.5 shrink-0 transition-transform", expanded && "rotate-180")}
          />
        ) : null}
      </button>

      {item.status === "failed" && item.error ? (
        <p className="max-w-lg text-center text-xs text-muted-foreground">{item.error}</p>
      ) : null}

      {expanded ? (
        <div className="mt-0.5 flex w-full max-w-sm flex-col gap-1 border-s border-border ps-3 text-xs text-muted-foreground">
          {item.previousTransitions.map((transition) => (
            <div
              key={`${item.runId}:${transition.status}:${transition.timestamp}`}
              className="flex items-center justify-between gap-4"
            >
              <span className="inline-flex items-center gap-1.5 text-foreground/85">
                {transition.status === "queued" ? (
                  <ClockIcon className="size-3 text-muted-foreground" />
                ) : (
                  <PlayIcon className="size-3 text-info" />
                )}
                <span>{transitionStatusLabel(transition.status, gt)}</span>
              </span>
              <span className="tabular-nums">{markerTime(transition.timestamp)}</span>
            </div>
          ))}
          {item.promptText ? (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setShowPrompt((value) => !value)}
                className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <ChevronRightIcon
                  className={cn("size-3 transition-transform", showPrompt && "rotate-90")}
                />
                <span>{showPrompt ? gt`Hide prompt` : gt`View prompt`}</span>
              </button>
              {showPrompt ? (
                <pre className="mt-1 max-h-48 overflow-y-auto rounded-lg bg-muted/40 p-2 font-sans text-xs whitespace-pre-wrap break-words text-muted-foreground">
                  {item.promptText}
                </pre>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
