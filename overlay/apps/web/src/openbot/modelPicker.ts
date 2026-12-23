import {
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  type ProviderInstanceId,
  type ServerProvider,
  type ServerProviderModel,
} from "@t3tools/contracts";

import type { ModelEsque } from "../components/chat/providerIconUtils";
import { deriveProviderInstanceEntries, type ProviderInstanceEntry } from "../providerInstances";
import type { OpenBotAgentSummary, OpenBotModelOption } from "./openbot-api.types";

export const REASONING_OPTION_ID = "reasoningEffort";

const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  claude: "Claude",
  codex: "Codex",
  antigravity: "Antigravity",
  cursor: "Cursor",
  grok: "Grok",
  opencode: "OpenCode",
  copilot: "Copilot",
  openrouter: "OpenRouter",
  deepseek: "DeepSeek",
};

export type AgentModel = Pick<OpenBotAgentSummary, "provider" | "model" | "reasoningEffort">;

interface PickerLabels {
  readonly reasoning: string;
  readonly extraHigh: string;
}

export interface OpenBotPickerData {
  readonly entries: ReadonlyArray<ProviderInstanceEntry>;
  readonly optionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  readonly providerByInstance: ReadonlyMap<ProviderInstanceId, string>;
}

function capitalize(value: string): string {
  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}

export function pickerDriver(provider: string): ProviderDriverKind {
  return ProviderDriverKind.make(provider === "claude" ? "claudeAgent" : provider);
}

/** T3 Code's id for the same provider, so both pickers share favorites. */
export function pickerInstanceId(provider: string): ProviderInstanceId {
  return defaultInstanceIdForDriver(pickerDriver(provider));
}

function effortLabel(effort: string, labels: PickerLabels): string {
  return effort === "xhigh" ? labels.extraHigh : capitalize(effort);
}

/** "OpenCode Go / DeepSeek V4" names the service before the model; T3 Code shows it dimmed. */
function splitModelName(name: string): Pick<ServerProviderModel, "name" | "subProvider"> {
  const at = name.indexOf(" / ");
  const subProvider = name.slice(0, Math.max(at, 0)).trim();
  const model = name.slice(at + 3).trim();
  return at > 0 && subProvider && model ? { name: model, subProvider } : { name };
}

function pickerModel(model: OpenBotModelOption, labels: PickerLabels): ServerProviderModel {
  const efforts = model.supportedReasoningEfforts;
  return {
    slug: model.id,
    ...splitModelName(model.name || model.id),
    isCustom: false,
    capabilities: {
      optionDescriptors:
        efforts.length > 1
          ? [
              {
                id: REASONING_OPTION_ID,
                label: labels.reasoning,
                type: "select",
                role: "reasoning",
                options: efforts.map((effort) => ({
                  id: effort,
                  label: effortLabel(effort, labels),
                  ...(effort === model.defaultReasoningEffort ? { isDefault: true } : {}),
                })),
              },
            ]
          : [],
    },
  };
}

/** OpenBot's model list in the shape T3 Code's own picker reads. */
export function openBotPickerData(
  models: readonly OpenBotModelOption[],
  current: AgentModel,
  labels: PickerLabels,
): OpenBotPickerData {
  const byProvider = new Map<string, ServerProviderModel[]>();
  for (const model of models) {
    const list = byProvider.get(model.provider) ?? [];
    list.push(pickerModel(model, labels));
    byProvider.set(model.provider, list);
  }
  if (current.provider && !byProvider.has(current.provider)) byProvider.set(current.provider, []);

  const entries = deriveProviderInstanceEntries(
    [...byProvider].map(([provider, providerModels]): ServerProvider => ({
      instanceId: pickerInstanceId(provider),
      driver: pickerDriver(provider),
      displayName: PROVIDER_LABELS[provider] ?? capitalize(provider),
      enabled: true,
      installed: true,
      version: null,
      status: "ready",
      auth: { status: "authenticated" },
      checkedAt: "1970-01-01T00:00:00.000Z",
      models: providerModels,
      slashCommands: [],
      skills: [],
    })),
  );
  return {
    entries,
    optionsByInstance: new Map(
      entries.map((entry) => {
        const missing =
          current.model !== "" &&
          entry.instanceId === pickerInstanceId(current.provider) &&
          !entry.models.some((model) => model.slug === current.model);
        // Without its own row, the trigger would name the provider's first model instead.
        const options: ReadonlyArray<ModelEsque> = missing
          ? [
              ...entry.models,
              { slug: current.model, name: current.model, isUnavailable: models.length > 0 },
            ]
          : entry.models;
        return [entry.instanceId, options] as const;
      }),
    ),
    providerByInstance: new Map(
      [...byProvider.keys()].map((provider) => [pickerInstanceId(provider), provider] as const),
    ),
  };
}

/** The bot's new setting after a pick; its effort stays when the new model has it too. */
export function pickModel(
  models: readonly OpenBotModelOption[],
  provider: string | undefined,
  id: string,
  effort: string,
): AgentModel | null {
  const model = models.find((entry) => entry.provider === provider && entry.id === id);
  if (!model) return null;
  return {
    provider: model.provider,
    model: model.id,
    reasoningEffort: model.supportedReasoningEfforts.includes(effort)
      ? effort
      : model.defaultReasoningEffort,
  };
}
