// OpenBot's web client defines the requests behind its server settings inside one large component.
// This lifts them out of the fetched source at build time, so none of it is copied into this repo.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const NAMES = [
  "hostedSiteCalls",
  "memberUpdateAccess",
  "hostUpdateCalls",
  "hostUpdateEarlyAccess",
  "hostTimezoneCalls",
  "hostVoiceModelCalls",
  "geminiLiveKeyCalls",
  "hostSignalHomeCalls",
  "hostTurnLimitsCalls",
  "hostAgentLimitCalls",
  "hostPersonalityCalls",
  "hostSharedInstructionsCalls",
  "hostMemoryLimitCalls",
  "hostMediaApprovalCreditsCalls",
  "hostGoogleAppsUsageCalls",
  "hostMemoryReviewCalls",
  "hostSkillLearningCalls",
  "hostBrowsingMemoryCalls",
  "hostPromptCacheTtlCalls",
  "hostBackgroundCompactionCalls",
  "hostPromptSuggestionsCalls",
  "hostVoiceAudioCalls",
  "hostClaudeUserSetupCalls",
  "perProviderCompactionSizes",
  "hostContextCompactionSizesCalls",
  "hostProviderEnvironmentCalls",
  "hostModelVisibilityCalls",
  "hostAgentAccessCalls",
  "hostServerAuditCalls",
  "hostAgentDefaultsCalls",
  "machineCalls",
  "storageCalls",
];

export function writeHostCalls(openbotRoot, target) {
  const directory = NodePath.join(openbotRoot, "src/renderer/src/features/web-client");
  const source = NodeFS.readFileSync(NodePath.join(directory, "WebWorkspace.tsx"), "utf8");
  const blocks = NAMES.map((name) => {
    // Members of the component are indented by two spaces, and so is the line that ends each one.
    const start = source.search(new RegExp(`^  const ${name}\\b`, "m"));
    if (start < 0) throw new Error(`OpenBot's web client no longer has ${name}.`);
    const rest = source.slice(start);
    const next = rest.slice(1).search(/^ {2}\S/m);
    let block = rest.slice(0, next + 1);
    if (/^ {2}[})\]]/.test(rest.slice(next + 1))) {
      const line = rest.indexOf("\n", next + 1);
      block = rest.slice(0, line + 1);
    }
    return block;
  });
  const body = blocks.join("");
  const used = (name) => new RegExp(`\\b${name}\\b`).test(body);
  const imports = [...source.matchAll(/^import (type )?\{([^}]*)\} from "([^"]+)";/gm)].flatMap(
    ([, typeOnly, names, from]) => {
      const kept = names
        .split(",")
        .map((entry) => entry.trim())
        .filter(
          (entry) =>
            entry &&
            used(
              entry
                .replace(/^type /, "")
                .split(" as ")
                .at(-1),
            ),
        );
      if (kept.length === 0) return [];
      const path = from.startsWith(".")
        ? `@openbot-renderer/${NodePath.posix.join("features/web-client", from)}`
        : from;
      return [`import ${typeOnly ?? ""}{ ${kept.join(", ")} } from "${path}";`];
    },
  );
  NodeFS.writeFileSync(
    target,
    `${imports.join("\n")}
import type { HostCallsContext } from "./settings-host";

export function createHostCalls({ workspace, server, hostRequest, saveFile }: HostCallsContext) {
${body}
  return { ${NAMES.join(", ")} };
}
`,
  );
}
