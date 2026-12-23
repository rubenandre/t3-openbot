import type { ConversationMessage } from "@openbot/contracts/ipc";
import { AGENT_TASKS_CAPABILITY } from "@openbot/contracts/team-protocol/agent-tasks-v1";
import {
  listAgentTasks,
  readAgentTask,
  sendAgentTaskMessage,
  startAgentTask,
  type TeamApiRequest,
} from "@openbot/team-client/team-api-requests";
import type { Effect } from "effect";

import type { OpenBotFeatures } from "./types";

type TaskFeatures = Pick<OpenBotFeatures, "sendBotTask" | "readBotTask">;
type Run = <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;

const NOT_AN_ANSWER = new Set(["commentary", "reasoning", "plan"]);

function answerAfterLastQuestion(messages: readonly ConversationMessage[]) {
  const asked = messages.findLastIndex((message) => message.author === "user");
  return messages
    .slice(asked + 1)
    .filter(
      (message) => message.author === "assistant" && !NOT_AN_ANSWER.has(message.itemType ?? ""),
    );
}

export function createTaskFeatures(
  request: TeamApiRequest,
  has: (capability: string) => boolean,
  run: Run,
): TaskFeatures {
  return {
    async sendBotTask(agentId, text, taskId) {
      if (!has(AGENT_TASKS_CAPABILITY)) {
        throw new Error("This OpenBot server is too old to run tasks in threads.");
      }
      const message = { agentId, text, clientMessageId: crypto.randomUUID() };
      if (taskId === null) return (await run(startAgentTask(request, message))).id;
      await run(sendAgentTaskMessage(request, { ...message, taskId }));
      return taskId;
    },
    async readBotTask(agentId, taskId) {
      const { tasks } = await run(listAgentTasks(request, agentId));
      const task = tasks.find((entry) => entry.id === taskId);
      const conversation = await run(readAgentTask(request, { agentId, taskId }));
      const answers = answerAfterLastQuestion(conversation.messages);
      const busy =
        conversation.activeTurnId !== null ||
        task?.state === "running" ||
        task?.state === "queued" ||
        answers.some((message) => message.status === "streaming");
      return {
        threadId: conversation.threadId,
        busy,
        hold: task?.hold ?? null,
        failed: !busy && task?.outcome === "failed",
        error: task?.error ?? null,
        progress: task?.progress ?? null,
        answer: answers
          .map((message) => message.text.trim())
          .filter(Boolean)
          .join("\n\n"),
        files: answers.flatMap((message) => message.attachments?.map((file) => file.name) ?? []),
      };
    },
  };
}
