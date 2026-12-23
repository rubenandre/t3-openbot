import { type EnvironmentId, ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts";
import { formatComposerModelMention } from "@t3tools/client-runtime/composer-model-mentions";
import { Atom } from "effect/reactivity";

import type { ComposerCommandItem } from "../components/chat/ComposerCommandMenu";
import type { OpenBotAgentSummary } from "./openbot-api.types";

/**
 * A bot mention is written like T3 Code's model mention, `model:openbot/<name>`, so the composer
 * and the messages already treat it as one unit.
 */
export const OPENBOT_MENTION_INSTANCE = "openbot";
const PREFIX = formatComposerModelMention(OPENBOT_MENTION_INSTANCE, "");
const DRIVER = ProviderDriverKind.make(OPENBOT_MENTION_INSTANCE);
const INSTANCE = ProviderInstanceId.make(OPENBOT_MENTION_INSTANCE);
const EMPTY_QUERY_LIMIT = 5;

export interface OpenBotMention {
  readonly slug: string;
  readonly agent: OpenBotAgentSummary;
}

interface OpenBotMentions {
  /** The machine whose threads can reach the bots; null while that is off. */
  readonly environmentId: EnvironmentId | null;
  readonly bots: readonly OpenBotMention[];
}

export const openBotMentionsAtom = Atom.make<OpenBotMentions>({
  environmentId: null,
  bots: [],
}).pipe(Atom.keepAlive, Atom.withLabel("openbot-mentions"));

function slugOf(name: string): string {
  const slug = name
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "bot";
}

/** Names as they appear in a mention; two bots with one name also get part of their id. */
export function openBotMentions(agents: readonly OpenBotAgentSummary[]): OpenBotMention[] {
  const counts = new Map<string, number>();
  for (const agent of agents) {
    const key = slugOf(agent.name).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return agents.map((agent) => {
    const slug = slugOf(agent.name);
    const unique = counts.get(slug.toLowerCase()) === 1;
    return { agent, slug: unique ? slug : `${slug}-${slugOf(agent.id).slice(0, 8)}` };
  });
}

/** The bot an agent means by a mention, a name or an id. */
export function findOpenBot(
  agents: readonly OpenBotAgentSummary[],
  reference: string,
): OpenBotAgentSummary | null {
  const trimmed = reference.trim().replace(/^@/, "");
  const wanted = (
    trimmed.startsWith(PREFIX) ? trimmed.slice(PREFIX.length) : trimmed
  ).toLowerCase();
  if (!wanted) return null;
  const mentions = openBotMentions(agents);
  return (
    mentions.find(({ agent, slug }) => agent.id === wanted || slug.toLowerCase() === wanted)
      ?.agent ??
    mentions.find(({ agent }) => agent.name.trim().toLowerCase() === wanted)?.agent ??
    null
  );
}

/** Adds matching bots to the `@` list: first once something is typed, else below the threads. */
export function withOpenBotMentions(
  items: ComposerCommandItem[],
  mentions: OpenBotMentions,
  environmentId: EnvironmentId,
  query: string,
): ComposerCommandItem[] {
  if (mentions.environmentId !== environmentId) return items;
  const words = query.toLowerCase().normalize("NFC").split(/\s+/).filter(Boolean);
  const bots = mentions.bots
    .filter(({ agent }) => {
      const text = `openbot ${agent.name} ${agent.title ?? ""}`.toLowerCase().normalize("NFC");
      return words.every((word) => text.includes(word));
    })
    .slice(0, words.length === 0 ? EMPTY_QUERY_LIMIT : undefined)
    .map(({ agent, slug }): ComposerCommandItem => ({
      id: `openbot:${agent.id}`,
      type: "model",
      instanceId: INSTANCE,
      model: slug,
      driverKind: DRIVER,
      providerDisplayName: agent.name,
      acpRegistryAgentId: undefined,
      acpRegistryIconUrl: undefined,
      label: agent.name,
      description: agent.title?.trim() || "OpenBot",
    }));
  if (bots.length === 0) return items;
  const at =
    words.length > 0
      ? 0
      : items.findLastIndex((item) => item.type === "thread" || item.type === "environment") + 1;
  return items.toSpliced(at, 0, ...bots);
}
