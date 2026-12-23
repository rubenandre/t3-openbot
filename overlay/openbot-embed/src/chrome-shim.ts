const STORAGE_PREFIX = "t3-openbot:";

export function createLocalStorageArea(prefix = STORAGE_PREFIX): chrome.storage.StorageArea {
  const key = (name: string) => `${prefix}${name}`;
  return {
    get: async (keys) => {
      const names =
        keys === null
          ? Object.keys(localStorage).filter((entry) => entry.startsWith(prefix))
          : Array.isArray(keys)
            ? keys
            : typeof keys === "string"
              ? [keys]
              : Object.keys(keys);
      const items: Awaited<ReturnType<chrome.storage.StorageArea["get"]>> = {};
      for (const name of names) {
        const raw = localStorage.getItem(key(name));
        if (raw === null) continue;
        try {
          items[name] = JSON.parse(raw);
        } catch {
          items[name] = raw;
        }
      }
      return items;
    },
    set: async (items) => {
      for (const [name, value] of Object.entries(items)) {
        try {
          localStorage.setItem(key(name), JSON.stringify(value));
        } catch (error) {
          if (error instanceof DOMException && error.name === "QuotaExceededError") throw error;
        }
      }
    },
    remove: async (keys) => {
      const names = Array.isArray(keys) ? keys : [keys];
      for (const name of names) localStorage.removeItem(key(name));
    },
  };
}

function noopEvent() {
  return {
    addListener: () => undefined,
    removeListener: () => undefined,
  };
}

function noopPort(): chrome.runtime.Port {
  return {
    name: "",
    disconnect: () => undefined,
    onDisconnect: noopEvent(),
    onMessage: noopEvent(),
    postMessage: () => undefined,
    sender: undefined,
  };
}

export function installChromeShim(storage: chrome.storage.StorageArea): void {
  if (typeof globalThis.chrome !== "undefined" && globalThis.chrome.runtime?.id) return;
  const runtime = {
    id: "t3-openbot-embed",
    getManifest: () => ({ version: "0.94.0", manifest_version: 3 }),
    sendMessage: async () => undefined,
    connect: () => noopPort(),
    onMessage: noopEvent(),
    onMessageExternal: noopEvent(),
    onUpdateAvailable: noopEvent(),
  };
  globalThis.chrome = {
    storage: { local: storage, sync: storage, session: storage, onChanged: noopEvent() },
    permissions: {
      contains: async () => true,
      request: async () => true,
    },
    runtime,
    tabs: {
      onRemoved: noopEvent(),
      onUpdated: noopEvent(),
      onActivated: noopEvent(),
    },
    windows: {
      onCreated: noopEvent(),
      onRemoved: noopEvent(),
      onFocusChanged: noopEvent(),
    },
    identity: {},
    sidePanel: {},
  } as unknown as typeof chrome;
}
