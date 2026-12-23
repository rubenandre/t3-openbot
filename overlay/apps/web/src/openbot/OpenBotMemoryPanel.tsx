import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { requestConfirmDialog } from "../confirmDialog";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Spinner } from "../components/ui/spinner";
import { Textarea } from "../components/ui/textarea";
import { useNowMinute } from "../hooks/useNowMinute";
import { useClientSettings } from "../hooks/useSettings";
import { cn } from "../lib/utils";
import { formatDayAwareTimestamp, formatShortTimestamp } from "../timestampFormat";
import { filterMemories, groupMemories, type MemoryAge, type MemorySource } from "./memoryGroups";
import {
  OpenBotLoaded,
  OpenBotPage,
  OpenBotPills,
  OpenBotRows,
  OpenBotSection,
  showOpenBotError,
} from "./OpenBotPanel";
import { useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotMemory,
  OpenBotOwner,
  OpenBotSnapshot,
} from "./openbot-api.types";

export function OpenBotMemoryPanel({
  bridge,
  snapshot,
  owner,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly owner: OpenBotOwner;
}) {
  const gt = useGT();
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<MemorySource>("all");
  // Re-renders when the day changes, so "Today" stays true.
  useNowMinute();
  const memories = useOpenBotData(
    `${snapshot.activeHostId}:${owner.kind}:${owner.id}`,
    snapshot.changes.memories,
    () => bridge.features.listMemories(owner),
  );
  const add = async () => {
    const text = draft.trim();
    if (!text || adding) return;
    setAdding(true);
    try {
      await bridge.features.saveMemory(owner, null, text);
      setDraft("");
      memories.reload();
    } catch (error) {
      showOpenBotError(gt`Could not save the memory`, error);
    }
    setAdding(false);
  };
  const all = memories.data ?? [];
  const learned = all.filter((memory) => memory.automatic).length;
  const mixed = learned > 0 && learned < all.length;
  // The pills are hidden when one of the two kinds runs out.
  const shown = filterMemories(all, mixed ? source : "all", search);
  const searching = search.trim() !== "";
  const ages: Record<MemoryAge, string> = {
    today: gt`Today`,
    yesterday: gt`Yesterday`,
    week: gt`Past 7 days`,
    month: gt`Past 30 days`,
    older: gt`Older`,
  };
  return (
    <OpenBotPage>
      <OpenBotSection
        title={gt`Memory`}
        action={
          all.length > 0 ? (
            <div className="-me-1 w-48">
              <Input
                type="search"
                size="sm"
                value={search}
                placeholder={gt`Search`}
                aria-label={gt`Search memories`}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          ) : null
        }
      >
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Input
            value={draft}
            placeholder={gt`Something it should always remember`}
            aria-label={gt`New memory`}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={!draft.trim() || adding}>
            {adding ? <Spinner size="sm" /> : null}
            <T>Add</T>
          </Button>
        </form>
        {mixed ? (
          <OpenBotPills
            label={gt`Filter memories`}
            items={[
              { id: "all", label: gt`All` },
              { id: "learned", label: gt`Learned on its own` },
              { id: "added", label: gt`Added by you` },
            ]}
            current={source}
            onSelect={setSource}
          />
        ) : null}
        <OpenBotLoaded
          source={{ ...memories, data: memories.data && shown }}
          empty={all.length > 0 ? gt`Nothing found.` : gt`Nothing remembered yet.`}
        >
          {(items) => (
            <div className="flex flex-col gap-4 pt-1">
              {groupMemories(items, new Date()).map(({ age, items: group }) => (
                <section key={age} className="flex flex-col gap-1.5">
                  <h3 className="flex items-baseline gap-2 px-1 text-xs font-medium text-muted-foreground">
                    {ages[age]}
                    <span className="font-normal tabular-nums">{group.length}</span>
                  </h3>
                  <OpenBotRows>
                    {group.map((memory) => (
                      <MemoryRow
                        key={memory.id}
                        bridge={bridge}
                        owner={owner}
                        memory={memory}
                        age={age}
                        searching={searching}
                        onChanged={memories.reload}
                      />
                    ))}
                  </OpenBotRows>
                </section>
              ))}
            </div>
          )}
        </OpenBotLoaded>
      </OpenBotSection>
    </OpenBotPage>
  );
}

function MemoryRow({
  bridge,
  owner,
  memory,
  age,
  searching,
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly owner: OpenBotOwner;
  readonly memory: OpenBotMemory;
  readonly age: MemoryAge;
  /** Shows the whole text, so the match is never cut off. */
  readonly searching: boolean;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  // The heading already says "Yesterday".
  const time =
    age === "yesterday"
      ? formatShortTimestamp(memory.updatedAt, format)
      : formatDayAwareTimestamp(memory.updatedAt, format, undefined, undefined, m);

  const save = async () => {
    const text = draft?.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      await bridge.features.saveMemory(owner, memory.id, text);
      setDraft(null);
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not save the memory`, error);
    }
    setSaving(false);
  };
  const remove = async () => {
    const sure = await requestConfirmDialog(gt`Forget this?`, { variant: "destructive" });
    if (!sure) return;
    try {
      await bridge.features.deleteMemory(owner, memory.id);
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not delete the memory`, error);
    }
  };

  if (draft !== null) {
    return (
      <li className="flex flex-col gap-2 p-3">
        <Textarea
          value={draft}
          rows={2}
          autoFocus
          aria-label={gt`Memory`}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" size="xs" variant="ghost" onClick={() => setDraft(null)}>
            <T>Cancel</T>
          </Button>
          <Button
            type="button"
            size="xs"
            disabled={!draft.trim() || saving}
            onClick={() => void save()}
          >
            <T>Save</T>
          </Button>
        </div>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-start gap-2 px-3 py-2 text-start text-sm outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ChevronRightIcon
          className={cn(
            "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-90",
          )}
        />
        <span
          className={cn(
            "min-w-0 flex-1 text-foreground",
            open || searching ? "whitespace-pre-wrap wrap-anywhere" : "truncate",
          )}
        >
          {memory.text}
        </span>
        <span className="shrink-0 text-xs leading-5 text-muted-foreground tabular-nums">
          {time}
        </span>
      </button>
      {open ? (
        <div className="flex items-center gap-1 pe-2 pb-2 ps-9">
          <span className="min-w-0 flex-1 text-xs text-muted-foreground">
            {memory.automatic ? gt`Learned on its own` : gt`Added by you`}
          </span>
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            onClick={() => setDraft(memory.text)}
          >
            <PencilIcon />
            <T>Edit</T>
          </Button>
          <Button type="button" size="xs" variant="ghost-destructive" onClick={() => void remove()}>
            <Trash2Icon />
            <T>Delete</T>
          </Button>
        </div>
      ) : null}
    </li>
  );
}
