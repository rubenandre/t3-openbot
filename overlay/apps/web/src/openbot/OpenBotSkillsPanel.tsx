import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Switch } from "../components/ui/switch";
import { cn } from "../lib/utils";
import {
  OpenBotLoaded,
  OpenBotPage,
  OpenBotRows,
  OpenBotSection,
  showOpenBotError,
} from "./OpenBotPanel";
import { useOpenBotData } from "./useOpenBotData";
import type { OpenBotBridge, OpenBotSkill, OpenBotSnapshot } from "./openbot-api.types";

export function OpenBotSkillsPanel({
  bridge,
  snapshot,
  agentId,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly agentId: string;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const skills = useOpenBotData(
    `${snapshot.activeHostId}:${agentId}`,
    snapshot.changes.skills,
    () => bridge.features.listSkills(agentId),
  );
  return (
    <OpenBotPage>
      <OpenBotSection
        title={gt`Skills`}
        action={
          snapshot.capabilities?.installSkills ? (
            <Button
              type="button"
              size="xs"
              variant="ghost-muted"
              onClick={() =>
                void navigate({ to: "/openbot", search: { view: "marketplace", id: "skill" } })
              }
            >
              <PlusIcon />
              {gt`Add from the marketplace`}
            </Button>
          ) : null
        }
      >
        <OpenBotLoaded source={skills} empty={gt`No skills yet.`}>
          {(items) => (
            <OpenBotRows>
              {items.map((skill) => (
                <SkillRow
                  key={skill.id}
                  bridge={bridge}
                  agentId={agentId}
                  skill={skill}
                  canChange={snapshot.capabilities?.skills ?? false}
                  onChanged={skills.reload}
                />
              ))}
            </OpenBotRows>
          )}
        </OpenBotLoaded>
      </OpenBotSection>
    </OpenBotPage>
  );
}

function SkillRow({
  bridge,
  agentId,
  skill,
  canChange,
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly agentId: string;
  readonly skill: OpenBotSkill;
  readonly canChange: boolean;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  // Shown until the server's own answer arrives.
  const [switching, setSwitching] = useState<boolean | null>(null);
  const enabled = switching ?? skill.enabled;
  const { name } = skill;
  const change = async (value: boolean) => {
    setSwitching(value);
    try {
      await bridge.features.setSkillEnabled(agentId, skill.id, value);
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not change ${{ name }}`, error);
    }
    setSwitching(null);
  };
  return (
    <li className="flex items-center gap-4 px-4 py-2.5">
      <span className={cn("min-w-0 flex-1", !enabled && "opacity-60")}>
        <span className="block truncate text-sm font-medium text-foreground">{name}</span>
        {skill.problem ? (
          <span className="block text-xs wrap-anywhere text-destructive">{skill.problem}</span>
        ) : skill.description ? (
          <span className="line-clamp-2 text-xs text-muted-foreground">{skill.description}</span>
        ) : null}
      </span>
      <Switch
        size="sm"
        checked={enabled}
        disabled={!canChange || switching !== null}
        aria-label={gt`${{ name }} is on`}
        onCheckedChange={(checked) => void change(checked)}
      />
    </li>
  );
}
