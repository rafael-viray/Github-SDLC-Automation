import { describe, expect, it, vi } from 'vitest';
import type { DateRangeKey } from '../../src/types/market.ts';
import {
  DEFAULT_MAX_RETRIES,
  DEFAULT_TIMEOUT_MS,
  getYahooMarketData,
  getYahooQuote,
  getYahooQuotes,
  getYahooSeries,
  getYahooSupportedSymbols,
  normalizeYahooChart,
  normalizeYahooQuote,
} from './yahooProvider.ts';
import type {
  YahooChartLike,
  YahooChartRequest,
  YahooClient,
  YahooProviderOptions,
  YahooQuoteLike,
} from './yahooProvider.ts';

const NOW = new Date('2025-03-31T20:00:00.000Z');
const SYMBOLS = ['IBM', 'MSFT', 'ORCL', 'SAP', 'CRM'];

function rawQuote(symbol: string, overrides: Partial<YahooQuoteLike> = {}): YahooQuoteLike {
  return {
    symbol,
    currency: 'USD',
    regularMarketPrice: 110,
    regularMarketPreviousClose: 100,
    regularMarketChange: 10,
    regularMarketChangePercent: 10,
    regularMarketDayHigh: 111,
    regularMarketDayLow: 99,
    regularMarketVolume: 1_000_000,
    regularMarketTime: new Date('2025-03-31T19:59:59.000Z'),
    ...overrides,
  };
}

function dailyChart(closes: Array<number | null>): YahooChartLike {
  return {
    meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York' },
    quotes: closes.map((close, index) => ({
      date: new Date(Date.UTC(2025, 2, 24 + index, 13, 30)),
      close,
    })),
  };
}

interface MockClient extends YahooClient {
  quote: ReturnType<typeof vi.fn<YahooClient['quote']>>;
  chart: ReturnType<typeof vi.fn<YahooClient['chart']>>;
}

function createClient(): MockClient {
  return {
    quote: vi.fn<YahooClient['quote']>(async (symbols) => symbols.map((s) => rawQuote(s))),
    chart: vi.fn<YahooClient['chart']>(async () => dailyChart([100, 105, 110])),
  };
}

function createOptions(client: YahooClient, overrides: Omit<YahooProviderOptions, 'sleep'> = {}) {
  const sleep = vi.fn<(ms: number) => Promise<void>>(async () => undefined);
  return { client, now: () => NOW, ...overrides, sleep };
}

function httpError(code: number, message = 'upstream detail with secret-ish info'): Error {
  return Object.assign(new Error(message), { name: 'HTTPError', code });
}

describe('yahooProvider', () => {
  describe('supported symbols', () => {
    it('lists IBM, MSFT, ORCL, SAP and CRM in dashboard order', () => {
      expect(getYahooSupportedSymbols()).toEqual(SYMBOLS);
    });
  });

  describe('quote normalization', () => {
    it('maps a complete Yahoo quote to StockQuote', () => {
      expect(normalizeYahooQuote('IBM', rawQuote('IBM'))).toEqual({
        symbol: 'IBM',
        currency: 'USD',
        price: 110,
        previousClose: 100,
        change: 10,
        changePercent: 10,
        dayHigh: 111,
        dayLow: 99,
        volume: 1_000_000,
        asOf: '2025-03-31T19:59:59.000Z',
      });
    });

    it('derives change from price and previous close when Yahoo omits it', () => {
      const quote = normalizeYahooQuote(
        'IBM',
        rawQuote('IBM', { regularMarketChange: undefined, regularMarketChangePercent: undefined }),
      );
      expect(quote.change).toBe(10);
      expect(quote.changePercent).toBe(10);
    });

    it('returns null fields for missing, NaN and non-numeric values', () => {
      const quote = normalizeYahooQuote('IBM', {
        symbol: 'IBM',
        regularMarketPrice: Number.NaN,
        regularMarketPreviousClose: undefined,
        regularMarketDayHigh: 'oops' as unknown as number,
        regularMarketVolume: Number.POSITIVE_INFINITY,
      });
      expect(quote).toEqual({
        symbol: 'IBM',
        currency: null,
        price: null,
        previousClose: null,
        change: null,
        changePercent: null,
        dayHigh: null,
        dayLow: null,
        volume: null,
        asOf: null,
      });
    });

    it('returns an all-null quote when Yahoo returned nothing for the symbol', () => {
      expect(normalizeYahooQuote('IBM', undefined).price).toBeNull();
    });

    it('does not report a timestamp when the price is unavailable', () => {
      const quote = normalizeYahooQuote('IBM', rawQuote('IBM', { regularMarketPrice: undefined }));
      expect(quote.asOf).toBeNull();
    });

    it('ignores an invalid timestamp', () => {
      const quote = normalizeYahooQuote('IBM', rawQuote('IBM', { regularMarketTime: 'garbage' }));
      expect(quote.asOf).toBeNull();
    });
  });

  describe('getYahooQuotes / getYahooQuote', () => {
    it('fetches all five default companies in one request', async () => {
      const client = createClient();
      const quotes = await getYahooQuotes(undefined, createOptions(client));
      expect(client.quote).toHaveBeenCalledTimes(1);
      expect(client.quote.mock.calls[0]?.[0]).toEqual(SYMBOLS);
      expect(quotes.map((q) => q.symbol)).toEqual(SYMBOLS);
      expect(quotes.every((q) => q.price === 110)).toBe(true);
    });

    it('passes the configured timeout to the client', async () => {
      const client = createClient();
      await getYahooQuotes(['IBM'], createOptions(client, { timeoutMs: 1234 }));
      expect(client.quote.mock.calls[0]?.[1]).toEqual({ timeoutMs: 1234 });
    });

    it('uses a reasonable default timeout', async () => {
      const client = createClient();
      await getYahooQuotes(['IBM'], createOptions(client));
      expect(client.quote.mock.calls[0]?.[1]).toEqual({ timeoutMs: DEFAULT_TIMEOUT_MS });
      expect(DEFAULT_TIMEOUT_MS).toBeGreaterThanOrEqual(1000);
      expect(DEFAULT_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
    });

    it('normalizes symbol case and does not send unsupported symbols to Yahoo', async () => {
      const client = createClient();
      const quotes = await getYahooQuotes([' ibm ', 'AAPL', '../x'], createOptions(client));
      expect(client.quote.mock.calls[0]?.[0]).toEqual(['IBM']);
      expect(quotes.map((q) => q.symbol)).toEqual(['IBM', 'AAPL', 'INVALID']);
      expect(quotes[0]?.price).toBe(110);
      expect(quotes[1]?.price).toBeNull();
      expect(quotes[2]?.price).toBeNull();
    });

    it('does not call Yahoo when no symbol is supported', async () => {
      const client = createClient();
      await getYahooQuotes(['AAPL'], createOptions(client));
      expect(client.quote).not.toHaveBeenCalled();
    });

    it('returns null quotes for symbols missing from the Yahoo response', async () => {
      const client = createClient();
      client.quote.mockResolvedValue([rawQuote('IBM')]);
      const quotes = await getYahooQuotes(['IBM', 'MSFT'], createOptions(client));
      expect(quotes[0]?.price).toBe(110);
      expect(quotes[1]).toMatchObject({ symbol: 'MSFT', price: null, asOf: null });
    });

    it('matches quotes by symbol rather than by position', async () => {
      const client = createClient();
      client.quote.mockResolvedValue([
        rawQuote('MSFT', { regularMarketPrice: 300 }),
        rawQuote('IBM', { regularMarketPrice: 200 }),
      ]);
      const quotes = await getYahooQuotes(['IBM', 'MSFT'], createOptions(client));
      expect(quotes.map((q) => q.price)).toEqual([200, 300]);
    });

    it('returns null quotes instead of throwing on network errors', async () => {
      const client = createClient();
      client.quote.mockRejectedValue(new TypeError('fetch failed'));
      const quotes = await getYahooQuotes(['IBM'], createOptions(client, { maxRetries: 0 }));
      expect(quotes).toHaveLength(1);
      expect(quotes[0]?.price).toBeNull();
    });

    it('retries rate limiting with exponential backoff and then succeeds', async () => {
      const client = createClient();
      client.quote
        .mockRejectedValueOnce(httpError(429, 'Too Many Requests'))
        .mockRejectedValueOnce(httpError(429, 'Too Many Requests'));
      const options = createOptions(client, { retryBaseDelayMs: 100 });
      const quote = await getYahooQuote('IBM', options);
      expect(client.quote).toHaveBeenCalledTimes(3);
      expect(options.sleep.mock.calls.map((call) => (call as unknown[])[0])).toEqual([100, 200]);
      expect(quote.price).toBe(110);
    });

    it('gives up after the maximum number of retries', async () => {
      const client = createClient();
      client.quote.mockRejectedValue(httpError(429));
      const quote = await getYahooQuote('IBM', createOptions(client));
      expect(client.quote).toHaveBeenCalledTimes(DEFAULT_MAX_RETRIES + 1);
      expect(quote.price).toBeNull();
    });

    it('does not retry timeouts', async () => {
      const client = createClient();
      client.quote.mockRejectedValue(
        Object.assign(new Error('timed out'), { name: 'TimeoutError' }),
      );
      await getYahooQuote('IBM', createOptions(client));
      expect(client.quote).toHaveBeenCalledTimes(1);
    });

    it('does not retry client errors such as 404', async () => {
      const client = createClient();
      client.quote.mockRejectedValue(httpError(404));
      await getYahooQuote('IBM', createOptions(client));
      expect(client.quote).toHaveBeenCalledTimes(1);
    });
  });

  describe('chart normalization', () => {
    it('produces exchange-local daily dates and keeps null closes', () => {
      const prices = normalizeYahooChart('last-quarter', dailyChart([100, null, 110]));
      expect(prices).toEqual([
        { date: '2025-03-24', close: 100 },
        { date: '2025-03-25', close: null },
        { date: '2025-03-26', close: 110 },
      ]);
    });

    it('drops points without a valid timestamp and sorts oldest first', () => {
      const prices = normalizeYahooChart('last-7-days', {
        quotes: [
          { date: new Date('2025-03-26T13:30:00Z'), close: 3 },
          null,
          { date: new Date('invalid'), close: 99 },
          { date: new Date('2025-03-24T13:30:00Z'), close: 1 },
        ],
      });
      expect(prices.map((p) => p.close)).toEqual([1, 3]);
    });

    it('treats non-finite closes as null', () => {
      const prices = normalizeYahooChart('last-quarter', dailyChart([Number.NaN, 5]));
      expect(prices.map((p) => p.close)).toEqual([null, 5]);
    });

    it('keeps only the latest trading session for current-day', () => {
      const prices = normalizeYahooChart('current-day', {
        meta: { exchangeTimezoneName: 'America/New_York' },
        quotes: [
          { date: new Date('2025-03-28T19:45:00Z'), close: 98 },
          { date: new Date('2025-03-31T13:30:00Z'), close: 100 },
          { date: new Date('2025-03-31T13:45:00Z'), close: null },
          { date: new Date('2025-03-31T14:00:00Z'), close: 102 },
        ],
      });
      expect(prices).toEqual([
        { date: '2025-03-31T13:30:00.000Z', close: 100 },
        { date: '2025-03-31T13:45:00.000Z', close: null },
        { date: '2025-03-31T14:00:00.000Z', close: 102 },
      ]);
    });

    it('returns an empty list for missing quotes', () => {
      expect(normalizeYahooChart('current-day', {})).toEqual([]);
      expect(normalizeYahooChart('last-quarter', { quotes: null })).toEqual([]);
    });
  });

  describe('getYahooSeries', () => {
    it('returns an ok series with range performance', async () => {
      const client = createClient();
      const series = await getYahooSeries('ibm', 'last-quarter', createOptions(client));
      expect(series).toEqual({
        symbol: 'IBM',
        prices: [
          { date: '2025-03-24', close: 100 },
          { date: '2025-03-25', close: 105 },
          { date: '2025-03-26', close: 110 },
        ],
        rangeChangePercent: 10,
        status: 'ok',
      });
    });

    it.each<[DateRangeKey, string, number]>([
      ['current-day', '15m', 5],
      ['last-7-days', '1d', 7],
      ['last-quarter', '1d', 90],
    ])('requests the right window for %s', async (range, interval, approxDays) => {
      const client = createClient();
      await getYahooSeries('IBM', range, createOptions(client));
      const request = client.chart.mock.calls[0]?.[1] as YahooChartRequest;
      expect(request.interval).toBe(interval);
      expect(request.period2).toEqual(NOW);
      const days = (request.period2.getTime() - request.period1.getTime()) / 86_400_000;
      expect(days).toBeGreaterThanOrEqual(approxDays - 2);
      expect(days).toBeLessThanOrEqual(approxDays + 2);
      expect(request.timeoutMs).toBe(DEFAULT_TIMEOUT_MS);
    });

    it('returns a generic error for unsupported symbols without calling Yahoo', async () => {
      const client = createClient();
      const series = await getYahooSeries('AAPL', 'last-7-days', createOptions(client));
      expect(series).toMatchObject({ symbol: 'AAPL', status: 'error', prices: [] });
      expect(series.errorMessage).toBeTruthy();
      expect(client.chart).not.toHaveBeenCalled();
    });

    it('returns an error series when Yahoo has no prices', async () => {
      const client = createClient();
      client.chart.mockResolvedValue({ meta: {}, quotes: [] });
      const series = await getYahooSeries('IBM', 'last-7-days', createOptions(client));
      expect(series.status).toBe('error');
      expect(series.rangeChangePercent).toBeNull();
    });

    it('returns an error series when every close is null', async () => {
      const client = createClient();
      client.chart.mockResolvedValue(dailyChart([null, null]));
      const series = await getYahooSeries('IBM', 'last-7-days', createOptions(client));
      expect(series.status).toBe('error');
    });

    it('reports rate limiting with a generic message and hides upstream details', async () => {
      const client = createClient();
      client.chart.mockRejectedValue(httpError(429, 'Too Many Requests secret-ish info'));
      const series = await getYahooSeries('IBM', 'last-7-days', createOptions(client));
      expect(client.chart).toHaveBeenCalledTimes(DEFAULT_MAX_RETRIES + 1);
      expect(series.status).toBe('error');
      expect(series.errorMessage).toMatch(/rate limit/i);
      expect(series.errorMessage).not.toContain('secret-ish');
    });

    it('reports timeouts without retrying', async () => {
      const client = createClient();
      client.chart.mockRejectedValue(Object.assign(new Error('x'), { name: 'TimeoutError' }));
      const series = await getYahooSeries('IBM', 'current-day', createOptions(client));
      expect(client.chart).toHaveBeenCalledTimes(1);
      expect(series.errorMessage).toMatch(/timed out/i);
    });

    it('reports network failures after retrying and hides the cause', async () => {
      const client = createClient();
      client.chart.mockRejectedValue(
        new TypeError('getaddrinfo ENOTFOUND query2.finance.yahoo.com'),
      );
      const series = await getYahooSeries('IBM', 'current-day', createOptions(client));
      expect(client.chart).toHaveBeenCalledTimes(DEFAULT_MAX_RETRIES + 1);
      expect(series.status).toBe('error');
      expect(series.errorMessage).not.toContain('ENOTFOUND');
    });

    it('recovers when a transient 5xx is followed by success', async () => {
      const client = createClient();
      client.chart.mockRejectedValueOnce(httpError(503));
      const series = await getYahooSeries('IBM', 'last-quarter', createOptions(client));
      expect(series.status).toBe('ok');
      expect(client.chart).toHaveBeenCalledTimes(2);
    });

    it('throws RangeError for an unsupported range', async () => {
      const client = createClient();
      await expect(
        getYahooSeries('IBM', 'last-year' as DateRangeKey, createOptions(client)),
      ).rejects.toBeInstanceOf(RangeError);
    });
  });

  describe('getYahooMarketData', () => {
    it.each<DateRangeKey>(['current-day', 'last-7-days', 'last-quarter'])(
      'returns a yahoo-sourced response for %s covering all five companies',
      async (range) => {
        const client = createClient();
        const data = await getYahooMarketData(range, undefined, createOptions(client));
        expect(data.source).toBe('yahoo');
        expect(data.range).toBe(range);
        expect(data.generatedAt).toBe(NOW.toISOString());
        expect(data.quotes.map((q) => q.symbol)).toEqual(SYMBOLS);
        expect(data.series.map((s) => s.symbol)).toEqual(SYMBOLS);
        expect(data.series.every((s) => s.status === 'ok')).toBe(true);
        expect(client.quote).toHaveBeenCalledTimes(1);
        expect(client.chart).toHaveBeenCalledTimes(5);
      },
    );

    it('isolates a single failing company', async () => {
      const client = createClient();
      client.chart.mockImplementation(async (symbol) => {
        if (symbol === 'SAP') {
          throw httpError(404);
        }
        return dailyChart([100, 110]);
      });
      const data = await getYahooMarketData('last-7-days', undefined, createOptions(client));
      expect(data.series.filter((s) => s.status === 'error').map((s) => s.symbol)).toEqual(['SAP']);
      expect(data.series.filter((s) => s.status === 'ok')).toHaveLength(4);
    });

    it('throws RangeError for an unsupported range', async () => {
      const client = createClient();
      await expect(
        getYahooMarketData('bogus' as DateRangeKey, undefined, createOptions(client)),
      ).rejects.toBeInstanceOf(RangeError);
    });
  });
});
