import { useGT, useMessages } from "gt-react";
import { useRef, useState } from "react";

import {
  ComposerEffortColumn,
  describeComposerEffort,
} from "../components/chat/ComposerModelEffort";
import { ProviderModelPicker } from "../components/chat/ProviderModelPicker";
import type { TraitsMenuContentProps } from "../components/chat/TraitsPicker";
import { toastManager } from "../components/ui/toast";
import { useClientSettings } from "../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../state/environments";
import {
  type AgentModel,
  openBotPickerData,
  pickerDriver,
  pickerInstanceId,
  pickModel,
  REASONING_OPTION_ID,
} from "./modelPicker";
import type { OpenBotAgentSummary, OpenBotBridge, OpenBotModelOption } from "./openbot-api.types";

/** T3 Code's model picker, filled with OpenBot's models and saving to the bot. */
export function OpenBotModelPicker({
  agent,
  models,
  bridge,
}: {
  readonly agent: OpenBotAgentSummary;
  readonly models: readonly OpenBotModelOption[];
  readonly bridge: OpenBotBridge | null;
}) {
  const gt = useGT();
  const messages = useMessages();
  const environmentId = usePrimaryEnvironmentId();
  const effortDisplay = useClientSettings((settings) => settings.effortDisplay);
  // The picker stays open between picks, so it shows a choice before OpenBot confirms it.
  const [pending, setPending] = useState<(AgentModel & { readonly agentId: string }) | null>(null);
  const saves = useRef({ latest: 0, queue: Promise.resolve() });

  const current: AgentModel = pending?.agentId === agent.id ? pending : agent;
  const { entries, optionsByInstance, providerByInstance } = openBotPickerData(models, current, {
    reasoning: gt`Reasoning`,
    extraHigh: gt({ context: "reasoning level" })`Extra High`,
  });

  const save = (next: AgentModel | null) => {
    if (!bridge || !next) return;
    const id = ++saves.current.latest;
    setPending({ ...next, agentId: agent.id });
    // One at a time, so quick picks reach OpenBot in order and the last one stays.
    saves.current.queue = saves.current.queue.then(async () => {
      try {
        await bridge.setAgentModel(agent.id, next.provider, next.model, next.reasoningEffort);
      } catch (error) {
        toastManager.add({
          type: "error",
          title: gt`Could not change the model`,
          ...(error instanceof Error ? { description: error.message } : {}),
        });
      }
      if (saves.current.latest === id) setPending(null);
    });
  };

  if (!current.provider && models.length === 0) return null;
  const provider = current.provider || models[0]!.provider;
  const instanceId = pickerInstanceId(provider);
  const traits: TraitsMenuContentProps = {
    provider: pickerDriver(provider),
    instanceId,
    models: entries.find((entry) => entry.instanceId === instanceId)?.models ?? [],
    model: current.model,
    modelOptions: current.reasoningEffort
      ? [{ id: REASONING_OPTION_ID, value: current.reasoningEffort }]
      : [],
    allowPromptInjectedEffort: false,
  };
  const effort = describeComposerEffort(traits, effortDisplay, "sm", messages);

  return (
    <ProviderModelPicker
      environmentId={environmentId}
      activeInstanceId={instanceId}
      model={current.model}
      lockedProvider={null}
      instanceEntries={entries}
      modelOptionsByInstance={optionsByInstance}
      isComposerOwned
      popupAlign="end"
      disabled={!bridge || models.length === 0}
      triggerClassName="group/model-trigger min-w-13 data-popup-open:bg-accent data-popup-open:text-foreground"
      {...(current.model ? {} : { triggerLabel: gt`Select model` })}
      triggerSuffix={effort.suffix}
      triggerDetail={effort.detail}
      effortColumn={
        <ComposerEffortColumn
          traits={{
            ...traits,
            onModelOptionsChange: (options) => {
              const level = options?.find((option) => option.id === REASONING_OPTION_ID)?.value;
              if (typeof level === "string") {
                save(pickModel(models, provider, current.model, level));
              }
            },
          }}
        />
      }
      onInstanceModelChange={(id, model) =>
        save(pickModel(models, providerByInstance.get(id), model, current.reasoningEffort))
      }
    />
  );
}
