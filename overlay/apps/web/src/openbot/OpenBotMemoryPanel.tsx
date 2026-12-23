import { T, useGT, useMessages } from "gt-react";
import { PencilIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { requestConfirmDialog } from "../confirmDialog";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Spinner } from "../components/ui/spinner";
import { Textarea } from "../components/ui/textarea";
import { useClientSettings } from "../hooks/useSettings";
import { formatDayAwareTimestamp } from "../timestampFormat";
import {
  OpenBotLoaded,
  OpenBotPage,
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
  return (
    <OpenBotPage>
      <OpenBotSection title={gt`Memory`}>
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
        <OpenBotLoaded source={memories} empty={gt`Nothing remembered yet.`}>
          {(items) => (
            <OpenBotRows>
              {items.map((memory) => (
                <MemoryRow
                  key={memory.id}
                  bridge={bridge}
                  owner={owner}
                  memory={memory}
                  onChanged={memories.reload}
                />
              ))}
            </OpenBotRows>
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
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly owner: OpenBotOwner;
  readonly memory: OpenBotMemory;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const time = formatDayAwareTimestamp(memory.updatedAt, format, undefined, undefined, m);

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
    <li className="group/row flex items-start gap-3 py-2.5 ps-4 pe-2">
      <span className="min-w-0 flex-1">
        <span className="block text-sm whitespace-pre-wrap wrap-anywhere text-foreground">
          {memory.text}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
          {memory.automatic ? gt`Learned on its own · ${{ time }}` : time}
        </span>
      </span>
      <span className="flex shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100">
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Edit memory`}
          onClick={() => setDraft(memory.text)}
        >
          <PencilIcon />
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-destructive"
          aria-label={gt`Delete memory`}
          onClick={() => void remove()}
        >
          <Trash2Icon />
        </Button>
      </span>
    </li>
  );
}
