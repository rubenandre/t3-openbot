import type {
  MarketplaceAgentSummary,
  MarketplaceSkillSummary,
  SkillCategory,
} from "@openbot/contracts/ipc";
import { createMarketplaceCatalog } from "@openbot/team-client/marketplace-catalog";
import {
  installAgentSkill,
  installMarketplaceAgent,
  listAgentSkills,
} from "@openbot/team-client/team-admin-requests";
import type { TeamApiRequest } from "@openbot/team-client/team-api-requests";
import type { Effect } from "effect";
import type { Workspace } from "@openbot-ext/workspace";

import type { OpenBotFeatures, OpenBotMarketItem } from "./types";

const CATALOG_ORIGIN = "https://api.openbot.run";
const PAGE_SIZE = 50;
const CATALOG_TIMEOUT_MS = 15_000;

type MarketFeatures = Pick<
  OpenBotFeatures,
  | "listMarket"
  | "readMarket"
  | "marketAgents"
  | "installMarketAgent"
  | "agentsWithSkill"
  | "installMarketSkill"
>;

function pictureUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const resolved = new URL(url, CATALOG_ORIGIN);
  return resolved.protocol === "https:" ? resolved.toString() : null;
}

function mapAgent(agent: MarketplaceAgentSummary): OpenBotMarketItem {
  return {
    kind: "agent",
    id: agent.id,
    name: agent.name,
    summary: agent.title,
    creator: agent.creatorName,
    installs: agent.installs,
    verified: agent.verified === true,
    pictureUrl: pictureUrl(agent.avatarUrl),
    avatar: { seed: agent.avatarSeed, hue: agent.avatarHue },
  };
}

function mapSkill(skill: MarketplaceSkillSummary): OpenBotMarketItem {
  return {
    kind: "skill",
    id: skill.id,
    name: skill.name,
    summary: skill.description,
    creator: skill.creatorName,
    installs: skill.installs,
    verified: skill.verified === true,
    pictureUrl: pictureUrl(skill.iconUrl),
    avatar: null,
  };
}

export function createMarketFeatures(options: {
  readonly apiBaseUrl: () => string;
  readonly request: TeamApiRequest;
  readonly workspace: () => Workspace;
  readonly run: <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;
}): MarketFeatures {
  const { request, run } = options;
  const catalog = createMarketplaceCatalog(async (input, init) => {
    const response = await fetch(`${options.apiBaseUrl()}${String(input)}`, {
      headers: { accept: "application/json" },
      signal: init?.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(CATALOG_TIMEOUT_MS)])
        : AbortSignal.timeout(CATALOG_TIMEOUT_MS),
    });
    // The catalog lists always exist, so only a connector from before the marketplace says 404.
    if (response.status === 404 && String(input).includes("/?")) {
      throw new Error(
        "The OpenBot connector is out of date. Run node scripts/install-openbot-proxy-agent.mjs again.",
      );
    }
    return response;
  });
  return {
    async listMarket(kind, query, category, next) {
      const text = query.trim();
      const input = {
        sort: "installs" as const,
        limit: PAGE_SIZE,
        ...(text ? { query: text } : {}),
        ...(category ? { category: category as SkillCategory } : {}),
        ...(next ? { cursor: next } : {}),
      };
      if (kind === "agent") {
        const page = await run(catalog.agents.list(input));
        return { items: page.agents.map(mapAgent), next: page.nextCursor };
      }
      const page = await run(catalog.skills.list(input));
      return { items: page.skills.map(mapSkill), next: page.nextCursor };
    },
    async readMarket(kind, id) {
      if (kind === "agent") {
        const agent = await run(catalog.agents.get(id));
        return {
          item: mapAgent(agent),
          versionId: agent.versionId,
          instructions: agent.description,
          examplePrompt: null,
          skills: agent.skills.map((skill) => skill.name),
          routines: agent.routines.map(({ name, active }) => ({ name, active })),
        };
      }
      const skill = await run(catalog.skills.get(id));
      return {
        item: mapSkill(skill),
        versionId: skill.versionId,
        instructions: skill.instructions,
        examplePrompt: skill.examplePrompt ?? null,
        skills: [],
        routines: [],
      };
    },
    marketAgents() {
      return Object.fromEntries(
        options
          .workspace()
          .state.agents.flatMap((agent) =>
            agent.marketplaceSource ? [[agent.marketplaceSource.listingId, agent.id]] : [],
          ),
      );
    },
    async installMarketAgent(listingId, receiptId) {
      const added = await run(
        installMarketplaceAgent(request, {
          listingId,
          receiptId,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      );
      await options.workspace().load();
      return added.id;
    },
    async agentsWithSkill(skillId) {
      const { agents } = options.workspace().state;
      const lists = await Promise.all(
        agents.map(async ({ id }) => {
          const skills = await run(listAgentSkills(request, id));
          return skills.some((skill) => skill.skillId === skillId) ? [id] : [];
        }),
      );
      return lists.flat();
    },
    async installMarketSkill(skillId, versionId, agentId) {
      await run(installAgentSkill(request, { agentId, skillId, versionId }));
    },
  };
}
