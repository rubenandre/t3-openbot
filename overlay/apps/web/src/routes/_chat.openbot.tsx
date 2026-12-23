import { createFileRoute } from "@tanstack/react-router";

import { SidebarInset } from "../components/ui/sidebar";
import {
  OPENBOT_TABS,
  OpenBotWorkspaceView,
  type OpenBotWorkspaceSearch,
} from "../openbot/OpenBotWorkspaceView";

const bounded = (value: unknown): string | undefined => {
  const text = typeof value === "number" ? String(value) : value;
  const trimmed = typeof text === "string" ? text.trim() : "";
  return trimmed || undefined;
};

export const openbotSearchFromUrl = (raw: Record<string, unknown>): OpenBotWorkspaceSearch => {
  const kind = raw.kind === "agent" || raw.kind === "channel" ? raw.kind : undefined;
  const id = bounded(raw.id);
  const task = bounded(raw.task);
  const view =
    raw.view === "sign-in" ||
    raw.view === "settings" ||
    raw.view === "new-agent" ||
    raw.view === "new-channel" ||
    raw.view === "agent-settings" ||
    raw.view === "dashboard" ||
    raw.view === "email" ||
    raw.view === "marketplace"
      ? raw.view
      : undefined;
  const tab = OPENBOT_TABS.find((entry) => entry !== "chat" && entry === raw.tab);
  const message = bounded(raw.message);
  return {
    ...(kind ? { kind } : {}),
    ...(id ? { id } : {}),
    ...(task ? { task } : {}),
    ...(tab ? { tab } : {}),
    ...(message ? { message } : {}),
    ...(view ? { view } : {}),
  };
};

export const Route = createFileRoute("/_chat/openbot")({
  validateSearch: openbotSearchFromUrl,
  component: OpenBotRoutePage,
});

function OpenBotRoutePage() {
  const search = Route.useSearch();
  return (
    <SidebarInset className="flex h-dvh min-w-0 flex-1 flex-col overflow-hidden">
      <OpenBotWorkspaceView search={search} />
    </SidebarInset>
  );
}
