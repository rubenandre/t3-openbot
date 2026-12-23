import { T, useGT, useMessages } from "gt-react";
import {
  ArchiveIcon,
  ChevronDownIcon,
  FileTextIcon,
  FolderIcon,
  InboxIcon,
  MailIcon,
  PaperclipIcon,
  PencilIcon,
  SendIcon,
  StarIcon,
  TagIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";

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
import { requestConfirmDialog } from "../confirmDialog";
import { useClientSettings } from "../hooks/useSettings";
import { cn } from "../lib/utils";
import { useDebouncedValue } from "../state/queries";
import { formatDayAwareTimestamp } from "../timestampFormat";
import { OpenBotMailCompose, type MailComposeStart } from "./OpenBotMailCompose";
import { OpenBotMailReader } from "./OpenBotMailReader";
import { OpenBotLoaded, showOpenBotError } from "./OpenBotPanel";
import { mailReplyTarget, personName } from "./openBotMailText";
import { type OpenBotData, useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotMailbox,
  OpenBotMailAccount,
  OpenBotMailChange,
  OpenBotMailMessage,
  OpenBotMailPage,
  OpenBotMailPlace,
  OpenBotMailThread,
  OpenBotSnapshot,
} from "./openbot-api.types";

const SEARCH_DELAY_MS = 300;
const INBOX: OpenBotMailPlace = { kind: "inbox" };

interface MailProps {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
}

/** The mailboxes set up in OpenBot. */
export function OpenBotMail({ bridge, snapshot }: MailProps) {
  const gt = useGT();
  const mailbox = useOpenBotData(snapshot.activeHostId ?? "", snapshot.changes.email, async () => [
    await bridge.features.readMailbox(),
  ]);
  const [loaded] = mailbox.data ?? [];
  if (!loaded) {
    return (
      <Centered>
        <OpenBotLoaded source={mailbox} empty="">
          {() => null}
        </OpenBotLoaded>
      </Centered>
    );
  }
  if (!loaded.enabled || loaded.accounts.length === 0) {
    return (
      <Centered>
        <MailIcon className="size-5" />
        <p className="max-w-sm text-balance">
          {loaded.enabled
            ? gt`No mailbox yet. Add one in OpenBot under Email, and it shows up here.`
            : gt`Email is off. Turn it on in OpenBot under Email, and your mail shows up here.`}
        </p>
      </Centered>
    );
  }
  return (
    <Mailbox bridge={bridge} snapshot={snapshot} mailbox={loaded} onChanged={mailbox.reload} />
  );
}

function Centered({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

/** What a thread will look like once the server has caught up; `source` is the list it was made for. */
interface PendingChange {
  readonly source: OpenBotMailPage | null;
  /** Null while it leaves the list. */
  readonly thread: OpenBotMailThread | null;
}

interface OlderMail {
  readonly id: string;
  readonly threads: readonly OpenBotMailThread[];
  readonly next: OpenBotMailPage["next"];
}

function Mailbox({
  bridge,
  snapshot,
  mailbox,
  onChanged,
}: MailProps & { readonly mailbox: OpenBotMailbox; readonly onChanged: () => void }) {
  const gt = useGT();
  const [accountId, setAccountId] = useState(mailbox.defaultAccountId);
  const account =
    mailbox.accounts.find((entry) => entry.id === accountId) ??
    (mailbox.accounts[0] as OpenBotMailAccount);
  const [place, setPlace] = useState<OpenBotMailPlace>(INBOX);
  const [text, setText] = useState("");
  const query = useDebouncedValue(text.trim(), SEARCH_DELAY_MS);
  const [opened, setOpened] = useState<OpenBotMailThread | null>(null);
  const [compose, setCompose] = useState<MailComposeStart | null>(null);
  const [pending, setPending] = useState<Readonly<Record<string, PendingChange>>>({});
  const [older, setOlder] = useState<OlderMail | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const listId = [snapshot.activeHostId, account.id, placeKey(place), query].join("|");
  const list = useOpenBotData(listId, snapshot.changes.email, () =>
    bridge.features.listMail(account.id, place, query, null),
  );
  const extra = older?.id === listId ? older : null;
  const next = extra ? extra.next : (list.data?.next ?? null);
  const settle = (thread: OpenBotMailThread): OpenBotMailThread | null => {
    const change = pending[thread.id];
    return change && change.source === list.data ? change.thread : thread;
  };
  const known = new Set<string>();
  const threads = [...(list.data?.threads ?? []), ...(extra?.threads ?? [])].flatMap((thread) => {
    if (known.has(thread.id)) return [];
    known.add(thread.id);
    return settle(thread) ?? [];
  });
  // Unread and starred lists drop a thread as it is read; the reader keeps it until another is picked.
  const current = opened ? (threads.find((thread) => thread.id === opened.id) ?? opened) : null;

  const refresh = () => {
    list.reload();
    onChanged();
  };
  const show = (nextPlace: OpenBotMailPlace) => {
    setPlace(nextPlace);
    setOpened(null);
  };
  const change = async (thread: OpenBotMailThread, wanted: OpenBotMailChange) => {
    const after = changedThread(thread, wanted);
    setPending((values) => ({ ...values, [thread.id]: { source: list.data, thread: after } }));
    // Pages read by hand are not read again, so they take the change for good.
    setOlder(
      (value) =>
        value && {
          ...value,
          threads: value.threads.flatMap((entry) =>
            entry.id === thread.id ? (after ?? []) : entry,
          ),
        },
    );
    setOpened((value) => (value?.id === thread.id ? after : value));
    try {
      await bridge.features.changeMail(thread, wanted);
    } catch (error) {
      setPending(({ [thread.id]: _, ...rest }) => rest);
      setOlder(null);
      showOpenBotError(gt`Could not change the message`, error);
    }
    refresh();
  };
  const open = (thread: OpenBotMailThread) => {
    setOpened(thread);
    if (thread.unread) void change(thread, { kind: "flags", seen: true });
  };
  const loadMore = async () => {
    if (loadingMore || !next) return;
    setLoadingMore(true);
    try {
      const page = await bridge.features.listMail(account.id, place, query, next);
      setOlder({
        id: listId,
        threads: [...(extra?.threads ?? []), ...page.threads],
        next: page.next,
      });
    } catch (error) {
      showOpenBotError(gt`Could not load older mail`, error);
    }
    setLoadingMore(false);
  };
  const reply = (messages: readonly OpenBotMailMessage[], all: boolean) => {
    if (!current) return;
    const answered = messages.findLast((message) => !message.draft);
    const ref = answered?.ref ?? current.refs.at(-1);
    if (!ref) return;
    setCompose({
      account,
      ...mailReplyTarget(current, messages, account.addresses, all),
      bcc: [],
      text: "",
      reply: { thread: current, ref },
      draft: null,
    });
  };
  const editDraft = (messages: OpenBotMailMessage) => {
    if (!current) return;
    // A draft inside a thread answers the last message sent there.
    const answered = current.refs.findLast(
      (ref) => ref.uid !== messages.ref.uid || ref.folderPath !== messages.ref.folderPath,
    );
    setCompose({
      account,
      from: account.addresses.find((entry) => entry === messages.from.address) ?? null,
      to: messages.to.map((person) => person.address),
      cc: messages.cc.map((person) => person.address),
      bcc: messages.bcc.map((person) => person.address),
      subject: messages.subject,
      text: messages.text,
      reply: answered ? { thread: current, ref: answered } : null,
      draft: messages.ref,
    });
  };
  const deleteDraft = async (message: OpenBotMailMessage) => {
    if (!(await requestConfirmDialog(gt`Delete this draft?`, { variant: "destructive" }))) return;
    try {
      await bridge.features.deleteMailDraft(account.id, message.ref);
      setOpened(null);
      refresh();
    } catch (error) {
      showOpenBotError(gt`Could not delete the draft`, error);
    }
  };

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            "min-h-0 w-full shrink-0 flex-col border-border/60 @3xl:flex @3xl:w-80 @3xl:border-e",
            current ? "hidden" : "flex",
          )}
        >
          <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border/60 px-2">
            <PlaceMenu
              mailbox={mailbox}
              account={account}
              place={place}
              onAccount={(id) => {
                setAccountId(id);
                show(INBOX);
              }}
              onPlace={show}
            />
            <Button
              type="button"
              size="icon-sm"
              variant="ghost-muted"
              aria-label={gt`New message`}
              title={gt`New message`}
              onClick={() =>
                setCompose({
                  account,
                  from: null,
                  to: [],
                  cc: [],
                  bcc: [],
                  subject: "",
                  text: "",
                  reply: null,
                  draft: null,
                })
              }
            >
              <PencilIcon />
            </Button>
          </div>
          <div className="px-2 pt-2">
            <Input
              type="search"
              size="sm"
              value={text}
              placeholder={gt`Search mail`}
              aria-label={gt`Search mail`}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          {account.problem ? (
            <p className="px-4 pt-3 text-xs text-warning-foreground">{account.problem}</p>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-2">
            <OpenBotLoaded
              source={asList(list, threads)}
              empty={query ? gt`Nothing found.` : gt`Nothing here.`}
            >
              {(items) => (
                <ul className="flex flex-col gap-px">
                  {items.map((thread) => (
                    <ThreadRow
                      key={thread.id}
                      thread={thread}
                      mailbox={mailbox}
                      current={thread.id === current?.id}
                      onOpen={() => open(thread)}
                    />
                  ))}
                </ul>
              )}
            </OpenBotLoaded>
            {next ? (
              <div className="flex justify-center py-3">
                <Button
                  type="button"
                  size="xs"
                  variant="ghost-muted"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                >
                  {loadingMore ? <Spinner size="sm" /> : null}
                  <T>Older mail</T>
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        {current ? (
          <OpenBotMailReader
            key={current.id}
            bridge={bridge}
            mailbox={mailbox}
            thread={current}
            canArchive={place.kind !== "archive" && place.kind !== "drafts"}
            onBack={() => setOpened(null)}
            onChange={(wanted) => void change(current, wanted)}
            onReply={reply}
            onEditDraft={editDraft}
            onDeleteDraft={(message) => void deleteDraft(message)}
          />
        ) : (
          <div className="hidden min-w-0 flex-1 items-center justify-center text-sm text-muted-foreground @3xl:flex">
            <T>Pick a message to read it.</T>
          </div>
        )}
      </div>
      {compose ? (
        <OpenBotMailCompose
          bridge={bridge}
          capabilities={snapshot.capabilities}
          start={compose}
          onClose={() => setCompose(null)}
          onChanged={() => {
            if (compose.draft) setOpened(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function asList(
  list: OpenBotData<OpenBotMailPage>,
  threads: readonly OpenBotMailThread[],
): OpenBotData<readonly OpenBotMailThread[]> {
  return { ...list, data: list.data && threads };
}

/** Null when the change takes the thread out of the list. */
function changedThread(
  thread: OpenBotMailThread,
  change: OpenBotMailChange,
): OpenBotMailThread | null {
  switch (change.kind) {
    case "flags":
      return {
        ...thread,
        unread: change.seen === undefined ? thread.unread : !change.seen,
        starred: change.flagged ?? thread.starred,
      };
    case "tags":
      return {
        ...thread,
        tagIds: [...thread.tagIds.filter((id) => !change.remove.includes(id)), ...change.add],
      };
    default:
      return null;
  }
}

function placeKey(place: OpenBotMailPlace): string {
  if (place.kind === "folder") return `folder:${place.path}`;
  if (place.kind === "tag") return `tag:${place.tagId}`;
  return place.kind;
}

function PlaceMenu({
  mailbox,
  account,
  place,
  onAccount,
  onPlace,
}: {
  readonly mailbox: OpenBotMailbox;
  readonly account: OpenBotMailAccount;
  readonly place: OpenBotMailPlace;
  readonly onAccount: (id: string) => void;
  readonly onPlace: (place: OpenBotMailPlace) => void;
}) {
  const gt = useGT();
  const folders = mailbox.folders.filter((folder) => folder.accountId === account.id);
  const places = [
    { kind: "inbox", name: gt`Inbox`, icon: <InboxIcon /> },
    { kind: "unread", name: gt`Unread`, icon: <MailIcon /> },
    { kind: "starred", name: gt`Starred`, icon: <StarIcon /> },
    { kind: "drafts", name: gt`Drafts`, icon: <FileTextIcon /> },
    { kind: "sent", name: gt`Sent`, icon: <SendIcon /> },
    { kind: "archive", name: gt`Archive`, icon: <ArchiveIcon /> },
  ] as const;
  const name =
    place.kind === "folder"
      ? folders.find((folder) => folder.path === place.path)?.name
      : place.kind === "tag"
        ? mailbox.tags.find((tag) => tag.id === place.tagId)?.name
        : places.find((entry) => entry.kind === place.kind)?.name;
  const unread = mailbox.unread[account.id] ?? 0;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="min-w-0 flex-1 justify-start"
            aria-label={gt`Mail folders`}
          />
        }
      >
        <span className="truncate font-medium">{name ?? gt`Inbox`}</span>
        {mailbox.accounts.length > 1 ? (
          <span className="truncate text-xs font-normal text-muted-foreground">
            {account.address}
          </span>
        ) : null}
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </MenuTrigger>
      <MenuPopup align="start" className="w-64">
        {mailbox.accounts.length > 1 ? (
          <>
            <MenuRadioGroup value={account.id} onValueChange={(value) => onAccount(String(value))}>
              {mailbox.accounts.map((entry) => (
                <MenuRadioItem key={entry.id} value={entry.id}>
                  <span className="block truncate">{entry.address}</span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
            <MenuSeparator />
          </>
        ) : null}
        {places.map((entry) => (
          <MenuItem key={entry.kind} onClick={() => onPlace({ kind: entry.kind })}>
            {entry.icon}
            <span className="flex-1 truncate">{entry.name}</span>
            {entry.kind === "inbox" && unread > 0 ? <Count value={unread} /> : null}
          </MenuItem>
        ))}
        {folders.length > 0 ? (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>{gt`Folders`}</MenuGroupLabel>
              {folders.map((folder) => (
                <MenuItem
                  key={folder.path}
                  onClick={() => onPlace({ kind: "folder", path: folder.path })}
                >
                  <FolderIcon style={{ marginInlineStart: folder.depth * 12 }} />
                  <span className="flex-1 truncate">{folder.name}</span>
                  {folder.unread > 0 ? <Count value={folder.unread} /> : null}
                </MenuItem>
              ))}
            </MenuGroup>
          </>
        ) : null}
        {mailbox.tags.length > 0 ? (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>{gt`Tags`}</MenuGroupLabel>
              {mailbox.tags.map((tag) => (
                <MenuItem key={tag.id} onClick={() => onPlace({ kind: "tag", tagId: tag.id })}>
                  <TagIcon style={{ color: tagColor(tag.hue) }} />
                  <span className="truncate">{tag.name}</span>
                </MenuItem>
              ))}
            </MenuGroup>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

function tagColor(hue: number): string {
  return `oklch(0.68 0.14 ${hue})`;
}

function Count({ value }: { readonly value: number }) {
  return <span className="text-xs text-muted-foreground tabular-nums">{value}</span>;
}

function ThreadRow({
  thread,
  mailbox,
  current,
  onOpen,
}: {
  readonly thread: OpenBotMailThread;
  readonly mailbox: OpenBotMailbox;
  readonly current: boolean;
  readonly onOpen: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const tags = mailbox.tags.filter((tag) => thread.tagIds.includes(tag.id));
  return (
    <li>
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "relative flex w-full cursor-pointer flex-col rounded-lg py-2 ps-4 pe-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          current ? "bg-accent" : "hover:bg-accent/50",
        )}
      >
        {thread.unread ? (
          <span
            role="img"
            aria-label={gt`Unread`}
            className="absolute start-1 top-3.5 size-1.5 rounded-full bg-primary"
          />
        ) : null}
        <span className="flex w-full items-baseline gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm text-foreground",
              thread.unread && "font-semibold",
            )}
          >
            {personName(thread.from)}
            {thread.count > 1 ? (
              <span className="ps-1.5 text-xs font-normal text-muted-foreground tabular-nums">
                {thread.count}
              </span>
            ) : null}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {formatDayAwareTimestamp(thread.at, format, undefined, undefined, m)}
          </span>
        </span>
        <span className="flex w-full items-center gap-1.5 text-xs text-foreground">
          <span className={cn("min-w-0 flex-1 truncate", thread.unread && "font-medium")}>
            {thread.subject || gt`No subject`}
          </span>
          {tags.map((tag) => (
            <span
              key={tag.id}
              role="img"
              aria-label={tag.name}
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: tagColor(tag.hue) }}
            />
          ))}
          {thread.attachments ? (
            <PaperclipIcon className="size-3 shrink-0 text-muted-foreground" />
          ) : null}
          {thread.starred ? (
            <StarIcon className="size-3 shrink-0 fill-current text-warning" />
          ) : null}
        </span>
        <span className="w-full truncate text-xs text-muted-foreground">{thread.preview}</span>
      </button>
    </li>
  );
}
