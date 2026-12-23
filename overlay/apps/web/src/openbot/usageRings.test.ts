import type { LimitPool, LimitPoolWindow } from "@t3tools/shared/usageLimits";
import { ProviderDriverKind } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { usageRingLayout, usageRingProviders, usageTone } from "./usageRings";

const limit = (
  id: string,
  kind: LimitPoolWindow["kind"],
  remainingPercent: number,
): LimitPoolWindow => ({
  id,
  kind,
  label: id,
  members: [],
  columns: [],
  remainingPercent,
  usedPercent: 100 - remainingPercent,
  pace: null,
  paceRemainingPercent: null,
  resets: [],
});
const pool = (driver: string, ...windows: LimitPoolWindow[]): LimitPool => ({
  driver: ProviderDriverKind.make(driver),
  accounts: [],
  windows,
});

it("puts the weekly window outside the session and leaves out model-only limits", () => {
  const [claude] = usageRingProviders([
    pool(
      "claudeAgent",
      limit("five_hour", "session", 80),
      limit("seven_day_opus", "weekly", 5),
      limit("seven_day", "weekly", 60),
    ),
  ]);
  expect(claude?.rings.map(({ id }) => id)).toEqual(["seven_day", "five_hour"]);
  expect(claude?.windows).toHaveLength(3);
});

it("skips providers without limits", () => {
  expect(usageRingProviders([pool("codex")])).toEqual([]);
});

it("keeps the providers closest to their limit when space runs out", () => {
  const providers = usageRingProviders(
    [90, 10, 50, 70].map((left, index) => pool(`p${index}`, limit("w", "weekly", left))),
  );
  expect(usageRingLayout(providers, 4).more).toEqual([]);
  const { shown, more } = usageRingLayout(providers, 3);
  expect(shown.map(({ driver }) => driver)).toEqual(["p1", "p2"]);
  expect(more.map(({ driver }) => driver)).toEqual(["p0", "p3"]);
});

it("warns before a limit runs out", () => {
  expect([26, 25, 10].map(usageTone)).toEqual(["neutral", "warning", "critical"]);
});
