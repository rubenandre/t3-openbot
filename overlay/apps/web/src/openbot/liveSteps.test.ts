import { describe, expect, it } from "vite-plus/test";

import { addTurnMark, liveSteps, type TurnMark } from "../../../../openbot-embed/src/live-steps";

const message = (id: string, itemType: string | undefined, text: string, status = "completed") => ({
  id,
  turnId: "t",
  author: "assistant",
  itemType,
  text,
  status,
});
const report = (
  detail: string,
  activity: string | null = "running",
  error: string | null = null,
) => ({
  detail,
  activity,
  error,
});
const shown = (entry: { itemType?: string | undefined }) => entry.itemType === undefined;
const summary = (messages: ReturnType<typeof message>[], marks: readonly TurnMark[]) =>
  liveSteps(messages, marks, "t", shown).map((step) => [step.text, step.beforeMessageId]);

describe("liveSteps", () => {
  it("splits one growing thought around the tools used in between", () => {
    const first = [message("r", "commentary", "Look at the te")];
    const marks = addTurnMark([], report("Running tests"), first);
    // The end of the first thought arrives after the tool started.
    const later = [message("r", "commentary", "Look at the tests.\nThey pass.", "streaming")];
    const steps = liveSteps(later, marks, "t", shown);
    expect(steps.map((step) => [step.kind, step.text, step.running])).toEqual([
      ["reasoning", "Look at the tests.", false],
      ["tool", "Running tests", false],
      ["reasoning", "They pass.", true],
    ]);
    expect(new Set(steps.map((step) => step.id)).size).toBe(3);
  });

  it("places steps before the message that followed them", () => {
    const start = [message("r", "commentary", "Plan.")];
    let marks = addTurnMark([], report("Reading a file"), start);
    const middle = [...start, message("a", undefined, "Found it.")];
    marks = addTurnMark(marks, report("Editing a file"), middle);
    expect(summary(middle, marks)).toEqual([
      ["Plan.", "a"],
      ["Reading a file", "a"],
      ["Editing a file", null],
    ]);
  });

  it("shows the thoughts of the running turn only", () => {
    expect(summary([{ ...message("old", "commentary", "Old"), turnId: "s" }], [])).toEqual([]);
  });

  it("ignores finished steps, but keeps their failure", () => {
    const marks = addTurnMark([], report("Running tests"), []);
    expect(addTurnMark(marks, report("Reviewing the result…", "reviewing"), [])).toBe(marks);
    expect(addTurnMark(marks, report("Running tests"), [])).toBe(marks);
    expect(addTurnMark(marks, report("A step failed", "reviewing", "exit 1"), [])).toMatchObject([
      { text: "Running tests", error: "exit 1" },
    ]);
  });
});
