import { useAtomValue } from "@effect/atom-react";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import {
  collectLimitAccounts,
  collectLimitPools,
  type LimitPoolWindow,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import { formatDuration } from "@t3tools/shared/usageLimitsCopy";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { type ReactNode, useState } from "react";

import { nextPoolReset } from "../components/chat/ThreadDetailsUsage.logic";
import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { providerClients } from "../components/settings/providerDriverMeta";
import { Button } from "../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { SidebarMenuButton, SidebarMenuItem, useSidebarMobile } from "../components/ui/sidebar";
import { barColor } from "../components/usage/UsageLimits";
import {
  readUsagePagePreferences,
  saveUsagePagePreferences,
} from "../components/usage/usagePagePreferences";
import { useNowMinute } from "../hooks/useNowMinute";
import { useClientSettings } from "../hooks/useSettings";
import { environmentPresentations } from "../state/presentation";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import {
  type UsageRingProvider,
  usageRingLayout,
  usageRingProviders,
  usageTone,
} from "./usageRings";

const SLOTS = 4;
const RING = { center: 17, radius: 15, stroke: 2.25, spacing: 4.5 };

function ringColor(provider: UsageRingProvider, remaining: number): string {
  const tone = usageTone(remaining);
  if (tone === "critical") return "var(--destructive)";
  if (tone === "warning") return "var(--warning)";
  const accent = normalizeProviderAccentColor(provider.accentColor);
  if (accent) return accent;
  // OpenBot's lavender: T3 Code's own Codex color is plain foreground, which reads as the track.
  if (provider.driver === "codex") return "light-dark(#8e4fc0, #d6adf2)";
  return barColor(provider.driver);
}

function providerLabel(provider: UsageRingProvider): string {
  return providerClients.get(provider.driver)?.label ?? String(provider.driver);
}

function Rings({ provider, showUsed }: { provider: UsageRingProvider; showUsed: boolean }) {
  return (
    <>
      <svg className="absolute inset-0.5 size-7" viewBox="0 0 34 34" fill="none" aria-hidden>
        {provider.rings.map((window, index) => {
          const radius = RING.radius - index * RING.spacing;
          const value = usageLimitDisplayPercent(window.remainingPercent, showUsed);
          return (
            <g key={`${window.kind}:${window.id}`} strokeWidth={RING.stroke}>
              <circle
                cx={RING.center}
                cy={RING.center}
                r={radius}
                stroke="currentColor"
                opacity={0.15}
              />
              {value > 0 ? (
                <circle
                  cx={RING.center}
                  cy={RING.center}
                  r={radius}
                  pathLength={100}
                  strokeDasharray={`${value} 100`}
                  strokeLinecap="round"
                  transform={`rotate(-90 ${RING.center} ${RING.center})`}
                  className="transition-[stroke-dasharray] duration-300 motion-reduce:transition-none"
                  style={{ stroke: ringColor(provider, window.remainingPercent) }}
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      <ProviderInstanceIcon
        driverKind={provider.driver}
        displayName={providerLabel(provider)}
        iconClassName={provider.rings.length > 1 ? "size-2.5" : "size-3.5"}
      />
    </>
  );
}

function WindowRow({
  provider,
  window,
  now,
  showUsed,
}: {
  provider: UsageRingProvider;
  window: LimitPoolWindow;
  now: number;
  showUsed: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const value = usageLimitDisplayPercent(window.remainingPercent, showUsed);
  const reset = nextPoolReset(window, now);
  const duration = reset ? formatDuration(reset.at - now, m) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2 text-xs">
        <span className="font-semibold text-foreground tabular-nums">
          {showUsed ? gt`${{ used: value }}% used` : gt`${{ remaining: value }}% left`}
        </span>
        <span className="min-w-0 truncate text-muted-foreground">{window.label}</span>
        {reset && duration ? (
          <span className="ms-auto shrink-0 text-muted-foreground tabular-nums">
            {window.members.length > 1
              ? gt`+${{ percent: reset.restoresPercent }}% in ${{ duration }}`
              : gt`resets in ${{ duration }}`}
          </span>
        ) : null}
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full"
          style={{
            width: `${value}%`,
            backgroundColor: ringColor(provider, window.remainingPercent),
          }}
        />
      </div>
    </div>
  );
}

function UsageRingButton({
  label,
  providers,
  now,
  showUsed,
  onOpen,
  children,
}: {
  label: string;
  providers: readonly UsageRingProvider[];
  now: number;
  showUsed: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [open, setOpen] = useState(false);
  const openUsage = () => {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
    saveUsagePagePreferences({ ...readUsagePagePreferences(), metric: "limits" });
    void navigate({ to: "/usage" });
  };
  return (
    <SidebarMenuItem className="shrink-0">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) onOpen();
        }}
      >
        <PopoverTrigger
          openOnHover
          render={<SidebarMenuButton size="icon" className="relative" aria-label={label} />}
        >
          {children}
        </PopoverTrigger>
        <PopoverPopup side="top" align="start" width="md" padding="compact" aria-label={label}>
          <div className="flex flex-col gap-4 py-1">
            {providers.map((provider) => (
              <section key={provider.driver} className="flex flex-col gap-3">
                <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <ProviderInstanceIcon
                    driverKind={provider.driver}
                    displayName={providerLabel(provider)}
                    iconClassName="size-4"
                  />
                  {providerLabel(provider)}
                  {provider.accountCount > 1 ? (
                    <span className="text-xs font-normal text-muted-foreground">
                      {gt`${{ count: provider.accountCount }} accounts`}
                    </span>
                  ) : null}
                </h2>
                {provider.windows.map((window) => (
                  <WindowRow
                    key={`${window.kind}:${window.id}`}
                    provider={provider}
                    window={window}
                    now={now}
                    showUsed={showUsed}
                  />
                ))}
              </section>
            ))}
            <Button size="xs" variant="ghost-muted" className="self-start" onClick={openUsage}>
              {gt`Usage limits`}
            </Button>
          </div>
        </PopoverPopup>
      </Popover>
    </SidebarMenuItem>
  );
}

/** OpenBot's usage rings in T3 Code's sidebar footer, drawn from T3 Code's own limits. */
export function OpenBotUsageRings() {
  const gt = useGT();
  // The tick is UTC to the minute, without a zone.
  const now = Date.parse(`${useNowMinute()}Z`);
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const providers = usageRingProviders(collectLimitPools(collectLimitAccounts(presentations), now));
  if (providers.length === 0) return null;
  const { shown, more } = usageRingLayout(providers, SLOTS);

  // Automatic refreshes share the Usage page's five-minute cooldown.
  const refresh = () => {
    for (const [environmentId, { connection, serverConfig }] of presentations) {
      if (connection.phase !== "connected" || serverConfig === null) continue;
      void refreshUsageLimits(
        environmentId,
        () => refreshProviders({ environmentId, input: { limitsOnly: true, fresh: false } }),
        true,
      );
    }
  };
  const shared = { now, showUsed, onOpen: refresh };
  return (
    // Beside the icons when they fit, otherwise on a line of their own above them.
    <li
      data-usage-rings
      className="-order-1 shrink-0 basis-full @min-[18.5rem]:order-none @min-[18.5rem]:basis-auto"
    >
      <ul className="flex items-center" aria-label={gt`Usage limits`}>
        {shown.map((provider) => {
          const windows = provider.rings
            .map((window) => {
              const value = usageLimitDisplayPercent(window.remainingPercent, showUsed);
              const name = window.label;
              return showUsed
                ? gt`${{ name }}: ${{ used: value }}% used`
                : gt`${{ name }}: ${{ remaining: value }}% left`;
            })
            .join(", ");
          return (
            <UsageRingButton
              key={provider.driver}
              label={`${providerLabel(provider)}. ${windows}`}
              providers={[provider]}
              {...shared}
            >
              <Rings provider={provider} showUsed={showUsed} />
            </UsageRingButton>
          );
        })}
        {more.length > 0 ? (
          <UsageRingButton label={gt`More usage limits`} providers={more} {...shared}>
            <span className="text-xs font-semibold tabular-nums">+{more.length}</span>
          </UsageRingButton>
        ) : null}
      </ul>
    </li>
  );
}
