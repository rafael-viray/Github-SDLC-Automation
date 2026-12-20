import type { DateRangeKey, MarketDataResponse, StockQuote } from '../src/types/market.ts';
import {
  FIXTURE_AS_OF,
  getFixtureMarketData,
  getFixtureQuote,
} from './providers/fixtureProvider.ts';
import { getYahooMarketData, getYahooQuotes } from './providers/yahooProvider.ts';
import type { YahooProviderOptions } from './providers/yahooProvider.ts';

/**
 * Chooses between the Yahoo Finance and fixture providers for the Express API.
 *
 * - `DATA_SOURCE=fixture` (default) serves deterministic synthetic data.
 * - `DATA_SOURCE=yahoo` serves live data and falls back to fixture data when Yahoo is unavailable.
 *
 * Every result carries `DataMeta` describing the source that ACTUALLY produced the data, so fixture
 * prices are never presented as live market data. A single response never mixes sources.
 */

export type DataSourceName = 'yahoo' | 'fixture';

export const DEFAULT_DATA_SOURCE: DataSourceName = 'fixture';

/** Describes where a response's data came from. */
export interface DataMeta {
  /** Source that actually produced the data. */
  source: DataSourceName;
  /** Source the server is configured to use. */
  requestedSource: DataSourceName;
  /** True when `requestedSource` was unavailable and fixture data was served instead. */
  fallback: boolean;
  /** Timestamp of the newest market data in the response, or `null` if unknown. */
  dataAsOf: string | null;
}

export interface QuotesResult {
  quotes: StockQuote[];
  meta: DataMeta;
}

/** A `MarketDataResponse` whose metadata fields are always present. */
export type MarketDataResult = MarketDataResponse & {
  requestedSource: DataSourceName;
  fallback: boolean;
  dataAsOf: string | null;
};

export interface MarketService {
  /** The configured (requested) data source. */
  readonly dataSource: DataSourceName;
  getQuotes(symbols: readonly string[]): Promise<QuotesResult>;
  getMarketData(range: DateRangeKey, symbols: readonly string[]): Promise<MarketDataResult>;
}

export interface MarketServiceOptions {
  dataSource?: DataSourceName;
  /** Overrides for the Yahoo provider (client, clock, timeouts). Used by tests. */
  yahooOptions?: YahooProviderOptions;
  /** Structured log sink for fallback events; defaults to `console.warn`. */
  warn?: (entry: Record<string, unknown>) => void;
}

/** Parses `DATA_SOURCE`. Anything other than "yahoo" (including unset) selects the safe fixture mode. */
export function resolveDataSource(value: string | undefined): DataSourceName {
  return value?.trim().toLowerCase() === 'yahoo' ? 'yahoo' : DEFAULT_DATA_SOURCE;
}

/** True when `value` is unset/blank or a recognised data source name. */
export function isRecognizedDataSource(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase() ?? '';
  return normalized === '' || normalized === 'yahoo' || normalized === 'fixture';
}

function latestTimestamp(values: ReadonlyArray<string | null | undefined>): string | null {
  let best: { time: number; value: string } | null = null;
  for (const value of values) {
    if (typeof value !== 'string') {
      continue;
    }
    const time = new Date(value).getTime();
    if (!Number.isNaN(time) && (best === null || time > best.time)) {
      best = { time, value };
    }
  }
  return best?.value ?? null;
}

/** Newest quote time, or failing that the newest price point in the series. */
function getDataAsOf(data: Pick<MarketDataResponse, 'quotes' | 'series'>): string | null {
  const fromQuotes = latestTimestamp(data.quotes.map((quote) => quote.asOf));
  if (fromQuotes !== null) {
    return fromQuotes;
  }
  return latestTimestamp(
    data.series.map((series) => {
      for (let index = series.prices.length - 1; index >= 0; index -= 1) {
        const point = series.prices[index];
        if (point !== undefined && point.close !== null) {
          return point.date;
        }
      }
      return null;
    }),
  );
}

export function createMarketService(options: MarketServiceOptions = {}): MarketService {
  const dataSource = options.dataSource ?? DEFAULT_DATA_SOURCE;
  const warn =
    options.warn ?? ((entry: Record<string, unknown>) => console.warn(JSON.stringify(entry)));
  const yahooOptions = options.yahooOptions ?? {};

  function warnFallback(endpoint: 'quotes' | 'history', range?: DateRangeKey): void {
    warn({
      level: 'warn',
      msg: 'yahoo unavailable, serving fixture fallback',
      endpoint,
      ...(range === undefined ? {} : { range }),
    });
  }

  function fixtureMeta(fallback: boolean): DataMeta {
    return { source: 'fixture', requestedSource: dataSource, fallback, dataAsOf: FIXTURE_AS_OF };
  }

  function fixtureQuotes(symbols: readonly string[], fallback: boolean): QuotesResult {
    return {
      quotes: symbols.map((symbol) => getFixtureQuote(symbol)),
      meta: fixtureMeta(fallback),
    };
  }

  function fixtureMarketData(
    range: DateRangeKey,
    symbols: readonly string[],
    fallback: boolean,
  ): MarketDataResult {
    return {
      ...getFixtureMarketData(range, symbols),
      requestedSource: dataSource,
      fallback,
      dataAsOf: FIXTURE_AS_OF,
    };
  }

  return {
    dataSource,

    async getQuotes(symbols) {
      if (dataSource === 'fixture') {
        return fixtureQuotes(symbols, false);
      }
      try {
        const quotes = await getYahooQuotes(symbols, yahooOptions);
        // Yahoo is "available" when at least one requested quote has a usable price.
        if (quotes.some((quote) => quote.price !== null)) {
          return {
            quotes,
            meta: {
              source: 'yahoo',
              requestedSource: dataSource,
              fallback: false,
              dataAsOf: latestTimestamp(quotes.map((quote) => quote.asOf)),
            },
          };
        }
      } catch {
        // Fall through to the labelled fixture fallback.
      }
      warnFallback('quotes');
      return fixtureQuotes(symbols, true);
    },

    async getMarketData(range, symbols) {
      if (dataSource === 'fixture') {
        return fixtureMarketData(range, symbols, false);
      }
      try {
        const data = await getYahooMarketData(range, symbols, yahooOptions);
        // Yahoo is "available" when at least one company has a usable price history.
        if (data.series.some((series) => series.status === 'ok')) {
          return {
            ...data,
            requestedSource: dataSource,
            fallback: false,
            dataAsOf: getDataAsOf(data),
          };
        }
      } catch {
        // Fall through to the labelled fixture fallback.
      }
      warnFallback('history', range);
      return fixtureMarketData(range, symbols, true);
    },
  };
}

/** Response headers describing the data source; usable for endpoints with fixed body shapes. */
export function toMetaHeaders(meta: DataMeta): Record<string, string> {
  return {
    'X-Data-Source': meta.source,
    'X-Data-Requested-Source': meta.requestedSource,
    'X-Data-Fallback': String(meta.fallback),
    'X-Data-As-Of': meta.dataAsOf ?? 'unknown',
  };
}
