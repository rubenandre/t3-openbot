import { createRequire } from "node:module";
import * as NodeFs from "node:fs";
import * as NodePath from "node:path";
import { fileURLToPath } from "node:url";

const dir = NodePath.dirname(fileURLToPath(import.meta.url));
const repoRoot = NodePath.join(dir, "..");
const openbotRoot = NodePath.join(repoRoot, ".openbot-src");
const extRoot = NodePath.join(openbotRoot, "apps/browser-extension");
const extSrc = NodePath.join(extRoot, "src");
const vendorOut = NodePath.join(repoRoot, "apps/web/src/openbot/vendor");
const require = createRequire(NodePath.join(openbotRoot, "package.json"));

const { default: solidPlugin } = require("@solidjs/vite-plugin");
const { default: tailwindcss } = require("@tailwindcss/vite");
const { defineConfig } = require("vite");
const { lazyLanguageCatalogs } = require(
  NodePath.join(openbotRoot, "packages/i18n/src/vite-plugin.ts"),
);

const PROXY_API = "http://127.0.0.1:28425";

function patchAccountApiUrl() {
  return {
    name: "openbot-patch-account-api-url",
    transform(code, id) {
      if (!id.endsWith("/browser-extension/src/account.ts")) return null;
      return code.replace(
        "export const ACCOUNT_API_URL = import.meta.env.VITE_OPENBOT_API_URL;",
        "export const ACCOUNT_API_URL = ((globalThis).__T3_OPENBOT_API_URL__ ?? import.meta.env.VITE_OPENBOT_API_URL);",
      );
    },
  };
}

/** Lets OpenBot's desktop modules run in this window. */
function desktopBridge() {
  const analytics = NodePath.join(openbotRoot, "src/renderer/src/analytics.ts");
  return {
    name: "openbot-desktop-bridge",
    enforce: "pre",
    load(id) {
      // The desktop app's analytics are its own: nothing here reports on the user.
      if (id.split("?")[0] !== analytics) return null;
      return "const track = () => undefined; export const desktopAnalytics = { track, scope: () => ({ track }) };";
    },
  };
}

function shadowDomModelPicker() {
  return {
    name: "openbot-shadow-dom-model-picker",
    enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/packages/ui/src/components/ProviderModelPicker.tsx")) return null;

      // An OpenBot update that changes this text must not bring the bug back unnoticed.
      const patch = (source, search, replacement) => {
        if (!source.includes(search)) {
          throw new Error(`ProviderModelPicker no longer contains: ${search}`);
        }
        return source.replaceAll(search, () => replacement);
      };

      // At window/document, event.target is the shadow host. Both the picker's
      // pointer listener and Kobalte's dismissable layer need the original path.
      let next = patch(
        code,
        "const target = event.target;",
        "const target = event.composedPath()[0] ?? event.target;",
      );
      // The picker's own listener closes it on outside presses. Kobalte handles
      // touch after the event ended, when its path is empty, so it must not decide.
      next = patch(
        next,
        "<Popover.Content",
        `<Popover.Content
            onInteractOutside={(event) => {
              const original = event.detail.originalEvent;
              if (original.type === "pointerdown" || (root && original.composedPath().includes(root))) {
                event.preventDefault();
              }
            }}`,
      );
      // The trigger prevents pointer focus. Focus the panel so its Escape
      // handler runs before the new-agent form's document-level handler.
      next = patch(
        next,
        "ref={(element) => (popover = element)}",
        `ref={(element) => {
            popover = element;
            queueMicrotask(() => element.focus({ preventScroll: true }));
          }}`,
      );
      // The nested select has its own dismissable layer. Keep it mounted
      // through pointerup, when the listbox commits the selected option.
      return patch(
        next,
        "<SelectContent",
        `<SelectContent mount={root}
            onPointerDownOutside={(event) => {
              const path = event.detail.originalEvent.composedPath();
              if (path.some((node) => node instanceof Element && node.matches(".provider-model-effort-content"))) {
                event.preventDefault();
              }
            }}`,
      );
    },
  };
}

function shadowDomCssAssets() {
  let emittedCss = "";
  return {
    name: "openbot-shadow-dom-css",
    generateBundle(_outputOptions, bundle) {
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (
          asset.type === "asset" &&
          fileName.endsWith(".css") &&
          typeof asset.source === "string"
        ) {
          emittedCss = asset.source;
          delete bundle[fileName];
        }
      }
    },
    closeBundle() {
      if (!emittedCss) return;
      const hostRules = [];
      let shadowCss = emittedCss.replace(/@font-face\s*\{[^}]*\}/g, (block) => {
        hostRules.push(block);
        return "";
      });
      shadowCss = shadowCss.replace(/@property\s+[^{]+\{[^}]*\}/g, (block) => {
        hostRules.push(block);
        return "";
      });
      shadowCss = shadowCss
        .replace(
          /:root\[data-openbot-color-scheme="light"\]/g,
          ':host([data-openbot-color-scheme="light"])',
        )
        .replace(/:root/g, ":host")
        .replace(/html,\s*body,\s*#root/g, ":host, .openbot-shadow-root");
      NodeFs.mkdirSync(vendorOut, { recursive: true });
      NodeFs.writeFileSync(
        NodePath.join(vendorOut, "openbot-embed-host.css"),
        `${hostRules.join("\n")}\n`,
      );
      NodeFs.writeFileSync(NodePath.join(vendorOut, "openbot-embed.css"), shadowCss);
    },
  };
}

// The settings pages are a bundle of their own, which only their frame loads.
const settings = process.env.OPENBOT_EMBED_PART === "settings";

export default defineConfig({
  root: extRoot,
  cacheDir: NodePath.join(openbotRoot, "node_modules/.vite-t3-openbot-embed"),
  resolve: {
    alias: {
      "@openbot-ext": extSrc,
      "@openbot-renderer": NodePath.join(openbotRoot, "src/renderer/src"),
    },
    dedupe: ["solid-js", "@solidjs/web", "@solidjs/signals"],
  },
  define: {
    "import.meta.env.VITE_OPENBOT_API_URL": JSON.stringify(PROXY_API),
    "import.meta.env.VITE_OPENBOT_WEB_URL": JSON.stringify("https://openbot.run"),
    "import.meta.env.VITE_OPENBOT_ANALYTICS_URL": JSON.stringify(""),
    "import.meta.env.VITE_OPENBOT_X_RULES_URL": JSON.stringify(`${PROXY_API}/v1/remote/x-rules`),
    __OPENBOT_X_NOTES__: JSON.stringify(false),
  },
  build: {
    // Match apps/web vite OXC baseline (Electron shell).
    target: "chrome111",
    outDir: vendorOut,
    emptyOutDir: false,
    minify: true,
    cssCodeSplit: false,
    lib: {
      entry: NodePath.join(extSrc, `t3-openbot-embed/${settings ? "settings-entry" : "entry"}.tsx`),
      formats: ["es"],
      fileName: () => (settings ? "openbot-settings.mjs" : "openbot-embed.mjs"),
    },
    rollupOptions: {
      output: {
        assetFileNames: settings ? "openbot-settings[extname]" : "openbot-embed[extname]",
        inlineDynamicImports: true,
      },
    },
  },
  plugins: [
    desktopBridge(),
    lazyLanguageCatalogs(),
    tailwindcss(),
    shadowDomModelPicker(),
    solidPlugin(),
    patchAccountApiUrl(),
    ...(settings ? [] : [shadowDomCssAssets()]),
  ],
});
