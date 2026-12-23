import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { PinIcon, SearchIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { Spinner } from "../components/ui/spinner";
import { useClientSettings } from "../hooks/useSettings";
import { useDebouncedValue } from "../state/queries";
import { formatDayAwareTimestamp } from "../timestampFormat";
import { OpenBotAvatar } from "./OpenBotAvatar";
import { useOpenBotData } from "./useOpenBotData";
import type { OpenBotBridge, OpenBotSnapshot } from "./openbot-api.types";

const MIN_QUERY = 2;
const SEARCH_DELAY_MS = 200;

function useOpenMessage() {
  const navigate = useNavigate();
  return (agentId: string, taskId: string | null, messageId: string) =>
    void navigate({
      to: "/openbot",
      search: {
        kind: "agent",
        id: agentId,
        ...(taskId ? { task: taskId } : {}),
        message: messageId,
      },
    });
}

function MessageRow({
  icon,
  title,
  text,
  createdAt,
  onOpen,
}: {
  readonly icon?: ReactNode;
  readonly title: string;
  readonly text: string;
  readonly createdAt: string;
  readonly onOpen: () => void;
}) {
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-start outline-none hover:bg-accent focus-visible:bg-accent"
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm font-medium text-foreground">{title}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {formatDayAwareTimestamp(createdAt, format, undefined, undefined, m)}
            </span>
          </span>
          <span className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{text}</span>
        </span>
      </button>
    </li>
  );
}

function Note({ children }: { readonly children: ReactNode }) {
  return <p className="px-2 py-3 text-center text-xs text-muted-foreground">{children}</p>;
}

/** Finds messages in every bot's chats and threads. */
export function OpenBotSearch({
  bridge,
  snapshot,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
}) {
  const gt = useGT();
  const openMessage = useOpenMessage();
  const [open, setOpen] = useState(false);
  // Read again on each opening; results stay in place while the popover closes.
  const [openings, setOpenings] = useState(0);
  const [text, setText] = useState("");
  const query = useDebouncedValue(text.trim(), SEARCH_DELAY_MS);
  const hits = useOpenBotData(query.length >= MIN_QUERY ? query : null, openings, () =>
    bridge.features.search(query, null),
  );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setOpenings((count) => count + 1);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Search messages`}
          />
        }
      >
        <SearchIcon />
      </PopoverTrigger>
      <PopoverPopup
        align="end"
        className="w-96 max-w-[calc(100vw-2rem)]"
        aria-label={gt`Search messages`}
      >
        <Input
          autoFocus
          type="search"
          value={text}
          placeholder={gt`Search all bots`}
          aria-label={gt`Search all bots`}
          onChange={(event) => setText(event.target.value)}
        />
        {query.length < MIN_QUERY ? null : hits.error !== null ? (
          <Note>{hits.error}</Note>
        ) : hits.data === null ? (
          <div className="flex justify-center py-4">
            <Spinner size="sm" aria-label={gt`Searching`} />
          </div>
        ) : hits.data.length === 0 ? (
          <Note>{gt`No messages found.`}</Note>
        ) : (
          <ul className="-mx-2 mt-2 max-h-96 overflow-y-auto">
            {hits.data.map((hit) => {
              const agent = snapshot.agents.find((entry) => entry.id === hit.agentId);
              return (
                <MessageRow
                  key={hit.messageId}
                  icon={
                    agent ? <OpenBotAvatar agent={agent} size={24} showStatusBadge={false} /> : null
                  }
                  title={agent?.name ?? "OpenBot"}
                  text={hit.text}
                  createdAt={hit.createdAt}
                  onOpen={() => {
                    setOpen(false);
                    openMessage(hit.agentId, hit.taskId, hit.messageId);
                  }}
                />
              );
            })}
          </ul>
        )}
      </PopoverPopup>
    </Popover>
  );
}

export function OpenBotPins({
  bridge,
  snapshot,
  agentId,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly agentId: string;
}) {
  const gt = useGT();
  const openMessage = useOpenMessage();
  const [open, setOpen] = useState(false);
  const [openings, setOpenings] = useState(0);
  const pins = useOpenBotData(
    openings > 0 ? agentId : null,
    `${snapshot.changes.pins}:${openings}`,
    () => bridge.features.listPins(agentId),
  );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setOpenings((count) => count + 1);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Pinned messages`}
          />
        }
      >
        <PinIcon />
      </PopoverTrigger>
      <PopoverPopup
        align="end"
        className="w-96 max-w-[calc(100vw-2rem)]"
        aria-label={gt`Pinned messages`}
      >
        {pins.error !== null ? (
          <Note>{pins.error}</Note>
        ) : pins.data === null ? (
          <div className="flex justify-center py-4">
            <Spinner size="sm" aria-label={gt`Loading`} />
          </div>
        ) : pins.data.length === 0 ? (
          <Note>{gt`Pin a message to keep it here.`}</Note>
        ) : (
          <ul className="-mx-2 max-h-96 overflow-y-auto">
            {pins.data.map((pin) => (
              <MessageRow
                key={pin.messageId}
                title={pin.threadTitle ?? gt`Main chat`}
                text={pin.text}
                createdAt={pin.createdAt}
                onOpen={() => {
                  setOpen(false);
                  openMessage(agentId, pin.taskId, pin.messageId);
                }}
              />
            ))}
          </ul>
        )}
      </PopoverPopup>
    </Popover>
  );
}
