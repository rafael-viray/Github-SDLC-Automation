import { describe, expect, it, vi } from 'vitest';
import { FIXTURE_AS_OF, getFixtureQuote } from './providers/fixtureProvider.ts';
import type { YahooChartLike, YahooClient, YahooQuoteLike } from './providers/yahooProvider.ts';
import {
  createMarketService,
  isRecognizedDataSource,
  resolveDataSource,
  toMetaHeaders,
} from './marketService.ts';

const SYMBOLS = ['IBM', 'MSFT', 'ORCL', 'SAP', 'CRM'];
const QUOTE_TIME = new Date('2026-12-18T21:00:03.000Z');

function rawQuote(symbol: string): YahooQuoteLike {
  return {
    symbol,
    currency: 'USD',
    regularMarketPrice: 276.58,
    regularMarketPreviousClose: 270.82,
    regularMarketDayHigh: 284.27,
    regularMarketDayLow: 274,
    regularMarketVolume: 1000,
    regularMarketTime: QUOTE_TIME,
  };
}

const CHART: YahooChartLike = {
  meta: { exchangeTimezoneName: 'America/New_York' },
  quotes: [
    { date: new Date('2026-12-17T14:30:00Z'), close: 270.75 },
    { date: new Date('2026-12-18T14:30:00Z'), close: 276.58 },
  ],
};

function createClient(): YahooClient & {
  quote: ReturnType<typeof vi.fn<YahooClient['quote']>>;
  chart: ReturnType<typeof vi.fn<YahooClient['chart']>>;
} {
  return {
    quote: vi.fn<YahooClient['quote']>(async (symbols) => symbols.map(rawQuote)),
    chart: vi.fn<YahooClient['chart']>(async () => CHART),
  };
}

function yahooService(client: YahooClient, warn = vi.fn()) {
  return {
    warn,
    service: createMarketService({
      dataSource: 'yahoo',
      warn,
      yahooOptions: {
        client,
        now: () => new Date('2026-12-20T22:00:00.000Z'),
        sleep: async () => undefined,
        maxRetries: 0,
      },
    }),
  };
}

describe('resolveDataSource', () => {
  it('defaults to fixture when unset, blank or unrecognized', () => {
    expect(resolveDataSource(undefined)).toBe('fixture');
    expect(resolveDataSource('')).toBe('fixture');
    expect(resolveDataSource('bogus')).toBe('fixture');
  });

  it('selects yahoo case-insensitively and fixture explicitly', () => {
    expect(resolveDataSource('yahoo')).toBe('yahoo');
    expect(resolveDataSource(' YAHOO ')).toBe('yahoo');
    expect(resolveDataSource('fixture')).toBe('fixture');
  });

  it('reports which values are recognized', () => {
    expect(isRecognizedDataSource(undefined)).toBe(true);
    expect(isRecognizedDataSource('yahoo')).toBe(true);
    expect(isRecognizedDataSource('fixture')).toBe(true);
    expect(isRecognizedDataSource('bogus')).toBe(false);
  });
});

describe('createMarketService', () => {
  it('uses fixture mode by default and never calls Yahoo', async () => {
    const service = createMarketService();
    expect(service.dataSource).toBe('fixture');
    const { quotes, meta } = await service.getQuotes(['IBM']);
    expect(quotes[0]).toEqual(getFixtureQuote('IBM'));
    expect(meta).toEqual({
      source: 'fixture',
      requestedSource: 'fixture',
      fallback: false,
      dataAsOf: FIXTURE_AS_OF,
    });
  });

  describe('yahoo mode', () => {
    it('returns Yahoo quotes labelled with the real quote timestamp', async () => {
      const client = createClient();
      const { service } = yahooService(client);
      const { quotes, meta } = await service.getQuotes(SYMBOLS);
      expect(quotes.map((q) => q.symbol)).toEqual(SYMBOLS);
      expect(quotes[0]?.price).toBe(276.58);
      expect(meta).toEqual({
        source: 'yahoo',
        requestedSource: 'yahoo',
        fallback: false,
        dataAsOf: '2026-12-18T21:00:03.000Z',
      });
    });

    it.each(['current-day', 'last-7-days', 'last-quarter'] as const)(
      'returns yahoo market data for %s',
      async (range) => {
        const client = createClient();
        const { service } = yahooService(client);
        const data = await service.getMarketData(range, SYMBOLS);
        expect(data.source).toBe('yahoo');
        expect(data.requestedSource).toBe('yahoo');
        expect(data.fallback).toBe(false);
        expect(data.dataAsOf).toBe('2026-12-18T21:00:03.000Z');
        expect(data.range).toBe(range);
        expect(data.series.map((s) => s.status)).toEqual(SYMBOLS.map(() => 'ok'));
      },
    );

    it('falls back to labelled fixture quotes when Yahoo fails', async () => {
      const client = createClient();
      client.quote.mockRejectedValue(new TypeError('fetch failed'));
      const { service, warn } = yahooService(client);
      const { quotes, meta } = await service.getQuotes(['IBM']);
      expect(quotes[0]).toEqual(getFixtureQuote('IBM'));
      expect(meta).toEqual({
        source: 'fixture',
        requestedSource: 'yahoo',
        fallback: true,
        dataAsOf: FIXTURE_AS_OF,
      });
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('falls back when every Yahoo quote has no price', async () => {
      const client = createClient();
      client.quote.mockResolvedValue([{ symbol: 'IBM' }]);
      const { service } = yahooService(client);
      const { meta } = await service.getQuotes(['IBM']);
      expect(meta.source).toBe('fixture');
      expect(meta.fallback).toBe(true);
    });

    it('falls back to labelled fixture history when every series fails', async () => {
      const client = createClient();
      client.chart.mockRejectedValue(Object.assign(new Error('x'), { name: 'TimeoutError' }));
      const { service, warn } = yahooService(client);
      const data = await service.getMarketData('last-7-days', SYMBOLS);
      expect(data.source).toBe('fixture');
      expect(data.requestedSource).toBe('yahoo');
      expect(data.fallback).toBe(true);
      expect(data.dataAsOf).toBe(FIXTURE_AS_OF);
      expect(data.series.every((s) => s.status === 'ok')).toBe(true);
      expect(warn).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'history' }));
    });

    it('keeps yahoo data (and per-company errors) when only some companies fail', async () => {
      const client = createClient();
      client.chart.mockImplementation(async (symbol) => {
        if (symbol === 'SAP') {
          throw Object.assign(new Error('x'), { name: 'HTTPError', code: 404 });
        }
        return CHART;
      });
      const { service } = yahooService(client);
      const data = await service.getMarketData('last-quarter', SYMBOLS);
      expect(data.source).toBe('yahoo');
      expect(data.fallback).toBe(false);
      expect(data.series.filter((s) => s.status === 'error').map((s) => s.symbol)).toEqual(['SAP']);
    });

    it('does not leak upstream error details in fallback logs', async () => {
      const client = createClient();
      client.quote.mockRejectedValue(new Error('secret upstream detail'));
      const { service, warn } = yahooService(client);
      await service.getQuotes(['IBM']);
      expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
    });
  });

  it('describes the source in response headers', () => {
    expect(
      toMetaHeaders({
        source: 'fixture',
        requestedSource: 'yahoo',
        fallback: true,
        dataAsOf: null,
      }),
    ).toEqual({
      'X-Data-Source': 'fixture',
      'X-Data-Requested-Source': 'yahoo',
      'X-Data-Fallback': 'true',
      'X-Data-As-Of': 'unknown',
    });
  });
});
