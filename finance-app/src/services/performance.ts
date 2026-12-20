import type { Company, CompanySeries, StockQuote } from '../types/market.ts';
import { NORMALIZED_BASE, normalizePrices } from './transforms.ts';

export interface PerformancePoint {
  symbol: string;
  name: string;
  isBenchmark: boolean;
  percent: number;
}

/** Builds chart data in company order; companies without a valid percentage are omitted. */
export function buildPerformanceData(
  companies: readonly Company[],
  quotes: readonly StockQuote[],
): PerformancePoint[] {
  const points: PerformancePoint[] = [];
  for (const company of companies) {
    const percent = quotes.find((q) => q.symbol === company.symbol)?.changePercent;
    if (typeof percent === 'number' && Number.isFinite(percent)) {
      points.push({
        symbol: company.symbol,
        name: company.name,
        isBenchmark: company.isBenchmark,
        percent,
      });
    }
  }
  return points;
}

/** A point for multi-line comparison charts: a date and each company's normalized value. */
export interface MultiLineChartPoint {
  date: string;
  [symbol: string]: string | number | null;
}

/** Formats a date string (YYYY-MM-DD or ISO) into a short display format (e.g. "Mar 25"). */
export function formatChartDate(dateStr: string): string {
  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00.000Z`);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  } catch {
    return dateStr;
  }
}

/**
 * Builds normalized multi-line chart data for all companies from series data.
 * Collects all unique dates in chronological order and merges each company's normalized price (base 100).
 */
export function buildNormalizedChartData(
  seriesList: readonly CompanySeries[],
  base: number = NORMALIZED_BASE,
): MultiLineChartPoint[] {
  // Map normalized points per symbol
  const normalizedMap = new Map<string, Map<string, number | null>>();
  const dateSet = new Set<string>();

  for (const s of seriesList) {
    if (s.status !== 'ok') continue;
    const normalized = normalizePrices(s.prices, base);
    const symbolMap = new Map<string, number | null>();
    for (const point of normalized) {
      symbolMap.set(point.date, point.value);
      dateSet.add(point.date);
    }
    normalizedMap.set(s.symbol, symbolMap);
  }

  const sortedDates = Array.from(dateSet).sort();

  return sortedDates.map((date) => {
    const point: MultiLineChartPoint = { date };
    for (const [symbol, symbolMap] of normalizedMap.entries()) {
      const val = symbolMap.get(date);
      point[symbol] = val !== undefined && val !== null ? Math.round(val * 100) / 100 : null;
    }
    return point;
  });
}
