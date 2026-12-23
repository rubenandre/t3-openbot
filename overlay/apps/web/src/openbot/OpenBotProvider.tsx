import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { msg } from "gt-react";

import type { OpenBotBridge, OpenBotSnapshot } from "./openbot-api.types";

import { loadOpenBotEmbed } from "./loadOpenBotEmbed";

const OPENBOT_API_PROXY = "http://127.0.0.1:28425";

/** The connector on this computer, at the address the embed uses too. */
export function openBotConnectorUrl(): string {
  ensureOpenBotApiGlobal();
  return (globalThis as { __T3_OPENBOT_API_URL__?: string }).__T3_OPENBOT_API_URL__!;
}

function ensureOpenBotApiGlobal(): void {
  (globalThis as { __T3_OPENBOT_API_URL__?: string }).__T3_OPENBOT_API_URL__ ??= OPENBOT_API_PROXY;
}

interface OpenBotContextValue {
  readonly bridge: OpenBotBridge | null;
  readonly loadError: string | null;
  readonly loading: boolean;
}

const OpenBotContext = createContext<OpenBotContextValue>({
  bridge: null,
  loadError: null,
  loading: true,
});

let embedModule: Awaited<ReturnType<typeof loadOpenBotEmbed>> | null = null;

async function loadEmbedModule() {
  if (embedModule) return embedModule;
  embedModule = await loadOpenBotEmbed();
  return embedModule;
}

const LOADING_SNAPSHOT: OpenBotSnapshot = {
  status: "loading",
  error: null,
  offline: false,
  userEmail: null,
  login: { status: "loading" },
  hosts: [],
  activeHostId: null,
  activeHostName: null,
  folders: [],
  agents: [],
  channels: [],
  models: [],
  activeChat: null,
  activeChannel: null,
  pendingPrompts: [],
  pendingApprovals: [],
  pendingTakeovers: [],
  capabilities: null,
  changes: {
    routines: 0,
    memories: 0,
    skills: 0,
    files: 0,
    browser: 0,
    queue: 0,
    pins: 0,
    workflows: 0,
    dashboard: 0,
    email: 0,
    mcp: 0,
  },
  totalUnread: 0,
  activeView: { kind: "sign-in" },
};

let cachedLoadError: string | null = null;
let cachedLoadErrorSnapshot: OpenBotSnapshot | null = null;

function loadErrorSnapshot(error: string): OpenBotSnapshot {
  if (cachedLoadError === error && cachedLoadErrorSnapshot) return cachedLoadErrorSnapshot;
  cachedLoadError = error;
  cachedLoadErrorSnapshot = { ...LOADING_SNAPSHOT, status: "failed", error };
  return cachedLoadErrorSnapshot;
}

export function OpenBotProvider({ children }: { readonly children: ReactNode }) {
  const [bridge, setBridge] = useState<OpenBotBridge | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads the OpenBot embed bundle once at app startup
  useEffect(() => {
    let disposed = false;
    let activeBridge: OpenBotBridge | null = null;
    void (async () => {
      try {
        ensureOpenBotApiGlobal();
        const mod = await loadEmbedModule();
        if (disposed) return;
        const nextBridge = mod.createOpenBotBridge();
        activeBridge = nextBridge;
        // Published before it connects, so the sidebar can show each step.
        setBridge(nextBridge);
        setLoading(false);
        setLoadError(null);
        await nextBridge.start();
      } catch (error) {
        if (!disposed) {
          setLoading(false);
          setLoadError(
            error instanceof Error ? error.message : msg("OpenBot embed failed to load"),
          );
        }
      }
    })();
    return () => {
      disposed = true;
      if (activeBridge) activeBridge.dispose();
    };
  }, []);

  const contextValue: OpenBotContextValue = {
    bridge,
    loadError,
    loading,
  };

  return <OpenBotContext.Provider value={contextValue}>{children}</OpenBotContext.Provider>;
}

export function useOpenBot(): OpenBotContextValue {
  return useContext(OpenBotContext);
}

export function useOpenBotSnapshot(): OpenBotSnapshot {
  const { bridge, loading, loadError } = useOpenBot();
  return useSyncExternalStore(
    (listener) => (bridge ? bridge.subscribe(listener) : () => undefined),
    () => {
      if (loadError) return loadErrorSnapshot(loadError);
      if (loading || !bridge) return LOADING_SNAPSHOT;
      return bridge.getSnapshot();
    },
    () => LOADING_SNAPSHOT,
  );
}

export function useOpenBotBridge(): OpenBotBridge | null {
  return useOpenBot().bridge;
}
