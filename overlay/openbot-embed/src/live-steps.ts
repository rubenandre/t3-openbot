import type { OpenBotLiveStep } from "./types";

/** What the server reported between the messages of a turn, such as a command it runs. */
export interface TurnMark {
  readonly text: string;
  readonly activity: string | null;
  readonly error: string | null;
  /** How much of each message was there already, which gives the mark its place. */
  readonly seen: ReadonlyMap<string, number>;
}

interface TurnMessage {
  readonly id: string;
  readonly turnId?: string | undefined;
  readonly author: string;
  readonly itemType?: string | undefined;
  readonly status: string;
  readonly text: string;
}

const MARK_LIMIT = 200;

export function isThought(message: Pick<TurnMessage, "author" | "itemType">): boolean {
  return (
    message.author === "assistant" &&
    (message.itemType === "commentary" || message.itemType === "reasoning")
  );
}

export function addTurnMark(
  marks: readonly TurnMark[],
  report: { detail: string; activity: string | null; error: string | null },
  messages: readonly TurnMessage[],
): readonly TurnMark[] {
  const { detail, activity, error } = report;
  const last = marks.at(-1);
  // The end of a step is reported as "reviewing"; only its failure is news.
  if (activity === "reviewing") {
    return error && last && !last.error ? [...marks.slice(0, -1), { ...last, error }] : marks;
  }
  if (!detail.trim() || last?.text === detail) return marks;
  const seen = new Map(messages.map((message) => [message.id, message.text.length]));
  return [...marks, { text: detail, activity, error, seen }].slice(-MARK_LIMIT);
}

/** The text arrives in batches, so the end of a thought can come after the step that follows it. */
function cutAfter(text: string, length: number): number {
  if (length >= text.length) return text.length;
  const lineEnd = text.indexOf("\n", length);
  return lineEnd < 0 ? text.length : lineEnd;
}

/**
 * Thoughts and tools of a running turn, in the order they happened. Some providers keep all their
 * thinking in one message, so its text is split where the agent did something else in between.
 */
export function liveSteps(
  messages: readonly TurnMessage[],
  marks: readonly TurnMark[],
  turnId: string,
  isShown: (message: TurnMessage) => boolean,
): OpenBotLiveStep[] {
  const turn = messages.filter((message) => message.turnId === turnId);
  const steps: Array<Omit<OpenBotLiveStep, "beforeMessageId">> = [];
  const boundaries: Array<{ at: number; messageId: string }> = [];
  const used = new Map<string, number>();
  for (let index = 0; index <= marks.length; index += 1) {
    const mark = marks[index];
    for (const message of turn) {
      const start = used.get(message.id);
      const thought = isThought(message);
      if (!thought) {
        if (start !== undefined || (mark && !mark.seen.has(message.id))) continue;
        used.set(message.id, 0);
        if (isShown(message)) boundaries.push({ at: steps.length, messageId: message.id });
        continue;
      }
      const seen = mark ? mark.seen.get(message.id) : message.text.length;
      if (seen === undefined) continue;
      const end = Math.max(start ?? 0, cutAfter(message.text, seen));
      const text = message.text.slice(start ?? 0, end).trim();
      used.set(message.id, end);
      if (!text) continue;
      steps.push({
        id: `${message.id}:${index}`,
        kind: "reasoning",
        text,
        running: message.status === "streaming" && !mark,
      });
    }
    if (mark) {
      steps.push({
        id: `${turnId}:step:${index}`,
        kind: "tool",
        text: mark.text,
        running: false,
        ...(mark.activity ? { activity: mark.activity } : {}),
        ...(mark.error ? { error: mark.error } : {}),
      });
    }
  }
  return steps.map((step, index) => ({
    ...step,
    beforeMessageId: boundaries.find((boundary) => boundary.at > index)?.messageId ?? null,
  }));
}
