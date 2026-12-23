import type { ConversationSearchPage, StoredFileRow } from "@openbot/contracts/ipc";
import { isQueueSnapshot, STORAGE_CAPABILITY } from "@openbot/contracts/ipc";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { TEAM_API_ROUTES } from "@openbot/contracts/team-api-routes";
import { AGENT_INSTALL_CAPABILITY } from "@openbot/contracts/team-protocol/agent-install-v1";
import { AGENT_MEMORIES_CAPABILITY } from "@openbot/contracts/team-protocol/agent-memories-v1";
import { AGENT_THREAD_BRANCHES_CAPABILITY } from "@openbot/contracts/team-protocol/agent-thread-branches-v1";
import { AGENT_THREADS_CAPABILITY } from "@openbot/contracts/team-protocol/agent-threads-v1";
import { AGENT_TURN_RETRY_CAPABILITY } from "@openbot/contracts/team-protocol/agent-turn-retry-v1";
import { DASHBOARD_PAGES_CAPABILITY } from "@openbot/contracts/team-protocol/dashboard-pages-v1";
import { DASHBOARD_CAPABILITY } from "@openbot/contracts/team-protocol/dashboard-v1";
import { EMAIL_DRAFTS_CAPABILITY } from "@openbot/contracts/team-protocol/email-drafts-v1";
import {
  EMAIL_BCC_CAPABILITY,
  EMAIL_CAPABILITY,
  EMAIL_FILES_CAPABILITY,
  EMAIL_SUGGEST_CAPABILITY,
} from "@openbot/contracts/team-protocol/email-v1";
import { MESSAGE_PINS_CAPABILITY } from "@openbot/contracts/team-protocol/message-pins-v1";
import {
  decodeRoutineCalendarResponse,
  ROUTINE_CALENDAR_CAPABILITY,
  ROUTINE_CALENDAR_ROUTES,
} from "@openbot/contracts/team-protocol/routine-calendar-v1";
import { ROUTINES_ONCE_CAPABILITY } from "@openbot/contracts/team-protocol/routines-once-v1";
import { SIGN_IN_RELAY_CAPABILITY } from "@openbot/contracts/team-protocol/sign-in-relay-v1";
import { SKILLS_ADMIN_CAPABILITY } from "@openbot/contracts/team-protocol/skills-admin-v1";
import { STORAGE_CHANNEL_CAPABILITY } from "@openbot/contracts/team-protocol/storage-channel-v1";
import {
  decodeThreadMessageSearchResponse,
  THREAD_MESSAGE_SEARCH_CAPABILITY,
  THREAD_MESSAGE_SEARCH_ROUTES,
} from "@openbot/contracts/team-protocol/thread-message-search-v1";
import { VOICE_TRANSCRIPTION_CAPABILITY } from "@openbot/contracts/team-protocol/voice-transcription-v1";
import {
  WORKFLOWS_PAUSE_CAPABILITY,
  WORKFLOWS_PAUSE_ROUTES,
} from "@openbot/contracts/team-protocol/workflows-pause-v1";
import {
  WORKFLOWS_CAPABILITY,
  WORKFLOWS_ROUTES,
} from "@openbot/contracts/team-protocol/workflows-v1";
import { runTeamEffect } from "@openbot/team-client";
import {
  deleteStoredFile,
  getStorageUsage,
  listAgentSkills,
  setAgentSkillEnabled,
} from "@openbot/team-client/team-admin-requests";
import {
  agentTaskControl,
  branchAgentThread,
  cancelQueuedMessage,
  deleteAgentThread,
  listInstalledSkills,
  listMessagePins,
  readAgentMemories,
  renameAgentThread,
  retryAgentTurn,
  setMessagePinned,
  steerQueuedMessage,
  teamAgentRoutinesApi,
  type TeamApiRequest,
  teamChannelsApi,
} from "@openbot/team-client/team-api-requests";
import {
  decodeRemoteWorkflowList,
  decodeRemoteWorkflowRunPage,
} from "@openbot/team-client/workflow-decoding";
import { recordingToWav } from "@openbot/ui/voice-recording";
import { Effect } from "effect";
import type { Workspace } from "@openbot-ext/workspace";

import { createDashboardFeatures } from "./dashboard-features";
import { createEmailFeatures } from "./email-features";
import { createMarketFeatures } from "./market-features";
import { createMcpFeatures } from "./mcp-features";
import { createTaskFeatures } from "./task-features";
import type {
  OpenBotAttachment,
  OpenBotBrowserTab,
  OpenBotCapabilities,
  OpenBotFeatures,
  OpenBotOwner,
  OpenBotSchedule,
  OpenBotWorkflow,
} from "./types";

const UPCOMING_DAYS = 7;
const UPCOMING_LIMIT = 12;
const RUN_LIMIT = 10;
const SEARCH_LIMIT = 30;
const ACTIVE_RUN = new Set(["running", "approval", "stopping"]);

export function readCapabilities(
  granted: readonly string[],
  manages: boolean,
): OpenBotCapabilities {
  const has = (capability: string) => granted.includes(capability);
  return {
    routinesOnce: has(ROUTINES_ONCE_CAPABILITY),
    skills: has(SKILLS_ADMIN_CAPABILITY),
    files: has(STORAGE_CAPABILITY),
    channelFiles: has(STORAGE_CHANNEL_CAPABILITY),
    pins: has(MESSAGE_PINS_CAPABILITY),
    search: has(THREAD_MESSAGE_SEARCH_CAPABILITY),
    workflows: has(WORKFLOWS_CAPABILITY),
    workflowPause: has(WORKFLOWS_PAUSE_CAPABILITY),
    calendar: has(ROUTINE_CALENDAR_CAPABILITY),
    dictation: has(VOICE_TRANSCRIPTION_CAPABILITY),
    retry: has(AGENT_TURN_RETRY_CAPABILITY),
    threads: has(AGENT_THREADS_CAPABILITY),
    threadBranches: has(AGENT_THREAD_BRANCHES_CAPABILITY),
    channels: true,
    dashboard: has(DASHBOARD_CAPABILITY),
    dashboardPages: has(DASHBOARD_PAGES_CAPABILITY),
    email: has(EMAIL_CAPABILITY),
    emailDrafts: has(EMAIL_DRAFTS_CAPABILITY),
    emailFiles: has(EMAIL_FILES_CAPABILITY),
    emailSuggest: has(EMAIL_SUGGEST_CAPABILITY),
    emailBcc: has(EMAIL_BCC_CAPABILITY),
    installAgents: manages && has(AGENT_INSTALL_CAPABILITY),
    installSkills: manages && has(SKILLS_ADMIN_CAPABILITY),
    mcpSignIn: manages && has(SIGN_IN_RELAY_CAPABILITY),
  };
}

/** OpenBot wraps the server's own message in an error of its own. */
async function run<A, E>(effect: Effect.Effect<A, E>): Promise<A> {
  try {
    return (await runTeamEffect(effect as Parameters<typeof runTeamEffect>[0])) as A;
  } catch (error) {
    throw error instanceof Error && error.cause instanceof Error ? error.cause : error;
  }
}

function ignore(): void {}

type AgentBrowserTab = OpenBotBrowserTab & { readonly ownerAgentId: unknown };

function decodeBrowserTabs(value: unknown): AgentBrowserTab[] {
  if (!Array.isArray(value)) throw new Error("The server returned an invalid browser tab list.");
  return value.flatMap((tab: unknown) =>
    isDynamicRecord(tab) && isString(tab.id)
      ? [
          {
            id: tab.id,
            title: isString(tab.title) ? tab.title : "",
            url: isString(tab.url) ? tab.url : "",
            loading: tab.loading === true,
            ownerAgentId: tab.ownerAgentId ?? tab.ownerBotId,
          },
        ]
      : [],
  );
}

export function createFeatures(options: {
  readonly connected: () => { readonly workspace: Workspace; readonly granted: readonly string[] };
  readonly apiBaseUrl: () => string;
  readonly attachment: (file: StoredFileRow) => OpenBotAttachment;
  readonly hosted: () => boolean;
  readonly mcpChanged: () => void;
}): OpenBotFeatures {
  const request: TeamApiRequest = (...args) => options.connected().workspace.request(...args);
  const has = (capability: string) => options.connected().granted.includes(capability);
  const once = () => has(ROUTINES_ONCE_CAPABILITY);
  const agentRoutines = teamAgentRoutinesApi(request, undefined, once);
  const channels = teamChannelsApi(request, once);
  const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

  const changeRoutine = async (
    owner: OpenBotOwner,
    routineId: string,
    change: { name?: string; instruction?: string; active?: boolean; schedule?: OpenBotSchedule },
  ) => {
    const { schedule, ...rest } = change;
    // The screen only sends schedules it can edit, so an "advanced" one never gets here.
    const body = { ...rest, ...(schedule ? { schedule: schedule as never } : {}), routineId };
    if (owner.kind === "agent") await agentRoutines.updateRoutine({ ...body, agentId: owner.id });
    else await channels.updateChannelRoutine({ ...body, channelId: owner.id });
  };

  return {
    ...createDashboardFeatures(request),
    ...createEmailFeatures(request, has),
    ...createTaskFeatures(request, has, run),
    ...createMcpFeatures({
      request,
      has,
      run,
      hosted: options.hosted,
      changed: options.mcpChanged,
    }),
    ...createMarketFeatures({
      apiBaseUrl: options.apiBaseUrl,
      request,
      workspace: () => options.connected().workspace,
      run,
    }),

    async listRoutines(owner) {
      const routines =
        owner.kind === "agent"
          ? await agentRoutines.listRoutines(owner.id)
          : await channels.listChannelRoutines(owner.id);
      return routines.map((routine) => ({
        id: routine.id,
        name: routine.name,
        instruction: routine.instruction,
        active: routine.active,
        schedule: routine.trigger.schedule as OpenBotSchedule,
        nextRunAt: routine.active ? routine.trigger.nextRunAt : null,
      }));
    },
    async saveRoutine(owner, routineId, draft) {
      if (routineId !== null) return changeRoutine(owner, routineId, draft);
      if (!draft.schedule) throw new Error("Choose when the routine runs.");
      const body = {
        name: draft.name,
        instruction: draft.instruction,
        active: true,
        timezone: timezone(),
        schedule: draft.schedule as never,
      };
      if (owner.kind === "agent") await agentRoutines.createRoutine({ ...body, agentId: owner.id });
      else await channels.createChannelRoutine({ ...body, channelId: owner.id });
    },
    setRoutineActive: (owner, routineId, active) => changeRoutine(owner, routineId, { active }),
    async deleteRoutine(owner, routineId) {
      if (owner.kind === "agent") {
        await agentRoutines.deleteRoutine({ agentId: owner.id, routineId });
      } else await channels.deleteChannelRoutine({ channelId: owner.id, routineId });
    },
    async runRoutine(owner, routineId) {
      if (owner.kind === "agent") {
        await agentRoutines.testRoutine({ agentId: owner.id, routineId });
      } else await channels.testChannelRoutine({ channelId: owner.id, routineId });
    },
    async listRoutineRuns(owner, routineId) {
      const runs =
        owner.kind === "agent"
          ? await agentRoutines.listRoutineRuns({ agentId: owner.id, routineId, limit: RUN_LIMIT })
          : await channels.listChannelRoutineRuns({
              channelId: owner.id,
              routineId,
              limit: RUN_LIMIT,
            });
      return runs.map((entry) => ({
        id: entry.id,
        status: entry.status,
        scheduledFor: entry.scheduledFor,
        error: entry.error,
      }));
    },

    async listMemories(owner) {
      const memories =
        owner.kind === "channel"
          ? await channels.listChannelMemories(owner.id)
          : await run(
              readAgentMemories(
                (method, path, decode, body) =>
                  Effect.tryPromise({
                    try: () => request(method, path, decode, body),
                    catch: (cause) => (cause instanceof Error ? cause : new Error(String(cause))),
                  }),
                owner.id,
                has(AGENT_MEMORIES_CAPABILITY),
              ),
            );
      return memories
        .map((memory) => ({
          id: memory.id,
          text: memory.text,
          automatic: memory.origin === "automatic",
          updatedAt: memory.updatedAt,
        }))
        .toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    },
    async saveMemory(owner, memoryId, text) {
      if (owner.kind === "channel") {
        if (memoryId === null) await channels.createChannelMemory({ channelId: owner.id, text });
        else await channels.updateChannelMemory({ channelId: owner.id, memoryId, text });
        return;
      }
      const all = TEAM_API_ROUTES.agent.memories(owner.id);
      if (memoryId === null) await request("POST", all, ignore, { text });
      else await request("PATCH", `${all}/${encodeURIComponent(memoryId)}`, ignore, { text });
    },
    async deleteMemory(owner, memoryId) {
      if (owner.kind === "channel") {
        await channels.deleteChannelMemory({ channelId: owner.id, memoryId });
        return;
      }
      const all = TEAM_API_ROUTES.agent.memories(owner.id);
      await request("DELETE", `${all}/${encodeURIComponent(memoryId)}`, ignore);
    },

    async listSkills(agentId) {
      const skills = has(SKILLS_ADMIN_CAPABILITY)
        ? await run(listAgentSkills(request, agentId))
        : await run(listInstalledSkills(request, agentId));
      return skills.map((skill) => ({
        id: skill.skillId,
        name: skill.name,
        description: skill.description ?? "",
        enabled: skill.enabled !== false,
        problem: skill.problem ?? null,
      }));
    },
    async setSkillEnabled(agentId, skillId, enabled) {
      await run(setAgentSkillEnabled(request, { agentId, skillId, enabled }));
    },

    async listFiles(owner) {
      const usage = await run(
        getStorageUsage(
          request,
          owner.kind === "agent"
            ? { scope: "agent", agentId: owner.id }
            : { scope: "channel", channelId: owner.id },
        ),
      );
      return usage.files
        .filter((file) => file.status === "available")
        .map((file) => ({
          ...options.attachment(file),
          createdAt: file.createdAt,
          fromUser: file.source === "attachment",
          deletable: file.deletable,
        }))
        .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt));
    },
    async deleteFile(fileId) {
      await run(deleteStoredFile(request, { fileId }));
    },

    async listBrowserTabs(agentId) {
      const tabs = await request("GET", "/v1/browser/tabs", decodeBrowserTabs);
      return tabs
        .filter((tab) => tab.ownerAgentId === agentId)
        .map(({ id, title, url, loading }) => ({ id, title, url, loading }));
    },
    async previewBrowserTab(tabId) {
      return request(
        "POST",
        "/v1/browser/preview",
        (value) => {
          const image = isDynamicRecord(value) ? value.dataUrl : null;
          if (!isString(image) || !image.startsWith("data:image/")) {
            throw new Error("The server returned an invalid preview.");
          }
          return image;
        },
        { tabId },
      );
    },
    async controlBrowserTab(tabId, action) {
      if (action === "back" || action === "forward") {
        await request("POST", "/v1/browser/navigate", ignore, { tabId, direction: action });
      } else await request("POST", `/v1/browser/${action}`, ignore, { tabId });
    },

    async listQueue(agentId) {
      const { agents } = options.connected().workspace.state;
      const queue = await request("GET", TEAM_API_ROUTES.agent.queue(agentId), (value) => {
        if (!isQueueSnapshot(value)) throw new Error("The server returned an invalid queue.");
        return value;
      });
      return queue.deliveries
        .filter((entry) => entry.status === "queued")
        .map((entry) => ({
          id: entry.id,
          text: entry.text,
          attachments: entry.attachments.length,
          from:
            entry.sender.kind === "routine"
              ? entry.sender.routineName
              : entry.sender.kind === "agent"
                ? nameOf(agents, entry.sender.agentId)
                : null,
        }));
    },
    async sendQueuedNow(agentId, deliveryId, turnId) {
      await run(steerQueuedMessage(request, { agentId, deliveryId, expectedTurnId: turnId }));
    },
    async cancelQueued(agentId, deliveryId) {
      await run(cancelQueuedMessage(request, { agentId, deliveryId }));
    },

    async listPins(agentId) {
      const { pins } = await run(listMessagePins(request, agentId));
      return pins.map((pin) => ({
        messageId: pin.messageId,
        taskId: pin.taskId,
        threadTitle: pin.threadTitle,
        fromUser: pin.author === "user",
        text: pin.text,
        createdAt: pin.createdAt,
      }));
    },
    async setPinned(agentId, taskId, messageId, pinned) {
      await run(
        setMessagePinned(request, {
          agentId,
          ...(taskId === null ? {} : { taskId }),
          messageId,
          pinned,
        }),
      );
    },
    async search(query, agentId) {
      const page: ConversationSearchPage = await request(
        "POST",
        THREAD_MESSAGE_SEARCH_ROUTES.search,
        decodeThreadMessageSearchResponse,
        { query, agentId, cursor: null, limit: SEARCH_LIMIT },
      );
      return page.results.map(({ agentId: owner, message, taskId }) => ({
        agentId: owner,
        taskId: taskId ?? null,
        messageId: message.id,
        text: message.text,
        createdAt: message.createdAt,
        fromUser: message.author === "user",
      }));
    },

    async retryTurn(agentId, turnId) {
      await run(retryAgentTurn(request, { agentId, turnId }));
    },
    async renameThread(agentId, taskId, title) {
      await run(renameAgentThread(request, { agentId, taskId, title }));
    },
    async closeThread(agentId, taskId) {
      await run(agentTaskControl(request, "close", { agentId, taskId }));
    },
    async deleteThread(agentId, taskId) {
      await run(deleteAgentThread(request, { agentId, taskId }));
    },
    async branchThread(agentId, taskId, messageId) {
      const task = await run(
        branchAgentThread(request, {
          agentId,
          taskId,
          messageId,
          requestId: crypto.randomUUID(),
        }),
      );
      return task.id;
    },

    async listWorkflows() {
      const workflows = await request("POST", WORKFLOWS_ROUTES.list, decodeRemoteWorkflowList, {});
      return Promise.all(
        workflows.map(async (workflow): Promise<OpenBotWorkflow> => {
          const active = workflow.lastRun !== null && ACTIVE_RUN.has(workflow.lastRun.status);
          const newest = active
            ? await request("POST", WORKFLOWS_ROUTES.runs, decodeRemoteWorkflowRunPage, {
                workflowId: workflow.id,
                limit: 1,
              }).catch(() => null)
            : null;
          const detail = newest?.runs[0];
          return {
            id: workflow.id,
            title: workflow.title,
            steps: workflow.steps,
            paused: workflow.paused === true,
            lastRun: workflow.lastRun,
            activeRunId: detail && ACTIVE_RUN.has(detail.run.status) ? detail.run.id : null,
            approvalStepId: detail?.steps.find((step) => step.status === "approval")?.id ?? null,
          };
        }),
      );
    },
    async startWorkflow(workflowId) {
      await request("POST", WORKFLOWS_ROUTES.startRun, ignore, {
        workflowId,
        requestId: crypto.randomUUID(),
      });
    },
    async stopWorkflowRun(runId) {
      await request("POST", WORKFLOWS_ROUTES.stopRun, ignore, { runId });
    },
    async decideWorkflowStep(stepId, approved) {
      await request("POST", WORKFLOWS_ROUTES.decide, ignore, { stepId, approved });
    },
    async setWorkflowPaused(workflowId, paused) {
      await request("POST", WORKFLOWS_PAUSE_ROUTES.pause, ignore, { workflowId, paused });
    },
    async listUpcoming() {
      const from = new Date();
      const to = new Date(from.getTime() + UPCOMING_DAYS * 86_400_000);
      const calendar = await request(
        "POST",
        ROUTINE_CALENDAR_ROUTES.calendar,
        decodeRoutineCalendarResponse,
        { from: from.toISOString(), to: to.toISOString() },
      );
      if (!calendar) return [];
      const routines = new Map(calendar.routines.map((routine) => [routine.id, routine]));
      const seen = new Set<string>();
      return calendar.runs
        .filter((entry) => entry.status === "scheduled")
        .toSorted((left, right) => left.at.localeCompare(right.at))
        .flatMap((entry) => {
          const routine = routines.get(entry.routineId);
          // Only the next run of each, so an hourly routine does not fill the list.
          if (!routine || seen.has(routine.id)) return [];
          seen.add(routine.id);
          const { owner } = routine;
          return [
            {
              id: entry.id,
              name: routine.name,
              owner:
                owner.kind === "agent"
                  ? { kind: "agent" as const, id: owner.agentId }
                  : { kind: "channel" as const, id: owner.channelId },
              at: entry.at,
            },
          ];
        })
        .slice(0, UPCOMING_LIMIT);
    },

    async transcribe(recording) {
      const { transcribe } = options.connected().workspace;
      if (!transcribe) throw new Error("This server has no dictation.");
      return (await transcribe(await recordingToWav(recording))).trim();
    },
  };
}

function nameOf(agents: readonly { id: string; name: string }[], id: string): string {
  return agents.find((agent) => agent.id === id)?.name ?? "OpenBot";
}
