import YahooFinance from 'yahoo-finance2';
import { COMPANIES } from '../../src/config/companies.ts';
import {
  calculateAbsoluteChange,
  calculateHistoricalPerformance,
  calculatePercentChange,
  isValidNumber,
} from '../../src/services/transforms.ts';
import type {
  CompanySeries,
  DateRangeKey,
  HistoricalPrice,
  MarketDataResponse,
  StockQuote,
} from '../../src/types/market.ts';
import { isSupportedRange } from './fixtureProvider.ts';

/**
 * Yahoo Finance data provider.
 *
 * Normalizes `yahoo-finance2` responses into the shared `StockQuote` / `CompanySeries` types.
 * It needs no credentials. It is not wired into the Express app yet. All Yahoo access goes through
 * the small injectable `YahooClient` interface, so tests never touch the network.
 *
 * Failures never leak upstream messages: callers only receive the generic messages below.
 */

/** Per-request timeout. */
export const DEFAULT_TIMEOUT_MS = 10_000;
/** Retries after the first attempt, for rate limiting and transient failures only. */
export const DEFAULT_MAX_RETRIES = 2;
/** First retry delay; doubled on each further retry. */
export const DEFAULT_RETRY_BASE_DELAY_MS = 500;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Look-back wide enough to cover weekends and market holidays when finding the last session. */
const CURRENT_DAY_LOOKBACK_DAYS = 5;
const SEVEN_DAYS = 7;
const QUARTER_MONTHS = 3;

const MESSAGE_UNSUPPORTED_SYMBOL = 'No market data is available for this symbol.';
const MESSAGE_NO_DATA = 'Price data is currently unavailable for this symbol.';
const MESSAGE_RATE_LIMITED = 'Market data provider rate limit reached. Please try again later.';
const MESSAGE_TIMEOUT = 'Market data provider request timed out. Please try again later.';
const MESSAGE_UNAVAILABLE = 'Market data is temporarily unavailable. Please try again later.';

/** Loose view of a Yahoo quote: only the fields this provider reads, all possibly absent. */
export interface YahooQuoteLike {
  [key: string]: unknown;
  symbol?: string | null;
  currency?: string | null;
  regularMarketPrice?: number | null;
  regularMarketPreviousClose?: number | null;
  regularMarketChange?: number | null;
  regularMarketChangePercent?: number | null;
  regularMarketDayHigh?: number | null;
  regularMarketDayLow?: number | null;
  regularMarketVolume?: number | null;
  regularMarketTime?: Date | string | number | null;
}

/** Loose view of a Yahoo chart result (array form). */
export interface YahooChartLike {
  meta?: { currency?: string | null; exchangeTimezoneName?: string | null } | null;
  quotes?: ReadonlyArray<{ date?: Date | null; close?: number | null } | null> | null;
}

export interface YahooRequestOptions {
  /** Aborts the request when it elapses. */
  timeoutMs: number;
}

export interface YahooChartRequest extends YahooRequestOptions {
  period1: Date;
  period2: Date;
  interval: '15m' | '1d';
  includePrePost: boolean;
}

/** The subset of Yahoo Finance this provider uses. Tests provide a mocked implementation. */
export interface YahooClient {
  quote(symbols: string[], request: YahooRequestOptions): Promise<readonly YahooQuoteLike[]>;
  chart(symbol: string, request: YahooChartRequest): Promise<YahooChartLike>;
}

export interface YahooProviderOptions {
  client?: YahooClient;
  /** Clock; defaults to the system time. */
  now?: () => Date;
  /** Delay between retries; defaults to a real timer. */
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
}

/** Creates a client backed by the installed `yahoo-finance2` package. */
export function createYahooFinanceClient(): YahooClient {
  const yahooFinance = new YahooFinance({
    suppressNotices: ['yahooSurvey'],
    queue: { concurrency: 2 },
  });
  return {
    async quote(symbols, { timeoutMs }) {
      return yahooFinance.quote(
        symbols,
        { return: 'array' },
        { fetchOptions: { signal: AbortSignal.timeout(timeoutMs) } },
      );
    },
    async chart(symbol, { timeoutMs, period1, period2, interval, includePrePost }) {
      return yahooFinance.chart(
        symbol,
        { period1, period2, interval, includePrePost, return: 'array' },
        { fetchOptions: { signal: AbortSignal.timeout(timeoutMs) } },
      );
    },
  };
}

let defaultClient: YahooClient | undefined;

function getDefaultClient(): YahooClient {
  defaultClient ??= createYahooFinanceClient();
  return defaultClient;
}

type FailureKind = 'rate-limited' | 'timeout' | 'unavailable';

interface Failure {
  kind: FailureKind;
  message: string;
}

const FAILURE_MESSAGES: Record<FailureKind, string> = {
  'rate-limited': MESSAGE_RATE_LIMITED,
  timeout: MESSAGE_TIMEOUT,
  unavailable: MESSAGE_UNAVAILABLE,
};

function readProperty(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/** Maps any thrown value to a generic, user-safe failure category. */
function classifyError(error: unknown): Failure {
  const name = readProperty(error, 'name');
  const code = readProperty(error, 'code');
  const message = readProperty(error, 'message');
  let kind: FailureKind = 'unavailable';

  if (name === 'TimeoutError' || name === 'AbortError') {
    kind = 'timeout';
  } else if (
    code === 429 ||
    (typeof message === 'string' && /too many requests|rate limit/i.test(message))
  ) {
    kind = 'rate-limited';
  }
  return { kind, message: FAILURE_MESSAGES[kind] };
}

/** Timeouts are not retried (the caller already waited); validation-type errors cannot improve. */
function isRetryable(error: unknown): boolean {
  const { kind } = classifyError(error);
  if (kind === 'rate-limited') {
    return true;
  }
  if (kind === 'timeout') {
    return false;
  }
  const code = readProperty(error, 'code');
  if (typeof code === 'number') {
    return code >= 500;
  }
  // `fetch` network failures surface as a TypeError.
  return error instanceof TypeError;
}

interface ResolvedOptions {
  client: YahooClient;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  timeoutMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
}

function resolveOptions(options: YahooProviderOptions): ResolvedOptions {
  return {
    client: options.client ?? getDefaultClient(),
    now: options.now ?? (() => new Date()),
    sleep: options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxRetries: options.maxRetries ?? DEFAULT_MAX_RETRIES,
    retryBaseDelayMs: options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
  };
}

async function withRetry<T>(options: ResolvedOptions, operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= options.maxRetries || !isRetryable(error)) {
        throw error;
      }
      await options.sleep(options.retryBaseDelayMs * 2 ** attempt);
    }
  }
}

function roundTo(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function roundOrNull(value: number | null): number | null {
  return value === null ? null : roundTo(value);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && isValidNumber(value) ? value : null;
}

function toIsoOrNull(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Uppercases and trims a symbol; returns the symbol only when it is a configured company. */
function normalizeSymbol(symbol: string): string | null {
  const normalized = symbol.trim().toUpperCase();
  return COMPANIES.some((company) => company.symbol === normalized) ? normalized : null;
}

function displaySymbol(symbol: string): string {
  const normalized = symbol.trim().toUpperCase();
  return /^[A-Z0-9.-]{1,10}$/.test(normalized) ? normalized : 'INVALID';
}

/** Symbols this provider serves, in dashboard display order. */
export function getYahooSupportedSymbols(): string[] {
  return COMPANIES.map((company) => company.symbol);
}

function emptyQuote(symbol: string): StockQuote {
  return {
    symbol,
    currency: null,
    price: null,
    previousClose: null,
    change: null,
    changePercent: null,
    dayHigh: null,
    dayLow: null,
    volume: null,
    asOf: null,
  };
}

/** Normalizes one Yahoo quote. Missing or non-finite fields become `null`. */
export function normalizeYahooQuote(
  symbol: string,
  raw: YahooQuoteLike | null | undefined,
): StockQuote {
  if (raw === null || raw === undefined) {
    return emptyQuote(symbol);
  }
  const price = numberOrNull(raw.regularMarketPrice);
  const previousClose = numberOrNull(raw.regularMarketPreviousClose);
  const change =
    numberOrNull(raw.regularMarketChange) ?? calculateAbsoluteChange(price, previousClose);
  const changePercent =
    numberOrNull(raw.regularMarketChangePercent) ?? calculatePercentChange(price, previousClose);

  return {
    symbol,
    currency: typeof raw.currency === 'string' && raw.currency !== '' ? raw.currency : null,
    price,
    previousClose,
    change: roundOrNull(change),
    changePercent: roundOrNull(changePercent),
    dayHigh: numberOrNull(raw.regularMarketDayHigh),
    dayLow: numberOrNull(raw.regularMarketDayLow),
    volume: numberOrNull(raw.regularMarketVolume),
    asOf: price === null ? null : toIsoOrNull(raw.regularMarketTime),
  };
}

/**
 * Current quotes for several symbols in one Yahoo request.
 * Never throws: unsupported symbols, missing quotes and upstream failures yield quotes with every
 * value `null`. Results keep the order of `symbols`.
 */
export async function getYahooQuotes(
  symbols: readonly string[] = getYahooSupportedSymbols(),
  providerOptions: YahooProviderOptions = {},
): Promise<StockQuote[]> {
  const resolved = symbols.map((symbol) => ({
    requested: symbol,
    normalized: normalizeSymbol(symbol),
  }));
  const toFetch = [
    ...new Set(resolved.flatMap((item) => (item.normalized === null ? [] : [item.normalized]))),
  ];

  const bySymbol = new Map<string, YahooQuoteLike>();
  if (toFetch.length > 0) {
    const options = resolveOptions(providerOptions);
    try {
      const response = await withRetry(options, () =>
        options.client.quote(toFetch, { timeoutMs: options.timeoutMs }),
      );
      for (const item of Array.isArray(response) ? response : []) {
        const key = typeof item?.symbol === 'string' ? item.symbol.trim().toUpperCase() : null;
        if (key !== null) {
          bySymbol.set(key, item);
        }
      }
    } catch {
      // Intentionally swallowed: callers get empty quotes, never upstream error details.
    }
  }

  return resolved.map(({ requested, normalized }) =>
    normalized === null
      ? emptyQuote(displaySymbol(requested))
      : normalizeYahooQuote(normalized, bySymbol.get(normalized)),
  );
}

/** Current quote for one symbol; see `getYahooQuotes`. */
export async function getYahooQuote(
  symbol: string,
  providerOptions: YahooProviderOptions = {},
): Promise<StockQuote> {
  const [quote] = await getYahooQuotes([symbol], providerOptions);
  return quote ?? emptyQuote(displaySymbol(symbol));
}

/** `YYYY-MM-DD` for `date` in the exchange time zone, falling back to UTC. */
function toExchangeDate(date: Date, timeZone: string | null | undefined): string {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date);
    } catch {
      // Unknown time zone: fall through to UTC.
    }
  }
  return date.toISOString().slice(0, 10);
}

interface ChartRequestPlan {
  period1: Date;
  period2: Date;
  interval: '15m' | '1d';
  includePrePost: boolean;
}

function planChartRequest(range: DateRangeKey, now: Date): ChartRequestPlan {
  if (range === 'current-day') {
    return {
      period1: new Date(now.getTime() - CURRENT_DAY_LOOKBACK_DAYS * MS_PER_DAY),
      period2: now,
      interval: '15m',
      includePrePost: false,
    };
  }
  if (range === 'last-7-days') {
    return {
      period1: new Date(now.getTime() - SEVEN_DAYS * MS_PER_DAY),
      period2: now,
      interval: '1d',
      includePrePost: false,
    };
  }
  const quarterStart = new Date(now.getTime());
  quarterStart.setUTCMonth(quarterStart.getUTCMonth() - QUARTER_MONTHS);
  return { period1: quarterStart, period2: now, interval: '1d', includePrePost: false };
}

/**
 * Normalizes a Yahoo chart result into price points, oldest first.
 * Points without a valid timestamp are dropped; points with a missing close keep `close: null`.
 * Intraday points are ISO timestamps; daily points are exchange-local `YYYY-MM-DD` dates.
 * For `current-day`, only the most recent trading session is kept.
 */
export function normalizeYahooChart(range: DateRangeKey, raw: YahooChartLike): HistoricalPrice[] {
  const timeZone = raw.meta?.exchangeTimezoneName;
  const points: Array<{ time: Date; close: number | null }> = [];
  for (const item of Array.isArray(raw.quotes) ? raw.quotes : []) {
    const time = item?.date;
    if (time instanceof Date && !Number.isNaN(time.getTime())) {
      points.push({ time, close: numberOrNull(item?.close) });
    }
  }
  points.sort((a, b) => a.time.getTime() - b.time.getTime());

  let selected = points;
  if (range === 'current-day') {
    const lastValid = [...points].reverse().find((point) => point.close !== null);
    if (lastValid === undefined) {
      return [];
    }
    const sessionDate = toExchangeDate(lastValid.time, timeZone);
    selected = points.filter((point) => toExchangeDate(point.time, timeZone) === sessionDate);
  }

  return selected.map((point) => ({
    date: range === 'current-day' ? point.time.toISOString() : toExchangeDate(point.time, timeZone),
    close: point.close,
  }));
}

function errorSeries(symbol: string, message: string): CompanySeries {
  return { symbol, prices: [], rangeChangePercent: null, status: 'error', errorMessage: message };
}

/**
 * Price history for one symbol and range.
 * Never throws for upstream problems: failures and empty data produce `status: 'error'` with a
 * generic message, so one failing ticker does not fail a whole response.
 */
export async function getYahooSeries(
  symbol: string,
  range: DateRangeKey,
  providerOptions: YahooProviderOptions = {},
): Promise<CompanySeries> {
  if (!isSupportedRange(range)) {
    throw new RangeError('Unsupported date range.');
  }
  const normalized = normalizeSymbol(symbol);
  if (normalized === null) {
    return errorSeries(displaySymbol(symbol), MESSAGE_UNSUPPORTED_SYMBOL);
  }

  const options = resolveOptions(providerOptions);
  const plan = planChartRequest(range, options.now());
  let raw: YahooChartLike;
  try {
    raw = await withRetry(options, () =>
      options.client.chart(normalized, { ...plan, timeoutMs: options.timeoutMs }),
    );
  } catch (error) {
    return errorSeries(normalized, classifyError(error).message);
  }

  const prices = normalizeYahooChart(range, raw ?? {});
  const performance = calculateHistoricalPerformance(prices);
  if (performance === null) {
    return errorSeries(normalized, MESSAGE_NO_DATA);
  }
  return {
    symbol: normalized,
    prices,
    rangeChangePercent: roundOrNull(performance.percentChange),
    status: 'ok',
  };
}

/**
 * Full response for a date range, shaped like `MarketDataResponse` with `source: 'yahoo'`.
 * Defaults to all configured companies. Throws `RangeError` only for an unsupported range.
 */
export async function getYahooMarketData(
  range: DateRangeKey,
  symbols: readonly string[] = getYahooSupportedSymbols(),
  providerOptions: YahooProviderOptions = {},
): Promise<MarketDataResponse> {
  if (!isSupportedRange(range)) {
    throw new RangeError('Unsupported date range.');
  }
  const options = resolveOptions(providerOptions);
  const [quotes, series] = await Promise.all([
    getYahooQuotes(symbols, options),
    Promise.all(symbols.map((symbol) => getYahooSeries(symbol, range, options))),
  ]);
  return {
    range,
    source: 'yahoo',
    generatedAt: options.now().toISOString(),
    quotes,
    series,
  };
}
