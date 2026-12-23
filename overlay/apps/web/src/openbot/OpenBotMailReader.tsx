import { T, useGT, useMessages } from "gt-react";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  EllipsisIcon,
  FolderInputIcon,
  ImageIcon,
  MailIcon,
  PaperclipIcon,
  PencilIcon,
  ReplyAllIcon,
  ReplyIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../components/ui/menu";
import { useClientSettings } from "../hooks/useSettings";
import { formatBytes } from "../lib/formatBytes";
import { observeResize } from "../lib/observeResize";
import { cn } from "../lib/utils";
import { formatDayAwareTimestamp } from "../timestampFormat";
import { OpenBotLoaded, showOpenBotError } from "./OpenBotPanel";
import { openExternalUrl, useOpenBotModule } from "./openBotEmbedModule";
import type { OpenBotModule } from "./openbotModule.types";
import { mailTextParts, personName } from "./openBotMailText";
import { useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotMailbox,
  OpenBotMailChange,
  OpenBotMailMessage,
  OpenBotMailThread,
} from "./openbot-api.types";

export function OpenBotMailReader({
  bridge,
  mailbox,
  thread,
  canArchive,
  onBack,
  onChange,
  onReply,
  onEditDraft,
  onDeleteDraft,
}: {
  readonly bridge: OpenBotBridge;
  readonly mailbox: OpenBotMailbox;
  readonly thread: OpenBotMailThread;
  readonly canArchive: boolean;
  readonly onBack: () => void;
  readonly onChange: (change: OpenBotMailChange) => void;
  readonly onReply: (messages: readonly OpenBotMailMessage[], all: boolean) => void;
  readonly onEditDraft: (message: OpenBotMailMessage) => void;
  readonly onDeleteDraft: (message: OpenBotMailMessage) => void;
}) {
  const gt = useGT();
  const messages = useOpenBotData(
    `${thread.accountId}:${thread.id}`,
    thread.refs.map((ref) => `${ref.folderPath}:${ref.uid}`).join("|"),
    () => bridge.features.readMail(thread),
  );
  const loaded = messages.data;
  const sent = loaded?.filter((message) => !message.draft) ?? [];
  const last = sent.at(-1);
  const many = last
    ? new Set([...last.to, ...last.cc].map((entry) => entry.address)).size > 1
    : false;
  const folders = mailbox.folders.filter((folder) => folder.accountId === thread.accountId);
  return (
    <section aria-label={thread.subject} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-0.5 border-b border-border/60 px-2">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost-muted"
          className="@3xl:hidden"
          aria-label={gt`Back to the list`}
          onClick={onBack}
        >
          <ArrowLeftIcon />
        </Button>
        {canArchive ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Archive`}
            title={gt`Archive`}
            onClick={() => onChange({ kind: "archive" })}
          >
            <ArchiveIcon />
          </Button>
        ) : null}
        <Button
          type="button"
          size="icon-sm"
          variant="ghost-muted"
          aria-label={gt`Move to trash`}
          title={gt`Move to trash`}
          onClick={() => onChange({ kind: "trash" })}
        >
          <Trash2Icon />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost-muted"
          aria-pressed={thread.starred}
          aria-label={gt`Star`}
          title={gt`Star`}
          onClick={() => onChange({ kind: "flags", flagged: !thread.starred })}
        >
          <StarIcon className={cn(thread.starred && "fill-current text-warning")} />
        </Button>
        <Menu>
          <MenuTrigger
            render={
              <Button
                type="button"
                size="icon-sm"
                variant="ghost-muted"
                aria-label={gt`More actions`}
              />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup align="start" className="w-56">
            <MenuItem onClick={() => onChange({ kind: "flags", seen: thread.unread })}>
              <MailIcon />
              {thread.unread ? gt`Mark as read` : gt`Mark as unread`}
            </MenuItem>
            {folders.length > 0 ? (
              <>
                <MenuSeparator />
                <MenuGroup>
                  <MenuGroupLabel>{gt`Move to`}</MenuGroupLabel>
                  {folders.map((folder) => (
                    <MenuItem
                      key={folder.path}
                      onClick={() => onChange({ kind: "move", to: folder.path })}
                    >
                      <FolderInputIcon />
                      <span className="truncate">{folder.name}</span>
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
                    <MenuCheckboxItem
                      key={tag.id}
                      checked={thread.tagIds.includes(tag.id)}
                      onCheckedChange={(checked) =>
                        onChange({
                          kind: "tags",
                          add: checked ? [tag.id] : [],
                          remove: checked ? [] : [tag.id],
                        })
                      }
                    >
                      <span className="truncate">{tag.name}</span>
                    </MenuCheckboxItem>
                  ))}
                </MenuGroup>
              </>
            ) : null}
          </MenuPopup>
        </Menu>
        <span className="flex-1" />
        {loaded && many ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => onReply(loaded, true)}>
            <ReplyAllIcon />
            <T>Reply all</T>
          </Button>
        ) : null}
        {loaded && sent.length > 0 ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onReply(loaded, false)}>
            <ReplyIcon />
            <T>Reply</T>
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 py-4">
        <h2 className="pb-3 text-lg font-semibold wrap-anywhere text-foreground">
          {thread.subject || gt`No subject`}
        </h2>
        <OpenBotLoaded source={messages} empty={gt`This message is gone.`}>
          {(items) => (
            <ul className="flex flex-col gap-3">
              {items.map((message, index) => (
                <Message
                  key={`${message.ref.folderPath}:${message.ref.uid}`}
                  bridge={bridge}
                  accountId={thread.accountId}
                  message={message}
                  startOpen={index === items.length - 1 || message.draft}
                  onEditDraft={onEditDraft}
                  onDeleteDraft={onDeleteDraft}
                />
              ))}
            </ul>
          )}
        </OpenBotLoaded>
      </div>
    </section>
  );
}

function Message({
  bridge,
  accountId,
  message,
  startOpen,
  onEditDraft,
  onDeleteDraft,
}: {
  readonly bridge: OpenBotBridge;
  readonly accountId: string;
  readonly message: OpenBotMailMessage;
  readonly startOpen: boolean;
  readonly onEditDraft: (message: OpenBotMailMessage) => void;
  readonly onDeleteDraft: (message: OpenBotMailMessage) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const [open, setOpen] = useState(startOpen);
  const people = [...message.to, ...message.cc].map(personName).join(", ");
  // Saving a draft here would drop its files or the part of the text that was cut off.
  const editable = message.attachments.length === 0 && !message.truncated;
  const download = async (name: string, part: string) => {
    try {
      await bridge.features.saveMailFile(accountId, message.ref, part);
    } catch (error) {
      showOpenBotError(gt`Could not download ${{ name }}`, error);
    }
  };
  return (
    <li className="overflow-hidden rounded-xl border border-border/80">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-baseline gap-3 px-4 py-2.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">
            {message.draft ? gt`Draft` : personName(message.from)}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {open ? (people ? gt`to ${{ people }}` : "") : message.text}
          </span>
        </span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {formatDayAwareTimestamp(message.at, format, undefined, undefined, m)}
        </span>
      </button>
      {open ? (
        <>
          {message.html === null ? (
            <PlainText text={message.text} />
          ) : (
            <HtmlText bridge={bridge} accountId={accountId} message={message} html={message.html} />
          )}
          {message.truncated ? (
            <p className="px-4 pb-3 text-xs text-muted-foreground">
              <T>This message is too long to show in full.</T>
            </p>
          ) : null}
          {message.attachments.length > 0 ? (
            <ul className="flex flex-wrap gap-2 px-4 pt-1 pb-3">
              {message.attachments.map(({ name, size, part }, index) => (
                // oxlint-disable-next-line react/no-array-index-key -- two attachments can be identical
                <li key={`${index}:${name}`}>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="max-w-72"
                    disabled={part === null}
                    title={part === null ? gt`Download it in OpenBot` : gt`Download ${{ name }}`}
                    onClick={() => {
                      if (part !== null) void download(name, part);
                    }}
                  >
                    <PaperclipIcon />
                    <span className="truncate">{name}</span>
                    <span className="text-muted-foreground tabular-nums">{formatBytes(size)}</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {message.draft ? (
            <div className="flex items-center gap-2 px-4 pb-3">
              {editable ? (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => onEditDraft(message)}
                >
                  <PencilIcon />
                  <T>Continue writing</T>
                </Button>
              ) : (
                <p className="flex-1 text-xs text-muted-foreground">
                  <T>This draft has files. Finish it in OpenBot.</T>
                </p>
              )}
              <Button
                type="button"
                size="xs"
                variant="ghost-destructive"
                onClick={() => onDeleteDraft(message)}
              >
                <T>Delete draft</T>
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

function PlainText({ text }: { readonly text: string }) {
  return (
    <p className="px-4 pt-1 pb-4 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-foreground">
      {mailTextParts(text).map((part) =>
        part.url ? (
          <a
            key={part.at}
            href={part.text}
            onClick={(event) => {
              event.preventDefault();
              openExternalUrl(part.text);
            }}
            className="text-primary underline underline-offset-2"
          >
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

function frameHeight(frame: HTMLIFrameElement): number | null {
  const root = frame.contentDocument?.documentElement;
  return root ? Math.ceil(root.getBoundingClientRect().height) : null;
}

/** The message in a frame without scripts, on the white page mail is written for. */
function HtmlText(props: HtmlTextProps) {
  const module = useOpenBotModule();
  return module ? <HtmlFrame module={module} {...props} /> : null;
}

interface HtmlTextProps {
  readonly bridge: OpenBotBridge;
  readonly accountId: string;
  readonly message: OpenBotMailMessage;
  readonly html: string;
}

function HtmlFrame({
  module,
  bridge,
  accountId,
  message,
  html,
}: HtmlTextProps & { readonly module: OpenBotModule }) {
  const gt = useGT();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [showRemote, setShowRemote] = useState(false);
  const [height, setHeight] = useState(120);
  const content = module.mailDocument(html, showRemote);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the frame's text wraps differently when the window changes width
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    return observeResize(frame, () => setHeight((current) => frameHeight(frame) ?? current));
  }, []);

  const loaded = () => {
    const frame = frameRef.current;
    const page = frame?.contentDocument;
    if (!frame || !page) return;
    const measure = () => setHeight((current) => frameHeight(frame) ?? current);
    const follow = (event: MouseEvent) => {
      // The frame has its own `Element`, so `instanceof` does not work across it.
      const link = (event.target as Element | null)?.closest?.("a[href], area[href]");
      if (!link) return;
      event.preventDefault();
      const href = link.getAttribute("href")?.trim() ?? "";
      if (/^(https?|mailto):/i.test(href)) openExternalUrl(href);
    };
    page.addEventListener("click", follow);
    page.addEventListener("auxclick", (event) => {
      if (event.button === 1) follow(event);
    });
    page.addEventListener("load", measure, true);
    page.addEventListener("error", measure, true);
    for (const image of page.querySelectorAll(`img[${module.MAIL_PICTURE_ATTRIBUTE}]`)) {
      const contentId = image.getAttribute(module.MAIL_PICTURE_ATTRIBUTE);
      const picture = message.pictures.find((entry) => entry.contentId === contentId);
      if (!picture) continue;
      // A picture that cannot be read leaves its own alternative text.
      bridge.features.mailPicture(accountId, message.ref, picture.part).then(
        (url) => image.setAttribute("src", url),
        () => undefined,
      );
    }
    measure();
  };

  return (
    <>
      {content.remote && !showRemote ? (
        <div className="px-3 pb-2">
          <Button type="button" size="xs" variant="ghost-muted" onClick={() => setShowRemote(true)}>
            <ImageIcon />
            <T>Show pictures</T>
          </Button>
        </div>
      ) : null}
      <iframe
        ref={frameRef}
        title={gt`Message`}
        sandbox="allow-same-origin"
        referrerPolicy="no-referrer"
        srcDoc={content.html}
        onLoad={loaded}
        className="block w-full bg-white"
        style={{ height }}
      />
    </>
  );
}
