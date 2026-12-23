import { useAtomSet, useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import { useEffect } from "react";

import { toastManager } from "../components/ui/toast";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useUpdateEnvironmentSettings } from "../hooks/useSettings";
import { randomUUID } from "../lib/utils";
import { localEnvironmentIdAtom } from "../state/primaryEnvironment";
import { serverEnvironment } from "../state/server";
import { openBotConnectorUrl, useOpenBotBridge, useOpenBotSnapshot } from "./OpenBotProvider";
import { type OpenBotMention, openBotMentions, openBotMentionsAtom } from "./openBotMentions";
import { linkBotRelay } from "./openBotRelay";

const TOKEN_KEY = "t3-openbot:relay-token";
const SERVER_NAME = "openbot";
const mcpUrl = () => `${openBotConnectorUrl()}/mcp`;
const NO_SETTINGS = Atom.make(null);

function useRelay() {
  const environmentId = useAtomValue(localEnvironmentIdAtom);
  const [token, setToken] = useLocalStorage(TOKEN_KEY, "", Schema.String);
  const registered = useAtomValue(
    environmentId === null ? NO_SETTINGS : serverEnvironment.settingsValueAtom(environmentId),
    (settings) => {
      if (!settings) return "unknown";
      const server = settings.mcpServers[SERVER_NAME];
      return server?.transport.type === "http" && server.transport.url === mcpUrl()
        ? server.enabled
          ? "on"
          : "off"
        : server
          ? "other"
          : "none";
    },
  );
  return { environmentId, token, setToken, registered, enabled: registered === "on" && !!token };
}

/** The switch that lets agents in this computer's T3 Code threads hand work to OpenBot bots. Off until someone turns it on. */
export function useBotsInThreads() {
  const gt = useGT();
  const { environmentId, setToken, registered, enabled } = useRelay();
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  return {
    /** False when T3 Code has no local machine, whose agents alone can reach the connector. */
    available: environmentId !== null && registered !== "other" && registered !== "unknown",
    enabled,
    setEnabled(next: boolean) {
      if (!next) {
        updateSettings({ mcpServers: { [SERVER_NAME]: null } });
        setToken("");
        return;
      }
      const token = `${randomUUID()}${randomUUID()}`.replaceAll("-", "");
      setToken(token);
      updateSettings(
        {
          mcpServers: {
            [SERVER_NAME]: {
              enabled: true,
              transport: {
                type: "http",
                url: mcpUrl(),
                headers: [{ name: "Authorization", value: `Bearer ${token}`, sensitive: true }],
              },
            },
          },
        },
        {
          onFailed: () => setToken(""),
          onSaved: () =>
            toastManager.add({
              type: "success",
              title: gt`Bots are in the @ list`,
              description: gt`Type @ in a thread on this computer. In a thread you already started, send /clear first so its agent sees them.`,
            }),
        },
      );
    },
  };
}

const sameBots = (left: readonly OpenBotMention[], right: readonly OpenBotMention[]) =>
  left.length === right.length &&
  left.every(({ agent, slug }, index) => {
    const other = right[index]!;
    return (
      slug === other.slug &&
      agent.id === other.agent.id &&
      agent.title === other.agent.title &&
      agent.avatarUrl === other.agent.avatarUrl
    );
  });

/** Answers agents' calls and feeds the composer's `@` list while the app is open. */
export function OpenBotThreadLink() {
  const bridge = useOpenBotBridge();
  const { status, agents } = useOpenBotSnapshot();
  const { environmentId, token, enabled } = useRelay();
  const setMentions = useAtomSet(openBotMentionsAtom);
  const target: EnvironmentId | null = enabled && status === "ready" ? environmentId : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the connector's event stream open while bots can be asked from threads
  useEffect(() => {
    if (!enabled || !bridge) return;
    return linkBotRelay(openBotConnectorUrl(), token, bridge);
  }, [enabled, bridge, token]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes OpenBot's external bot list to T3 Code's composer
  useEffect(() => {
    const bots = openBotMentions(agents);
    setMentions((current) =>
      current.environmentId === target && sameBots(current.bots, bots)
        ? current
        : { environmentId: target, bots },
    );
  }, [agents, target, setMentions]);
  return null;
}
