import { matchesSearch } from "./matchesSearch";
import type { OpenBotMemory } from "./openbot-api.types";

export type MemoryAge = "today" | "yesterday" | "week" | "month" | "older";
export type MemorySource = "all" | "learned" | "added";

export interface MemoryGroup {
  readonly age: MemoryAge;
  readonly items: readonly OpenBotMemory[];
}

export function filterMemories(
  memories: readonly OpenBotMemory[],
  source: MemorySource,
  search: string,
): readonly OpenBotMemory[] {
  return memories.filter(
    (memory) =>
      (source === "all" || memory.automatic === (source === "learned")) &&
      matchesSearch(memory.text, search),
  );
}

/** Splits memories, newest first, by how many calendar days ago they last changed. */
export function groupMemories(memories: readonly OpenBotMemory[], now: Date): MemoryGroup[] {
  const groups: { age: MemoryAge; items: OpenBotMemory[] }[] = [];
  for (const memory of memories) {
    const age = memoryAge(new Date(memory.updatedAt), now);
    const last = groups.at(-1);
    if (last?.age === age) last.items.push(memory);
    else groups.push({ age, items: [memory] });
  }
  return groups;
}

function memoryAge(date: Date, now: Date): MemoryAge {
  // Whole calendar days, also across daylight saving changes.
  const day = (value: Date) =>
    Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86_400_000;
  const days = day(now) - day(date);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days <= 7) return "week";
  if (days <= 30) return "month";
  return "older";
}
