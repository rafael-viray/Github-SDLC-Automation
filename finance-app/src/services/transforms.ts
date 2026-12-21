import type { CompanySeries, HistoricalPrice } from '../types/market.ts';

/**
 * Pure financial calculation utilities.
 * Missing values (`null`, `undefined`, `NaN`, `Infinity`) never throw: functions return `null`
 * when a result cannot be computed, so the UI can render a placeholder.
 * Percentages are expressed in percent units (1.25 means +1.25%).
 */

/** A historical price point whose `close` is known to be a finite number. */
export interface ValidPricePoint {
  date: string;
  close: number;
}

/** Performance of one price series from its first to its last valid close. */
export interface HistoricalPerformance {
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
  absoluteChange: number;
  percentChange: number | null;
}

/** One point of a series rebased to a common starting value. */
export interface NormalizedPrice {
  date: string;
  /** Rebased value; `null` when the source close is missing. */
  value: number | null;
}

/** A company's position in a performance ranking. */
export interface RankedCompany {
  symbol: string;
  percentChange: number | null;
  /** 1-based rank (ties share a rank); `null` when performance is not computable. */
  rank: number | null;
}

/** Common starting value used when normalizing series. */
export const NORMALIZED_BASE = 100;

/** Type guard: true only for finite numbers. */
export function isValidNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Returns `value` when it is a finite number, otherwise `fallback`. */
export function valueOrDefault<T>(value: number | null | undefined, fallback: T): number | T {
  return isValidNumber(value) ? value : fallback;
}

/** Absolute change `current - previous`; `null` if either input is missing. */
export function calculateAbsoluteChange(
  current: number | null | undefined,
  previous: number | null | undefined,
): number | null {
  if (!isValidNumber(current) || !isValidNumber(previous)) {
    return null;
  }
  return current - previous;
}

/**
 * Percentage change from `previous` to `current`; `null` if either input is missing
 * or `previous` is zero (division undefined).
 */
export function calculatePercentChange(
  current: number | null | undefined,
  previous: number | null | undefined,
): number | null {
  if (!isValidNumber(current) || !isValidNumber(previous) || previous === 0) {
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Drops points with a missing or non-finite close, preserving order. */
export function getValidPrices(prices: readonly HistoricalPrice[]): ValidPricePoint[] {
  const valid: ValidPricePoint[] = [];
  for (const point of prices) {
    if (isValidNumber(point.close)) {
      valid.push({ date: point.date, close: point.close });
    }
  }
  return valid;
}

/**
 * Performance from the first to the last valid close.
 * Returns `null` when fewer than one valid close exists.
 */
export function calculateHistoricalPerformance(
  prices: readonly HistoricalPrice[],
): HistoricalPerformance | null {
  const valid = getValidPrices(prices);
  const first = valid[0];
  const last = valid[valid.length - 1];
  if (first === undefined || last === undefined) {
    return null;
  }
  return {
    startDate: first.date,
    endDate: last.date,
    startPrice: first.close,
    endPrice: last.close,
    absoluteChange: last.close - first.close,
    percentChange: calculatePercentChange(last.close, first.close),
  };
}

/**
 * Rebases a series so its first valid close equals `base` (default 100).
 * Points with a missing close keep a `null` value. Returns all-`null` values
 * when the first valid close is zero, since rebasing is undefined.
 */
export function normalizePrices(
  prices: readonly HistoricalPrice[],
  base: number = NORMALIZED_BASE,
): NormalizedPrice[] {
  const firstValid = getValidPrices(prices)[0];
  const start = firstValid?.close;
  return prices.map((point) => ({
    date: point.date,
    value:
      isValidNumber(point.close) && isValidNumber(start) && start !== 0
        ? (point.close / start) * base
        : null,
  }));
}

/**
 * Ranks companies by percentage performance, best first (rank 1).
 * Companies with the same performance share a rank; companies whose performance
 * is not computable are listed last with `rank: null`.
 */
export function rankByPerformance(
  companies: readonly { symbol: string; percentChange: number | null | undefined }[],
): RankedCompany[] {
  const ranked: RankedCompany[] = [];
  const unranked: RankedCompany[] = [];

  for (const company of companies) {
    if (isValidNumber(company.percentChange)) {
      ranked.push({ symbol: company.symbol, percentChange: company.percentChange, rank: 0 });
    } else {
      unranked.push({ symbol: company.symbol, percentChange: null, rank: null });
    }
  }

  ranked.sort((a, b) => (b.percentChange ?? 0) - (a.percentChange ?? 0));

  let previous: RankedCompany | undefined;
  ranked.forEach((entry, index) => {
    entry.rank = previous?.percentChange === entry.percentChange ? previous.rank : index + 1;
    previous = entry;
  });

  return [...ranked, ...unranked];
}

/** Ranks company series by the percentage change computed from their historical prices. */
export function rankSeriesByPerformance(series: readonly CompanySeries[]): RankedCompany[] {
  return rankByPerformance(
    series.map((item) => ({
      symbol: item.symbol,
      percentChange:
        item.status === 'ok'
          ? (calculateHistoricalPerformance(item.prices)?.percentChange ?? null)
          : null,
    })),
  );
}
