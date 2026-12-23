import { useGT } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { ActivityShimmerOverlay } from "../components/chat/TimelineRowParts";
import {
  failedToolIconClassName,
  ToolActivityIconView,
} from "../components/chat/TimelineToolActivityIcon";
import { WorkLogButton, WorkLogDetails, WorkLogRow } from "../components/chat/WorkLog";
import { cn } from "../lib/utils";
import { observeVisibleAnimation } from "../lib/visibleAnimation";
import type { OpenBotLiveStep, OpenBotMessageTraceSummary } from "./openbot-api.types";

/** Earlier steps of a long turn fold away, so the answer stays in view. */
const LIVE_STEPS_SHOWN = 6;

type StepIcon = Parameters<typeof ToolActivityIconView>[0]["fallbackName"];

const ACTIVITY_ICONS: Readonly<Record<string, StepIcon>> = {
  searching: "search",
  browsing: "globe",
  reading: "eye",
  running: "terminal",
  editing: "square-pen",
  delegating: "bot",
};

export interface OpenBotStep {
  readonly id: string;
  readonly kind: OpenBotMessageTraceSummary["steps"][number]["kind"];
  readonly text?: string;
  readonly command?: string;
  readonly activity?: string;
  readonly error?: string;
  readonly failed?: boolean;
  readonly running?: boolean;
}

function stepIcon(step: OpenBotStep): StepIcon {
  if (step.kind === "reasoning") return "brain";
  if (step.kind === "message") return "message-circle";
  if (step.command !== undefined) return "terminal";
  return ACTIVITY_ICONS[step.activity ?? ""] ?? "wrench";
}

/** The first line of a thought, without its Markdown marks. */
function firstLine(text: string): string {
  const line = text.split("\n").find((entry) => entry.trim()) ?? "";
  return line.replace(/^\s*(?:#{1,6}|[-*>])\s+/u, "").replace(/\*\*|__|`/gu, "");
}

function Shimmer({ children }: { readonly children: ReactNode }) {
  return (
    <div ref={observeVisibleAnimation} className="relative w-full min-w-0 overflow-hidden">
      {children}
      <ActivityShimmerOverlay>{children}</ActivityShimmerOverlay>
    </div>
  );
}

function StepGlyph({
  name,
  failed = false,
}: {
  readonly name: StepIcon;
  readonly failed?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex size-4 items-center justify-center",
        failed ? failedToolIconClassName : "text-icon-muted",
      )}
    >
      <ToolActivityIconView
        icon={undefined}
        fallbackName={name}
        className="block size-4 shrink-0 stroke-2"
        muted
      />
    </span>
  );
}

function StepRow({ step, live = false }: { readonly step: OpenBotStep; readonly live?: boolean }) {
  const gt = useGT();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const thought = step.kind === "reasoning";
  const text = step.text?.trim() ?? "";
  // A thought is open while it is written, unless the reader closed it.
  const expanded = chosen ?? (thought && step.running === true);
  const failed = step.failed === true || step.error !== undefined;
  const opens = thought ? text !== "" : step.command !== undefined || step.error !== undefined;
  const label = thought
    ? expanded || !text
      ? step.running
        ? gt`Thinking`
        : gt`Thought`
      : firstLine(text)
    : text || step.command || (step.kind === "tool" ? gt`Used a tool` : gt`Sent a message`);
  const icon = <StepGlyph name={stepIcon(step)} failed={failed} />;
  const row = opens ? (
    <WorkLogButton
      icon={icon}
      label={label}
      aria-expanded={expanded}
      onClick={() => setChosen(!expanded)}
    />
  ) : (
    <WorkLogRow icon={icon} label={label} />
  );
  return (
    <div data-openbot-step={step.kind} className="min-w-0">
      {live ? (
        <div ref={observeVisibleAnimation} className="relative min-w-0 overflow-hidden">
          {row}
          <ActivityShimmerOverlay>
            <WorkLogRow icon={icon} label={<span className="text-foreground">{label}</span>} />
          </ActivityShimmerOverlay>
        </div>
      ) : (
        row
      )}
      {opens && expanded ? (
        <WorkLogDetails followLive={step.running === true}>
          {thought ? (
            <ChatMarkdown
              className="text-foreground"
              text={text}
              cwd={undefined}
              isStreaming={step.running === true}
              streamingId={step.id}
              headingLevelOffset={2}
              lineBreaks
            />
          ) : (
            <>
              {step.command ? (
                <pre className="font-mono text-xs whitespace-pre-wrap wrap-anywhere text-foreground">
                  {step.command}
                </pre>
              ) : null}
              {step.error ? (
                <p className="text-xs wrap-anywhere text-destructive">{step.error}</p>
              ) : null}
            </>
          )}
        </WorkLogDetails>
      ) : null}
    </div>
  );
}

export function OpenBotStepList({ steps }: { readonly steps: readonly OpenBotStep[] }) {
  return (
    <div className="flex min-w-0 flex-col">
      {steps.map((step) => (
        <StepRow key={step.id} step={step} />
      ))}
    </div>
  );
}

/** What the agent is doing now: its thoughts as they are written, and each tool it uses. */
export function OpenBotLiveSteps({
  steps,
  active,
}: {
  readonly steps: readonly OpenBotLiveStep[];
  /** Nothing came after these steps yet. */
  readonly active: boolean;
}) {
  const gt = useGT();
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll ? 0 : Math.max(0, steps.length - LIVE_STEPS_SHOWN);
  return (
    <div className="min-w-0 px-1 pb-3">
      {hidden > 0 ? (
        <WorkLogButton
          icon={<ChevronRightIcon aria-hidden className="size-4 text-icon-muted" />}
          label={gt`Earlier steps: ${{ hidden }}`}
          aria-expanded={false}
          onClick={() => setShowAll(true)}
        />
      ) : null}
      {steps.slice(hidden).map((step, index, shown) => (
        <StepRow key={step.id} step={step} live={active && index === shown.length - 1} />
      ))}
    </div>
  );
}

export function OpenBotThinking() {
  const gt = useGT();
  return (
    <div role="status" className="px-1 pb-3">
      <Shimmer>
        <WorkLogRow icon={<StepGlyph name="brain" />} label={gt`Thinking`} />
      </Shimmer>
    </div>
  );
}
