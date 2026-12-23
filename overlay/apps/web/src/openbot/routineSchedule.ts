import type { OpenBotSchedule } from "./openbot-api.types";

/** The schedules the routine form can edit. */
export const SCHEDULE_KINDS = [
  "hourly",
  "daily",
  "weekdays",
  "weekly",
  "monthly",
  "once",
  "custom",
] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

export interface ScheduleFields {
  readonly kind: ScheduleKind;
  readonly minute: string;
  readonly time: string;
  /** 0 is Sunday. */
  readonly weekday: string;
  readonly day: string;
  readonly date: string;
  readonly expression: string;
}

export function scheduleFields(schedule: OpenBotSchedule | null, now: Date): ScheduleFields {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const pad = (value: number) => String(value).padStart(2, "0");
  const empty: ScheduleFields = {
    kind: "daily",
    minute: "0",
    time: "09:00",
    weekday: "1",
    day: "1",
    date: `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`,
    expression: "0 9 * * *",
  };
  switch (schedule?.kind) {
    case "hourly":
      return { ...empty, kind: "hourly", minute: String(schedule.minute) };
    case "daily":
    case "weekdays":
      return { ...empty, kind: schedule.kind, time: schedule.time };
    case "weekly":
      return {
        ...empty,
        kind: "weekly",
        weekday: String(schedule.weekday),
        time: schedule.time,
      };
    case "monthly":
      return { ...empty, kind: "monthly", day: String(schedule.day), time: schedule.time };
    case "once":
      return { ...empty, kind: "once", date: schedule.date, time: schedule.time };
    case "custom":
      return { ...empty, kind: "custom", expression: schedule.expression };
    default:
      return empty;
  }
}

function whole(value: string, min: number, max: number): number | null {
  const number = /^\d+$/.test(value.trim()) ? Number(value) : Number.NaN;
  return number >= min && number <= max ? number : null;
}

/** Null while the form is incomplete. */
export function scheduleOf(fields: ScheduleFields): OpenBotSchedule | null {
  const { kind, time } = fields;
  if (kind === "hourly") {
    const minute = whole(fields.minute, 0, 59);
    return minute === null ? null : { kind, minute };
  }
  if (kind === "custom") {
    const expression = fields.expression.trim().replace(/\s+/g, " ");
    return expression.split(" ").length === 5 ? { kind, expression } : null;
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  switch (kind) {
    case "daily":
    case "weekdays":
      return { kind, time };
    case "weekly": {
      const weekday = whole(fields.weekday, 0, 6);
      return weekday === null ? null : { kind, weekday, time };
    }
    case "monthly": {
      const day = whole(fields.day, 1, 31);
      return day === null ? null : { kind, day, time };
    }
    case "once":
      return /^\d{4}-\d{2}-\d{2}$/.test(fields.date) ? { kind, date: fields.date, time } : null;
  }
}
