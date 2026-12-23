import type { OpenBotChatMessage } from "./openbot-api.types";

export type RoutineRunStatus =
  | "queued"
  | "running"
  | "needs-attention"
  | "succeeded"
  | "failed"
  | "interrupted"
  | "cancelled";

export interface RoutineRunTransition {
  readonly status: RoutineRunStatus;
  readonly timestamp: string;
}

export type OpenBotTimelineItem =
  | {
      readonly kind: "time-divider";
      readonly key: string;
      readonly dayKind: "today" | "yesterday" | "date";
      readonly timestamp: string;
    }
  | {
      readonly kind: "routine-run";
      readonly key: string;
      readonly runId: string;
      readonly routineId: string;
      readonly routineName: string;
      readonly status: RoutineRunStatus;
      readonly timestamp: string;
      readonly previousTransitions: readonly RoutineRunTransition[];
      readonly error?: string;
      readonly promptText?: string;
    }
  | {
      readonly kind: "routine-lifecycle";
      readonly key: string;
      readonly action: "created" | "updated" | "deleted";
      readonly routineName: string;
      readonly timestamp: string;
    }
  | {
      readonly kind: "system-notice";
      readonly key: string;
      readonly text: string;
      readonly tone: "muted" | "error";
      readonly timestamp: string;
    }
  | {
      readonly kind: "mcp-sign-in";
      readonly key: string;
      readonly serverId: string;
      readonly text: string;
      readonly timestamp: string;
    }
  | {
      readonly kind: "message";
      readonly key: string;
      readonly message: OpenBotChatMessage;
    };

const ROUTINE_EVENT_PREFIX = "routine-event:";
const ROUTINE_RUN_EVENT_PREFIX = "routine-run-event:";
const MCP_SIGN_IN_PREFIX = "mcp-sign-in:";
const TIME_GAP_MS = 30 * 60_000;

function isRoutineRunStatus(value: string | undefined): value is RoutineRunStatus {
  return (
    value === "queued" ||
    value === "running" ||
    value === "needs-attention" ||
    value === "succeeded" ||
    value === "failed" ||
    value === "interrupted" ||
    value === "cancelled"
  );
}

function parseRoutineRunEvent(itemType: string | undefined): {
  status: RoutineRunStatus;
  routineId: string;
  runId: string;
} | null {
  if (!itemType?.startsWith(ROUTINE_RUN_EVENT_PREFIX)) return null;
  const [status, routineId, runId, ...extra] = itemType
    .slice(ROUTINE_RUN_EVENT_PREFIX.length)
    .split(":");
  if (extra.length > 0 || !isRoutineRunStatus(status) || !routineId || !runId) return null;
  return { status, routineId, runId };
}

function parseRoutineLifecycleEvent(
  itemType: string | undefined,
): { action: "created" | "updated" | "deleted"; routineId: string } | null {
  if (!itemType?.startsWith(ROUTINE_EVENT_PREFIX)) return null;
  const rest = itemType.slice(ROUTINE_EVENT_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep < 0) return null;
  const action = rest.slice(0, sep);
  const routineId = rest.slice(sep + 1);
  if ((action !== "created" && action !== "updated" && action !== "deleted") || !routineId) {
    return null;
  }
  return { action, routineId };
}

export function formatTraceDuration(startedAt: string, endedAt: string | null): string | null {
  if (!endedAt) return null;
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(endedAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return null;
  const totalSeconds = Math.round((endMs - startMs) / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

function extractFallbackRoutineLabel(text: string): string {
  const match = /"type"\s*:\s*"([^"]+)"/.exec(text);
  if (match?.[1]) return match[1];
  const firstLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith("---"));
  return firstLine ? firstLine.slice(0, 48) : "";
}

interface RawEntry {
  readonly kind: "routine-run" | "routine-lifecycle" | "system-notice" | "mcp-sign-in" | "message";
  readonly timestamp: string;
  readonly key: string;
  readonly serverId?: string;
  readonly runId?: string;
  readonly routineId?: string;
  readonly routineName?: string;
  readonly status?: RoutineRunStatus;
  readonly promptText?: string;
  readonly action?: "created" | "updated" | "deleted";
  readonly text?: string;
  readonly tone?: "muted" | "error";
  readonly message?: OpenBotChatMessage;
}

export function buildOpenBotTimeline(
  messages: readonly OpenBotChatMessage[],
  routineRunErrors: Readonly<Record<string, string>>,
): OpenBotTimelineItem[] {
  const raw: RawEntry[] = [];
  // A server that asks again after every failed try gets one card, at its latest request.
  const latestSignIn = new Map(
    messages
      .filter(
        ({ author, itemType }) => author === "system" && itemType?.startsWith(MCP_SIGN_IN_PREFIX),
      )
      .map((message) => [message.itemType, message.id]),
  );

  for (const message of messages) {
    if (message.author === "system") {
      const runEvent = parseRoutineRunEvent(message.itemType);
      if (runEvent) {
        raw.push({
          kind: "routine-run",
          key: message.id,
          timestamp: message.createdAt,
          runId: runEvent.runId,
          routineId: runEvent.routineId,
          routineName: message.text.trim() || "Routine",
          status: runEvent.status,
        });
        continue;
      }
      const lifecycle = parseRoutineLifecycleEvent(message.itemType);
      if (lifecycle) {
        raw.push({
          kind: "routine-lifecycle",
          key: message.id,
          timestamp: message.createdAt,
          action: lifecycle.action,
          routineName: message.text.trim() || "Routine",
        });
        continue;
      }
      if (message.itemType?.startsWith(MCP_SIGN_IN_PREFIX)) {
        if (latestSignIn.get(message.itemType) !== message.id) continue;
        raw.push({
          kind: "mcp-sign-in",
          key: message.id,
          timestamp: message.createdAt,
          serverId: message.itemType.slice(MCP_SIGN_IN_PREFIX.length),
          text: message.text.trim(),
        });
        continue;
      }
      const isErrorNotice =
        message.itemType === "turn-failure-notice" ||
        message.itemType?.startsWith("sign-in-failure:") === true;
      const label = message.text.trim();
      if (label || message.itemType === "context-reset") {
        raw.push({
          kind: "system-notice",
          key: message.id,
          timestamp: message.createdAt,
          text: label,
          tone: isErrorNotice ? "error" : "muted",
        });
      }
      continue;
    }

    if (message.routine) {
      raw.push({
        kind: "routine-run",
        key: message.id,
        timestamp: message.createdAt,
        runId: message.routine.runId,
        routineId: message.routine.routineId,
        routineName: message.routine.name,
        status: "queued",
        ...(message.text.trim() ? { promptText: message.text } : {}),
      });
      continue;
    }

    if (message.source === "routine") {
      raw.push({
        kind: "routine-run",
        key: message.id,
        timestamp: message.createdAt,
        runId: `fallback:${message.id}`,
        routineId: "routine",
        routineName: extractFallbackRoutineLabel(message.text),
        status: message.status === "failed" ? "failed" : "succeeded",
        ...(message.text.trim() ? { promptText: message.text } : {}),
      });
      continue;
    }

    if (message.author === "user" && !message.text.trim()) continue;
    raw.push({ kind: "message", key: message.id, timestamp: message.createdAt, message });
  }

  // Merge all transitions sharing the same routine runId into one marker row, matching OpenBot's summarizeRoutineRunMessages.
  const transitionsByRun = new Map<string, { index: number; entry: RawEntry }[]>();
  raw.forEach((entry, index) => {
    if (entry.kind !== "routine-run" || !entry.runId) return;
    const list = transitionsByRun.get(entry.runId) ?? [];
    list.push({ index, entry });
    transitionsByRun.set(entry.runId, list);
  });

  const merged: Exclude<OpenBotTimelineItem, { kind: "time-divider" }>[] = [];
  raw.forEach((entry, index) => {
    if (entry.kind === "routine-run" && entry.runId) {
      const transitions = transitionsByRun.get(entry.runId) ?? [];
      if (transitions[0]?.index !== index) return;
      const latest = transitions.at(-1)?.entry ?? entry;
      const promptText = transitions.find((t) => t.entry.promptText)?.entry.promptText;
      const error =
        latest.status === "failed" && entry.runId ? routineRunErrors[entry.runId] : undefined;
      merged.push({
        kind: "routine-run",
        key: entry.key,
        runId: entry.runId,
        routineId: latest.routineId ?? entry.routineId ?? "",
        routineName: latest.routineName ?? entry.routineName ?? "",
        status: latest.status ?? "succeeded",
        timestamp: latest.timestamp,
        previousTransitions: transitions.slice(0, -1).map((t) => ({
          status: t.entry.status ?? "queued",
          timestamp: t.entry.timestamp,
        })),
        ...(error ? { error } : {}),
        ...(promptText ? { promptText } : {}),
      });
      return;
    }

    if (entry.kind === "routine-lifecycle" && entry.action) {
      merged.push({
        kind: "routine-lifecycle",
        key: entry.key,
        action: entry.action,
        routineName: entry.routineName ?? "",
        timestamp: entry.timestamp,
      });
      return;
    }

    if (entry.kind === "mcp-sign-in" && entry.serverId) {
      merged.push({
        kind: "mcp-sign-in",
        key: entry.key,
        serverId: entry.serverId,
        text: entry.text ?? "",
        timestamp: entry.timestamp,
      });
      return;
    }

    if (entry.kind === "system-notice") {
      merged.push({
        kind: "system-notice",
        key: entry.key,
        text: entry.text ?? "",
        tone: entry.tone ?? "muted",
        timestamp: entry.timestamp,
      });
      return;
    }

    if (entry.message) {
      merged.push({ kind: "message", key: entry.key, message: entry.message });
    }
  });

  // Insert centered time dividers on day change or >30m gap, matching OpenBot's chat timeline.
  const timeline: OpenBotTimelineItem[] = [];
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const todayKey = now.toDateString();
  const yesterdayKey = yesterday.toDateString();
  let prevTimestampMs = Number.NaN;
  let prevDayKey = "";
  for (const item of merged) {
    const rawTs = item.kind === "message" ? item.message.createdAt : item.timestamp;
    const ms = Date.parse(rawTs);
    const dayKey = Number.isNaN(ms) ? "" : new Date(ms).toDateString();
    const shouldDivide =
      !Number.isNaN(ms) &&
      (dayKey !== prevDayKey ||
        Number.isNaN(prevTimestampMs) ||
        ms - prevTimestampMs >= TIME_GAP_MS);
    if (shouldDivide) {
      const dayKind =
        dayKey === todayKey ? "today" : dayKey === yesterdayKey ? "yesterday" : "date";
      timeline.push({
        kind: "time-divider",
        key: `divider:${item.key}`,
        dayKind,
        timestamp: rawTs,
      });
      prevDayKey = dayKey;
      prevTimestampMs = ms;
    } else if (!Number.isNaN(ms)) {
      prevTimestampMs = ms;
    }
    timeline.push(item);
  }

  return timeline;
}
