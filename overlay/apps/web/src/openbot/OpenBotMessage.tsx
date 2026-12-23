import { hasThreadLinks } from "@t3tools/shared/threadLinks";
import { useGT, useMessages } from "gt-react";
import {
  BrainIcon,
  ChevronRightIcon,
  DownloadIcon,
  FileIcon,
  GitBranchIcon,
  ImageIcon,
  MessageSquareIcon,
  PinIcon,
  PinOffIcon,
  SquareTerminalIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { MarkdownThreadLink } from "../components/chat/MarkdownThreadLink";
import { ExpandedImageDialog } from "../components/chat/ExpandedImageDialog";
import { MessageCopyButton } from "../components/chat/MessageCopyButton";
import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { Spinner } from "../components/ui/spinner";
import { toastManager } from "../components/ui/toast";
import { useClientSettings } from "../hooks/useSettings";
import { formatBytes } from "../lib/formatBytes";
import { cn } from "../lib/utils";
import { usePrimaryEnvironmentId } from "../state/environments";
import { formatChatTimestampTooltip, formatDayAwareTimestamp } from "../timestampFormat";
import { OpenBotAvatar } from "./OpenBotAvatar";
import { formatTraceDuration } from "./openbotTimeline";
import { splitThreadLinks } from "./threadMentions";
import type {
  OpenBotAgentSummary,
  OpenBotAttachment,
  OpenBotBridge,
  OpenBotChatMessage,
  OpenBotMessageTraceSummary,
} from "./openbot-api.types";

function MessageTime({ value }: { readonly value: string }) {
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  return (
    <SharedTooltipTrigger
      render={<p className="text-muted-foreground text-xs tabular-nums" />}
      label={formatChatTimestampTooltip(value, format, m)}
    >
      {formatDayAwareTimestamp(value, format, undefined, undefined, m)}
    </SharedTooltipTrigger>
  );
}

function ImageAttachment({
  attachment,
  bridge,
  onOpen,
}: {
  readonly attachment: OpenBotAttachment;
  readonly bridge: OpenBotBridge | null;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const [failed, setFailed] = useState(false);
  const { id, url, width, height } = attachment;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the image bytes from the OpenBot server once
  useEffect(() => {
    if (url || !bridge) return;
    let disposed = false;
    void bridge.loadAttachment(id).then((loaded) => {
      if (!disposed) setFailed(!loaded);
    });
    return () => {
      disposed = true;
    };
  }, [bridge, id, url]);

  if (failed && !url) return <FileAttachment attachment={attachment} bridge={bridge} />;
  return (
    <button
      type="button"
      disabled={!url}
      onClick={onOpen}
      aria-label={gt`Preview ${{ name: attachment.name }}`}
      // The known size reserves the space, so the chat does not jump when the image arrives.
      style={width && height ? { aspectRatio: `${width} / ${height}` } : undefined}
      className={cn(
        "flex max-h-80 max-w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-background outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default",
        url ? "w-auto" : "h-40 min-w-40",
      )}
    >
      {url ? (
        <img src={url} alt={attachment.name} className="max-h-80 max-w-full object-contain" />
      ) : (
        <ImageIcon className="size-5 text-muted-foreground" aria-hidden />
      )}
    </button>
  );
}

function FileAttachment({
  attachment,
  bridge,
}: {
  readonly attachment: OpenBotAttachment;
  readonly bridge: OpenBotBridge | null;
}) {
  const gt = useGT();
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!bridge || saving) return;
    setSaving(true);
    try {
      await bridge.saveAttachment(attachment.id);
    } catch (error) {
      toastManager.add({
        type: "error",
        title: gt`Could not download ${{ name: attachment.name }}`,
        ...(error instanceof Error ? { description: error.message } : {}),
      });
    }
    setSaving(false);
  };
  return (
    <button
      type="button"
      onClick={() => void save()}
      aria-label={gt`Download ${{ name: attachment.name }}`}
      className="flex w-64 max-w-full cursor-pointer items-center gap-2 rounded-2xl border border-border/80 px-3 py-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <FileIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{attachment.name}</span>
        <span className="block text-xs text-muted-foreground tabular-nums">
          {formatBytes(attachment.size)}
        </span>
      </span>
      {saving ? (
        <Spinner size="sm" />
      ) : (
        <DownloadIcon className="size-4 shrink-0 text-muted-foreground" />
      )}
    </button>
  );
}

function Attachments({
  attachments,
  bridge,
  alignEnd = false,
}: {
  readonly attachments: readonly OpenBotAttachment[];
  readonly bridge: OpenBotBridge | null;
  readonly alignEnd?: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const images = attachments.filter((file) => file.kind === "image");
  const loaded = images.flatMap((file) =>
    file.url
      ? [{ id: file.id, item: { src: file.url, name: file.name, mimeType: file.mimeType } }]
      : [],
  );
  const openIndex = loaded.findIndex((entry) => entry.id === openId);
  return (
    <div className={cn("flex flex-wrap gap-2", alignEnd && "max-w-[80%] justify-end")}>
      {attachments.map((file) =>
        file.kind === "image" ? (
          <ImageAttachment
            key={file.id}
            attachment={file}
            bridge={bridge}
            onOpen={() => setOpenId(file.id)}
          />
        ) : (
          <FileAttachment key={file.id} attachment={file} bridge={bridge} />
        ),
      )}
      {openIndex >= 0 ? (
        <ExpandedImageDialog
          preview={{ images: loaded.map((entry) => entry.item), index: openIndex }}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </div>
  );
}

const STEP_ICONS = {
  reasoning: BrainIcon,
  tool: SquareTerminalIcon,
  message: MessageSquareIcon,
} as const;

/** T3 Code's "Worked for" line, with the agent's steps underneath. */
function WorkSteps({ trace }: { readonly trace: OpenBotMessageTraceSummary }) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  const duration = formatTraceDuration(trace.startedAt, trace.endedAt);
  const count = trace.steps.length;
  return (
    <div className="mb-3">
      <div className="border-b border-border/60 pt-1 pb-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="flex cursor-pointer items-center gap-1 rounded-md text-start text-sm leading-relaxed text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
        >
          <span className="tabular-nums">
            {duration ? gt`Worked for ${{ duration }}` : gt`Steps: ${{ count }}`}
          </span>
          <ChevronRightIcon
            className={cn("size-3.5 shrink-0 transition-transform", expanded && "rotate-90")}
          />
        </button>
      </div>
      {expanded ? (
        <ol className="flex flex-col gap-1 pt-2 text-sm text-muted-foreground">
          {trace.steps.map((step) => {
            const Icon = STEP_ICONS[step.kind];
            const detail = step.command ?? step.text;
            return (
              <li key={step.id} className="flex min-w-0 items-start gap-2 py-0.5">
                <Icon
                  aria-hidden
                  className={cn("mt-0.5 size-4 shrink-0", step.failed && "text-error")}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "line-clamp-3 wrap-anywhere",
                      step.command !== undefined && "font-mono text-xs leading-5",
                    )}
                  >
                    {detail ??
                      (step.kind === "reasoning"
                        ? gt`Thinking`
                        : step.kind === "tool"
                          ? gt`Used a tool`
                          : gt`Sent a message`)}
                  </span>
                  {step.error ? (
                    <span className="block text-xs wrap-anywhere text-destructive">
                      {step.error}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}

export interface OpenBotMessageActions {
  readonly pinned: ReadonlySet<string>;
  /** Null when the server does not support it here. */
  readonly onPin: ((message: OpenBotChatMessage) => Promise<void>) | null;
  readonly onBranch: ((message: OpenBotChatMessage) => Promise<void>) | null;
}

function ActionButtons({
  message,
  actions,
}: {
  readonly message: OpenBotChatMessage;
  readonly actions: OpenBotMessageActions;
}) {
  const gt = useGT();
  const { onPin, onBranch } = actions;
  const pinned = actions.pinned.has(message.id);
  // A message on its way does not have its final id yet.
  if (message.id.startsWith("pending-")) return null;
  return (
    <>
      {onPin ? (
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              size="xs"
              variant="ghost-muted"
              aria-label={pinned ? gt`Unpin message` : gt`Pin message`}
              onClick={() => void onPin(message)}
            />
          }
          label={pinned ? gt`Unpin message` : gt`Pin message`}
        >
          {pinned ? <PinOffIcon className="size-3" /> : <PinIcon className="size-3" />}
        </SharedTooltipTrigger>
      ) : null}
      {onBranch ? (
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              size="xs"
              variant="ghost-muted"
              aria-label={gt`New thread from here`}
              onClick={() => void onBranch(message)}
            />
          }
          label={gt`New thread from here`}
        >
          <GitBranchIcon className="size-3" />
        </SharedTooltipTrigger>
      ) : null}
    </>
  );
}

export function OpenBotUserMessage({
  message,
  bridge,
  actions,
}: {
  readonly actions: OpenBotMessageActions;
  readonly message: OpenBotChatMessage;
  readonly bridge: OpenBotBridge | null;
}) {
  const environmentId = usePrimaryEnvironmentId();
  const hasText = message.text.trim().length > 0;
  return (
    <div
      data-timeline-row-kind="message"
      data-message-role="user"
      data-openbot-message={message.id}
      className="group flex flex-col items-end gap-1 rounded-xl px-1 pb-4"
    >
      {message.attachments ? (
        <Attachments attachments={message.attachments} bridge={bridge} alignEnd />
      ) : null}
      {hasText ? (
        <div
          dir="auto"
          data-user-message-bubble=""
          className="relative min-w-0 max-w-[80%] rounded-2xl bg-message p-3 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-message-foreground"
        >
          {environmentId && hasThreadLinks(message.text)
            ? splitThreadLinks(message.text).map((part) =>
                "text" in part ? (
                  part.text
                ) : (
                  <MarkdownThreadLink
                    key={part.key}
                    environmentId={environmentId}
                    link={part.link}
                    label={part.label}
                  />
                ),
              )
            : message.text}
        </div>
      ) : null}
      <div className="flex items-center gap-2 pe-1 opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
        <MessageTime value={message.createdAt} />
        {hasText ? <MessageCopyButton text={message.text} variant="ghost" /> : null}
        <ActionButtons message={message} actions={actions} />
      </div>
    </div>
  );
}

export function OpenBotAssistantMessage({
  message,
  bridge,
  authorAgent,
  actions,
}: {
  readonly actions: OpenBotMessageActions;
  readonly message: OpenBotChatMessage;
  readonly bridge: OpenBotBridge | null;
  readonly authorAgent: OpenBotAgentSummary | null;
}) {
  const gt = useGT();
  const environmentId = usePrimaryEnvironmentId();
  const streaming = message.status === "streaming";
  return (
    <div
      data-timeline-row-kind="message"
      data-message-role="assistant"
      data-openbot-message={message.id}
      className="group/assistant relative min-w-0 rounded-xl px-1 pb-4"
    >
      {message.authorName ? (
        <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-foreground">
          {authorAgent ? (
            <OpenBotAvatar agent={authorAgent} size={20} showStatusBadge={false} />
          ) : null}
          <span className="truncate">{message.authorName}</span>
        </div>
      ) : null}
      {message.trace && message.trace.steps.length > 0 ? <WorkSteps trace={message.trace} /> : null}
      {message.attachments ? (
        <div className={cn(message.text.trim() && "mb-3")}>
          <Attachments attachments={message.attachments} bridge={bridge} />
        </div>
      ) : null}
      {message.text.trim() ? (
        <ChatMarkdown
          text={message.text}
          renderInsights
          previewMarkdownFences
          cwd={undefined}
          // Only for thread links: file paths in the text belong to the agent's own machine.
          environmentId={environmentId && hasThreadLinks(message.text) ? environmentId : undefined}
          isStreaming={streaming}
          streamingId={message.id}
          headingLevelOffset={2}
        />
      ) : null}
      {streaming ? null : (
        <div className="mt-1.5 flex items-center gap-2 text-xs tabular-nums">
          {message.status === "failed" ? (
            <span className="text-destructive">{gt`Failed`}</span>
          ) : message.status === "interrupted" ? (
            <span className="text-muted-foreground">{gt`Interrupted`}</span>
          ) : null}
          <div className="flex items-center gap-2 opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover/assistant:opacity-100 pointer-coarse:opacity-100">
            {message.text.trim() ? <MessageCopyButton text={message.text} variant="ghost" /> : null}
            <ActionButtons message={message} actions={actions} />
            <MessageTime value={message.createdAt} />
          </div>
        </div>
      )}
    </div>
  );
}
