import type { McpServerConfig, McpSignInRelayPage } from "@openbot/contracts/ipc";
import { MCP_SIGN_IN_CAPABILITY } from "@openbot/contracts/team-protocol/mcp-sign-in-v1";
import { SIGN_IN_RELAY_RETURN_CAPABILITY } from "@openbot/contracts/team-protocol/sign-in-relay-return-v1";
import { listMcpServers, listMcpSignIns } from "@openbot/team-client/team-admin-requests";
import type { TeamApiRequest } from "@openbot/team-client/team-api-requests";
import { currentText } from "@openbot/ui/text";
import { webMcpRelay } from "@openbot-renderer/features/web-client/web-mcp-relay";
import type { Effect } from "effect";

import type { OpenBotFeatures } from "./types";

type McpFeatures = Pick<OpenBotFeatures, "readMcpSignIn" | "startMcpSignIn" | "finishMcpSignIn">;
type Run = <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;

function addressOf(config: McpServerConfig): string {
  const url = URL.parse(config.url);
  // The rest of the address can hold a key.
  return url ? `${url.origin}${url.pathname}` : "";
}

export function createMcpFeatures(options: {
  readonly request: TeamApiRequest;
  readonly has: (capability: string) => boolean;
  readonly run: Run;
  /** The server runs in OpenBot's cloud, so no browser can reach a page on it directly. */
  readonly hosted: () => boolean;
  /** A sign-in ended, here or in a browser on the server's computer. */
  readonly changed: () => void;
}): McpFeatures {
  const { request, has, run } = options;
  const waiting = new Map<string, (page: McpSignInRelayPage) => void>();
  const flows = new Map<string, { url: string; done: Promise<void> }>();
  const relay = webMcpRelay(
    (url, page) => {
      if (page) waiting.get(url)?.(page);
    },
    () => options.hosted() && has(SIGN_IN_RELAY_RETURN_CAPABILITY),
  );
  const server = async (serverId: string) =>
    (await run(listMcpServers(request))).find(
      (entry) => entry.id === serverId && entry.transport === "http",
    );
  const cancel = (serverId: string) => {
    const flow = flows.get(serverId);
    flows.delete(serverId);
    if (flow) relay.cancel(flow.url);
  };

  return {
    async readMcpSignIn(serverId) {
      const [config, signIns] = await Promise.all([
        server(serverId),
        has(MCP_SIGN_IN_CAPABILITY) ? run(listMcpSignIns(request)) : [],
      ]);
      if (!config) return null;
      return {
        name: config.name,
        address: addressOf(config),
        signedIn: signIns.some((entry) => entry.mcpServerId === serverId && entry.signedIn),
      };
    },
    async startMcpSignIn(serverId) {
      cancel(serverId);
      const config = await server(serverId);
      if (!config) throw new Error("This MCP server is no longer on the OpenBot server.");
      const page = new Promise<McpSignInRelayPage>((resolve) => waiting.set(config.url, resolve));
      const done = relay
        .signIn(request, config)
        .then((result) => {
          if (result === null) {
            throw new Error("This sign-in only works in OpenBot on the server's own computer.");
          }
          if (result.error) throw new Error(currentText().sourceText(result.error));
        })
        .finally(() => {
          waiting.delete(config.url);
          if (flows.get(serverId)?.done === done) flows.delete(serverId);
          options.changed();
        });
      flows.set(serverId, { url: config.url, done });
      const shown = await Promise.race([page, done.then(() => null)]);
      // The rest is awaited by finishMcpSignIn, or not at all when the user closed the dialog.
      done.catch(() => undefined);
      if (shown === null) return null;
      if (!shown.url) {
        cancel(serverId);
        throw new Error("The server gave a sign-in address that is too long to open here.");
      }
      return shown.url;
    },
    async finishMcpSignIn(serverId, address) {
      const flow = flows.get(serverId);
      if (!flow) {
        // It may have finished by itself while the address was being copied.
        if ((await this.readMcpSignIn(serverId))?.signedIn) return;
        throw new Error("This sign-in ended. Start it again.");
      }
      try {
        await relay.paste(flow.url, address);
      } catch (error) {
        throw new Error(
          currentText().sourceText(error instanceof Error ? error.message : String(error)),
          { cause: error },
        );
      }
      await flow.done;
    },
  };
}
