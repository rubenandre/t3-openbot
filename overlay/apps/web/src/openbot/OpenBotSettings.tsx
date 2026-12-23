import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent, useRef } from "react";

import { isElectron } from "../env";
import { useRenderedAppearance } from "../hooks/useTheme";
import { loadOpenBotEmbed } from "./loadOpenBotEmbed";
import { showOpenBotError } from "./OpenBotPanel";
import type { OpenBotBridge, OpenBotMountedView } from "./openbot-api.types";

/** OpenBot's own server settings, in a frame because their menus and dialogs fill a whole page. */
export function OpenBotSettings({ bridge }: { readonly bridge: OpenBotBridge }) {
  const gt = useGT();
  const navigate = useNavigate();
  const appearance = useRenderedAppearance();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const viewRef = useRef<OpenBotMountedView | null>(null);
  const scheme = useEffectEvent(() => appearance);
  const openAgent = useEffectEvent(
    (id: string) => void navigate({ to: "/openbot", search: { kind: "agent", id } }),
  );
  const fail = useEffectEvent((error: unknown) =>
    showOpenBotError(gt`Could not open OpenBot's settings`, error),
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fills the frame with OpenBot's Solid pages and closes their connection with it
  useEffect(() => {
    let disposed = false;
    void loadOpenBotEmbed()
      .then((embed) => {
        const frame = frameRef.current;
        if (disposed || !frame) return;
        viewRef.current = embed.mountOpenBotSettings(frame, {
          bridge,
          colorScheme: scheme(),
          onOpenAgent: (id) => openAgent(id),
          onOpenLink: (url) => {
            if (isElectron && window.desktopBridge?.openExternal)
              void window.desktopBridge.openExternal(url);
            else window.open(url, "_blank", "noopener");
          },
          onFailed: (message) => fail(new Error(message)),
        });
      })
      .catch((error: unknown) => fail(error));
    return () => {
      disposed = true;
      viewRef.current?.dispose();
      viewRef.current = null;
    };
  }, [bridge]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- passes the theme on to the frame
  useEffect(() => viewRef.current?.setColorScheme(appearance), [appearance]);

  return (
    // oxlint-disable-next-line react/iframe-missing-sandbox -- shows our own bundle, which shares this window's OpenBot connection
    <iframe
      ref={frameRef}
      title={gt`Server settings`}
      className="min-h-0 w-full flex-1 border-0 bg-background"
    />
  );
}
