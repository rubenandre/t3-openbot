import {
  DASHBOARD_LIMITS,
  type DashboardCard,
  type DashboardPageSummary,
  dashboardPageActionId,
  dashboardSizeFits,
  decodeDashboardPageList,
  decodeDashboardPageView,
  decodeDashboardSnapshot,
  parseDashboardStats,
} from "@openbot/contracts/ipc";
import { isChatChartLanguage, parseChatChart } from "@openbot/contracts/chat-chart";
import { chatVisualDocument, chatVisualStaticDocument } from "@openbot/contracts/chat-visual";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { TEAM_API_ROUTES } from "@openbot/contracts/team-api-routes";
import { DASHBOARD_PAGES_ROUTES } from "@openbot/contracts/team-protocol/dashboard-pages-v1";
import { DASHBOARD_ROUTES } from "@openbot/contracts/team-protocol/dashboard-v1";
import type { TeamApiRequest } from "@openbot/team-client/team-api-requests";
import { markdownBlocks } from "@openbot/ui/features/conversation/MarkdownMessageText";
import { currentText } from "@openbot/ui/text";

import type {
  OpenBotDashboardCard,
  OpenBotDashboardPage,
  OpenBotDashboardSize,
  OpenBotFeatures,
  OpenBotPageAction,
  OpenBotPagePart,
} from "./types";

const ACTION_LINK = /\[([^\]\n]+)\]\((action:[^)\s]+)(?:\s+"([^"\n]*)")?\)/gu;
const TRAILING_ACTIONS = /(?:\s*\[[^\]\n]+\]\(action:[^)\s]+(?:\s+"[^"\n]*")?\))+\s*$/u;
const LIST_ITEM = /^(?:[-*+]|\d+[.)])\s+/u;
const SUBHEADING = /^#{3,}/u;

type Part<Kind extends OpenBotPagePart["kind"]> = Extract<OpenBotPagePart, { kind: Kind }>;

function cardSizes(card: DashboardCard): OpenBotDashboardSize[] {
  const sizes: OpenBotDashboardSize[] = [];
  for (let rows = 1; rows <= DASHBOARD_LIMITS.rows; rows += 1) {
    for (let cols = 1; cols <= DASHBOARD_LIMITS.columns; cols += 1) {
      if (dashboardSizeFits(card.body, cols, rows)) sizes.push({ cols, rows });
    }
  }
  return sizes.toSorted((left, right) => left.cols * left.rows - right.cols * right.rows);
}

function mapCard(card: DashboardCard): OpenBotDashboardCard {
  const { id, agentId, title, body, cols, rows, updatedAt } = card;
  return {
    id,
    agentId,
    title,
    body: body as OpenBotDashboardCard["body"],
    cols,
    rows,
    updatedAt,
    stale: card.refresh?.failure !== undefined,
    sizes: cardSizes(card),
  };
}

function mapPage(
  page: Omit<DashboardPageSummary, "html">,
  mainPageId: string | undefined,
): OpenBotDashboardPage {
  return {
    id: page.id,
    agentId: page.agentId,
    title: page.title,
    main: page.id === mainPageId,
    sources: page.sources ?? [],
    nextRefreshAt: page.nextRefreshAt ?? null,
    publicUrl: page.publicUrl ?? null,
    updatedAt: page.updatedAt,
  };
}

function pageActions(text: string): OpenBotPageAction[] {
  return [...text.matchAll(ACTION_LINK)].flatMap(([, label = "", href = "", style]) => {
    const id = dashboardPageActionId(href);
    return id === null ? [] : [{ id, label, primary: style === "primary" }];
  });
}

/** The parts of a page T3 Code draws itself; everything else stays Markdown. */
function pageParts(markdown: string): OpenBotPagePart[] {
  const { blocks, definitions } = markdownBlocks(markdown);
  const parts: OpenBotPagePart[] = [];
  let heading = "";
  // Links such as [text][ref] need their definitions in the same Markdown.
  const linked = (text: string) => (definitions ? `${text}\n\n${definitions}` : text);
  const item = (id: string, raw: string): Part<"item"> | null => {
    const match = TRAILING_ACTIONS.exec(raw);
    if (!match) return null;
    const actions = pageActions(match[0]);
    if (actions.length === 0) return null;
    return {
      kind: "item",
      id,
      text: linked(raw.slice(0, match.index).trim()),
      actions,
      context: heading ? `${heading}\n\n${raw}` : raw,
    };
  };
  blocks.forEach((block, index) => {
    const id = `part-${index}`;
    if (block.type === "heading" && !SUBHEADING.test(block.raw)) heading = block.raw;
    if (block.type === "code" && block.lang === "stats") {
      const tiles = parseDashboardStats(block.text).map((tile) => ({
        value: tile.value,
        label: tile.label,
        note: tile.note ?? "",
        tone: tile.tone ?? null,
      }));
      if (tiles.length > 0) parts.push({ kind: "stats", id, tiles });
      return;
    }
    if (block.type === "code" && isChatChartLanguage(block.lang)) {
      const spec = parseChatChart(block.text, block.lang);
      if (spec) {
        const source =
          block.lang === "chart"
            ? block.text
            : `type: ${block.lang?.split(/\s/u)[0]}\n${block.text}`;
        parts.push({ kind: "chart", id, source, title: spec.title });
        return;
      }
    }
    if (block.type === "paragraph") {
      const asked = item(id, block.raw);
      if (asked) return void parts.push(asked);
    }
    if (block.type === "list") {
      const items = block.raw
        .split("\n")
        .map((line, at) =>
          LIST_ITEM.test(line) ? item(`${id}-${at}`, line.replace(LIST_ITEM, "")) : null,
        );
      if (items.every((entry) => entry !== null)) return void parts.push(...items);
    }
    const last = parts.at(-1);
    if (last?.kind === "markdown") {
      parts[parts.length - 1] = { ...last, text: `${last.text}\n\n${block.raw}` };
    } else parts.push({ kind: "markdown", id, text: block.raw });
  });
  return parts.map((part) =>
    part.kind === "markdown" ? { ...part, text: linked(part.text) } : part,
  );
}

/**
 * A page a bot wrote as HTML, ready for a sandboxed frame. Without `run` its scripts and requests
 * stay off, as in OpenBot.
 */
export function dashboardPageDocument(
  html: string,
  colorScheme: "light" | "dark",
  run: boolean,
): string {
  const options = { appearance: colorScheme };
  return run ? chatVisualDocument(html, options) : chatVisualStaticDocument(html, options);
}

type DashboardFeatures = Pick<
  OpenBotFeatures,
  | "listDashboardCards"
  | "changeDashboard"
  | "refreshDashboardCard"
  | "listDashboardPages"
  | "readDashboardPage"
  | "removeDashboardPage"
  | "setMainDashboardPage"
  | "askAboutDashboardPage"
>;

export function createDashboardFeatures(request: TeamApiRequest): DashboardFeatures {
  const tell = async (agentId: string, text: string) => {
    await request("POST", TEAM_API_ROUTES.agent.messages(agentId), () => undefined, {
      text,
      attachmentDraftIds: [],
      replyToMessageId: null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      clientMessageId: crypto.randomUUID(),
    });
  };
  const listPages = () => request("POST", DASHBOARD_PAGES_ROUTES.list, decodeDashboardPageList, {});
  return {
    async listDashboardCards() {
      const { cards } = await request("POST", DASHBOARD_ROUTES.read, decodeDashboardSnapshot, {});
      return cards.map(mapCard);
    },
    async changeDashboard(change) {
      await request("POST", DASHBOARD_ROUTES.actions, decodeDashboardSnapshot, { ...change });
    },
    refreshDashboardCard: (card) =>
      tell(
        card.agentId,
        currentText().t("dashboard.askUpdate.prompt", { title: card.title, id: card.id }),
      ),
    async listDashboardPages() {
      const { pages, mainPageId } = await listPages();
      return pages
        .map((page) => mapPage(page, mainPageId))
        .toSorted((left, right) => Number(right.main) - Number(left.main));
    },
    async readDashboardPage(pageId) {
      const page = await request(
        "POST",
        DASHBOARD_PAGES_ROUTES.read,
        (value) =>
          isDynamicRecord(value) && value.page !== null
            ? decodeDashboardPageView(value.page)
            : null,
        { pageId },
      );
      if (!page) return null;
      return {
        page: mapPage(page, undefined),
        html: page.html ?? null,
        parts: page.html === undefined ? pageParts(page.markdown ?? "") : [],
      };
    },
    async removeDashboardPage(pageId) {
      await request("POST", DASHBOARD_PAGES_ROUTES.actions, decodeDashboardPageList, {
        type: "remove",
        pageId,
      });
    },
    async setMainDashboardPage(pageId) {
      await request("POST", DASHBOARD_PAGES_ROUTES.actions, decodeDashboardPageList, {
        type: "set-main",
        pageId,
      });
    },
    async askAboutDashboardPage(page, ask) {
      const { id, title } = page;
      if ("request" in ask) {
        await tell(
          page.agentId,
          currentText().t("dashboard.doc.prompt.ask", { title, id, request: ask.request }),
        );
        return;
      }
      const choice = currentText().t("dashboard.doc.prompt.choice", {
        choice: ask.choice.label,
        action: ask.choice.id,
      });
      const notes = currentText().t("dashboard.doc.prompt.part", {
        block: ask.context,
        notes: choice,
      });
      await tell(page.agentId, currentText().t("dashboard.doc.prompt.notes", { title, id, notes }));
    },
  };
}
