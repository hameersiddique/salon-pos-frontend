// All money is held as integer "millis" (1/1000 of the currency unit; 1 fils for KWD).
// No floating point value is ever stored or summed.

export const SCALE = 1000;

/** Parse user input such as "2.5" into millis without floating point rounding. */
export function toMillis(input: string | number): number {
  const text = String(input).trim();
  const match = /^(-)?(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (!match[2] && !match[3])) return NaN;
  const [, sign, whole, fraction = ''] = match;
  const padded = (fraction + '0000').slice(0, 4);
  const value = Number(whole || '0') * SCALE + Math.floor((Number(padded) + 5) / 10);
  return sign ? -value : value;
}

export function fromMillis(millis: number, precision = 3): string {
  const sign = millis < 0 ? '-' : '';
  const abs = Math.abs(Math.round(millis));
  const whole = Math.floor(abs / SCALE);
  const fraction = String(abs % SCALE).padStart(3, '0').slice(0, precision);
  return precision > 0 ? `${sign}${whole}.${fraction}` : `${sign}${whole}`;
}

export function formatMoney(millis: number, currency = 'KWD', precision = 3): string {
  const [whole, fraction] = fromMillis(millis, precision).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${grouped}${fraction !== undefined ? '.' + fraction : ''} ${currency}`;
}

/** Round half up to the currency's smallest unit (precision 2 → steps of 10 millis). */
export function roundMoney(millis: number, precision = 3): number {
  const step = 10 ** Math.max(0, 3 - precision);
  return Math.round(millis / step) * step;
}

/** Percentages are held as basis points: 1000 = 10%. */
export function percentOf(millis: number, basisPoints: number, precision = 3): number {
  return roundMoney((millis * basisPoints) / 10000, precision);
}

/** Split `total` across `weights` so the parts always add back up to `total`. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0) return [];
  let used = 0;
  let cumulative = 0;
  return weights.map((w, i) => {
    cumulative += sum === 0 ? 1 : w;
    const upTo = i === weights.length - 1 ? total : Math.round((total * cumulative) / (sum || weights.length));
    const part = upTo - used;
    used = upTo;
    return part;
  });
}
