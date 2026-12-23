import { describe, expect, it } from "vite-plus/test";

import type { OpenBotMailMessage, OpenBotMailThread } from "./openbot-api.types";
import { mailAddresses, mailReplyTarget, mailTextParts } from "./openBotMailText";

const person = (address: string) => ({ name: "", address });

const thread: OpenBotMailThread = {
  id: "1",
  accountId: "a",
  subject: "Invoice",
  from: person("ann@example.com"),
  preview: "",
  at: "2026-12-01T10:00:00Z",
  unread: false,
  starred: false,
  attachments: false,
  tagIds: [],
  count: 1,
  refs: [],
};

const message = (values: Partial<OpenBotMailMessage>): OpenBotMailMessage => ({
  ref: { folderPath: "INBOX", uid: 1 },
  from: person("ann@example.com"),
  to: [person("me@example.com")],
  cc: [],
  bcc: [],
  subject: "Invoice",
  at: "2026-12-01T10:00:00Z",
  text: "",
  html: null,
  truncated: false,
  outgoing: false,
  draft: false,
  attachments: [],
  pictures: [],
  ...values,
});

describe("mail text", () => {
  it("reads typed recipients and reports the wrong ones", () => {
    expect(
      mailAddresses("Ann Lee <ann@example.com>, bob@example.com; ANN@example.com, bob"),
    ).toEqual({ valid: ["ann@example.com", "bob@example.com"], invalid: ["bob"] });
  });

  it("replies to the sender from the address that got the mail", () => {
    const received = message({
      to: [person("Alias@example.com"), person("carl@example.com")],
      cc: [person("me@example.com"), person("dora@example.com")],
    });
    const own = ["me@example.com", "alias@example.com"];
    expect(mailReplyTarget(thread, [received], own, false)).toEqual({
      from: "alias@example.com",
      to: ["ann@example.com"],
      cc: [],
      subject: "Re: Invoice",
    });
    expect(mailReplyTarget(thread, [received], own, true).cc).toEqual([
      "carl@example.com",
      "dora@example.com",
    ]);
  });

  it("continues a thread of only sent mail with its recipients", () => {
    const sent = message({
      from: person("me@example.com"),
      to: [person("ann@example.com")],
      outgoing: true,
      subject: "Re: Invoice",
    });
    const target = mailReplyTarget(thread, [sent], ["me@example.com"], false);
    expect(target.to).toEqual(["ann@example.com"]);
    expect(target.subject).toBe("Re: Invoice");
  });

  it("finds web addresses without the punctuation after them", () => {
    expect(mailTextParts("See https://example.com/a. Bye").map((part) => part.text)).toEqual([
      "See ",
      "https://example.com/a",
      ". Bye",
    ]);
  });
});
