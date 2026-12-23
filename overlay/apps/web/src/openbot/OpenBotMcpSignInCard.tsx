import { T, useGT } from "gt-react";
import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { useMcpSignInDialog, type McpSignInStep } from "../components/chat/McpSignInDialog";
import { WorkLogRow } from "../components/chat/WorkLog";
import { McpServerIcon } from "../components/McpServerIcon";
import { Button } from "../components/ui/button";
import { useOpenBotData } from "./useOpenBotData";
import type { OpenBotBridge } from "./openbot-api.types";

async function step<A>(run: Promise<A>): Promise<McpSignInStep<A>> {
  try {
    return { ok: true, value: await run };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

/** The agent could not use an MCP server because its sign-in is missing or ran out. */
export function OpenBotMcpSignInCard({
  bridge,
  serverId,
  notice,
  version,
  allowed,
  onContinue,
}: {
  readonly bridge: OpenBotBridge;
  readonly serverId: string;
  /** What the server wrote, shown when its details cannot be read. */
  readonly notice: string;
  readonly version: string;
  readonly allowed: boolean;
  /** Null where the message cannot be sent. Resolves to false when it was not. */
  readonly onContinue: ((text: string) => Promise<boolean>) | null;
}) {
  const gt = useGT();
  const [began, setBegan] = useState(false);
  const [sent, setSent] = useState(false);
  const { data, error, reload } = useOpenBotData(serverId, version, async () => ({
    server: await bridge.features.readMcpSignIn(serverId),
  }));
  const server = data?.server ?? null;
  const name = server?.name ?? "";
  const { begin, dialog } = useMcpSignInDialog({
    server: name,
    start: () => step(bridge.features.startMcpSignIn(serverId)),
    complete: (address) => step(bridge.features.finishMcpSignIn(serverId, address)),
  });

  if (!data) {
    return error ? (
      <div className="flex items-center justify-center gap-2 pb-4 text-xs text-muted-foreground">
        <span>{notice || gt`An MCP server needs a sign-in`}</span>
        <Button type="button" size="xs" variant="outline" onClick={reload}>
          <T>Try again</T>
        </Button>
      </div>
    ) : null;
  }
  if (!server) return null;

  if (server.signedIn || !allowed) {
    const proceed = async () => {
      setSent(true);
      const message = gt`I signed in to the MCP server ${{ name }}. Test it again.`;
      if (!(await onContinue?.(message).catch(() => false))) setSent(false);
    };
    return (
      <div className="px-1 pb-4">
        <WorkLogRow
          icon={<McpServerIcon icon={undefined} />}
          label={
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate">
                {server.signedIn
                  ? gt`Signed in to ${{ name }}`
                  : gt`${{ name }} needs a sign-in by someone who manages the OpenBot server`}
              </span>
              {server.signedIn ? (
                <CheckIcon aria-hidden className="size-3.5 shrink-0 text-success-foreground" />
              ) : null}
            </span>
          }
          trailing={
            server.signedIn && began && !sent && onContinue ? (
              <Button type="button" size="xs" variant="outline" onClick={() => void proceed()}>
                <T>Test again</T>
              </Button>
            ) : null
          }
        />
      </div>
    );
  }

  return (
    <div
      data-openbot-mcp-sign-in={serverId}
      className="mb-4 flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-card p-4"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background">
          <McpServerIcon icon={undefined} className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="truncate text-sm font-medium text-foreground">
            {gt`Sign in to ${{ name }}`}
          </p>
          {server.address ? (
            <p className="truncate text-xs text-muted-foreground">{server.address}</p>
          ) : null}
        </div>
        <Button
          type="button"
          size="xs"
          className="shrink-0"
          onClick={() => {
            setBegan(true);
            void begin();
          }}
        >
          <T>Sign in</T>
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        <T>The agent needs this sign-in to use the server. You'll finish it in your browser.</T>
      </p>
      {dialog}
    </div>
  );
}
