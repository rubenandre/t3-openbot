import { useEffect, useState } from "react";

import { isElectron } from "../env";
import { loadOpenBotEmbed } from "./loadOpenBotEmbed";
import type { OpenBotModule } from "./openbotModule.types";

let loading: Promise<OpenBotModule> | null = null;
let loaded: OpenBotModule | null = null;

/** OpenBot's own drawing code; null until it has loaded. */
export function useOpenBotModule(): OpenBotModule | null {
  const [module, setModule] = useState(loaded);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for the vendor bundle, which the bridge normally loaded already
  useEffect(() => {
    if (module) return;
    let stale = false;
    loading ??= loadOpenBotEmbed();
    loading.then(
      (next) => {
        loaded = next;
        if (!stale) setModule(next);
      },
      () => {
        loading = null;
      },
    );
    return () => {
      stale = true;
    };
  }, [module]);
  return module;
}

export function openExternalUrl(url: string): void {
  if (isElectron && window.desktopBridge?.openExternal) window.desktopBridge.openExternal(url);
  else window.open(url, "_blank", "noopener");
}
