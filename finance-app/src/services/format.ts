const PLACEHOLDER = '—';

function isNum(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Formats a price, e.g. "$245.10". Missing values render as an em dash. */
export function formatCurrency(value: number | null | undefined, currency = 'USD'): string {
  if (!isNum(value)) return PLACEHOLDER;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
}

/** Formats a signed dollar change, e.g. "+$1.25" or "-$0.40". */
export function formatSignedCurrency(value: number | null | undefined, currency = 'USD'): string {
  if (!isNum(value)) return PLACEHOLDER;
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${formatCurrency(Math.abs(value), currency)}`;
}

/** Formats a signed percentage, e.g. "+1.25%". */
export function formatSignedPercent(value: number | null | undefined): string {
  if (!isNum(value)) return PLACEHOLDER;
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

/** Formats a share volume, e.g. "4,512,300". */
export function formatVolume(value: number | null | undefined): string {
  if (!isNum(value)) return PLACEHOLDER;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

export type Trend = 'up' | 'down' | 'flat';

/** Direction of a change value; missing values are "flat". */
export function getTrend(value: number | null | undefined): Trend {
  if (!isNum(value) || value === 0) return 'flat';
  return value > 0 ? 'up' : 'down';
}
