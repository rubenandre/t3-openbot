import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Switch } from "../components/ui/switch";
import { cn } from "../lib/utils";
import { matchesSearch } from "./matchesSearch";
import {
  OpenBotLoaded,
  OpenBotPage,
  OpenBotPills,
  OpenBotRows,
  OpenBotSection,
  showOpenBotError,
} from "./OpenBotPanel";
import { useOpenBotData } from "./useOpenBotData";
import type { OpenBotBridge, OpenBotSkill, OpenBotSnapshot } from "./openbot-api.types";

type SkillFilter = "all" | "on" | "off";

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
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SkillFilter>("all");
  const all = skills.data ?? [];
  const on = all.filter((skill) => skill.enabled).length;
  const off = all.length - on;
  const mixed = on > 0 && off > 0;
  // The pills are hidden when every skill is on, or every skill is off.
  const shown = all
    .filter(
      (skill) =>
        (!mixed || filter === "all" || skill.enabled === (filter === "on")) &&
        matchesSearch(`${skill.name} ${skill.description} ${skill.problem ?? ""}`, search),
    )
    .toSorted((left, right) => left.name.localeCompare(right.name));
  const rows = (items: readonly OpenBotSkill[]) => (
    <OpenBotRows>
      {items.map((skill) => (
        <SkillRow
          key={skill.id}
          bridge={bridge}
          agentId={agentId}
          skill={skill}
          searching={search.trim() !== ""}
          canChange={snapshot.capabilities?.skills ?? false}
          onChanged={skills.reload}
        />
      ))}
    </OpenBotRows>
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
        {all.length > 0 ? (
          <div className="flex items-center justify-between gap-3">
            {mixed ? (
              <OpenBotPills
                label={gt`Filter skills`}
                items={[
                  { id: "all", label: gt`All ${{ count: all.length }}` },
                  { id: "on", label: gt`On ${{ count: on }}` },
                  { id: "off", label: gt`Off ${{ count: off }}` },
                ]}
                current={filter}
                onSelect={setFilter}
              />
            ) : null}
            <div className="ms-auto w-48">
              <Input
                type="search"
                size="sm"
                value={search}
                placeholder={gt`Search`}
                aria-label={gt`Search skills`}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
          </div>
        ) : null}
        <OpenBotLoaded
          source={{ ...skills, data: skills.data && shown }}
          empty={all.length > 0 ? gt`Nothing found.` : gt`No skills yet.`}
        >
          {(items) => {
            const broken = items.filter((skill) => skill.problem);
            const working = items.filter((skill) => !skill.problem);
            return (
              <div className="flex flex-col gap-4">
                {broken.length > 0 ? (
                  <section className="flex flex-col gap-1.5">
                    <h3 className="flex items-baseline gap-2 px-1 text-xs font-medium text-destructive">
                      {gt`Needs attention`}
                      <span className="font-normal tabular-nums">{broken.length}</span>
                    </h3>
                    {rows(broken)}
                  </section>
                ) : null}
                {working.length > 0 ? rows(working) : null}
              </div>
            );
          }}
        </OpenBotLoaded>
      </OpenBotSection>
    </OpenBotPage>
  );
}

function SkillRow({
  bridge,
  agentId,
  skill,
  searching,
  canChange,
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly agentId: string;
  readonly skill: OpenBotSkill;
  /** Shows the whole text, so the match is never cut off. */
  readonly searching: boolean;
  readonly canChange: boolean;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  // Shown until the server's own answer arrives.
  const [switching, setSwitching] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const enabled = switching ?? skill.enabled;
  const { name } = skill;
  const summary = skill.problem || skill.description;
  const expanded = summary !== "" && (open || searching);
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
    <li>
      <div className="flex items-center gap-3 pe-3 transition-colors hover:bg-accent/50">
        <button
          type="button"
          disabled={summary === ""}
          aria-expanded={expanded}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2 ps-3 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
        >
          <ChevronRightIcon
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              expanded && "rotate-90",
              summary === "" && "invisible",
            )}
          />
          <span
            className={cn(
              "max-w-1/2 shrink-0 truncate font-medium text-foreground",
              expanded && "max-w-full shrink",
              !enabled && "opacity-60",
            )}
          >
            {name}
          </span>
          {expanded ? null : (
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-xs",
                skill.problem ? "text-destructive" : "text-muted-foreground",
                !enabled && "opacity-60",
              )}
            >
              {summary}
            </span>
          )}
        </button>
        <Switch
          size="sm"
          checked={enabled}
          disabled={!canChange || switching !== null}
          aria-label={gt`${{ name }} is on`}
          onCheckedChange={(checked) => void change(checked)}
        />
      </div>
      {expanded ? (
        <div className="flex flex-col gap-1 ps-9 pe-3 pb-3 text-sm whitespace-pre-wrap wrap-anywhere">
          {skill.problem ? <p className="text-destructive">{skill.problem}</p> : null}
          {skill.description ? <p className="text-muted-foreground">{skill.description}</p> : null}
        </div>
      ) : null}
    </li>
  );
}
