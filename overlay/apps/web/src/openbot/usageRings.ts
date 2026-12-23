import {
  displayLimitWindows,
  type LimitPool,
  type LimitPoolWindow,
  windowLimitsModel,
} from "@t3tools/shared/usageLimits";

export type UsageTone = "neutral" | "warning" | "critical";

export interface UsageRingProvider {
  readonly driver: LimitPool["driver"];
  readonly accountCount: number;
  readonly accentColor: string | undefined;
  readonly windows: readonly LimitPoolWindow[];
  /** Outer ring first: the longer window goes outside, the session inside. */
  readonly rings: readonly LimitPoolWindow[];
}

export function usageTone(remainingPercent: number): UsageTone {
  if (remainingPercent <= 10) return "critical";
  return remainingPercent <= 25 ? "warning" : "neutral";
}

export function usageRingProviders(pools: readonly LimitPool[]): readonly UsageRingProvider[] {
  return pools.flatMap((pool) => {
    const windows = displayLimitWindows(pool);
    if (windows.length === 0) return [];
    // A model's own allowance must not look like the whole plan's; the popover still lists it.
    const general = windows.filter((window) => windowLimitsModel(window, null));
    return [
      {
        driver: pool.driver,
        accountCount: pool.accounts.length,
        accentColor: pool.accounts.length === 1 ? pool.accounts[0]?.accentColor : undefined,
        windows,
        rings: (general.length > 0 ? general : windows).slice(0, 2).toReversed(),
      },
    ];
  });
}

const lowest = (provider: UsageRingProvider) =>
  Math.min(...provider.rings.map((window) => window.remainingPercent));

/** Keeps the providers closest to their limit when there are more than `slots`, in stable order. */
export function usageRingLayout(providers: readonly UsageRingProvider[], slots: number) {
  if (providers.length <= slots) return { shown: providers, more: [] };
  const kept = new Set(
    providers.toSorted((left, right) => lowest(left) - lowest(right)).slice(0, slots - 1),
  );
  return {
    shown: providers.filter((provider) => kept.has(provider)),
    more: providers.filter((provider) => !kept.has(provider)),
  };
}
