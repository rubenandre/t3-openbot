import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { BadgeCheckIcon, CheckIcon, MessageCircleIcon, PlusIcon, PuzzleIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Spinner } from "../components/ui/spinner";
import { toastManager } from "../components/ui/toast";
import { randomUUID } from "../lib/utils";
import { useDebouncedValue } from "../state/queries";
import { OpenBotAvatar } from "./OpenBotAvatar";
import { OpenBotLoaded, OpenBotPills, OpenBotWidePage, showOpenBotError } from "./OpenBotPanel";
import { useOpenBotModule } from "./openBotEmbedModule";
import { useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotMarketDetail,
  OpenBotMarketItem,
  OpenBotMarketKind,
  OpenBotSnapshot,
} from "./openbot-api.types";

const SEARCH_DELAY_MS = 300;
const EVERY_CATEGORY = "all";

interface MarketProps {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
}

interface MoreItems {
  readonly id: string;
  readonly items: readonly OpenBotMarketItem[];
  readonly next: string | null;
}

/** Ready-made agents and skills from OpenBot's public catalog. */
export function OpenBotMarket({
  bridge,
  snapshot,
  kind: wantedKind,
}: MarketProps & { readonly kind: OpenBotMarketKind }) {
  const gt = useGT();
  const navigate = useNavigate();
  const { capabilities } = snapshot;
  const kinds = [
    ...(capabilities?.installAgents ? [{ id: "agent" as const, label: gt`Agents` }] : []),
    ...(capabilities?.installSkills ? [{ id: "skill" as const, label: gt`Skills` }] : []),
  ];
  const kind = kinds.some((entry) => entry.id === wantedKind)
    ? wantedKind
    : (kinds[0]?.id ?? "agent");
  const categories: Readonly<Record<string, string>> = {
    [EVERY_CATEGORY]: gt`All categories`,
    productivity: gt`Productivity`,
    documents: gt`Documents`,
    design: gt`Design`,
    research: gt`Research`,
    "data-analytics": gt`Data and analytics`,
    automation: gt`Automation`,
    coding: gt`Coding`,
    other: gt`Other`,
  };
  const [category, setCategory] = useState(EVERY_CATEGORY);
  const [text, setText] = useState("");
  const query = useDebouncedValue(text.trim(), SEARCH_DELAY_MS);
  const [opened, setOpened] = useState<OpenBotMarketItem | null>(null);
  const [more, setMore] = useState<MoreItems | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const id = [kind, category, query].join("|");
  const read = (next: string | null) =>
    bridge.features.listMarket(kind, query, category === EVERY_CATEGORY ? null : category, next);
  const list = useOpenBotData(id, 0, () => read(null));
  const extra = more?.id === id ? more : null;
  const next = extra ? extra.next : (list.data?.next ?? null);
  const items = list.data && [...list.data.items, ...(extra?.items ?? [])];
  const added = bridge.features.marketAgents();
  const loadMore = async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await read(next);
      setMore({ id, items: [...(extra?.items ?? []), ...page.items], next: page.next });
    } catch (error) {
      showOpenBotError(gt`Could not load more`, error);
    }
    setLoadingMore(false);
  };
  return (
    <OpenBotWidePage>
      <div className="flex flex-wrap items-center gap-2">
        <OpenBotPills
          label={gt`Marketplace`}
          items={kinds}
          current={kind}
          onSelect={(value) =>
            void navigate({ to: "/openbot", search: { view: "marketplace", id: value } })
          }
        />
        <span className="flex-1" />
        <Select
          value={category}
          items={categories}
          onValueChange={(value) => setCategory(value ?? EVERY_CATEGORY)}
        >
          <SelectTrigger size="sm" className="w-44" aria-label={gt`Category`}>
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {Object.entries(categories).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <div className="w-56">
          <Input
            type="search"
            size="sm"
            value={text}
            placeholder={gt`Search`}
            aria-label={gt`Search the marketplace`}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
      </div>
      <OpenBotLoaded source={{ ...list, data: items }} empty={gt`Nothing found.`}>
        {(entries) => (
          <div className="@container">
            <ul className="grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-3">
              {entries.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setOpened(item)}
                    className="flex h-full w-full cursor-pointer items-start gap-3 rounded-xl border border-border/80 bg-background/85 p-3 text-start outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <Picture item={item} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">
                          {item.name}
                        </span>
                        {item.verified ? <Verified /> : null}
                        {item.kind === "agent" && added[item.id] ? (
                          <CheckIcon
                            aria-label={gt`Added`}
                            className="ms-auto size-3.5 shrink-0 text-success-foreground"
                          />
                        ) : null}
                      </span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {item.summary}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </OpenBotLoaded>
      {next ? (
        <div className="flex justify-center">
          <Button
            type="button"
            size="sm"
            variant="ghost-muted"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? <Spinner size="sm" /> : null}
            <T>Show more</T>
          </Button>
        </div>
      ) : null}
      {opened ? (
        <Detail
          key={opened.id}
          bridge={bridge}
          snapshot={snapshot}
          item={opened}
          onClose={() => setOpened(null)}
        />
      ) : null}
    </OpenBotWidePage>
  );
}

function Verified() {
  const gt = useGT();
  return (
    <BadgeCheckIcon aria-label={gt`Verified`} className="size-3.5 shrink-0 text-muted-foreground" />
  );
}

function Picture({ item, size }: { readonly item: OpenBotMarketItem; readonly size: number }) {
  if (item.pictureUrl) {
    return (
      <img
        src={item.pictureUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className="shrink-0 rounded-lg object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  if (item.avatar) return <Plush {...item.avatar} size={size} />;
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
      style={{ width: size, height: size }}
    >
      <PuzzleIcon className="size-4" />
    </span>
  );
}

/** The face OpenBot gives an agent without a picture. */
function Plush({
  seed,
  hue,
  size,
}: {
  readonly seed: string;
  readonly hue: number | null;
  readonly size: number;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const module = useOpenBotModule();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts OpenBot's Solid avatar into a dedicated empty DOM node
  useEffect(() => {
    if (!module || !mountRef.current) return;
    const mounted = module.mountOpenBotPlush(mountRef.current, { seed, hue, size });
    return () => mounted.dispose();
  }, [module, seed, hue, size]);
  return <div ref={mountRef} className="shrink-0" style={{ width: size, height: size }} />;
}

function Detail({
  bridge,
  snapshot,
  item,
  onClose,
}: MarketProps & { readonly item: OpenBotMarketItem; readonly onClose: () => void }) {
  const gt = useGT();
  const detail = useOpenBotData(`${item.kind}:${item.id}`, 0, async () => [
    await bridge.features.readMarket(item.kind, item.id),
  ]);
  const [loaded] = detail.data ?? [];
  const { creator } = item;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <Picture item={item} size={44} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <DialogTitle>{item.name}</DialogTitle>
                {item.verified ? <Verified /> : null}
              </div>
              <p className="truncate text-xs text-muted-foreground tabular-nums">
                {gt`by ${{ creator }} · ${{ installs: item.installs.toLocaleString() }} installs`}
              </p>
            </div>
          </div>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4 text-sm">
            <p className="text-foreground">{item.summary}</p>
            <OpenBotLoaded source={detail} empty="">
              {([content]) => (content ? <Contents detail={content} /> : null)}
            </OpenBotLoaded>
          </div>
        </DialogPanel>
        <DialogFooter>
          {item.kind === "agent" ? (
            <AddAgent bridge={bridge} item={item} onClose={onClose} />
          ) : loaded ? (
            <AddSkill bridge={bridge} snapshot={snapshot} detail={loaded} />
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function Contents({ detail }: { readonly detail: OpenBotMarketDetail }) {
  const gt = useGT();
  return (
    <>
      {detail.skills.length > 0 ? (
        <Facts title={gt`Comes with skills`} values={detail.skills} />
      ) : null}
      {detail.routines.length > 0 ? (
        <Facts
          title={gt`Comes with routines`}
          values={detail.routines.map(({ name, active }) =>
            active ? gt`${{ name }} (on from the start)` : name,
          )}
        />
      ) : null}
      {detail.examplePrompt ? (
        <Facts title={gt`Try asking`} values={[detail.examplePrompt]} />
      ) : null}
      {detail.instructions ? (
        <div className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">{gt`Instructions`}</h3>
          <div className="max-h-72 overflow-y-auto rounded-xl border border-border/80 bg-background/85 px-3 py-2">
            <ChatMarkdown text={detail.instructions} cwd={undefined} headingLevelOffset={3} />
          </div>
        </div>
      ) : null}
    </>
  );
}

function Facts({ title, values }: { readonly title: string; readonly values: readonly string[] }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <p className="wrap-anywhere text-foreground">{values.join(", ")}</p>
    </div>
  );
}

function AddAgent({
  bridge,
  item,
  onClose,
}: {
  readonly bridge: OpenBotBridge;
  readonly item: OpenBotMarketItem;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  // One receipt for this window, so trying again after a lost answer cannot add the agent twice.
  const [receiptId] = useState(() => randomUUID());
  const [adding, setAdding] = useState(false);
  const existing = bridge.features.marketAgents()[item.id];
  const { name } = item;
  const open = (id: string) => {
    onClose();
    void navigate({ to: "/openbot", search: { kind: "agent", id } });
  };
  const add = async () => {
    setAdding(true);
    try {
      open(await bridge.features.installMarketAgent(item.id, receiptId));
    } catch (error) {
      showOpenBotError(gt`Could not add ${{ name }}`, error);
      setAdding(false);
    }
  };
  return existing && !adding ? (
    <Button type="button" variant="outline" onClick={() => open(existing)}>
      <MessageCircleIcon />
      <T>Open chat</T>
    </Button>
  ) : (
    <Button type="button" disabled={adding} onClick={() => void add()}>
      {adding ? <Spinner size="sm" /> : <PlusIcon />}
      <T>Add agent</T>
    </Button>
  );
}

function AddSkill({
  bridge,
  snapshot,
  detail,
}: MarketProps & { readonly detail: OpenBotMarketDetail }) {
  const gt = useGT();
  const skillId = detail.item.id;
  const { name } = detail.item;
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const owners = useOpenBotData(
    `${snapshot.activeHostId}:${skillId}`,
    snapshot.changes.skills,
    () => bridge.features.agentsWithSkill(skillId),
  );
  const add = async (agentId: string, agent: string) => {
    setAddingTo(agentId);
    try {
      await bridge.features.installMarketSkill(skillId, detail.versionId, agentId);
      toastManager.add({ type: "success", title: gt`${{ agent }} now has ${{ name }}` });
      owners.reload();
    } catch (error) {
      showOpenBotError(gt`Could not add ${{ name }}`, error);
    }
    setAddingTo(null);
  };
  return (
    <Menu>
      <MenuTrigger
        render={<Button type="button" disabled={addingTo !== null || owners.data === null} />}
      >
        {addingTo !== null ? <Spinner size="sm" /> : <PlusIcon />}
        <T>Add to a bot</T>
      </MenuTrigger>
      <MenuPopup align="end" className="w-60">
        {snapshot.agents.map((agent) => {
          const has = owners.data?.includes(agent.id) ?? false;
          return (
            <MenuItem key={agent.id} disabled={has} onClick={() => void add(agent.id, agent.name)}>
              <OpenBotAvatar agent={agent} size={20} showStatusBadge={false} />
              <span className="flex-1 truncate">{agent.name}</span>
              {has ? <CheckIcon aria-label={gt`Added`} /> : null}
            </MenuItem>
          );
        })}
      </MenuPopup>
    </Menu>
  );
}
