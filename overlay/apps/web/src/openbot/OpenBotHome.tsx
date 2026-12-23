import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { HashIcon, PlayIcon, SquareIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { Switch } from "../components/ui/switch";
import { useClientSettings } from "../hooks/useSettings";
import { formatDayAwareTimestamp, formatUpcomingTimestamp } from "../timestampFormat";
import { OpenBotAvatar } from "./OpenBotAvatar";
import {
  OpenBotLoaded,
  OpenBotPage,
  OpenBotRows,
  OpenBotSection,
  showOpenBotError,
} from "./OpenBotPanel";
import { useOpenBotData } from "./useOpenBotData";
import type { OpenBotBridge, OpenBotSnapshot, OpenBotWorkflow } from "./openbot-api.types";

/** What the bots will do next, across all of them. */
export function OpenBotHome({
  bridge,
  snapshot,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
}) {
  const gt = useGT();
  const { capabilities, changes, activeHostId } = snapshot;
  if (!capabilities?.calendar && !capabilities?.workflows) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
        <T>Select an agent in the sidebar to start chatting.</T>
      </div>
    );
  }
  return (
    <OpenBotPage>
      {capabilities.calendar ? (
        <OpenBotSection title={gt`Up next`}>
          <Upcoming
            bridge={bridge}
            snapshot={snapshot}
            id={activeHostId ?? ""}
            version={changes.routines}
          />
        </OpenBotSection>
      ) : null}
      {capabilities.workflows ? (
        <OpenBotSection title={gt`Workflows`}>
          <Workflows
            bridge={bridge}
            id={activeHostId ?? ""}
            version={changes.workflows}
            canPause={capabilities.workflowPause}
          />
        </OpenBotSection>
      ) : null}
    </OpenBotPage>
  );
}

function Upcoming({
  bridge,
  snapshot,
  id,
  version,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly id: string;
  readonly version: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const upcoming = useOpenBotData(id, version, () => bridge.features.listUpcoming());
  return (
    <OpenBotLoaded source={upcoming} empty={gt`No routines in the next 7 days.`}>
      {(runs) => (
        <OpenBotRows>
          {runs.map((entry) => {
            const agent =
              entry.owner.kind === "agent"
                ? snapshot.agents.find((candidate) => candidate.id === entry.owner.id)
                : undefined;
            const channel = snapshot.channels.find((candidate) => candidate.id === entry.owner.id);
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() =>
                    void navigate({
                      to: "/openbot",
                      search: { kind: entry.owner.kind, id: entry.owner.id, tab: "routines" },
                    })
                  }
                  className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-start outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  {agent ? (
                    <OpenBotAvatar agent={agent} size={28} showStatusBadge={false} />
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
                      <HashIcon className="size-4" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {entry.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {agent?.name ?? channel?.name ?? ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatUpcomingTimestamp(entry.at, format, undefined, undefined, m)}
                  </span>
                </button>
              </li>
            );
          })}
        </OpenBotRows>
      )}
    </OpenBotLoaded>
  );
}

function Workflows({
  bridge,
  id,
  version,
  canPause,
}: {
  readonly bridge: OpenBotBridge;
  readonly id: string;
  readonly version: number;
  readonly canPause: boolean;
}) {
  const gt = useGT();
  const workflows = useOpenBotData(id, version, () => bridge.features.listWorkflows());
  return (
    <OpenBotLoaded source={workflows} empty={gt`No workflows yet. Build them in OpenBot.`}>
      {(items) => (
        <OpenBotRows>
          {items.map((workflow) => (
            <WorkflowRow
              key={workflow.id}
              bridge={bridge}
              workflow={workflow}
              canPause={canPause}
              onChanged={workflows.reload}
            />
          ))}
        </OpenBotRows>
      )}
    </OpenBotLoaded>
  );
}

function runStatus(status: string, gt: ReturnType<typeof useGT>): string {
  switch (status) {
    case "running":
      return gt`Running`;
    case "approval":
      return gt`Waiting for approval`;
    case "stopping":
      return gt`Stopping`;
    case "done":
      return gt`Done`;
    case "failed":
      return gt`Failed`;
    case "stopped":
      return gt`Stopped`;
    default:
      return status;
  }
}

function WorkflowRow({
  bridge,
  workflow,
  canPause,
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly workflow: OpenBotWorkflow;
  readonly canPause: boolean;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const [busy, setBusy] = useState(false);
  const { features } = bridge;
  const { title, activeRunId, approvalStepId, lastRun, paused } = workflow;
  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not change ${{ title }}`, error);
    }
    setBusy(false);
  };
  const details = [
    paused ? gt`Paused` : null,
    lastRun ? runStatus(lastRun.status, gt) : gt`Never run`,
    lastRun && !activeRunId
      ? formatDayAwareTimestamp(lastRun.at, format, undefined, undefined, m)
      : null,
  ].filter((part) => part !== null);
  return (
    <li className="flex items-center gap-1 py-2 ps-4 pe-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{title}</span>
        <span className="block truncate text-xs text-muted-foreground tabular-nums">
          {details.join(" · ")}
        </span>
      </span>
      {approvalStepId ? (
        <>
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={busy}
            onClick={() => void act(() => features.decideWorkflowStep(approvalStepId, false))}
          >
            <T>Decline</T>
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => void act(() => features.decideWorkflowStep(approvalStepId, true))}
          >
            <T>Approve</T>
          </Button>
        </>
      ) : null}
      {activeRunId ? (
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              size="icon-xs"
              variant="ghost-muted"
              disabled={busy}
              aria-label={gt`Stop ${{ title }}`}
              onClick={() => void act(() => features.stopWorkflowRun(activeRunId))}
            />
          }
          label={gt`Stop`}
        >
          <SquareIcon />
        </SharedTooltipTrigger>
      ) : (
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              size="icon-xs"
              variant="ghost-muted"
              disabled={busy}
              aria-label={gt`Run ${{ title }}`}
              onClick={() => void act(() => features.startWorkflow(workflow.id))}
            />
          }
          label={gt`Run now`}
        >
          <PlayIcon />
        </SharedTooltipTrigger>
      )}
      {canPause ? (
        <Switch
          size="sm"
          className="mx-1"
          checked={!paused}
          disabled={busy}
          aria-label={gt`${{ title }} is on`}
          onCheckedChange={(checked) =>
            void act(() => features.setWorkflowPaused(workflow.id, !checked))
          }
        />
      ) : null}
    </li>
  );
}
