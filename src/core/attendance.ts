import type { AttendanceRecord, Settings, Staff, StaffDay } from './types';
import { addDays, datesBetween, dayKey, localToUtc, weekday } from './util';

export type ScanDecision =
  | { action: 'check_in'; date: string }
  | { action: 'check_out'; recordId: string }
  | { action: 'ignore'; reason: string };

/**
 * Decide what a fingerprint scan (or self check-in) means.
 * `records` are this staff member's recent records.
 */
export function decideScan(records: AttendanceRecord[], at: Date, settings: Settings): ScanDecision {
  const time = at.getTime();
  const minGap = settings.duplicateScanMinutes * 60_000;
  const stamps = records.flatMap((r) => [r.checkIn, r.checkOut]).filter(Boolean) as string[];
  if (stamps.some((s) => Math.abs(time - Date.parse(s)) < minGap)) {
    return { action: 'ignore', reason: 'Duplicate scan' };
  }
  if (stamps.some((s) => Date.parse(s) > time)) {
    return { action: 'ignore', reason: 'Older than an existing attendance entry' };
  }
  const open = records
    .filter((r) => !r.checkOut && time - Date.parse(r.checkIn) <= settings.maxShiftHours * 3_600_000)
    .sort((a, b) => b.checkIn.localeCompare(a.checkIn))[0];
  if (open) return { action: 'check_out', recordId: open.id };

  const date = dayKey(at, settings.timezone);
  if (!settings.allowMultipleShifts && records.some((r) => r.date === date)) {
    return { action: 'ignore', reason: 'Attendance for today is already complete' };
  }
  return { action: 'check_in', date };
}

/** The hours a person is expected to work each weekday: their own schedule, or the salon's when they have none. */
export function weekPlan(staff: Pick<Staff, 'schedule'>, settings: Settings): StaffDay[] {
  if (staff.schedule) return [...staff.schedule].sort((a, b) => a.day - b.day);
  return settings.workingDays.map((day) => ({ day, start: settings.workStart, end: settings.workEnd }));
}

/** The shift a person is expected to work on a salon-local date, or null on their day off. */
export function shiftFor(staff: Pick<Staff, 'schedule'>, date: string, settings: Settings) {
  const plan = weekPlan(staff, settings).find((d) => d.day === weekday(date));
  if (!plan) return null;
  const startAt = localToUtc(date, plan.start, settings.timezone);
  const endAt = localToUtc(plan.end <= plan.start ? addDays(date, 1) : date, plan.end, settings.timezone);
  return { start: plan.start, end: plan.end, startAt, endAt, minutes: (endAt.getTime() - startAt.getTime()) / 60_000 };
}

export type DaySummary = {
  staffId: string; staffName: string; date: string; firstIn: string; lastOut: string | null;
  minutes: number; lateMinutes: number; earlyMinutes: number; overtimeMinutes: number;
  missingCheckout: boolean; sources: string[];
  /** False when the person came in on one of their days off. */
  scheduled: boolean;
};

export function summarizeDays(
  records: AttendanceRecord[], staff: Staff[], settings: Settings, now = new Date(),
): DaySummary[] {
  const groups = new Map<string, AttendanceRecord[]>();
  records.forEach((r) => {
    const key = `${r.date}|${r.staffId}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  });
  return [...groups.values()].map((list) => {
    list.sort((a, b) => a.checkIn.localeCompare(b.checkIn));
    const { staffId, staffName, date } = list[0];
    const person = staff.find((s) => s.id === staffId) ?? { schedule: null };
    const shift = shiftFor(person, date, settings);
    const minutes = list.reduce(
      (sum, r) => sum + (r.checkOut ? Math.round((Date.parse(r.checkOut) - Date.parse(r.checkIn)) / 60_000) : 0), 0);
    const last = list[list.length - 1];
    const stillOpen = !last.checkOut && now.getTime() - Date.parse(last.checkIn) <= settings.maxShiftHours * 3_600_000;
    const late = shift ? Math.round((Date.parse(list[0].checkIn) - shift.startAt.getTime()) / 60_000) : 0;
    const early = shift && last.checkOut ? Math.round((shift.endAt.getTime() - Date.parse(last.checkOut)) / 60_000) : 0;
    return {
      staffId, staffName, date, firstIn: list[0].checkIn, lastOut: last.checkOut, minutes,
      lateMinutes: late > settings.graceMinutes ? late : 0,
      earlyMinutes: early > settings.earlyGraceMinutes ? early : 0,
      // Every minute worked on a day off is overtime.
      overtimeMinutes: Math.max(0, minutes - (shift?.minutes ?? 0)),
      scheduled: !!shift,
      missingCheckout: list.some((r) => !r.checkOut) && !stillOpen,
      sources: [...new Set(list.flatMap((r) => [r.source, r.outSource ?? r.source]))],
    };
  }).sort((a, b) => b.date.localeCompare(a.date) || a.staffName.localeCompare(b.staffName));
}

export function summarizeStaff(
  records: AttendanceRecord[], staff: Staff[], settings: Settings, from: string, to: string, now = new Date(),
) {
  const days = summarizeDays(records.filter((r) => r.date >= from && r.date <= to), staff, settings, now);
  const today = dayKey(now, settings.timezone);
  return staff
    .filter((s) => s.status === 'active' || days.some((d) => d.staffId === s.id))
    .map((s) => {
      const mine = days.filter((d) => d.staffId === s.id);
      const start = s.joiningDate > from ? s.joiningDate : from;
      const workdays = new Set(weekPlan(s, settings).map((d) => d.day));
      const expected = datesBetween(start, to < today ? to : today).filter((d) => workdays.has(weekday(d))).length;
      const attendedWorking = mine.filter((d) => d.scheduled).length;
      const sum = (pick: (d: DaySummary) => number) => mine.reduce((a, d) => a + pick(d), 0);
      return {
        staffId: s.id, staffName: s.name, expectedDays: expected, presentDays: mine.length,
        attendancePct: expected ? Math.min(100, Math.round((attendedWorking / expected) * 100)) : 0,
        minutes: sum((d) => d.minutes), overtimeMinutes: sum((d) => d.overtimeMinutes),
        lateDays: sum((d) => (d.lateMinutes ? 1 : 0)), earlyDays: sum((d) => (d.earlyMinutes ? 1 : 0)),
        missingCheckouts: sum((d) => (d.missingCheckout ? 1 : 0)),
      };
    });
}
