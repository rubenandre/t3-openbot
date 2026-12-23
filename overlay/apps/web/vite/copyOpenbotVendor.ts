// oxlint-disable effecttsgo/node-builtin-import -- build-time copy for the prebuilt OpenBot embed artifact
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type { Plugin } from "vite-plus";

const VENDOR_DIR = "src/openbot/vendor";
const COPY_NAMES = [
  "openbot-embed.mjs",
  "openbot-embed.css",
  "openbot-settings.mjs",
  "openbot-settings.css",
] as const;
const ROLLDOWN_PREFIX = "// \\0rolldown/runtime.js\n";

function stripRolldownRuntimePreamble(source: string): string {
  return source.startsWith(ROLLDOWN_PREFIX) ? source.slice(ROLLDOWN_PREFIX.length) : source;
}

export function copyOpenbotVendorPlugin(): Plugin {
  let root = "";
  return {
    name: "t3code:copy-openbot-vendor",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    closeBundle() {
      const sourceDir = NodePath.join(root, VENDOR_DIR);
      const embed = NodePath.join(sourceDir, "openbot-embed.mjs");
      if (!NodeFS.existsSync(embed)) {
        console.warn(
          "[t3code:copy-openbot-vendor] openbot-embed.mjs missing — run node scripts/build-openbot-embed.mjs from the repo root",
        );
        return;
      }
      const outDir = NodePath.join(root, "dist/assets/vendor");
      NodeFS.mkdirSync(outDir, { recursive: true });
      for (const name of COPY_NAMES) {
        const from = NodePath.join(sourceDir, name);
        if (!NodeFS.existsSync(from)) continue;
        const dest = NodePath.join(outDir, name);
        if (name === "openbot-embed.mjs") {
          const source = stripRolldownRuntimePreamble(NodeFS.readFileSync(from, "utf8"));
          NodeFS.writeFileSync(dest, source);
        } else {
          NodeFS.copyFileSync(from, dest);
        }
      }
      const icons = NodePath.join(sourceDir, "icons");
      if (NodeFS.existsSync(icons)) {
        NodeFS.cpSync(icons, NodePath.join(outDir, "icons"), { recursive: true });
      }
    },
  };
}
