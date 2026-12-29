import type { AttendanceRecord, Settings, Staff } from './types';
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

export function shiftFor(staff: Pick<Staff, 'shiftStart' | 'shiftEnd'>, date: string, settings: Settings) {
  const start = staff.shiftStart || settings.workStart;
  const end = staff.shiftEnd || settings.workEnd;
  const startAt = localToUtc(date, start, settings.timezone);
  const endAt = localToUtc(end <= start ? addDays(date, 1) : date, end, settings.timezone);
  return { startAt, endAt, minutes: (endAt.getTime() - startAt.getTime()) / 60_000 };
}

export type DaySummary = {
  staffId: string; staffName: string; date: string; firstIn: string; lastOut: string | null;
  minutes: number; lateMinutes: number; earlyMinutes: number; overtimeMinutes: number;
  missingCheckout: boolean; sources: string[];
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
    const person = staff.find((s) => s.id === staffId) ?? { shiftStart: null, shiftEnd: null };
    const shift = shiftFor(person, date, settings);
    const minutes = list.reduce(
      (sum, r) => sum + (r.checkOut ? Math.round((Date.parse(r.checkOut) - Date.parse(r.checkIn)) / 60_000) : 0), 0);
    const last = list[list.length - 1];
    const stillOpen = !last.checkOut && now.getTime() - Date.parse(last.checkIn) <= settings.maxShiftHours * 3_600_000;
    const working = settings.workingDays.includes(weekday(date));
    const late = Math.round((Date.parse(list[0].checkIn) - shift.startAt.getTime()) / 60_000);
    const early = last.checkOut ? Math.round((shift.endAt.getTime() - Date.parse(last.checkOut)) / 60_000) : 0;
    return {
      staffId, staffName, date, firstIn: list[0].checkIn, lastOut: last.checkOut, minutes,
      lateMinutes: working && late > settings.graceMinutes ? late : 0,
      earlyMinutes: working && early > settings.earlyGraceMinutes ? early : 0,
      overtimeMinutes: Math.max(0, minutes - (working ? shift.minutes : 0)),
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
      const expected = datesBetween(start, to < today ? to : today)
        .filter((d) => settings.workingDays.includes(weekday(d))).length;
      const attendedWorking = mine.filter((d) => settings.workingDays.includes(weekday(d.date))).length;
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
