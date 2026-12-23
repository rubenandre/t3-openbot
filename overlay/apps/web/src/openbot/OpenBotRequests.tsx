import { T, useGT } from "gt-react";
import { ArrowUpIcon, GlobeIcon, ShieldQuestionIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { showOpenBotError } from "./OpenBotPanel";
import { useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotPendingApproval,
  OpenBotPendingTakeover,
} from "./openbot-api.types";

function RequestCard({
  icon,
  title,
  children,
  refuse,
  accept,
  onAnswer,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly children: ReactNode;
  readonly refuse: string;
  readonly accept: string;
  /** Resolves to false when the answer did not reach the server. */
  readonly onAnswer: (accepted: boolean) => Promise<boolean>;
}) {
  const gt = useGT();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const answer = async (accepted: boolean) => {
    setSending(true);
    setFailed(false);
    const sent = await onAnswer(accepted).catch(() => false);
    setSending(false);
    setFailed(!sent);
  };
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-sm">
      <div className="flex items-center gap-2 font-medium text-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
        {icon}
        {title}
      </div>
      {children}
      <div className="flex items-center justify-end gap-2">
        {failed ? (
          <span role="alert" className="me-auto text-destructive">
            {gt`The answer was not sent. Try again.`}
          </span>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={sending}
          onClick={() => void answer(false)}
        >
          {refuse}
        </Button>
        <Button type="button" size="sm" disabled={sending} onClick={() => void answer(true)}>
          {accept}
        </Button>
      </div>
    </div>
  );
}

export function OpenBotApprovalCard({
  bridge,
  approval,
}: {
  readonly bridge: OpenBotBridge;
  readonly approval: OpenBotPendingApproval;
}) {
  const gt = useGT();
  return (
    <RequestCard
      icon={<ShieldQuestionIcon />}
      title={
        approval.kind === "command"
          ? gt`Run this command?`
          : approval.kind === "file-change"
            ? gt`Change these files?`
            : gt`Give more access?`
      }
      refuse={gt`Decline`}
      accept={gt`Allow`}
      onAnswer={(accepted) => bridge.answerApproval(approval.requestId, accepted)}
    >
      {approval.reason ? (
        <p className="wrap-anywhere text-muted-foreground">{approval.reason}</p>
      ) : null}
      {approval.command ? (
        <pre className="max-h-48 overflow-auto rounded-lg bg-muted/50 px-3 py-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere text-foreground">
          {approval.command}
        </pre>
      ) : null}
      {approval.cwd ? (
        <p className="font-mono text-xs wrap-anywhere text-muted-foreground">{approval.cwd}</p>
      ) : null}
    </RequestCard>
  );
}

export function OpenBotTakeoverCard({
  bridge,
  takeover,
}: {
  readonly bridge: OpenBotBridge;
  readonly takeover: OpenBotPendingTakeover;
}) {
  const gt = useGT();
  return (
    <RequestCard
      icon={<GlobeIcon />}
      title={gt`It needs you in its browser`}
      refuse={gt`Skip`}
      accept={gt`Done`}
      onAnswer={(done) => bridge.answerTakeover(takeover.requestId, done)}
    >
      <p className="text-muted-foreground">
        <T>Open the page in OpenBot, for example to sign in, then come back and choose Done.</T>
      </p>
    </RequestCard>
  );
}

/** Messages waiting for the answer in progress to end. */
export function OpenBotQueueStrip({
  bridge,
  agentId,
  turnId,
  version,
}: {
  readonly bridge: OpenBotBridge;
  readonly agentId: string;
  readonly turnId: string | null;
  readonly version: string;
}) {
  const gt = useGT();
  const queue = useOpenBotData(agentId, version, () => bridge.features.listQueue(agentId));
  if (!queue.data || queue.data.length === 0) return null;
  const act = async (action: Promise<void>) => {
    try {
      await action;
    } catch (error) {
      showOpenBotError(gt`The waiting message did not change`, error);
    }
    queue.reload();
  };
  return (
    <ul
      aria-label={gt`Waiting messages`}
      className="mx-auto mb-2 flex w-full max-w-(--chat-content-max-width) flex-col divide-y divide-border/60 rounded-2xl border border-border/80 bg-card text-sm"
    >
      {queue.data.map((entry) => (
        <li key={entry.id} className="flex items-center gap-1 py-1 ps-4 pe-1.5">
          <span className="min-w-0 flex-1 truncate text-foreground/85">
            {entry.from ? <span className="me-1.5 text-muted-foreground">{entry.from}</span> : null}
            {entry.text || gt`Attachment`}
          </span>
          {turnId ? (
            <SharedTooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Send now`}
                  onClick={() => void act(bridge.features.sendQueuedNow(agentId, entry.id, turnId))}
                />
              }
              label={gt`Send now`}
            >
              <ArrowUpIcon />
            </SharedTooltipTrigger>
          ) : null}
          <SharedTooltipTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Remove`}
                onClick={() => void act(bridge.features.cancelQueued(agentId, entry.id))}
              />
            }
            label={gt`Remove`}
          >
            <XIcon />
          </SharedTooltipTrigger>
        </li>
      ))}
    </ul>
  );
}
