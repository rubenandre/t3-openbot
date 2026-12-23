import { isAvatarHue } from "@openbot/contracts/ipc";
import { formatLocale, loadLocale, localeDirection, resolveLocale } from "@openbot/i18n";
import { ChatChart } from "@openbot/charts/chat-chart";
import "@openbot/charts/charts.css";
import { parseChatChart } from "@openbot/contracts/chat-chart";
import { parseChatVisualMessage } from "@openbot/contracts/chat-visual";
import { AgentAvatar } from "@openbot/ui/features/agents/AgentAvatar";
import { TextProvider } from "@openbot/ui/text";
import { render } from "@solidjs/web";
import { createSignal, onCleanup, Show } from "solid-js";
import "@openbot-ext/extension.css";
import { avatarAgent } from "@openbot-ext/agent-look";
import { syncIconAnimations } from "@openbot-ext/icon-animations";
import { useStorageArea } from "@openbot-ext/extension-storage";

import { BridgeController, createOpenBotBridge } from "./bridge-controller";
import { createLocalStorageArea, installChromeShim } from "./chrome-shim";
import { EmbedApp } from "./EmbedApp";
import type { SettingsFrame } from "./settings-entry";
import { dashboardPageDocument } from "./dashboard-features";
import { MAIL_PICTURE_ATTRIBUTE, mailDocument } from "./email-features";
import type {
  OpenBotAvatarMountOptions,
  OpenBotChartMountOptions,
  OpenBotMountedView,
  OpenBotMountOptions,
  OpenBotPlushMountOptions,
  OpenBotSettingsMountOptions,
} from "./types";

installChromeShim(createLocalStorageArea());
useStorageArea(createLocalStorageArea());

const locale = resolveLocale("system", navigator.language);
document.documentElement.lang = locale;
document.documentElement.dir = localeDirection(locale);
void loadLocale(locale).catch(() => undefined);
syncIconAnimations();

export { createOpenBotBridge, dashboardPageDocument, MAIL_PICTURE_ATTRIBUTE, mailDocument };
export type {
  OpenBotActiveChannel,
  OpenBotActiveChat,
  OpenBotActiveView,
  OpenBotAgentSummary,
  OpenBotAvatarMountOptions,
  OpenBotBridge,
  OpenBotChannelSummary,
  OpenBotChatMessage,
  OpenBotConnectionStatus,
  OpenBotFolderSummary,
  OpenBotHostSummary,
  OpenBotMountOptions,
  OpenBotMountedView,
  OpenBotPendingPrompt,
  OpenBotSnapshot,
} from "./types";

/** The web address a dashboard page asked to open, or null for any other message. */
export function dashboardPageLink(message: unknown): string | null {
  const parsed = parseChatVisualMessage(message);
  if (parsed?.type !== "open-link") return null;
  return /^https?:\/\//iu.test(parsed.url) ? parsed.url : null;
}

let chartStyles: Promise<CSSStyleSheet> | null = null;

/** One parsed copy for every chart on the screen. */
function readChartStyles(): Promise<CSSStyleSheet> {
  chartStyles ??= fetch(new URL("./openbot-embed.css", import.meta.url).href, {
    credentials: "same-origin",
  }).then(async (response) => {
    if (!response.ok) throw new Error(`CSS HTTP ${response.status}`);
    return new CSSStyleSheet().replace(await response.text());
  });
  chartStyles.catch(() => {
    chartStyles = null;
  });
  return chartStyles;
}

/** Draws one of OpenBot's charts; null when the text does not describe a chart. */
export function mountOpenBotChart(
  container: HTMLElement,
  options: OpenBotChartMountOptions,
): { dispose(): void } | null {
  const spec = parseChatChart(options.source);
  if (!spec) return null;
  const outer = document.createElement("div");
  // Before the first paint, so the chart does not show up unstyled.
  outer.style.visibility = "hidden";
  container.appendChild(outer);
  const shadowRoot = outer.attachShadow({ mode: "open" });
  const host = document.createElement("div");
  shadowRoot.appendChild(host);
  applyColorScheme(host, options.colorScheme);
  let disposeRender: (() => void) | null = null;
  let disposed = false;
  void readChartStyles().then((styles) => {
    if (disposed) return;
    shadowRoot.adoptedStyleSheets = [styles];
    outer.style.cssText = "display: block; width: 100%; height: auto; background: transparent;";
    disposeRender = render(
      () => (
        <TextProvider locale={locale} formatLocale={formatLocale("system", navigator.language)}>
          <ChatChart
            spec={spec}
            title={options.title}
            fit={{ height: options.height, legend: options.legend, narrow: options.narrow }}
          />
        </TextProvider>
      ),
      host,
    );
  });
  return {
    dispose() {
      disposed = true;
      disposeRender?.();
      outer.remove();
    },
  };
}

export function mountOpenBotAvatar(
  container: HTMLElement,
  options: OpenBotAvatarMountOptions,
): { dispose(): void } {
  const controller = options.bridge as BridgeController;
  return mountPlush(container, options.size ?? 32, () => {
    const [rev, setRev] = createSignal(0);
    const unsub = controller.subscribe(() => setRev((v) => v + 1));
    onCleanup(unsub);
    return () => {
      void rev();
      const ws = controller.getWorkspace();
      const agent = ws?.state.agents.find((entry) => entry.id === options.agentId);
      if (!ws || !agent) return null;
      return avatarAgent(agent, ws.state);
    };
  });
}

/** The plush of an agent that is not on the server yet. */
export function mountOpenBotPlush(
  container: HTMLElement,
  { seed, hue, size }: OpenBotPlushMountOptions,
): { dispose(): void } {
  const look: AvatarLook = {
    avatarSeed: seed,
    avatarHue: isAvatarHue(hue) ? hue : null,
    avatarColor: null,
    avatarUrl: null,
  };
  return mountPlush(container, size, () => () => look);
}

type AvatarLook = ReturnType<typeof avatarAgent>;

function mountPlush(
  container: HTMLElement,
  size: number,
  createLook: () => () => AvatarLook | null,
): { dispose(): void } {
  const host = document.createElement("div");
  host.style.width = `${size}px`;
  host.style.height = `${size}px`;
  host.style.display = "block";
  host.style.position = "relative";
  host.style.overflow = "hidden";
  host.style.flexShrink = "0";
  host.style.pointerEvents = "none";

  // PlushBot always renders at 100x100px with internal margin; center and scale slightly tighter so plushies fill the row.
  const scaler = document.createElement("div");
  scaler.style.width = "100px";
  scaler.style.height = "100px";
  scaler.style.position = "absolute";
  scaler.style.top = "50%";
  scaler.style.left = "50%";
  scaler.style.transformOrigin = "center center";
  scaler.style.transform = `translate(-50%, -50%) scale(${(size * 1.1) / 100})`;
  scaler.style.display = "flex";
  scaler.style.alignItems = "center";
  scaler.style.justifyContent = "center";
  host.appendChild(scaler);
  container.appendChild(host);

  const disposeRender = render(() => {
    const agentProps = createLook();
    return (
      <Show when={agentProps()}>
        {(props) => (
          <AgentAvatar
            agent={props()}
            motion="idle"
            transition="cut"
            followPointer={false}
            paused={true}
            style={{ width: "100px", height: "100px", display: "block" }}
          />
        )}
      </Show>
    );
  }, scaler);

  return {
    dispose() {
      disposeRender();
      host.remove();
    },
  };
}

function applyColorScheme(host: HTMLElement, scheme: "light" | "dark"): void {
  const shadowHost =
    host.getRootNode() instanceof ShadowRoot ? (host.getRootNode() as ShadowRoot).host : null;
  if (scheme === "light") {
    host.setAttribute("data-openbot-color-scheme", "light");
    shadowHost?.setAttribute("data-openbot-color-scheme", "light");
  } else {
    host.removeAttribute("data-openbot-color-scheme");
    shadowHost?.removeAttribute("data-openbot-color-scheme");
  }
}

/** Fills an empty frame with OpenBot's settings. */
export function mountOpenBotSettings(
  frame: HTMLIFrameElement,
  options: OpenBotSettingsMountOptions,
): OpenBotMountedView {
  const controller = options.bridge as BridgeController;
  const { contentDocument: page, contentWindow } = frame;
  if (!page || !contentWindow) throw new Error("The settings frame did not open.");
  const connection = controller.settingsConnection();
  const inner = contentWindow as unknown as {
    __t3OpenBotSettings: SettingsFrame;
    __t3OpenBotScheme?: (scheme: "light" | "dark") => void;
  };
  page.open();
  page.write("<!doctype html><html><head></head><body><div id='root'></div></body></html>");
  page.close();
  const matchBackground = () =>
    page.documentElement.style.setProperty(
      "--t3-background",
      getComputedStyle(frame).backgroundColor,
    );
  matchBackground();
  inner.__t3OpenBotSettings = {
    colorScheme: options.colorScheme,
    connection,
    onOpenAgent: options.onOpenAgent,
    onOpenLink: options.onOpenLink,
    onServerChanged: () => void controller.refreshHosts(),
    onFailed: options.onFailed,
  };
  const charset = page.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  const styles = page.createElement("link");
  styles.rel = "stylesheet";
  styles.href = new URL("./openbot-settings.css", import.meta.url).href;
  const script = page.createElement("script");
  script.type = "module";
  script.src = new URL("./openbot-settings.mjs", import.meta.url).href;
  script.addEventListener("error", () => options.onFailed("The settings could not be loaded."));
  page.head.append(charset, styles, script);
  return {
    setColorScheme(scheme) {
      inner.__t3OpenBotScheme?.(scheme);
      matchBackground();
    },
    dispose: () => connection.close(),
  };
}

export function mountOpenBotView(
  shadowRoot: ShadowRoot,
  options: OpenBotMountOptions,
): OpenBotMountedView {
  const host = document.createElement("div");
  host.className = "openbot-shadow-root";
  host.style.width = "100%";
  host.style.height = "100%";
  host.style.position = "relative";
  shadowRoot.appendChild(host);

  const cssUrl = new URL("./openbot-embed.css", import.meta.url).href;
  const styleEl = document.createElement("style");
  let fallbackLink: HTMLLinkElement | null = null;
  shadowRoot.appendChild(styleEl);
  void fetch(cssUrl, { credentials: "same-origin" })
    .then(async (response) => {
      if (!response.ok) throw new Error(`CSS HTTP ${response.status}`);
      styleEl.textContent = await response.text();
    })
    .catch(() => {
      fallbackLink = document.createElement("link");
      fallbackLink.rel = "stylesheet";
      fallbackLink.href = cssUrl;
      shadowRoot.appendChild(fallbackLink);
    });

  applyColorScheme(host, options.colorScheme);

  const controller = options.bridge as BridgeController;
  const mountPoint = document.createElement("div");
  mountPoint.id = "openbot-embed-root";
  host.appendChild(mountPoint);

  const disposeRender = render(
    () => (
      <TextProvider locale={locale} formatLocale={formatLocale("system", navigator.language)}>
        <EmbedApp controller={controller} />
      </TextProvider>
    ),
    mountPoint,
  );

  return {
    setColorScheme(scheme) {
      applyColorScheme(host, scheme);
    },
    dispose() {
      disposeRender();
      host.remove();
      styleEl.remove();
      fallbackLink?.remove();
    },
  };
}
