import { COMPANIES } from '../config/companies.ts';
import type { Company, CompanySeries, DateRangeKey } from '../types/market.ts';
import { calculateHistoricalPerformance, getValidPrices } from './transforms.ts';

/** Date ranges supported by the single-company chart. */
export type CompanyChartRange = Extract<DateRangeKey, 'last-7-days' | 'last-quarter'>;

export interface CompanyChartRangeOption {
  key: CompanyChartRange;
  /** Label for the range toggle and chart title, e.g. "Last 7 Days". */
  label: string;
  /** Prefix for the summary card's change line, e.g. "7-day" or "Quarterly". */
  periodLabel: string;
}

export const COMPANY_CHART_RANGES: readonly CompanyChartRangeOption[] = [
  { key: 'last-7-days', label: 'Last 7 Days', periodLabel: '7-day' },
  { key: 'last-quarter', label: 'Last Quarter', periodLabel: 'Quarterly' },
];

/** Company selected before the user chooses one: the benchmark (IBM). */
export const DEFAULT_COMPANY: Company = COMPANIES.find((c) => c.isBenchmark) ?? COMPANIES[0]!;

/** One plotted point: a date and the closing price in the quote currency. */
export interface CompanyChartPoint {
  date: string;
  close: number;
}

/**
 * Resolves a selected symbol against the `COMPANIES` allowlist.
 * Anything that is not an exact supported symbol (wrong type, unknown, empty) returns `fallback`.
 */
export function resolveCompany(symbol: unknown, fallback: Company = DEFAULT_COMPANY): Company {
  if (typeof symbol !== 'string') return fallback;
  return COMPANIES.find((company) => company.symbol === symbol) ?? fallback;
}

/** Finds the successfully loaded series for `symbol`; `undefined` when missing or failed. */
export function findCompanySeries(
  seriesList: readonly CompanySeries[],
  symbol: string,
): CompanySeries | undefined {
  return seriesList.find((s) => s.symbol === symbol && s.status === 'ok');
}

/** Chart points (actual closing prices) for a series; points without a valid close are dropped. */
export function buildCompanyChartData(series: CompanySeries | undefined): CompanyChartPoint[] {
  return series === undefined ? [] : getValidPrices(series.prices);
}

/** Percentage change from the first to the last valid close; `null` if not computable. */
export function getCompanyPerformancePercent(series: CompanySeries | undefined): number | null {
  return series === undefined
    ? null
    : (calculateHistoricalPerformance(series.prices)?.percentChange ?? null);
}
