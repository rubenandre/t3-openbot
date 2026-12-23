import { useAtomValue } from "@effect/atom-react";
import { T, useGT } from "gt-react";
import { BotIcon } from "lucide-react";

import { ContextChipPopover } from "../components/contextChipParts";
import { OpenBotAvatar } from "./OpenBotAvatar";
import { openBotMentionsAtom } from "./openBotMentions";

function useMentionedBot(slug: string) {
  return useAtomValue(
    openBotMentionsAtom,
    ({ bots }) => bots.find((bot) => bot.slug === slug)?.agent ?? null,
  );
}

export function OpenBotMentionIcon({ slug, size }: { slug: string; size: number }) {
  const agent = useMentionedBot(slug);
  return agent ? (
    <OpenBotAvatar agent={agent} size={size} showStatusBadge={false} />
  ) : (
    <BotIcon aria-hidden style={{ width: size, height: size }} />
  );
}

/** A mentioned bot, in the composer and in sent messages. */
export function OpenBotMentionChip({ slug, source }: { slug: string; source: string }) {
  const gt = useGT();
  const agent = useMentionedBot(slug);
  const name = agent?.name ?? slug;
  return (
    <ContextChipPopover
      kind="neutral"
      icon={<OpenBotMentionIcon slug={slug} size={14} />}
      label={name}
      accessibleLabel={gt`OpenBot bot ${{ name }}`}
      copyMarkdown={source}
    >
      <div className="space-y-1 p-2 text-sm">
        <p className="font-medium">{name}</p>
        {agent?.title ? <p className="text-muted-foreground">{agent.title}</p> : null}
        <p className="text-xs text-muted-foreground">
          <T>The agent in this thread can hand it work.</T>
        </p>
      </div>
    </ContextChipPopover>
  );
}
