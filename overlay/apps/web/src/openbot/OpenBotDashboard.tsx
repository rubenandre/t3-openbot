import { useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  MessageCircleIcon,
  PlayIcon,
  RefreshCwIcon,
  SendIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../components/ui/menu";
import { Spinner } from "../components/ui/spinner";
import { toastManager } from "../components/ui/toast";
import { requestConfirmDialog } from "../confirmDialog";
import { useClientSettings } from "../hooks/useSettings";
import { useRenderedAppearance } from "../hooks/useTheme";
import { cn } from "../lib/utils";
import { formatDayAwareTimestamp, formatUpcomingTimestamp } from "../timestampFormat";
import { OpenBotChart } from "./OpenBotChart";
import { OpenBotLoaded, OpenBotPills, OpenBotWidePage, showOpenBotError } from "./OpenBotPanel";
import { openExternalUrl, useOpenBotModule } from "./openBotEmbedModule";
import { useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotDashboardCard,
  OpenBotDashboardCardBody,
  OpenBotDashboardChange,
  OpenBotDashboardPage,
  OpenBotDashboardPageContent,
  OpenBotPageAction,
  OpenBotPagePart,
  OpenBotSnapshot,
} from "./openbot-api.types";

const CARDS = "cards";
const ROW_HEIGHT = 136;
const ROW_GAP = 8;
/** What a card's title and padding take from its height. */
const CARD_CHROME = 60;
const PAGE_CHART_HEIGHT = 240;
/** Two columns while the window is narrow, OpenBot's four once they fit. */
const COLUMN_CLASS: Readonly<Record<number, string>> = {
  1: "col-span-1",
  2: "col-span-2",
  3: "col-span-2 @2xl:col-span-3",
  4: "col-span-2 @2xl:col-span-4",
};

interface DashboardProps {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
}

/** The numbers, charts and pages the bots keep up to date. */
export function OpenBotDashboard({
  bridge,
  snapshot,
  pageId,
}: DashboardProps & { readonly pageId: string | null }) {
  const gt = useGT();
  const navigate = useNavigate();
  const id = snapshot.activeHostId ?? "";
  const version = snapshot.changes.dashboard;
  const cards = useOpenBotData(id, version, () => bridge.features.listDashboardCards());
  const hasPages = snapshot.capabilities?.dashboardPages ?? false;
  const pages = useOpenBotData(hasPages ? id : null, version, () =>
    bridge.features.listDashboardPages(),
  );
  const list = pages.data ?? [];
  const waiting = hasPages && pages.data === null && pages.error === null;
  const chosen = list.find((page) => page.id === pageId) ?? null;
  // Without a choice: the main page, else the cards, else the newest page.
  const page =
    pageId === CARDS
      ? null
      : (chosen ??
        list.find((entry) => entry.main) ??
        (cards.data?.length === 0 ? (list[0] ?? null) : null));
  const select = (next: string) =>
    void navigate({ to: "/openbot", search: { view: "dashboard", id: next } });
  if (waiting) return <Loading />;
  return (
    <OpenBotWidePage>
      {list.length > 0 ? (
        <OpenBotPills
          label={gt`Dashboards`}
          current={page?.id ?? CARDS}
          items={[
            ...(cards.data?.length === 0 ? [] : [{ id: CARDS, label: gt`Cards` }]),
            ...list.map((entry) => ({ id: entry.id, label: entry.title })),
          ]}
          onSelect={select}
        />
      ) : null}
      {page ? (
        <DashboardPage
          key={page.id}
          bridge={bridge}
          snapshot={snapshot}
          page={page}
          onRemoved={() => select(CARDS)}
        />
      ) : (
        <OpenBotLoaded
          source={cards}
          empty={gt`Nothing here yet. Ask a bot: “Put this week's sales on my dashboard and update it every morning.”`}
        >
          {(items) => (
            <Cards bridge={bridge} snapshot={snapshot} cards={items} onChanged={cards.reload} />
          )}
        </OpenBotLoaded>
      )}
    </OpenBotWidePage>
  );
}

function Loading() {
  const gt = useGT();
  return (
    <div role="status" className="flex flex-1 justify-center py-10 text-muted-foreground">
      <Spinner size="sm" aria-label={gt`Loading`} />
    </div>
  );
}

function Cards({
  bridge,
  snapshot,
  cards,
  onChanged,
}: DashboardProps & {
  readonly cards: readonly OpenBotDashboardCard[];
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const change = async (next: OpenBotDashboardChange) => {
    try {
      await bridge.features.changeDashboard(next);
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not change the dashboard`, error);
    }
  };
  return (
    <div className="@container">
      <ul
        className="grid grid-flow-dense grid-cols-2 @2xl:grid-cols-4"
        style={{ gridAutoRows: ROW_HEIGHT, gap: ROW_GAP }}
      >
        {cards.map((card, index) => (
          <Card
            key={card.id}
            bridge={bridge}
            card={card}
            agentName={agentName(snapshot, card.agentId)}
            // Moving puts a card in front of another one; past the last is null.
            before={index > 0 ? (cards[index - 1]?.id ?? null) : undefined}
            after={index < cards.length - 1 ? (cards[index + 2]?.id ?? null) : undefined}
            onChange={change}
          />
        ))}
      </ul>
    </div>
  );
}

function agentName(snapshot: OpenBotSnapshot, agentId: string): string {
  return snapshot.agents.find((agent) => agent.id === agentId)?.name ?? "OpenBot";
}

function Card({
  bridge,
  card,
  agentName: name,
  before,
  after,
  onChange,
}: {
  readonly bridge: OpenBotBridge;
  readonly card: OpenBotDashboardCard;
  readonly agentName: string;
  readonly before: string | null | undefined;
  readonly after: string | null | undefined;
  readonly onChange: (change: OpenBotDashboardChange) => Promise<void>;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const { title } = card;
  const time = formatDayAwareTimestamp(card.updatedAt, format, undefined, undefined, m);
  const refresh = async () => {
    try {
      await bridge.features.refreshDashboardCard(card);
      toastManager.add({ type: "success", title: gt`Asked ${{ name }} for new data` });
    } catch (error) {
      showOpenBotError(gt`Could not ask ${{ name }}`, error);
    }
  };
  const remove = async () => {
    const sure = await requestConfirmDialog(gt`Remove “${{ title }}” from the dashboard?`, {
      variant: "destructive",
    });
    if (sure) await onChange({ type: "remove", cardId: card.id });
  };
  return (
    <li
      className={cn(
        "group/card relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-xl border border-border/80 bg-background/85 p-3",
        COLUMN_CLASS[card.cols],
      )}
      style={{ gridRow: `span ${card.rows}` }}
    >
      <div className="flex h-5 shrink-0 items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
          {title}
        </h3>
        {card.stale ? (
          <span className="shrink-0 text-xs text-warning-foreground">{gt`Not updated`}</span>
        ) : null}
        <span className="opacity-0 transition-opacity group-hover/card:opacity-100 has-focus-visible:opacity-100 has-data-popup-open:opacity-100 pointer-coarse:opacity-100">
          <Menu>
            <MenuTrigger
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={gt`Options for ${{ title }}`}
                />
              }
            >
              <EllipsisIcon />
            </MenuTrigger>
            <MenuPopup align="end" className="w-56">
              <MenuItem onClick={() => void refresh()}>
                <RefreshCwIcon />
                {gt`Ask ${{ name }} to update it`}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                disabled={before === undefined}
                onClick={() =>
                  void onChange({ type: "move", cardId: card.id, beforeCardId: before ?? null })
                }
              >
                <ArrowLeftIcon />
                <T>Move back</T>
              </MenuItem>
              <MenuItem
                disabled={after === undefined}
                onClick={() =>
                  void onChange({ type: "move", cardId: card.id, beforeCardId: after ?? null })
                }
              >
                <ArrowRightIcon />
                <T>Move forward</T>
              </MenuItem>
              <MenuSeparator />
              <MenuGroup>
                <MenuGroupLabel>{gt`Size`}</MenuGroupLabel>
                <MenuRadioGroup
                  value={`${card.cols}x${card.rows}`}
                  onValueChange={(value) => {
                    const size = card.sizes.find(
                      (entry) => `${entry.cols}x${entry.rows}` === value,
                    );
                    if (size) void onChange({ type: "resize", cardId: card.id, ...size });
                  }}
                  className="grid grid-cols-2"
                >
                  {card.sizes.map(({ cols, rows }) => (
                    <MenuRadioItem key={`${cols}x${rows}`} value={`${cols}x${rows}`}>
                      {`${cols} × ${rows}`}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
              </MenuGroup>
              <MenuSeparator />
              <p className="px-2 py-1 text-xs text-muted-foreground">{gt`${{ name }} · ${{ time }}`}</p>
              <MenuItem variant="destructive" onClick={() => void remove()}>
                <Trash2Icon />
                <T>Remove</T>
              </MenuItem>
            </MenuPopup>
          </Menu>
        </span>
      </div>
      <CardBody
        body={card.body}
        title={title}
        height={card.rows * ROW_HEIGHT + (card.rows - 1) * ROW_GAP - CARD_CHROME}
        narrow={card.cols === 1}
        legend={card.rows > 1}
      />
    </li>
  );
}

function CardBody({
  body,
  title,
  height,
  narrow,
  legend,
}: {
  readonly body: OpenBotDashboardCardBody;
  readonly title: string;
  readonly height: number;
  readonly narrow: boolean;
  readonly legend: boolean;
}) {
  switch (body.kind) {
    case "chart":
      return (
        <div className="min-h-0 flex-1 overflow-auto">
          <OpenBotChart
            source={body.source}
            title={title}
            height={height}
            narrow={narrow}
            legend={legend}
          />
        </div>
      );
    case "text":
      return (
        <div className="min-h-0 flex-1 overflow-y-auto text-sm">
          <ChatMarkdown text={body.text} cwd={undefined} headingLevelOffset={3} />
        </div>
      );
    case "numbers":
      return (
        <dl className="flex min-h-0 flex-1 flex-wrap content-center items-center gap-x-6 gap-y-2">
          {body.items.map((item) => (
            <div key={item.label} className="flex min-w-0 flex-1 flex-col-reverse">
              <dt className="truncate text-xs text-muted-foreground">{item.label}</dt>
              <dd className="truncate text-xl font-semibold text-foreground tabular-nums">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      );
    case "stat":
      return (
        <div className="flex min-h-0 flex-1 items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="truncate text-2xl font-semibold text-foreground tabular-nums">
              {body.value}
            </p>
            {body.change ? (
              <p className={cn("truncate text-xs", toneClass(body.change.tone))}>
                {body.change.direction === "up"
                  ? "↑ "
                  : body.change.direction === "down"
                    ? "↓ "
                    : ""}
                {body.change.text}
              </p>
            ) : null}
            {body.caption ? (
              <p className="truncate text-xs text-muted-foreground">{body.caption}</p>
            ) : null}
            {body.progress ? (
              <Progress value={body.progress.value} max={body.progress.max} />
            ) : null}
          </div>
          {body.trend ? <Trend values={body.trend} /> : null}
        </div>
      );
  }
}

function toneClass(tone: "good" | "bad" | "neutral" | null): string {
  return tone === "good"
    ? "text-success-foreground"
    : tone === "bad"
      ? "text-destructive-foreground"
      : "text-muted-foreground";
}

function Progress({ value, max }: { readonly value: number; readonly max: number }) {
  const share = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(share)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="mt-2 h-1.5 w-32 max-w-full overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
    </div>
  );
}

const TREND_WIDTH = 100;
const TREND_HEIGHT = 32;

function Trend({ values }: { readonly values: readonly number[] }) {
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const points = values
    .map((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * TREND_WIDTH;
      const y = TREND_HEIGHT - 2 - ((value - low) / span) * (TREND_HEIGHT - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${TREND_WIDTH} ${TREND_HEIGHT}`}
      preserveAspectRatio="none"
      className="h-10 max-w-40 min-w-0 flex-1 text-primary"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function DashboardPage({
  bridge,
  snapshot,
  page,
  onRemoved,
}: DashboardProps & {
  readonly page: OpenBotDashboardPage;
  readonly onRemoved: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const content = useOpenBotData(
    `${snapshot.activeHostId}:${page.id}`,
    `${snapshot.changes.dashboard}:${page.updatedAt}`,
    async () => {
      const found = await bridge.features.readDashboardPage(page.id);
      return found ? [found] : [];
    },
  );
  const { title, publicUrl } = page;
  const name = agentName(snapshot, page.agentId);
  const time = formatDayAwareTimestamp(page.updatedAt, format, undefined, undefined, m);
  const next = page.nextRefreshAt
    ? formatUpcomingTimestamp(page.nextRefreshAt, format, undefined, undefined, m)
    : null;
  const act = async (action: () => Promise<void>, after?: () => void) => {
    try {
      await action();
      after?.();
    } catch (error) {
      showOpenBotError(gt`Could not change “${{ title }}”`, error);
    }
  };
  const remove = async () => {
    const sure = await requestConfirmDialog(gt`Delete the page “${{ title }}”?`, {
      variant: "destructive",
    });
    if (sure) await act(() => bridge.features.removeDashboardPage(page.id), onRemoved);
  };
  return (
    <>
      <div className="flex items-start gap-3 px-1">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {[
              gt`${{ name }} · Updated ${{ time }}`,
              next ? gt`Next ${{ next }}` : null,
              page.sources.length > 0 ? page.sources.join(", ") : null,
            ]
              .filter((part) => part !== null)
              .join(" · ")}
          </p>
        </div>
        <Menu>
          <MenuTrigger
            render={
              <Button
                type="button"
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`Options for ${{ title }}`}
              />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup align="end" className="w-56">
            <MenuItem
              onClick={() =>
                void navigate({ to: "/openbot", search: { kind: "agent", id: page.agentId } })
              }
            >
              <MessageCircleIcon />
              {gt`Chat with ${{ name }}`}
            </MenuItem>
            {publicUrl ? (
              <MenuItem onClick={() => openExternalUrl(publicUrl)}>
                <ExternalLinkIcon />
                <T>Open public link</T>
              </MenuItem>
            ) : null}
            {page.main ? null : (
              <MenuItem
                onClick={() => void act(() => bridge.features.setMainDashboardPage(page.id))}
              >
                <StarIcon />
                <T>Open this page first</T>
              </MenuItem>
            )}
            <MenuSeparator />
            <MenuItem variant="destructive" onClick={() => void remove()}>
              <Trash2Icon />
              <T>Delete page</T>
            </MenuItem>
          </MenuPopup>
        </Menu>
      </div>
      <OpenBotLoaded source={content} empty={gt`This page is gone.`}>
        {([loaded]) =>
          loaded ? (
            loaded.html === null ? (
              <PageParts bridge={bridge} page={page} parts={loaded.parts} agentName={name} />
            ) : (
              <HtmlPage content={loaded} html={loaded.html} />
            )
          ) : null
        }
      </OpenBotLoaded>
      <AskAboutPage bridge={bridge} page={page} agentName={name} />
    </>
  );
}

function PageParts({
  bridge,
  page,
  parts,
  agentName: name,
}: {
  readonly bridge: OpenBotBridge;
  readonly page: OpenBotDashboardPage;
  readonly parts: OpenBotDashboardPageContent["parts"];
  readonly agentName: string;
}) {
  const gt = useGT();
  // Buttons already pressed on this version of the page; the bot writes a new one when it is done.
  const [pressed, setPressed] = useState<Readonly<Record<string, string>>>({});
  const press = async (
    part: Extract<OpenBotPagePart, { kind: "item" }>,
    action: OpenBotPageAction,
  ) => {
    const key = `${page.updatedAt}:${part.id}`;
    setPressed((current) => ({ ...current, [key]: action.id }));
    try {
      await bridge.features.askAboutDashboardPage(page, { choice: action, context: part.context });
      toastManager.add({ type: "success", title: gt`${{ name }} is on it` });
    } catch (error) {
      setPressed(({ [key]: _, ...rest }) => rest);
      showOpenBotError(gt`Could not tell ${{ name }}`, error);
    }
  };
  return (
    <div className="@container flex flex-col gap-4">
      {groupCharts(parts).map((group) => {
        const [part] = group;
        if (!part) return null;
        if (part.kind === "chart") {
          return (
            <div key={part.id} className={cn("grid gap-3", group.length > 1 && "@2xl:grid-cols-2")}>
              {group.map((chart) =>
                chart.kind === "chart" ? (
                  <figure
                    key={chart.id}
                    className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/80 bg-background/85 p-3"
                  >
                    {chart.title ? (
                      <figcaption className="text-xs font-medium text-muted-foreground">
                        {chart.title}
                      </figcaption>
                    ) : null}
                    <OpenBotChart
                      source={chart.source}
                      title={chart.title}
                      height={PAGE_CHART_HEIGHT}
                    />
                  </figure>
                ) : null,
              )}
            </div>
          );
        }
        if (part.kind === "stats") return <Stats key={part.id} tiles={part.tiles} />;
        if (part.kind === "markdown") {
          return (
            <div key={part.id} className="px-1">
              <ChatMarkdown text={part.text} cwd={undefined} headingLevelOffset={2} />
            </div>
          );
        }
        const chosen = pressed[`${page.updatedAt}:${part.id}`];
        return (
          <div
            key={part.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border/80 bg-background/85 px-4 py-2.5"
          >
            <div className="min-w-60 flex-1">
              <ChatMarkdown text={part.text} cwd={undefined} headingLevelOffset={2} />
            </div>
            <div className="flex flex-wrap gap-2">
              {part.actions.map((action) => (
                <Button
                  key={action.id}
                  type="button"
                  size="xs"
                  variant={action.primary ? "default" : "outline"}
                  disabled={chosen !== undefined}
                  onClick={() => void press(part, action)}
                >
                  {chosen === action.id ? <Spinner size="sm" /> : null}
                  {action.label}
                </Button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Neighbouring charts share a row, two at a time. */
function groupCharts(parts: readonly OpenBotPagePart[]): OpenBotPagePart[][] {
  const groups: OpenBotPagePart[][] = [];
  for (const part of parts) {
    const last = groups.at(-1);
    if (part.kind === "chart" && last?.[0]?.kind === "chart" && last.length < 2) last.push(part);
    else groups.push([part]);
  }
  return groups;
}

function Stats({
  tiles,
}: {
  readonly tiles: Extract<OpenBotPagePart, { kind: "stats" }>["tiles"];
}) {
  return (
    <dl className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
      {tiles.map((tile) => (
        <div
          key={`${tile.label}:${tile.value}`}
          className="flex min-w-0 flex-col rounded-xl border border-border/80 bg-background/85 p-3"
        >
          <dt className="order-2 truncate text-xs text-muted-foreground">{tile.label}</dt>
          <dd className="truncate text-xl font-semibold text-foreground tabular-nums">
            {tile.value}
          </dd>
          {tile.note ? (
            <dd className={cn("order-3 truncate text-xs", toneClass(tile.tone))}>{tile.note}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

function HtmlPage({
  content,
  html,
}: {
  readonly content: OpenBotDashboardPageContent;
  readonly html: string;
}) {
  const gt = useGT();
  const module = useOpenBotModule();
  const appearance = useRenderedAppearance();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [run, setRun] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- window message listener for links pressed inside the frame
  useEffect(() => {
    if (!module) return;
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      // Only while the reader is using this frame, so a page cannot open links on its own.
      if (document.activeElement !== frame || !navigator.userActivation.isActive) return;
      const url = module.dashboardPageLink(event.data);
      if (url) openExternalUrl(url);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [module]);
  return (
    <div className="flex flex-col gap-2">
      {run ? null : (
        <div className="flex items-center gap-3 px-1 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1">
            <T>Scripts on this page are off.</T>
          </span>
          <Button type="button" size="xs" variant="outline" onClick={() => setRun(true)}>
            <PlayIcon />
            <T>Run page</T>
          </Button>
        </div>
      )}
      {module ? (
        <iframe
          // A frame reads its sandbox only while it loads.
          key={run ? "run" : "static"}
          ref={frameRef}
          title={content.page.title || gt`Dashboard page`}
          sandbox={run ? "allow-scripts allow-forms" : ""}
          referrerPolicy="no-referrer"
          srcDoc={module.dashboardPageDocument(html, appearance, run)}
          className="h-[70dvh] w-full rounded-xl border border-border/80"
        />
      ) : null}
    </div>
  );
}

function AskAboutPage({
  bridge,
  page,
  agentName: name,
}: {
  readonly bridge: OpenBotBridge;
  readonly page: OpenBotDashboardPage;
  readonly agentName: string;
}): ReactNode {
  const gt = useGT();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const send = async () => {
    const request = draft.trim();
    if (!request || sending) return;
    setSending(true);
    try {
      await bridge.features.askAboutDashboardPage(page, { request });
      setDraft("");
      toastManager.add({ type: "success", title: gt`${{ name }} is on it` });
    } catch (error) {
      showOpenBotError(gt`Could not tell ${{ name }}`, error);
    }
    setSending(false);
  };
  return (
    <form
      className="mt-auto flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Input
        value={draft}
        placeholder={gt`Ask ${{ name }} to change this page`}
        aria-label={gt`Ask ${{ name }} to change this page`}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button
        type="submit"
        size="icon"
        variant="outline"
        aria-label={gt`Send`}
        disabled={!draft.trim() || sending}
      >
        {sending ? <Spinner size="sm" /> : <SendIcon />}
      </Button>
    </form>
  );
}
