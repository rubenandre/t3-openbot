import { T, useGT } from "gt-react";
import { PaperclipIcon, MessageSquareReplyIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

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
import { Label } from "../components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Spinner } from "../components/ui/spinner";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { requestConfirmDialog } from "../confirmDialog";
import { showOpenBotError } from "./OpenBotPanel";
import { mailAddresses, withSignature } from "./openBotMailText";
import type {
  OpenBotBridge,
  OpenBotCapabilities,
  OpenBotMailAccount,
  OpenBotMailDraft,
  OpenBotMailRef,
  OpenBotMailReply,
  OpenBotMailThread,
} from "./openbot-api.types";

const MAX_FILES = 10;

export interface MailComposeStart {
  readonly account: OpenBotMailAccount;
  readonly from: string | null;
  readonly to: readonly string[];
  readonly cc: readonly string[];
  readonly bcc: readonly string[];
  readonly subject: string;
  readonly text: string;
  /** The mail this answers. */
  readonly reply: { readonly thread: OpenBotMailThread; readonly ref: OpenBotMailRef } | null;
  /** The saved draft this continues. */
  readonly draft: OpenBotMailRef | null;
}

interface ComposeFile {
  readonly key: number;
  readonly name: string;
  /** Null while it uploads. */
  readonly attachmentId: string | null;
}

export function OpenBotMailCompose({
  bridge,
  capabilities,
  start,
  onClose,
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly capabilities: OpenBotCapabilities | null;
  readonly start: MailComposeStart;
  readonly onClose: () => void;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const id = useId();
  const { account, reply } = start;
  const [from, setFrom] = useState(start.from ?? account.address);
  const [to, setTo] = useState(start.to.join(", "));
  const [cc, setCc] = useState(start.cc.join(", "));
  const [bcc, setBcc] = useState(start.bcc.join(", "));
  const [copies, setCopies] = useState(start.cc.length > 0 || start.bcc.length > 0);
  const [subject, setSubject] = useState(start.subject);
  const [text, setText] = useState(start.text);
  const [files, setFiles] = useState<readonly ComposeFile[]>([]);
  const [busy, setBusy] = useState<"send" | "close" | null>(null);
  const [replies, setReplies] = useState<readonly OpenBotMailReply[] | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const signatureRef = useRef("");
  const touchedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextFileKey = useRef(0);
  /** Files dropped from the message while they were still uploading. */
  const droppedRef = useRef(new Set<number>());
  const uploading = files.some((file) => file.attachmentId === null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the signature from the OpenBot server once
  useEffect(() => {
    if (start.draft) return;
    let stale = false;
    bridge.features.mailSignature(account.id).then(
      (signature) => {
        if (stale) return;
        signatureRef.current = signature;
        // Typing may have started before it arrived, so it goes below what is there.
        setText((current) => withSignature(current, signature));
      },
      () => undefined,
    );
    return () => {
      stale = true;
    };
  }, [bridge, account.id, start.draft]);

  const edit = (change: (value: string) => void) => (value: string) => {
    touchedRef.current = true;
    change(value);
  };

  const attach = (added: readonly File[]) => {
    touchedRef.current = true;
    for (const file of added.slice(0, Math.max(0, MAX_FILES - files.length))) {
      const key = (nextFileKey.current += 1);
      const { name } = file;
      setFiles((current) => [...current, { key, name, attachmentId: null }]);
      bridge.uploadFile(file).then(
        (attachmentId) => {
          if (droppedRef.current.has(key)) bridge.discardFile(attachmentId);
          else {
            setFiles((current) =>
              current.map((entry) => (entry.key === key ? { ...entry, attachmentId } : entry)),
            );
          }
        },
        (error: unknown) => {
          if (droppedRef.current.has(key)) return;
          setFiles((current) => current.filter((entry) => entry.key !== key));
          showOpenBotError(gt`Could not attach ${{ name }}`, error);
        },
      );
    }
  };
  const dropFile = (file: ComposeFile) => {
    droppedRef.current.add(file.key);
    setFiles((current) => current.filter((entry) => entry.key !== file.key));
    if (file.attachmentId) bridge.discardFile(file.attachmentId);
  };

  const lists = { to: mailAddresses(to), cc: mailAddresses(cc), bcc: mailAddresses(bcc) };
  const message = (): OpenBotMailDraft => ({
    accountId: account.id,
    from,
    to: lists.to.valid,
    cc: lists.cc.valid,
    bcc: lists.bcc.valid,
    subject: subject.trim(),
    text,
    replyTo: reply?.ref ?? null,
  });

  const send = async () => {
    if (busy || uploading) return;
    const wrong = [...lists.to.invalid, ...lists.cc.invalid, ...lists.bcc.invalid];
    if (wrong.length > 0) {
      toastManager.add({
        type: "error",
        title: gt`This is not an e-mail address: ${{ address: wrong.join(", ") }}`,
      });
      return;
    }
    if (lists.to.valid.length === 0) {
      toastManager.add({ type: "error", title: gt`Add who the message goes to.` });
      return;
    }
    if (!subject.trim() && !(await requestConfirmDialog(gt`Send without a subject?`))) return;
    setBusy("send");
    try {
      await bridge.features.sendMail(
        message(),
        files.flatMap((file) => file.attachmentId ?? []),
        start.draft,
      );
      toastManager.add({ type: "success", title: gt`Sent` });
      onChanged();
      onClose();
    } catch (error) {
      showOpenBotError(gt`Could not send the message`, error);
      setBusy(null);
    }
  };

  /** Closing keeps what was written: as a draft where the server has them, else only after a question. */
  const close = async () => {
    if (busy) return;
    if (touchedRef.current) {
      const wrong = [...lists.to.invalid, ...lists.cc.invalid, ...lists.bcc.invalid];
      if (!capabilities?.emailDrafts || files.length > 0 || wrong.length > 0) {
        const sure = await requestConfirmDialog(
          files.length > 0
            ? gt`Discard this message? Drafts cannot keep files here.`
            : gt`Discard this message?`,
          { variant: "destructive" },
        );
        if (!sure) return;
      } else {
        setBusy("close");
        try {
          await bridge.features.saveMailDraft(message(), start.draft);
          toastManager.add({ type: "success", title: gt`Saved in Drafts` });
          onChanged();
        } catch (error) {
          showOpenBotError(gt`Could not save the draft`, error);
          setBusy(null);
          return;
        }
      }
    }
    for (const file of files) dropFile(file);
    onClose();
  };

  const suggest = async () => {
    if (!reply || suggesting) return;
    setSuggesting(true);
    try {
      setReplies(await bridge.features.suggestMailReplies(reply.thread, from, "", ""));
    } catch (error) {
      showOpenBotError(gt`Could not suggest replies`, error);
    }
    setSuggesting(false);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
    >
      <DialogPopup className="sm:max-w-2xl">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <DialogHeader>
            <DialogTitle>{reply ? gt`Reply` : gt`New message`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-3">
              {account.addresses.length > 1 ? (
                <div className="flex flex-col gap-1.5">
                  <Label>{gt`From`}</Label>
                  <Select
                    value={from}
                    onValueChange={(value) => {
                      if (value) setFrom(value);
                    }}
                  >
                    <SelectTrigger aria-label={gt`From`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      {account.addresses.map((address) => (
                        <SelectItem key={address} value={address}>
                          {address}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor={`${id}-to`}>{gt`To`}</Label>
                  {copies ? null : (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost-muted"
                      onClick={() => setCopies(true)}
                    >
                      {capabilities?.emailBcc ? gt`Cc and Bcc` : gt`Cc`}
                    </Button>
                  )}
                </div>
                <Input
                  id={`${id}-to`}
                  value={to}
                  autoFocus={start.to.length === 0}
                  placeholder={gt`ann@example.com, bob@example.com`}
                  onChange={(event) => edit(setTo)(event.target.value)}
                />
              </div>
              {copies ? (
                <div className="flex gap-3 *:min-w-0 *:flex-1">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${id}-cc`}>{gt`Cc`}</Label>
                    <Input
                      id={`${id}-cc`}
                      value={cc}
                      onChange={(event) => edit(setCc)(event.target.value)}
                    />
                  </div>
                  {capabilities?.emailBcc ? (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor={`${id}-bcc`}>{gt`Bcc`}</Label>
                      <Input
                        id={`${id}-bcc`}
                        value={bcc}
                        onChange={(event) => edit(setBcc)(event.target.value)}
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-subject`}>{gt`Subject`}</Label>
                <Input
                  id={`${id}-subject`}
                  value={subject}
                  onChange={(event) => edit(setSubject)(event.target.value)}
                />
              </div>
              <Textarea
                value={text}
                rows={10}
                autoFocus={start.to.length > 0}
                aria-label={gt`Message`}
                onChange={(event) => edit(setText)(event.target.value)}
              />
              {replies ? (
                <div className="flex flex-wrap gap-2">
                  {replies.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      <T>No suggestions for this message.</T>
                    </p>
                  ) : null}
                  {replies.map((entry) => (
                    <Button
                      key={entry.label}
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => edit(setText)(withSignature(entry.text, signatureRef.current))}
                    >
                      {entry.label}
                    </Button>
                  ))}
                </div>
              ) : null}
              {files.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {files.map((file) => {
                    const { name } = file;
                    return (
                      <li
                        key={file.key}
                        className="flex max-w-64 items-center gap-1.5 rounded-lg border border-border py-0.5 ps-2.5 pe-1 text-xs"
                      >
                        {file.attachmentId === null ? <Spinner size="sm" /> : null}
                        <span className="truncate">{name}</span>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost-muted"
                          aria-label={gt`Remove ${{ name }}`}
                          onClick={() => dropFile(file)}
                        >
                          <XIcon />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <div className="flex flex-1 items-center gap-1">
              {capabilities?.emailFiles ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    hidden
                    onChange={(event) => {
                      attach([...(event.target.files ?? [])]);
                      event.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost-muted"
                    aria-label={gt`Attach files`}
                    disabled={files.length >= MAX_FILES}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <PaperclipIcon />
                  </Button>
                </>
              ) : null}
              {reply && capabilities?.emailSuggest ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost-muted"
                  disabled={suggesting}
                  onClick={() => void suggest()}
                >
                  {suggesting ? <Spinner size="sm" /> : <MessageSquareReplyIcon />}
                  <T>Suggest replies</T>
                </Button>
              ) : null}
            </div>
            <Button type="submit" disabled={busy !== null || uploading}>
              {busy === "send" ? <Spinner size="sm" /> : null}
              <T>Send</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
