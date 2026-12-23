import type {
  EmailErrorCode,
  EmailListInput,
  EmailMessage,
  EmailMessageRef,
  EmailOverview,
} from "@openbot/contracts/ipc";
import { emailInlinePictureType } from "@openbot/contracts/ipc";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import {
  EMAIL_DRAFTS_CAPABILITY,
  EMAIL_DRAFTS_ROUTES,
} from "@openbot/contracts/team-protocol/email-drafts-v1";
import {
  EMAIL_BCC_CAPABILITY,
  EMAIL_ROUTES,
  EMAIL_TEMPLATE_ROUTES,
  EMAIL_TEMPLATES_CAPABILITY,
} from "@openbot/contracts/team-protocol/email-v1";
import { decodeTeamProtocolV2Json } from "@openbot/contracts/team-protocol/v2";
import { base64ToBytes } from "@openbot/team-client/base64";
import {
  decodeRemoteEmailApplyResult,
  decodeRemoteEmailDraftResult,
  decodeRemoteEmailListPage,
  decodeRemoteEmailOverview,
  decodeRemoteEmailSendResult,
  decodeRemoteEmailSettings,
  decodeRemoteEmailSuggestResult,
  decodeRemoteEmailTemplateLibrary,
  decodeRemoteEmailThread,
} from "@openbot/team-client/email-decoding";
import type { TeamApiRequest } from "@openbot/team-client/team-api-requests";
import {
  addressesOf,
  defaultSignatureId,
  EMAIL_ERROR_KEYS,
  type EmailPlace,
  folderTree,
  placeSources,
  signatureText,
  sortedTags,
} from "@openbot/ui/features/email/email-model";
import { currentText } from "@openbot/ui/text";
// The package keeps this file to itself, and mail must not be shown without it.
import {
  cleanEmailHtml,
  EMAIL_CID_ATTRIBUTE,
  emailContentIdKey,
  emailHtmlDocument,
} from "../../../../packages/brand/src/email-html";

import type {
  OpenBotFeatures,
  OpenBotMailbox,
  OpenBotMailDraft,
  OpenBotMailMessage,
  OpenBotMailPlace,
  OpenBotMailRef,
  OpenBotMailThread,
} from "./types";

type EmailFeatures = Pick<
  OpenBotFeatures,
  | "readMailbox"
  | "listMail"
  | "readMail"
  | "changeMail"
  | "sendMail"
  | "saveMailDraft"
  | "deleteMailDraft"
  | "mailSignature"
  | "suggestMailReplies"
  | "saveMailFile"
  | "mailPicture"
>;

function reason(code: EmailErrorCode): string {
  return currentText().t(EMAIL_ERROR_KEYS[code]);
}

function accepted<T extends { ok: boolean }>(result: T): T {
  if (!result.ok && "error" in result) throw new Error(reason(result.error as EmailErrorCode));
  return result;
}

const plainRef = ({ folderPath, uid }: OpenBotMailRef): EmailMessageRef => ({ folderPath, uid });

function placeOf(accountId: string, place: OpenBotMailPlace): EmailPlace {
  return place.kind === "folder" ? { kind: "folder", accountId, path: place.path } : place;
}

function mapMailbox(overview: EmailOverview): OpenBotMailbox {
  return {
    enabled: true,
    accounts: overview.accounts.map((account) => ({
      id: account.id,
      address: account.address,
      name: account.name,
      addresses: addressesOf(account),
      problem:
        account.state === "error" && account.errorCode !== null ? reason(account.errorCode) : null,
    })),
    defaultAccountId: overview.defaultAccountId ?? overview.accounts[0]?.id ?? null,
    folders: overview.accounts.flatMap((account) =>
      folderTree(overview, account.id, true)
        .filter(({ folder }) => folder.selectable)
        .map(({ folder, depth }) => ({
          accountId: account.id,
          path: folder.path,
          name: folder.icon ? `${folder.icon} ${folder.name}` : folder.name,
          depth,
          unread: folder.unread,
        })),
    ),
    tags: sortedTags(overview).map(({ id, name, hue }) => ({ id, name, hue })),
    unread: Object.fromEntries(
      overview.accounts.map((account) => [
        account.id,
        placeSources(overview, { kind: "inbox" })
          .filter((folder) => folder.accountId === account.id)
          .reduce((sum, folder) => sum + folder.unread, 0),
      ]),
    ),
  };
}

function mapMessage(message: EmailMessage): OpenBotMailMessage {
  return {
    ref: message.ref,
    from: message.from,
    to: message.to,
    cc: message.cc,
    bcc: message.bcc ?? [],
    subject: message.subject,
    at: message.at,
    text: message.text,
    html: message.html ?? null,
    truncated: message.truncated,
    outgoing: message.outgoing,
    draft: message.draft === true,
    attachments: message.attachments.map(({ name, size, part }) => ({
      name,
      size,
      part: part ?? null,
    })),
    pictures: (message.inline ?? []).map(({ contentId, part }) => ({
      contentId: emailContentIdKey(contentId),
      part,
    })),
  };
}

function decodeFile(value: unknown): { name: string; mimeType: string; base64: string } {
  if (
    !isDynamicRecord(value) ||
    !isString(value.name) ||
    !isString(value.mimeType) ||
    !isString(value.base64)
  ) {
    throw new Error(reason("missing"));
  }
  return { name: value.name, mimeType: value.mimeType, base64: value.base64 };
}

/** A message ready for a frame without scripts; pictures from the web stay out until asked for. */
export function mailDocument(
  html: string,
  showRemote: boolean,
): { readonly html: string; readonly remote: boolean } {
  const content = cleanEmailHtml(html, showRemote);
  return { html: emailHtmlDocument(content, showRemote), remote: content.remote };
}

/** Marks the pictures `mailPicture` has to fill in. */
export const MAIL_PICTURE_ATTRIBUTE = EMAIL_CID_ATTRIBUTE;

export function createEmailFeatures(
  request: TeamApiRequest,
  has: (capability: string) => boolean,
): EmailFeatures {
  const post = <T>(path: string, decode: (value: unknown) => T, body: unknown = {}): Promise<T> =>
    request("POST", path, decode, decodeTeamProtocolV2Json(body));
  const readOverview = () => post(EMAIL_ROUTES.overview, decodeRemoteEmailOverview);
  // Every page of a list needs the folders, which `readMailbox` has just read.
  let overview: Promise<EmailOverview> | null = null;
  const file = (accountId: string, ref: OpenBotMailRef, part: string) =>
    post(EMAIL_ROUTES.attachment, decodeFile, { accountId, ref: plainRef(ref), part });
  const outgoing = (draft: OpenBotMailDraft) => ({
    accountId: draft.accountId,
    from: draft.from,
    to: [...draft.to],
    cc: [...draft.cc],
    ...(draft.bcc.length > 0 && has(EMAIL_BCC_CAPABILITY) ? { bcc: [...draft.bcc] } : {}),
    subject: draft.subject,
    text: draft.text,
    replyTo: draft.replyTo && plainRef(draft.replyTo),
  });

  return {
    async readMailbox() {
      const { enabled } = await post(EMAIL_ROUTES.settings, decodeRemoteEmailSettings);
      if (!enabled) {
        return {
          enabled,
          accounts: [],
          defaultAccountId: null,
          folders: [],
          tags: [],
          unread: {},
        };
      }
      const reading = readOverview();
      overview = reading;
      reading.catch(() => {
        if (overview === reading) overview = null;
      });
      return mapMailbox(await reading);
    },
    async listMail(accountId, place, query, next) {
      overview ??= readOverview();
      const at = placeOf(accountId, place);
      const sources = placeSources(await overview, at)
        .filter((folder) => folder.accountId === accountId)
        .filter((folder) => next === null || next[folder.path] !== undefined);
      const text = query.trim();
      const pages = await Promise.all(
        sources.map(async ({ path }) => {
          const before = next?.[path];
          const input: EmailListInput = {
            accountId,
            folderPath: path,
            ...(text ? { query: text } : {}),
            ...(before === undefined ? {} : { before }),
            ...(at.kind === "tag" ? { tagId: at.tagId } : {}),
            ...(at.kind === "starred" || at.kind === "unread" ? { flag: at.kind } : {}),
          };
          return { path, page: await post(EMAIL_ROUTES.list, decodeRemoteEmailListPage, input) };
        }),
      );
      const older = pages.flatMap(({ path, page }) =>
        page.next === null ? [] : [[path, page.next] as const],
      );
      return {
        threads: pages
          .flatMap(({ page }) => page.threads)
          .toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at)),
        next: older.length > 0 ? Object.fromEntries(older) : null,
      };
    },
    async readMail(thread) {
      const { messages } = await post(EMAIL_ROUTES.thread, decodeRemoteEmailThread, {
        accountId: thread.accountId,
        refs: thread.refs.map(plainRef),
        ...(has(EMAIL_DRAFTS_CAPABILITY) ? { drafts: true } : {}),
      });
      return messages.map(mapMessage);
    },
    async changeMail(thread: OpenBotMailThread, change) {
      accepted(
        await post(EMAIL_ROUTES.apply, decodeRemoteEmailApplyResult, {
          ...change,
          accountId: thread.accountId,
          refs: thread.refs.map(plainRef),
        }),
      );
    },
    async sendMail(draft, attachmentIds, replaces) {
      accepted(
        await post(EMAIL_ROUTES.send, decodeRemoteEmailSendResult, {
          ...outgoing(draft),
          ...(attachmentIds.length > 0 ? { attachments: [...attachmentIds] } : {}),
          ...(replaces ? { draft: plainRef(replaces) } : {}),
        }),
      );
    },
    async saveMailDraft(draft, replaces) {
      accepted(
        await post(EMAIL_DRAFTS_ROUTES.saveDraft, decodeRemoteEmailDraftResult, {
          ...outgoing(draft),
          replaces: replaces && plainRef(replaces),
        }),
      );
    },
    async deleteMailDraft(accountId, ref) {
      accepted(
        await post(EMAIL_DRAFTS_ROUTES.deleteDraft, decodeRemoteEmailSendResult, {
          accountId,
          ref: plainRef(ref),
        }),
      );
    },
    async mailSignature(accountId) {
      if (!has(EMAIL_TEMPLATES_CAPABILITY)) return "";
      const library = await post(EMAIL_TEMPLATE_ROUTES.templates, decodeRemoteEmailTemplateLibrary);
      return signatureText(library, defaultSignatureId(library, accountId)).trim();
    },
    async suggestMailReplies(thread, from, instruction, draft) {
      const { replies } = await post(EMAIL_ROUTES.suggest, decodeRemoteEmailSuggestResult, {
        accountId: thread.accountId,
        refs: thread.refs.map(plainRef),
        from,
        instruction,
        draft,
        rewrite: draft ? (instruction ? "custom" : "improve") : null,
        provider: null,
        model: null,
      });
      return replies;
    },
    async saveMailFile(accountId, ref, part) {
      const saved = await file(accountId, ref, part);
      const url = URL.createObjectURL(
        new Blob([base64ToBytes(saved.base64)], { type: "application/octet-stream" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = saved.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    async mailPicture(accountId, ref, part) {
      const { base64 } = await file(accountId, ref, part);
      const type = emailInlinePictureType(base64ToBytes(base64));
      if (!type) throw new Error(reason("missing"));
      return `data:${type};base64,${base64}`;
    },
  };
}
