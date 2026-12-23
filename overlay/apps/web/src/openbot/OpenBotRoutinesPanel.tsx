import { T, useGT, useMessages } from "gt-react";
import {
  ChevronRightIcon,
  EllipsisIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useId, useState } from "react";

import { requestConfirmDialog } from "../confirmDialog";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Spinner } from "../components/ui/spinner";
import { Switch } from "../components/ui/switch";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { useClientSettings } from "../hooks/useSettings";
import { cn } from "../lib/utils";
import {
  formatDayAwareTimestamp,
  formatTimeOfDay,
  formatUpcomingTimestamp,
} from "../timestampFormat";
import {
  OpenBotLoaded,
  OpenBotPage,
  OpenBotRows,
  OpenBotSection,
  showOpenBotError,
} from "./OpenBotPanel";
import { SCHEDULE_KINDS, scheduleFields, type ScheduleKind, scheduleOf } from "./routineSchedule";
import { useOpenBotData } from "./useOpenBotData";
import type {
  OpenBotBridge,
  OpenBotOwner,
  OpenBotRoutine,
  OpenBotSchedule,
  OpenBotSnapshot,
} from "./openbot-api.types";

type Gt = ReturnType<typeof useGT>;

function weekdayName(weekday: number): string {
  // 4 January 1970 was a Sunday.
  return new Date(Date.UTC(1970, 0, 4 + weekday)).toLocaleDateString([], {
    weekday: "long",
    timeZone: "UTC",
  });
}

function useScheduleLabel(): (schedule: OpenBotSchedule) => string {
  const gt = useGT();
  const format = useClientSettings((settings) => settings.timestampFormat);
  return (schedule) => {
    const time = "time" in schedule ? formatTimeOfDay(schedule.time, format) : "";
    switch (schedule.kind) {
      case "hourly":
        return gt`Every hour at :${{ minute: String(schedule.minute).padStart(2, "0") }}`;
      case "daily":
        return gt`Every day at ${{ time }}`;
      case "weekdays":
        return gt`Weekdays at ${{ time }}`;
      case "weekly":
        return gt`${{ day: weekdayName(schedule.weekday) }} at ${{ time }}`;
      case "monthly":
        return gt`Day ${{ day: schedule.day }} of the month at ${{ time }}`;
      case "once":
        return gt`Once, ${{ date: schedule.date }} at ${{ time }}`;
      case "custom":
        return schedule.expression;
      default:
        return gt`Custom schedule`;
    }
  };
}

export function OpenBotRoutinesPanel({
  bridge,
  snapshot,
  owner,
}: {
  readonly bridge: OpenBotBridge;
  readonly snapshot: OpenBotSnapshot;
  readonly owner: OpenBotOwner;
}) {
  const gt = useGT();
  const scheduleLabel = useScheduleLabel();
  const [editing, setEditing] = useState<OpenBotRoutine | "new" | null>(null);
  const routines = useOpenBotData(
    `${snapshot.activeHostId}:${owner.kind}:${owner.id}`,
    snapshot.changes.routines,
    () => bridge.features.listRoutines(owner),
  );
  return (
    <OpenBotPage>
      <OpenBotSection
        title={gt`Routines`}
        action={
          <Button type="button" size="xs" variant="outline" onClick={() => setEditing("new")}>
            <PlusIcon />
            <T>New routine</T>
          </Button>
        }
      >
        <OpenBotLoaded
          source={routines}
          empty={gt`No routines yet. A routine sends the same instruction on a schedule.`}
        >
          {(items) => (
            <OpenBotRows>
              {items.map((routine) => (
                <RoutineRow
                  key={routine.id}
                  bridge={bridge}
                  owner={owner}
                  routine={routine}
                  schedule={scheduleLabel(routine.schedule)}
                  version={snapshot.changes.routines}
                  onEdit={() => setEditing(routine)}
                  onChanged={routines.reload}
                />
              ))}
            </OpenBotRows>
          )}
        </OpenBotLoaded>
      </OpenBotSection>
      {editing !== null ? (
        <RoutineDialog
          bridge={bridge}
          owner={owner}
          routine={editing === "new" ? null : editing}
          onceAllowed={snapshot.capabilities?.routinesOnce ?? false}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            routines.reload();
          }}
        />
      ) : null}
    </OpenBotPage>
  );
}

function RoutineRow({
  bridge,
  owner,
  routine,
  schedule,
  version,
  onEdit,
  onChanged,
}: {
  readonly bridge: OpenBotBridge;
  readonly owner: OpenBotOwner;
  readonly routine: OpenBotRoutine;
  readonly schedule: string;
  readonly version: number;
  readonly onEdit: () => void;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const [open, setOpen] = useState(false);
  // Shown until the server's own answer arrives.
  const [switching, setSwitching] = useState<boolean | null>(null);
  const active = switching ?? routine.active;
  const next = routine.nextRunAt
    ? formatUpcomingTimestamp(routine.nextRunAt, format, undefined, undefined, m)
    : null;
  const { name } = routine;

  const setActive = async (value: boolean) => {
    setSwitching(value);
    try {
      await bridge.features.setRoutineActive(owner, routine.id, value);
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not change ${{ name }}`, error);
    }
    setSwitching(null);
  };
  const runNow = async () => {
    try {
      await bridge.features.runRoutine(owner, routine.id);
      toastManager.add({ type: "success", title: gt`${{ name }} is running` });
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not run ${{ name }}`, error);
    }
  };
  const remove = async () => {
    const sure = await requestConfirmDialog(gt`Delete the routine “${{ name }}”?`, {
      variant: "destructive",
    });
    if (!sure) return;
    try {
      await bridge.features.deleteRoutine(owner, routine.id);
      onChanged();
    } catch (error) {
      showOpenBotError(gt`Could not delete ${{ name }}`, error);
    }
  };

  return (
    <li>
      <div className="flex items-center gap-2 py-2 ps-2 pe-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-1 py-0.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <ChevronRightIcon
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90",
            )}
          />
          <span className={cn("min-w-0 flex-1", !active && "opacity-60")}>
            <span className="block truncate text-sm font-medium text-foreground">{name}</span>
            <span className="block truncate text-xs text-muted-foreground tabular-nums">
              {active
                ? next
                  ? gt`${{ schedule }} · next ${{ next }}`
                  : schedule
                : gt`${{ schedule }} · paused`}
            </span>
          </span>
        </button>
        <Menu>
          <MenuTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Options for ${{ name }}`}
              />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={() => void runNow()}>
              <PlayIcon />
              <T>Run now</T>
            </MenuItem>
            <MenuItem onClick={onEdit}>
              <PencilIcon />
              <T>Edit</T>
            </MenuItem>
            <MenuItem variant="destructive" onClick={() => void remove()}>
              <Trash2Icon />
              <T>Delete</T>
            </MenuItem>
          </MenuPopup>
        </Menu>
        <Switch
          size="sm"
          checked={active}
          disabled={switching !== null}
          aria-label={gt`${{ name }} is on`}
          onCheckedChange={(checked) => void setActive(checked)}
        />
      </div>
      {open ? (
        <RoutineDetails bridge={bridge} owner={owner} routine={routine} version={version} />
      ) : null}
    </li>
  );
}

function runLabel(status: string, gt: Gt): string {
  switch (status) {
    case "queued":
      return gt`Waiting`;
    case "running":
      return gt`Running`;
    case "needs-attention":
      return gt`Needs attention`;
    case "succeeded":
      return gt`Done`;
    case "failed":
      return gt`Failed`;
    case "interrupted":
      return gt`Interrupted`;
    case "cancelled":
      return gt`Cancelled`;
    default:
      return status;
  }
}

function RoutineDetails({
  bridge,
  owner,
  routine,
  version,
}: {
  readonly bridge: OpenBotBridge;
  readonly owner: OpenBotOwner;
  readonly routine: OpenBotRoutine;
  readonly version: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const format = useClientSettings((settings) => settings.timestampFormat);
  const runs = useOpenBotData(routine.id, version, () =>
    bridge.features.listRoutineRuns(owner, routine.id),
  );
  return (
    <div className="flex flex-col gap-3 pb-3 ps-9 pe-4 text-sm">
      <p className="whitespace-pre-wrap wrap-anywhere text-foreground/85">{routine.instruction}</p>
      {runs.error !== null && runs.data === null ? (
        <p className="text-xs text-destructive">{runs.error}</p>
      ) : runs.data === null ? (
        <Spinner size="sm" aria-label={gt`Loading`} />
      ) : runs.data.length === 0 ? (
        <p className="text-xs text-muted-foreground">{gt`Has not run yet.`}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
          {runs.data.map((entry) => (
            <li key={entry.id} className="flex items-baseline gap-3">
              <span className="w-32 shrink-0 tabular-nums">
                {formatDayAwareTimestamp(entry.scheduledFor, format, undefined, undefined, m)}
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1 wrap-anywhere",
                  entry.status === "failed" ? "text-destructive" : "text-foreground/85",
                )}
              >
                {entry.error ?? runLabel(entry.status, gt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RoutineDialog({
  bridge,
  owner,
  routine,
  onceAllowed,
  onClose,
  onSaved,
}: {
  readonly bridge: OpenBotBridge;
  readonly owner: OpenBotOwner;
  readonly routine: OpenBotRoutine | null;
  readonly onceAllowed: boolean;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const gt = useGT();
  const id = useId();
  const [name, setName] = useState(routine?.name ?? "");
  const [instruction, setInstruction] = useState(routine?.instruction ?? "");
  const [fields, setFields] = useState(() => scheduleFields(routine?.schedule ?? null, new Date()));
  // OpenBot has schedules this form cannot show; those stay as they are until another is chosen.
  const [keep, setKeep] = useState(
    routine !== null && !SCHEDULE_KINDS.includes(routine.schedule.kind as ScheduleKind),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const schedule = scheduleOf(fields);
  const complete =
    name.trim().length > 0 && instruction.trim().length > 0 && (keep || schedule !== null);

  const kinds: Record<ScheduleKind | "keep", string> = {
    keep: gt`Keep the current schedule`,
    hourly: gt`Every hour`,
    daily: gt`Every day`,
    weekdays: gt`Weekdays`,
    weekly: gt`Every week`,
    monthly: gt`Every month`,
    once: gt`Once`,
    custom: gt`Cron expression`,
  };
  const weekdays = Object.fromEntries(
    [1, 2, 3, 4, 5, 6, 0].map((weekday) => [String(weekday), weekdayName(weekday)]),
  );
  const shownKinds = SCHEDULE_KINDS.filter(
    (kind) => kind !== "once" || onceAllowed || fields.kind === "once",
  );
  const set = (change: Partial<typeof fields>) =>
    setFields((current) => ({ ...current, ...change }));

  const save = async () => {
    if (!complete || saving) return;
    setSaving(true);
    setError(null);
    try {
      await bridge.features.saveRoutine(owner, routine?.id ?? null, {
        name: name.trim(),
        instruction: instruction.trim(),
        ...(!keep && schedule ? { schedule } : {}),
      });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : gt`The routine was not saved.`);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{routine ? gt`Edit routine` : gt`New routine`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-name`}>{gt`Name`}</Label>
                <Input
                  id={`${id}-name`}
                  value={name}
                  maxLength={160}
                  autoFocus
                  placeholder={gt`Morning report`}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={`${id}-instruction`}>{gt`Instruction`}</Label>
                <Textarea
                  id={`${id}-instruction`}
                  value={instruction}
                  rows={3}
                  placeholder={gt`What should it do each time?`}
                  onChange={(event) => setInstruction(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>{gt`Runs`}</Label>
                <div className="flex flex-wrap gap-2 *:min-w-32 *:flex-1">
                  <Select
                    value={keep ? "keep" : fields.kind}
                    items={kinds}
                    onValueChange={(value) => {
                      setKeep(value === "keep");
                      if (value !== "keep" && value !== null) set({ kind: value as ScheduleKind });
                    }}
                  >
                    <SelectTrigger aria-label={gt`How often`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      {keep ? <SelectItem value="keep">{kinds.keep}</SelectItem> : null}
                      {shownKinds.map((kind) => (
                        <SelectItem key={kind} value={kind}>
                          {kinds[kind]}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                  {!keep && fields.kind === "weekly" ? (
                    <Select
                      value={fields.weekday}
                      items={weekdays}
                      onValueChange={(value) => set({ weekday: value ?? "1" })}
                    >
                      <SelectTrigger aria-label={gt`Day of the week`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectPopup>
                        {["1", "2", "3", "4", "5", "6", "0"].map((weekday) => (
                          <SelectItem key={weekday} value={weekday}>
                            {weekdays[weekday]}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  ) : null}
                  {!keep && fields.kind === "monthly" ? (
                    <Input
                      type="number"
                      min={1}
                      max={31}
                      value={fields.day}
                      aria-label={gt`Day of the month`}
                      onChange={(event) => set({ day: event.target.value })}
                    />
                  ) : null}
                  {!keep && fields.kind === "once" ? (
                    <Input
                      type="date"
                      value={fields.date}
                      aria-label={gt`Date`}
                      onChange={(event) => set({ date: event.target.value })}
                    />
                  ) : null}
                  {keep ? null : fields.kind === "hourly" ? (
                    <Input
                      type="number"
                      min={0}
                      max={59}
                      value={fields.minute}
                      aria-label={gt`Minutes past the hour`}
                      onChange={(event) => set({ minute: event.target.value })}
                    />
                  ) : fields.kind === "custom" ? (
                    <Input
                      value={fields.expression}
                      aria-label={gt`Cron expression`}
                      onChange={(event) => set({ expression: event.target.value })}
                    />
                  ) : (
                    <Input
                      type="time"
                      value={fields.time}
                      aria-label={gt`Time`}
                      onChange={(event) => set({ time: event.target.value })}
                    />
                  )}
                </div>
              </div>
              {error ? (
                <p role="alert" className="text-sm wrap-anywhere text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={!complete || saving}>
              {saving ? <Spinner size="sm" /> : null}
              {routine ? gt`Save` : gt`Create routine`}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
