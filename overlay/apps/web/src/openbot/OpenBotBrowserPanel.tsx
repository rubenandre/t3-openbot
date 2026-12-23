import { useGT } from "gt-react";
import { ArrowLeftIcon, ArrowRightIcon, GlobeIcon, RotateCwIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import { OpenBotLoaded, OpenBotPage, OpenBotSection, showOpenBotError } from "./OpenBotPanel";
import { useOpenBotData } from "./useOpenBotData";
import type { OpenBotBridge, OpenBotBrowserTab, OpenBotSnapshot } from "./openbot-api.types";

/** The server sends no event when a page repaints, so a working bot's page is photographed again. */
const REFRESH_MS = 4_000;

export function OpenBotBrowserPanel({
  bridge,
  snapshot,
  agentId,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly agentId: string;
}) {
  const gt = useGT();
  const working = snapshot.agents.find((entry) => entry.id === agentId)?.status === "working";
  const tabs = useOpenBotData(`${snapshot.activeHostId}:${agentId}`, snapshot.changes.browser, () =>
    bridge.features.listBrowserTabs(agentId),
  );
  return (
    <OpenBotPage>
      <OpenBotSection title={gt`Browser`}>
        <OpenBotLoaded source={tabs} empty={gt`No open pages. Pages it visits appear here live.`}>
          {(items) => (
            <div className="flex flex-col gap-4">
              {items.map((tab) => (
                <BrowserTabCard
                  key={tab.id}
                  bridge={bridge}
                  tab={tab}
                  live={working}
                  version={snapshot.changes.browser}
                  onChanged={tabs.reload}
                />
              ))}
            </div>
          )}
        </OpenBotLoaded>
      </OpenBotSection>
    </OpenBotPage>
  );
}

function BrowserTabCard({
  bridge,
  tab,
  live,
  version,
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly tab: OpenBotBrowserTab;
  readonly live: boolean;
  readonly version: number;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const [tick, setTick] = useState(0);
  const preview = useOpenBotData(tab.id, `${version}:${tick}`, () =>
    bridge.features.previewBrowserTab(tab.id),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the page's picture while the bot works in it
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setTick((value) => value + 1);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [live]);

  const control = async (action: "back" | "forward" | "reload" | "close") => {
    try {
      await bridge.features.controlBrowserTab(tab.id, action);
      if (action === "close") onChanged();
      else setTick((value) => value + 1);
    } catch (error) {
      showOpenBotError(gt`The page did not respond`, error);
    }
  };
  const title = tab.title || tab.url;
  return (
    <article
      aria-label={title}
      className="overflow-hidden rounded-xl border border-border/80 bg-card"
    >
      <div className="flex items-center gap-0.5 border-b border-border/60 px-1.5 py-1">
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Back`}
          onClick={() => void control("back")}
        >
          <ArrowLeftIcon />
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Forward`}
          onClick={() => void control("forward")}
        >
          <ArrowRightIcon />
        </Button>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Reload`}
          onClick={() => void control("reload")}
        >
          <RotateCwIcon />
        </Button>
        <span className="mx-1 flex h-6 min-w-0 flex-1 items-center gap-2 rounded-md bg-muted/50 px-2 text-xs text-muted-foreground">
          {tab.loading ? (
            <Spinner size="sm" className="size-3" />
          ) : (
            <GlobeIcon className="size-3 shrink-0" />
          )}
          <span className="truncate">{tab.url.replace(/^https?:\/\//, "")}</span>
        </span>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Close page`}
          onClick={() => void control("close")}
        >
          <XIcon />
        </Button>
      </div>
      {preview.data ? (
        <img src={preview.data} alt={title} className="block max-h-[70vh] w-full object-contain" />
      ) : (
        <div className="flex aspect-video items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {preview.error ?? <Spinner size="sm" aria-label={gt`Loading`} />}
        </div>
      )}
    </article>
  );
}
