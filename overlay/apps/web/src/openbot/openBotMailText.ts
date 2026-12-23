import type { OpenBotMailMessage, OpenBotMailPerson, OpenBotMailThread } from "./openbot-api.types";

const ADDRESS = /^[^\s@<>,;"]+@[^\s@<>,;"]+$/;
const WEB_ADDRESS = /https?:\/\/[^\s<>"]+/g;
/** Marks that close a sentence or bracket around an address, not part of it. */
const AFTER_ADDRESS = /[.,;:!?)\]}'»”]+$/;

/** Splits typed recipients; "Ann Lee <ann@example.com>" keeps only the address. */
export function mailAddresses(text: string): {
  readonly valid: readonly string[];
  readonly invalid: readonly string[];
} {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of text.split(/[,;\n]/)) {
    const entry = part.trim();
    if (!entry) continue;
    const address = /<([^<>]+)>$/.exec(entry)?.[1]?.trim() ?? entry;
    if (!ADDRESS.test(address)) invalid.push(entry);
    else if (!valid.some((known) => sameAddress(known, address))) valid.push(address);
  }
  return { valid, invalid };
}

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

export function personName({ name, address }: OpenBotMailPerson): string {
  return name.trim() || address;
}

export interface MailReplyTarget {
  readonly from: string | null;
  readonly to: readonly string[];
  readonly cc: readonly string[];
  readonly subject: string;
}

/** Who a reply goes to, and which of the mailbox's own addresses it comes from. */
export function mailReplyTarget(
  thread: OpenBotMailThread,
  messages: readonly OpenBotMailMessage[],
  own: readonly string[],
  all: boolean,
): MailReplyTarget {
  const isOwn = (address: string) => own.some((entry) => sameAddress(entry, address));
  const sent = messages.filter((message) => !message.draft);
  const last = sent.at(-1);
  const incoming = sent.findLast((message) => !message.outgoing);
  const subject = last?.subject ?? thread.subject;
  // A thread with only sent mail continues with the people it was sent to.
  const to = incoming
    ? [incoming.from.address]
    : last
      ? last.to.map((person) => person.address)
      : [thread.from.address];
  const source = incoming ?? last;
  const cc =
    all && source
      ? [...(incoming ? incoming.to : []), ...source.cc]
          .map((person) => person.address)
          .filter(
            (address, index, list) =>
              !isOwn(address) &&
              !to.some((entry) => sameAddress(entry, address)) &&
              list.findIndex((entry) => sameAddress(entry, address)) === index,
          )
      : [];
  const received = incoming
    ? [...incoming.to, ...incoming.cc].map((person) => person.address).find(isOwn)
    : last?.from.address;
  return {
    from: own.find((entry) => received !== undefined && sameAddress(entry, received)) ?? null,
    to,
    cc,
    subject: /^(re|odp)\s*:/i.test(subject) ? subject : `Re: ${subject}`,
  };
}

export function withSignature(text: string, signature: string): string {
  return signature ? `${text}\n\n-- \n${signature}` : text;
}

/** Plain text cut into words and web addresses. */
export function mailTextParts(
  text: string,
): readonly { readonly at: number; readonly text: string; readonly url: boolean }[] {
  const parts: { at: number; text: string; url: boolean }[] = [];
  let end = 0;
  for (const match of text.matchAll(WEB_ADDRESS)) {
    const url = match[0].replace(AFTER_ADDRESS, "");
    if (match.index > end) parts.push({ at: end, text: text.slice(end, match.index), url: false });
    parts.push({ at: match.index, text: url, url: true });
    end = match.index + url.length;
  }
  if (end < text.length) parts.push({ at: end, text: text.slice(end), url: false });
  return parts;
}
