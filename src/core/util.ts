/** Normalise a phone number to +<country><number>, so one person cannot be registered twice. */
export function normalizePhone(input: string, countryCode = '965'): string | null {
  const latin = (input || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const trimmed = latin.trim();
  let digits = trimmed.replace(/\D/g, '');
  const international = trimmed.startsWith('+') || digits.startsWith('00');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!international) {
    if (countryCode === '965') {
      if (digits.length === 8) digits = countryCode + digits;
      else if (!(digits.length === 11 && digits.startsWith(countryCode))) return null;
    } else {
      digits = digits.replace(/^0+/, '');
      if (!digits.startsWith(countryCode)) digits = countryCode + digits;
    }
  }
  if (digits.startsWith('965') && digits.length !== 11) return null;
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

/** Format a Pakistani CNIC as 12345-1234567-1. Accepts it with or without dashes; null if it is not 13 digits. */
export function normalizeCnic(input: string): string | null {
  const digits = (input || '').replace(/[\s-]/g, '');
  if (!/^\d{13}$/.test(digits)) return null;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function passwordProblem(password: string): string | null {
  if (password.length < 10) return 'Use at least 10 characters.';
  if (password.length > 128) return 'Use at most 128 characters.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    return 'Include an upper-case letter, a lower-case letter and a number.';
  }
  return null;
}

// ---- Time, always in the salon's timezone ----

const formatters = new Map<string, Intl.DateTimeFormat>();

export function zonedParts(date: Date | string, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(new Date(date));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
    seconds: get('second'),
  };
}

export const dayKey = (date: Date | string, timeZone: string) => zonedParts(date, timeZone).date;

/** Convert a salon-local date and time ("2026-01-31", "09:00") to a UTC instant. */
export function localToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm, ss = 0] = time.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm, ss);
  const offsetAt = (instant: number) => {
    const p = zonedParts(new Date(instant), timeZone);
    const [py, pm, pd] = p.date.split('-').map(Number);
    const [ph, pmin] = p.time.split(':').map(Number);
    return Date.UTC(py, pm - 1, pd, ph, pmin, Number(p.seconds)) - instant;
  };
  const guess = wall - offsetAt(wall);
  return new Date(wall - offsetAt(guess));
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 3700; d = addDays(d, 1)) out.push(d);
  return out;
}

export type RangePreset =
  | 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_year';

/** Weeks start on Sunday, as is usual in Kuwait. */
export function presetRange(preset: RangePreset, today: string): { from: string; to: string } {
  const startOfWeek = addDays(today, -weekday(today));
  const startOfMonth = today.slice(0, 8) + '01';
  switch (preset) {
    case 'today': return { from: today, to: today };
    case 'yesterday': return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'this_week': return { from: startOfWeek, to: today };
    case 'last_week': return { from: addDays(startOfWeek, -7), to: addDays(startOfWeek, -1) };
    case 'this_month': return { from: startOfMonth, to: today };
    case 'last_month': {
      const end = addDays(startOfMonth, -1);
      return { from: end.slice(0, 8) + '01', to: end };
    }
    case 'this_year': return { from: today.slice(0, 4) + '-01-01', to: today };
  }
}
