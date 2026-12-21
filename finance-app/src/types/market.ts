/**
 * Shared market-data types used by both the React app and the Node proxy.
 * Normalized shapes only: nothing here depends on Yahoo Finance response formats.
 */

/** Identifier for a supported dashboard time window. */
export type DateRangeKey = 'current-day' | 'last-7-days' | 'last-quarter';

/** Identifier for a top-level dashboard view: a date-range dashboard or the single-company chart. */
export type DashboardViewKey = DateRangeKey | 'company-chart';

/** A supported dashboard time window. */
export interface DateRange {
  key: DateRangeKey;
  /** Display label, e.g. "Current Day". */
  label: string;
}

/** A company tracked by the dashboard. */
export interface Company {
  /** Ticker symbol, e.g. "IBM". */
  symbol: string;
  /** Display name, e.g. "IBM". */
  name: string;
  /** True for the company all others are compared against. */
  isBenchmark: boolean;
}

/**
 * Current-day quote for one company.
 * Fields Yahoo may omit are `null` so the UI can render a placeholder instead of guessing.
 */
export interface StockQuote {
  symbol: string;
  currency: string | null;
  price: number | null;
  previousClose: number | null;
  /** Absolute change versus previous close. */
  change: number | null;
  /** Percentage change versus previous close (e.g. 1.25 means +1.25%). */
  changePercent: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  /** ISO 8601 timestamp of the quote. */
  asOf: string | null;
}

/** One historical price observation. */
export interface HistoricalPrice {
  /** ISO 8601 timestamp (intraday) or date (daily). */
  date: string;
  /** Closing price; `null` when the source has no value for this point. */
  close: number | null;
}

/** Price history for one company over a date range. */
export interface CompanySeries {
  symbol: string;
  prices: HistoricalPrice[];
  /** Percentage change from first to last valid close in the range; `null` if not computable. */
  rangeChangePercent: number | null;
  /** Per-company outcome so one failing ticker does not fail the whole response. */
  status: 'ok' | 'error';
  /** Generic, user-safe message when `status` is "error". */
  errorMessage?: string;
}

/** Normalized response returned by the proxy for a date range. */
export interface MarketDataResponse {
  range: DateRangeKey;
  /** Where the data actually came from. Fixture prices are never labelled "yahoo". */
  source: 'yahoo' | 'fixture';
  /** ISO 8601 timestamp of when the response was produced. */
  generatedAt: string;
  /** Source the server was configured to use; differs from `source` when `fallback` is true. */
  requestedSource?: 'yahoo' | 'fixture';
  /** True when `requestedSource` was unavailable and fixture data was served instead. */
  fallback?: boolean;
  /** Timestamp of the newest market data in the response (ISO 8601), if known. */
  dataAsOf?: string | null;
  quotes: StockQuote[];
  series: CompanySeries[];
}
