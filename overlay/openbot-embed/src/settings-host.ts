import type {
  AgentEvent,
  AgentStatus,
  AgentVoiceChanges,
  ClientAgentSummary,
  ServerSummary,
  TeamMemberSummary,
  TeamPresenceSnapshot,
  TeamRealtimeEvent,
} from "@openbot/contracts/ipc";
import {
  isAgentStatus,
  isTeamPresenceSnapshot,
  NO_AGENT_VOICE,
  withAgentVoiceChange,
} from "@openbot/contracts/ipc";
import { TEAM_API_ROUTES } from "@openbot/contracts/team-api-routes";
import {
  AGENT_VOICES_CAPABILITY,
  AGENT_VOICES_ROUTES,
  decodeAgentVoicesSnapshot,
} from "@openbot/contracts/team-protocol/agent-voices-v1";
import { runTeamEffect } from "@openbot/team-client";
import { verifyEd25519Base64Url } from "@openbot/team-client/ed25519";
import {
  RemoteTeamDirectoryClient,
  type RemoteTeamHost,
  type RemoteTeamMember,
} from "@openbot/team-client/remote-directory";
import type { TeamApiRequest } from "@openbot/team-client/team-api-requests";
import { ACCOUNT_API_URL } from "@openbot-ext/account";
import type { HostFile } from "@openbot-ext/attachment-media";
import { type ExtensionSession, hostKeys, hostListCache } from "@openbot-ext/extension-storage";
import type { ServerAdminPort } from "@openbot-renderer/features/servers/servers-port";
import type { WebAdminRuntime } from "@openbot-renderer/features/web-client/web-runtime";

type HostEvent = AgentEvent | TeamRealtimeEvent;

/** What the settings page takes from the T3 Code window around it. */
export interface SettingsConnection {
  readonly host: RemoteTeamHost;
  readonly session: ExtensionSession;
  readonly granted: readonly string[];
  readonly agents: () => readonly ClientAgentSummary[];
  /** Answers with the host's plain data; the page decodes it itself. */
  readonly request: (
    method: string,
    path: string,
    body?: unknown,
    upload?: unknown,
  ) => Promise<unknown>;
  readonly download: (attachmentId: string) => Promise<HostFile>;
  readonly onHostEvent: (listener: (event: HostEvent) => void) => () => void;
}

export interface HostCallsContext {
  readonly server: () => ServerSummary;
  readonly hostRequest: (serverId?: string) => TeamApiRequest;
  readonly saveFile: (file: HostFile) => void;
  readonly workspace: {
    readonly state: { readonly capabilities: readonly string[] };
    readonly runtime: { readonly download: (attachmentId: string) => Promise<HostFile> };
    readonly onHostEvent: (listener: (event: HostEvent) => void) => () => void;
    readonly listShownAgents: () => Promise<ClientAgentSummary[]>;
  };
}

const PROTOCOL = 3;

export function serverSummary(
  { hostId, name, logoKey: _logoKey, ...host }: RemoteTeamHost,
  granted: readonly string[],
): ServerSummary {
  const optional = Object.fromEntries(
    (
      [
        "appearance",
        "memberLimit",
        "licenseRaisesMemberLimit",
        "hosted",
        "restartAvailable",
        "storageGb",
        "paymentRequired",
        "customPlan",
      ] as const
    ).flatMap((key) => (host[key] === undefined ? [] : [[key, host[key]]])),
  );
  return {
    id: hostId,
    name,
    kind: "remote",
    role: host.role,
    apiUrl: null,
    logoUrl: null,
    active: true,
    state: "online",
    notificationsMuted: false,
    notificationsMutedUntil: null,
    remoteDesktopAvailable: false,
    ...optional,
    compatibility: {
      localAppVersion: "web",
      hostAppVersion: null,
      localProtocol: { minimum: PROTOCOL, maximum: PROTOCOL },
      hostProtocol: null,
      negotiatedProtocol: PROTOCOL,
      capabilities: [...granted],
    },
    issue: null,
  } as ServerSummary;
}

const isoDate = (at: number | null | undefined) =>
  at === null || at === undefined ? null : new Date(at).toISOString();

function teamMember(member: RemoteTeamMember): TeamMemberSummary {
  return {
    id: member.membershipId,
    username: member.email,
    email: member.email,
    name: member.name,
    avatarUrl: member.avatarUrl ?? null,
    role: member.role,
    createdAt: isoDate(member.createdAt ?? 0) ?? "",
    disabled: member.status !== "active",
  } as TeamMemberSummary;
}

export async function createSettingsHost(connection: SettingsConnection) {
  const { host, session, granted } = connection;
  // The page has its own copies of the built-in types, so data and errors are made anew here.
  const request: TeamApiRequest = async (method, path, decode, body, upload) => {
    let answer: unknown;
    try {
      answer = await connection.request(method, path, body, upload);
    } catch (error) {
      throw new Error((error as { message?: string } | null)?.message ?? "The request failed.");
    }
    return decode(structuredClone(answer));
  };
  const directory = new RemoteTeamDirectoryClient({
    apiUrl: ACCOUNT_API_URL,
    token: session.token,
    fetch: (input, init) => fetch(input, init),
    hostKeys: hostKeys(session.user.id),
    verifyHostKeySignature: verifyEd25519Base64Url,
    hostListCache: hostListCache(session.user.id),
  });
  const { hostId } = host;
  const listMembers = async () =>
    (await runTeamEffect(directory.listMembers(hostId))).map(teamMember);
  const member = async (memberId: string) => {
    const found = (await listMembers()).find((entry) => entry.id === memberId);
    if (!found) throw new Error("This member is no longer on the server.");
    return found;
  };
  const team: ServerAdminPort = {
    getPresence: () =>
      request("GET", TEAM_API_ROUTES.team.presence, (value): TeamPresenceSnapshot => {
        if (!isTeamPresenceSnapshot(value)) throw new Error("The server sent invalid data.");
        return value;
      }),
    listMembers,
    async listInvites() {
      const invites = await runTeamEffect(directory.listInvites(hostId));
      return invites
        .filter((invite) => invite.revokedAt === null)
        .map((invite) => ({
          id: invite.inviteId,
          role: invite.role,
          email: invite.email,
          expiresAt: isoDate(invite.expiresAt) ?? "",
          usedAt: isoDate(invite.usedAt),
          permanent: invite.permanent,
          useCount: invite.useCount,
        })) as Awaited<ReturnType<ServerAdminPort["listInvites"]>>;
    },
    async createInvite(input) {
      const invite = await runTeamEffect(
        input.email
          ? directory.sendInviteEmail(host, { role: input.role, email: input.email })
          : directory.createInvite(host, input),
      );
      return {
        id: invite.inviteId,
        role: input.role,
        expiresAt: isoDate(invite.expiresAt) ?? "",
        usedAt: null,
        email: input.email ?? null,
        permanent: input.permanent ?? false,
        useCount: 0,
        inviteUrl: invite.inviteUrl,
      };
    },
    async updateMember(input) {
      const { role } = await member(input.memberId);
      if (role === "owner") throw new Error("The owner cannot be changed here.");
      await runTeamEffect(
        input.disabled
          ? directory.leaveHost(hostId, input.memberId)
          : directory.updateMember(
              hostId,
              input.memberId,
              input.role ?? role,
              input.disabled === false,
            ),
      );
      return member(input.memberId);
    },
    removeMember: (memberId) => runTeamEffect(directory.leaveHost(hostId, memberId)),
    revokeInvite: (inviteId) => runTeamEffect(directory.revokeInvite(inviteId)),
  };
  const admin: WebAdminRuntime = { request, download: request, team };
  const voices = () =>
    granted.includes(AGENT_VOICES_CAPABILITY)
      ? request("POST", AGENT_VOICES_ROUTES.read, decodeAgentVoicesSnapshot, {})
      : Promise.resolve({ agents: [] });
  return {
    admin,
    request,
    readStatus: () =>
      request("GET", TEAM_API_ROUTES.agents.status, (value): AgentStatus => {
        if (!isAgentStatus(value)) throw new Error("The server sent invalid data.");
        return value;
      }),
    readHost: async () =>
      (await runTeamEffect(directory.listHosts())).find((entry) => entry.hostId === hostId) ?? host,
    async listVoicedAgents() {
      const byAgent = new Map((await voices()).agents.map((entry) => [entry.agentId, entry]));
      return structuredClone(connection.agents()).map((agent) =>
        withAgentVoiceChange(agent, byAgent.get(agent.id) ?? NO_AGENT_VOICE),
      );
    },
    setVoices: (input: AgentVoiceChanges) =>
      request("POST", AGENT_VOICES_ROUTES.set, decodeAgentVoicesSnapshot, {
        agents: input.agents.map((entry) => ({ ...entry })),
      }),
  };
}
