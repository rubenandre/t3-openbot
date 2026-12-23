#!/usr/bin/env node
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { writeHostCalls } from "../openbot-embed/host-calls.mjs";

const repoRoot = NodePath.join(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const openbotRoot = NodePath.join(repoRoot, ".openbot-src");
const vendorDir = NodePath.join(repoRoot, "apps/web/src/openbot/vendor");
const PINNED_TAG = "v0.94.0";

function run(command, args, options = {}) {
  const result = NodeChildProcess.spawnSync(command, args, {
    stdio: "inherit",
    cwd: repoRoot,
    ...options,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function ensureOpenBotSource() {
  if (NodeFS.existsSync(NodePath.join(openbotRoot, "package.json"))) return;
  NodeFS.mkdirSync(NodePath.dirname(openbotRoot), { recursive: true });
  run("git", [
    "clone",
    "--depth",
    "1",
    "--branch",
    PINNED_TAG,
    "https://github.com/openbot-hub/openbot.git",
    openbotRoot,
  ]);
}

function ensureDeps() {
  const lockMarker = NodePath.join(openbotRoot, "node_modules/.install-complete");
  if (NodeFS.existsSync(lockMarker)) return;
  // Its install scripts only fetch Electron and set up git hooks, which the embed does not need.
  run("bun", ["install", "--frozen-lockfile", "--ignore-scripts"], { cwd: openbotRoot });
  NodeFS.writeFileSync(lockMarker, `${new Date().toISOString()}\n`);
}

ensureOpenBotSource();
ensureDeps();

const embedCopy = NodePath.join(openbotRoot, "apps/browser-extension/src/t3-openbot-embed");
NodeFS.rmSync(embedCopy, { recursive: true, force: true });
NodeFS.cpSync(NodePath.join(repoRoot, "openbot-embed/src"), embedCopy, { recursive: true });

writeHostCalls(openbotRoot, NodePath.join(embedCopy, "host-calls.generated.ts"));

NodeFS.mkdirSync(vendorDir, { recursive: true });
const outputs = [
  "openbot-embed.mjs",
  "openbot-embed.css",
  "openbot-settings.mjs",
  "openbot-settings.css",
];
for (const name of outputs) {
  const file = NodePath.join(vendorDir, name);
  if (NodeFS.existsSync(file)) NodeFS.rmSync(file);
}

run(
  "bunx",
  ["vite", "build", "--config", NodePath.join(repoRoot, "openbot-embed/vite.embed.config.mjs")],
  { cwd: openbotRoot },
);

run(
  "bunx",
  ["vite", "build", "--config", NodePath.join(repoRoot, "openbot-embed/vite.embed.config.mjs")],
  { cwd: openbotRoot, env: { ...process.env, OPENBOT_EMBED_PART: "settings" } },
);

const embedPath = NodePath.join(vendorDir, "openbot-embed.mjs");
if (!NodeFS.existsSync(embedPath)) {
  console.error("Build failed: openbot-embed.mjs missing");
  process.exit(1);
}

const ROLLDOWN_PREFIX = "// \\0rolldown/runtime.js\n";
let embedSource = NodeFS.readFileSync(embedPath, "utf8");
if (embedSource.startsWith(ROLLDOWN_PREFIX)) {
  embedSource = embedSource.slice(ROLLDOWN_PREFIX.length);
  NodeFS.writeFileSync(embedPath, embedSource);
}

const cssPath = NodePath.join(vendorDir, "openbot-embed.css");
const hostCssPath = NodePath.join(vendorDir, "openbot-embed-host.css");
if (NodeFS.existsSync(cssPath)) {
  const rawCss = NodeFS.readFileSync(cssPath, "utf8");
  const hostBlocks = [];
  let shadowCss = rawCss.replace(/@font-face\s*\{[^}]*\}/g, (block) => {
    hostBlocks.push(block);
    return "";
  });
  shadowCss = shadowCss.replace(/@property\s+[^{]+\{[^}]*\}/g, (block) => {
    hostBlocks.push(block);
    return "";
  });
  // Rewrite :root selectors so OpenBot CSS tokens apply to the Shadow DOM host.
  shadowCss = shadowCss
    .replace(/:root\[([^\]]+)\]/g, ":host([$1])")
    .replace(/:root:host\b/g, ":host")
    .replace(/:root,:host\b/g, ":host")
    .replace(/:host,:root\b/g, ":host")
    .replace(/:root\b/g, ":host")
    .replace(/html,\s*body,\s*#root/g, ":host, .openbot-shadow-root");

  const baseHostCss = [
    ":host { display: block; width: 100%; height: 100%; position: relative; }",
    ".openbot-shadow-root { width: 100%; height: 100%; position: relative; display: flex; flex-direction: column; overflow: hidden; }",
    "#openbot-embed-root { width: 100%; height: 100%; position: relative; display: flex; flex-direction: column; min-height: 0; }",
    ".openbot-embed-root { width: 100%; height: 100%; position: relative; min-height: 0; }",
    ".openbot-embed-root .account-login-screen { position: relative; inset: auto; min-height: 100%; width: 100%; }",
  ].join("\n");

  NodeFS.writeFileSync(hostCssPath, `${hostBlocks.join("\n")}\n`);
  NodeFS.writeFileSync(cssPath, `${baseHostCss}\n${shadowCss}`);
  console.log(
    `Shadow CSS processed: ${hostBlocks.length} host rules extracted, ${(shadowCss.length / 1024).toFixed(0)} KB shadow CSS`,
  );
} else {
  console.warn("Warning: openbot-embed.css missing after build");
}

console.log("OpenBot embed built:", embedPath);
