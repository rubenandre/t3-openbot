import type { LimitPresentations } from "@t3tools/shared/usageLimits";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../test/render";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "../components/ui/sidebar";
import { OpenBotUsageRings } from "./OpenBotUsageRings";

const state = vi.hoisted(() => ({ atom: Symbol("presentations"), value: new Map() as unknown }));
vi.mock("../hooks/useNowMinute", () => ({ useNowMinute: () => "2026-01-01T12:00" }));
vi.mock("../state/presentation", () => ({
  environmentPresentations: { presentationsWithProvidersAtom: state.atom },
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => () => {},
}));
vi.mock("@effect/atom-react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@effect/atom-react")>();
  return {
    ...actual,
    useAtomValue: (atom: unknown, ...rest: ReadonlyArray<unknown>) =>
      atom === state.atom
        ? state.value
        : (actual.useAtomValue as (...args: ReadonlyArray<unknown>) => unknown)(atom, ...rest),
  };
});

const provider = (driver: string, session: number, weekly: number) => ({
  instanceId: driver,
  driver,
  enabled: true,
  installed: true,
  status: "ready",
  auth: { status: "authenticated" },
  usageLimits: {
    checkedAt: "2026-01-01T12:00:00.000Z",
    windows: [
      {
        id: "session",
        kind: "session",
        label: "Session",
        usedPercent: session,
        resetsAt: "2026-01-01T14:30:00.000Z",
      },
      {
        id: "weekly",
        kind: "weekly",
        label: "Weekly",
        usedPercent: weekly,
        resetsAt: "2026-01-03T19:00:00.000Z",
      },
    ],
  },
});

it("shows a ring per provider and its limits in a popover", async () => {
  state.value = new Map([
    [
      "local",
      {
        entry: { target: { label: "Mac" } },
        connection: { phase: "offline" },
        serverConfig: {
          providers: [
            provider("claudeAgent", 30, 45),
            provider("codex", 5, 20),
            provider("cursor", 80, 95),
          ],
        },
      },
    ],
  ]) as unknown as LimitPresentations;
  const footer = (width: number) => (
    <div className="@container bg-sidebar p-2 text-sidebar-foreground" style={{ width }}>
      <SidebarMenu className="flex-row items-center @max-[18.5rem]:has-[[data-usage-rings]]:flex-wrap">
        {[1, 2, 3, 4].map((key) => (
          <SidebarMenuItem key={key} className="shrink-0">
            <SidebarMenuButton size="icon">{key}</SidebarMenuButton>
          </SidebarMenuItem>
        ))}
        <OpenBotUsageRings />
      </SidebarMenu>
    </div>
  );
  document.documentElement.classList.add("dark");
  await using screen = await render(
    <SidebarProvider>
      <div className="flex flex-col gap-6 p-4 pt-60">
        {footer(350)}
        {footer(256)}
      </div>
    </SidebarProvider>,
  );
  const claude = screen.getByRole("button", {
    name: /^Claude.*Weekly: 55% left, Session: 70% left/,
  });
  await expect.element(claude.first()).toBeVisible();
  const [wide, narrow] = claude.elements().map((element) => element.getBoundingClientRect());
  const icons = screen.getByRole("button", { name: "1" }).elements();
  expect(wide!.top).toBe(icons[0]!.getBoundingClientRect().top);
  expect(narrow!.bottom).toBeLessThanOrEqual(icons[1]!.getBoundingClientRect().top);
  await claude.first().click();
  await expect.element(page.getByText(/resets in 2h/)).toBeVisible();
  await expect.element(page.getByText("70% left")).toBeVisible();
});
