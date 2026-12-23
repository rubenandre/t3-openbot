import {
  type AgentStatus,
  canAdministerServer,
  type TeamPresenceSnapshot,
} from "@openbot/contracts/ipc";
import { HOSTED_SITES_CAPABILITY } from "@openbot/contracts/team-protocol/hosted-sites-v1";
import { runTeamEffect } from "@openbot/team-client";
import { manageOpenBotMcp } from "@openbot/team-client/team-admin-requests";
import type { SettingsPagePlacement } from "@openbot/ui/features/settings/SettingsDialogShell";
import type { HostFile } from "@openbot-ext/attachment-media";
import { ServerSettingsModal } from "@openbot-renderer/features/servers/ServerSettingsModal";
import { createWebProviderSettings } from "@openbot-renderer/features/web-client/web-provider-admin";
import { createWebServerSettings } from "@openbot-renderer/features/web-client/web-server-settings";
import {
  ServerSettingsPageTitle,
  SettingsPageFrame,
} from "@openbot-renderer/features/window/SettingsPageFrame";
import { Effect } from "effect";
import { createSignal, onCleanup, Show } from "solid-js";

import { createHostCalls } from "./host-calls.generated";
import { type createSettingsHost, serverSummary, type SettingsConnection } from "./settings-host";

const EMPTY_STATUS = { providers: [], models: [] } as unknown as AgentStatus;

export function platform(): "darwin" | "win32" | "linux" {
  if (/mac/iu.test(navigator.platform)) return "darwin";
  return /win/iu.test(navigator.platform) ? "win32" : "linux";
}

export interface SettingsPageProps {
  connection: SettingsConnection;
  host: Awaited<ReturnType<typeof createSettingsHost>>;
  onOpenAgent: (agentId: string) => void;
  onOpenLink: (url: string) => void;
  onServerChanged: () => void;
}

function saveFile(file: HostFile): void {
  const link = document.createElement("a");
  link.href = `data:${file.mimeType};base64,${file.base64}`;
  link.download = file.name;
  link.click();
}

const unavailable = () => Promise.reject(new Error("This is only in the OpenBot app."));

/** Signing in through the server's own browser needs OpenBot's screen for that browser. */
const noBrowser = new Proxy(
  {},
  {
    get: (_target, name) =>
      typeof name === "string" && name.startsWith("on") ? () => () => undefined : unavailable,
  },
);

/** OpenBot's server settings, as its web client opens them. */
export function ServerSettingsPage(props: SettingsPageProps) {
  const { connection, host } = props;
  const { granted } = connection;
  const [remote, setRemote] = createSignal(connection.host);
  const server = () => serverSummary(remote(), granted);
  const serverId = connection.host.hostId;
  const [status, setStatus] = createSignal<AgentStatus>(EMPTY_STATUS);
  const [presence, setPresence] = createSignal<TeamPresenceSnapshot | null>(null);
  const [mounts, setMounts] = createSignal<SettingsPagePlacement | undefined>();
  const [agents, setAgents] = createSignal(connection.agents());
  const has = (capability: string) => granted.includes(capability);

  const hostRequest = () => host.request;
  const listShownAgents = async () => structuredClone([...connection.agents()]);
  const calls = createHostCalls({
    server,
    hostRequest,
    saveFile,
    workspace: {
      state: { capabilities: granted },
      runtime: { download: connection.download },
      onHostEvent: connection.onHostEvent,
      listShownAgents,
    },
  });
  const settings = createWebServerSettings({
    server,
    admin: () => host.admin,
    presence,
    refreshHosts: async () => {
      setRemote(await host.readHost());
      props.onServerChanged();
    },
    setAppearance: (_hostId, appearance) => setRemote((current) => ({ ...current, appearance })),
  });
  const providers = createWebProviderSettings({
    server,
    request: hostRequest,
    status,
    setStatus,
    readStatus: host.readStatus,
    browser: noBrowser as never,
    agents: () => agents() as never,
  });
  void host.readStatus().then(setStatus, () => undefined);
  settings.open(null);
  const onChanged = (types: readonly string[]) => (listener: (id: string) => void) =>
    connection.onHostEvent((event) => {
      if (types.includes(event.type)) listener(serverId);
    });
  onCleanup(
    connection.onHostEvent((event) => {
      if (event.type === "provider-accounts-changed") providers.hostAccounts.changed(event.parts);
      else if (event.type === "agents-changed") setAgents(connection.agents());
      else if (event.type === "status") setStatus(structuredClone(event.status));
      else if (event.type === "team-presence") setPresence(structuredClone(event.snapshot));
    }),
  );
  const onOpenAgent = (agentId: string) => props.onOpenAgent(agentId);
  return (
    <>
      <SettingsPageFrame
        heading={<ServerSettingsPageTitle server={server()} />}
        onMounts={setMounts}
        onEscape={() => undefined}
        onClose={() => undefined}
      />
      <Show when={mounts()}>
        <ServerSettingsModal
          open
          page={mounts()}
          platform={platform()}
          remoteDesktopSupported={false}
          server={server()}
          hostStatus={null}
          members={settings.state.members}
          invites={settings.state.invites}
          loading={settings.state.loading}
          loadError={settings.state.error}
          onRetry={settings.refresh}
          onSaveIdentity={settings.saveIdentity}
          onSaveAppearance={settings.saveAppearance}
          onSetPublished={unavailable}
          onCreateInvite={settings.createInvite}
          onUpdateMember={settings.updateMember}
          onRemoveMember={settings.removeMember}
          onRevokeInvite={settings.revokeInvite}
          onOpenScreenRecordingSettings={unavailable}
          onRecheckScreenRecording={unavailable}
          storage={{
            hostName: server().name,
            canManage: canAdministerServer(server().role),
            calls: calls.storageCalls,
            onOpenAgent,
            onShowMessage: onOpenAgent,
          }}
          hostedSites={
            has(HOSTED_SITES_CAPABILITY)
              ? { api: calls.hostedSiteCalls, onOpenSite: props.onOpenLink }
              : undefined
          }
          providers={providers.settings()}
          hostUpdate={{ calls: calls.hostUpdateCalls, earlyAccess: calls.hostUpdateEarlyAccess() }}
          hostTimezone={{ calls: calls.hostTimezoneCalls }}
          hostVoiceModel={{ calls: calls.hostVoiceModelCalls }}
          geminiLiveKey={{ calls: calls.geminiLiveKeyCalls }}
          hostSignalHome={{ calls: calls.hostSignalHomeCalls }}
          hostTurnLimits={{
            calls: calls.hostTurnLimitsCalls,
            onChanged: onChanged(["host-turn-limits-changed"]),
          }}
          hostAgentLimit={{ calls: calls.hostAgentLimitCalls }}
          mediaApprovalCredits={{ calls: calls.hostMediaApprovalCreditsCalls }}
          hostPersonality={{ calls: calls.hostPersonalityCalls }}
          hostSharedInstructions={{ calls: calls.hostSharedInstructionsCalls }}
          hostMemoryLimit={{ calls: calls.hostMemoryLimitCalls }}
          memoryReview={{ calls: calls.hostMemoryReviewCalls }}
          skillLearning={{ calls: calls.hostSkillLearningCalls }}
          browsingMemory={{ calls: calls.hostBrowsingMemoryCalls }}
          hostPromptCacheTtl={{ calls: calls.hostPromptCacheTtlCalls }}
          claudeUserSetup={{ calls: calls.hostClaudeUserSetupCalls }}
          promptSuggestions={{ calls: calls.hostPromptSuggestionsCalls }}
          backgroundCompaction={{ calls: calls.hostBackgroundCompactionCalls }}
          voiceAudio={{ calls: calls.hostVoiceAudioCalls }}
          compactionSizes={{ calls: calls.hostContextCompactionSizesCalls }}
          providerEnvironment={{ calls: calls.hostProviderEnvironmentCalls }}
          hostModelVisibility={{ calls: calls.hostModelVisibilityCalls }}
          hostDefaultProvider={{ calls: providers.hostDefaultProviderCalls }}
          agentAccess={{ calls: calls.hostAgentAccessCalls, listAgents: listShownAgents }}
          openbotMcp={{
            listAgents: listShownAgents,
            manageOpenBotMcp: (input) =>
              runTeamEffect(
                manageOpenBotMcp(host.request, input).pipe(Effect.mapError((error) => error.cause)),
              ),
          }}
          serverAudit={{ calls: calls.hostServerAuditCalls, listAgents: listShownAgents }}
          agentDefaults={{
            calls: calls.hostAgentDefaultsCalls,
            listAgents: host.listVoicedAgents as never,
            setAgentVoices: host.setVoices,
            onAgentsChanged: onChanged(["agents-changed", "agent-voices-changed"]),
          }}
        />
      </Show>
    </>
  );
}
