import { expect, it } from "vite-plus/test";

import type { OpenBotSchedule } from "./openbot-api.types";
import { scheduleFields, scheduleOf } from "./routineSchedule";

const now = new Date(2026, 11, 31, 15, 0);

it("keeps every editable schedule through the form", () => {
  const schedules: OpenBotSchedule[] = [
    { kind: "hourly", minute: 15 },
    { kind: "daily", time: "09:30" },
    { kind: "weekdays", time: "18:00" },
    { kind: "weekly", weekday: 0, time: "07:00" },
    { kind: "monthly", day: 31, time: "00:00" },
    { kind: "once", date: "2027-01-02", time: "12:00" },
    { kind: "custom", expression: "*/5 * * * *" },
  ];
  for (const schedule of schedules) {
    expect(scheduleOf(scheduleFields(schedule, now))).toEqual(schedule);
  }
});

it("starts a new one-time routine tomorrow, also across a year", () => {
  expect(scheduleFields(null, now).date).toBe("2027-01-01");
});

it("gives no schedule for an incomplete form", () => {
  const fields = scheduleFields(null, now);
  expect(scheduleOf({ ...fields, time: "" })).toBeNull();
  expect(scheduleOf({ ...fields, kind: "hourly", minute: "60" })).toBeNull();
  expect(scheduleOf({ ...fields, kind: "monthly", day: "0" })).toBeNull();
  expect(scheduleOf({ ...fields, kind: "custom", expression: "every day" })).toBeNull();
});
