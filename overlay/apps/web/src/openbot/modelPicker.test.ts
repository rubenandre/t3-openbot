import { describe, expect, it } from "vite-plus/test";

import { openBotPickerData, pickerInstanceId, pickModel } from "./modelPicker";

const model = (provider: string, id: string, name: string, efforts = ["low", "high", "xhigh"]) => ({
  provider,
  id,
  name,
  defaultReasoningEffort: "high",
  supportedReasoningEfforts: efforts,
});
const models = [
  model("claude", "opus", "Claude Opus"),
  model("opencode", "go/ds", "OpenCode Go / DeepSeek V4"),
  model("pi", "kimi", "Kimi K3", ["low"]),
];
const labels = { reasoning: "Reasoning", extraHigh: "Extra High" };
const current = { provider: "claude", model: "opus", reasoningEffort: "xhigh" };

describe("openBotPickerData", () => {
  it("lists each provider under T3 Code's id for it", () => {
    const data = openBotPickerData(models, current, labels);
    expect(data.entries.map((entry) => [entry.instanceId, entry.displayName])).toEqual([
      ["claudeAgent", "Claude"],
      ["opencode", "OpenCode"],
      ["pi", "Pi"],
    ]);
    expect(data.providerByInstance.get(pickerInstanceId("claude"))).toBe("claude");
  });

  it("names the service apart from the model", () => {
    const data = openBotPickerData(models, current, labels);
    expect(data.optionsByInstance.get(pickerInstanceId("opencode"))).toMatchObject([
      { slug: "go/ds", name: "DeepSeek V4", subProvider: "OpenCode Go" },
    ]);
  });

  it("offers effort levels only when there is a choice", () => {
    const { entries } = openBotPickerData(models, current, labels);
    const options = (index: number) => entries[index]?.models[0]?.capabilities?.optionDescriptors;
    expect(options(0)).toMatchObject([
      {
        label: "Reasoning",
        options: [{ label: "Low" }, { label: "High", isDefault: true }, { label: "Extra High" }],
      },
    ]);
    expect(options(2)).toEqual([]);
  });

  it("keeps a model that is no longer offered visible as unavailable", () => {
    const gone = { provider: "grok", model: "old", reasoningEffort: "" };
    const data = openBotPickerData(models, gone, labels);
    expect(data.optionsByInstance.get(pickerInstanceId("grok"))).toEqual([
      { slug: "old", name: "old", isUnavailable: true },
    ]);
  });
});

describe("pickModel", () => {
  it("keeps the effort the new model supports, else takes its default", () => {
    expect(pickModel(models, "opencode", "go/ds", "xhigh")?.reasoningEffort).toBe("xhigh");
    expect(pickModel(models, "opencode", "go/ds", "max")?.reasoningEffort).toBe("high");
  });

  it("ignores a model OpenBot does not offer", () => {
    expect(pickModel(models, "claude", "kimi", "low")).toBeNull();
  });
});
