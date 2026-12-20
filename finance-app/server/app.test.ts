import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.ts';
import { createMarketService } from './marketService.ts';
import type { YahooChartLike, YahooClient, YahooQuoteLike } from './providers/yahooProvider.ts';
import {
  FIXTURE_AS_OF,
  FIXTURE_AS_OF_DATE,
  getFixtureQuote,
  getFixtureSupportedSymbols,
} from './providers/fixtureProvider.ts';
import type { CompanySeries, MarketDataResponse, StockQuote } from '../src/types/market.ts';

describe('Server API Endpoints', () => {
  const app = createApp();
  const supportedSymbols = getFixtureSupportedSymbols();

  describe('GET /api/health', () => {
    it('returns status 200 with status ok', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/json/);
      expect(res.body).toEqual({ status: 'ok' });
    });
  });

  describe('GET /api/quotes', () => {
    it('returns current quotes for all 5 default supported companies (IBM, MSFT, ORCL, SAP, CRM)', async () => {
      const res = await request(app).get('/api/quotes');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/json/);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(5);

      const returnedSymbols = res.body.map((q: StockQuote) => q.symbol);
      expect(returnedSymbols).toEqual(supportedSymbols);

      for (const quote of res.body as StockQuote[]) {
        const expected = getFixtureQuote(quote.symbol);
        expect(quote).toEqual(expected);
      }
    });

    it('returns quote for a specific valid symbol query', async () => {
      const res = await request(app).get('/api/quotes?symbol=IBM');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]?.symbol).toBe('IBM');
      expect(res.body[0]).toEqual(getFixtureQuote('IBM'));
    });

    it('handles lowercase symbol queries correctly', async () => {
      const res = await request(app).get('/api/quotes?symbol=msft');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]?.symbol).toBe('MSFT');
    });

    it('returns quotes for multiple comma-separated symbols', async () => {
      const res = await request(app).get('/api/quotes?symbol=IBM,SAP,CRM');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(3);
      expect(res.body.map((q: StockQuote) => q.symbol)).toEqual(['IBM', 'SAP', 'CRM']);
    });

    it('returns HTTP 400 when an invalid/unsupported symbol is queried', async () => {
      const res = await request(app).get('/api/quotes?symbol=AAPL');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
      expect(typeof res.body.error).toBe('string');
      expect(res.body.error).toContain('Unsupported symbol(s): AAPL');
    });

    it('returns HTTP 400 when one of multiple symbols is invalid', async () => {
      const res = await request(app).get('/api/quotes?symbol=IBM,INVALID');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
      expect(res.body.error).toContain('INVALID');
    });

    it('returns HTTP 400 for empty symbol query', async () => {
      const res = await request(app).get('/api/quotes?symbol=');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });
  });

  describe('GET /api/history', () => {
    it('returns HTTP 400 when range parameter is missing', async () => {
      const res = await request(app).get('/api/history');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
      expect(res.body.error).toContain('range');
    });

    it('returns HTTP 400 when range parameter is invalid', async () => {
      const res = await request(app).get('/api/history?range=invalid-range');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
      expect(res.body.error).toContain('Invalid or missing range');
    });

    it('returns full market data response for current-day without symbol', async () => {
      const res = await request(app).get('/api/history?range=current-day');
      expect(res.status).toBe(200);
      const data = res.body as MarketDataResponse;
      expect(data.range).toBe('current-day');
      expect(data.source).toBe('fixture');
      expect(data.generatedAt).toBe(FIXTURE_AS_OF);
      expect(data.quotes).toHaveLength(5);
      expect(data.series).toHaveLength(5);

      for (const s of data.series) {
        expect(s.status).toBe('ok');
        expect(s.prices).toHaveLength(14);
      }
    });

    it('returns full market data response for last-7-days without symbol', async () => {
      const res = await request(app).get('/api/history?range=last-7-days');
      expect(res.status).toBe(200);
      const data = res.body as MarketDataResponse;
      expect(data.range).toBe('last-7-days');
      expect(data.source).toBe('fixture');
      expect(data.quotes).toHaveLength(5);
      expect(data.series).toHaveLength(5);

      for (const s of data.series) {
        expect(s.status).toBe('ok');
        expect(s.prices).toHaveLength(5);
      }
    });

    it('returns full market data response for last-quarter without symbol', async () => {
      const res = await request(app).get('/api/history?range=last-quarter');
      expect(res.status).toBe(200);
      const data = res.body as MarketDataResponse;
      expect(data.range).toBe('last-quarter');
      expect(data.source).toBe('fixture');
      expect(data.quotes).toHaveLength(5);
      expect(data.series).toHaveLength(5);

      for (const s of data.series) {
        expect(s.status).toBe('ok');
        expect(s.prices).toHaveLength(64);
        expect(s.prices[s.prices.length - 1]?.date).toBe(FIXTURE_AS_OF_DATE);
      }
    });

    it('returns single company series when a single symbol is queried', async () => {
      const res = await request(app).get('/api/history?range=last-7-days&symbol=IBM');
      expect(res.status).toBe(200);
      const series = res.body as CompanySeries;
      expect(series.symbol).toBe('IBM');
      expect(series.status).toBe('ok');
      expect(series.prices).toHaveLength(5);
      expect(typeof series.rangeChangePercent).toBe('number');
    });

    it('returns MarketDataResponse when multiple symbols are queried', async () => {
      const res = await request(app).get('/api/history?range=current-day&symbol=IBM,MSFT');
      expect(res.status).toBe(200);
      const data = res.body as MarketDataResponse;
      expect(data.range).toBe('current-day');
      expect(data.quotes).toHaveLength(2);
      expect(data.series).toHaveLength(2);
      expect(data.quotes.map((q) => q.symbol)).toEqual(['IBM', 'MSFT']);
    });

    it('returns HTTP 400 when an invalid symbol is passed to /api/history', async () => {
      const res = await request(app).get('/api/history?range=last-quarter&symbol=UNKNOWN');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
      expect(res.body.error).toContain('Unsupported symbol(s): UNKNOWN');
    });

    it('returns HTTP 400 for empty symbol in /api/history', async () => {
      const res = await request(app).get('/api/history?range=last-quarter&symbol=');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('error');
    });
  });
});

describe('Server API data source selection', () => {
  const symbols = ['IBM', 'MSFT', 'ORCL', 'SAP', 'CRM'];
  const quoteTime = new Date('2026-12-18T21:00:03.000Z');
  const chart: YahooChartLike = {
    meta: { exchangeTimezoneName: 'America/New_York' },
    quotes: [
      { date: new Date('2026-12-17T14:30:00Z'), close: 270.75 },
      { date: new Date('2026-12-18T14:30:00Z'), close: 276.58 },
    ],
  };

  function yahooApp(overrides: Partial<YahooClient> = {}) {
    const client: YahooClient = {
      quote: async (requested) =>
        requested.map((symbol): YahooQuoteLike => ({
          symbol,
          currency: 'USD',
          regularMarketPrice: 276.58,
          regularMarketPreviousClose: 270.82,
          regularMarketTime: quoteTime,
        })),
      chart: async () => chart,
      ...overrides,
    };
    const marketService = createMarketService({
      dataSource: 'yahoo',
      warn: () => undefined,
      yahooOptions: {
        client,
        now: () => new Date('2026-12-20T22:00:00.000Z'),
        sleep: async () => undefined,
        maxRetries: 0,
      },
    });
    return createApp({ marketService });
  }

  it('defaults to fixture data with explicit fixture metadata', async () => {
    const app = createApp();
    const quotes = await request(app).get('/api/quotes');
    expect(quotes.headers['x-data-source']).toBe('fixture');
    expect(quotes.headers['x-data-fallback']).toBe('false');
    const history = await request(app).get('/api/history?range=last-7-days');
    expect(history.body).toMatchObject({
      source: 'fixture',
      requestedSource: 'fixture',
      fallback: false,
      dataAsOf: FIXTURE_AS_OF,
    });
  });

  it('serves yahoo quotes as a plain StockQuote[] with source headers', async () => {
    const res = await request(yahooApp()).get('/api/quotes');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect((res.body as StockQuote[]).map((q) => q.symbol)).toEqual(symbols);
    expect(res.body[0]).toMatchObject({ price: 276.58, asOf: '2026-12-18T21:00:03.000Z' });
    expect(res.headers['x-data-source']).toBe('yahoo');
    expect(res.headers['x-data-fallback']).toBe('false');
    expect(res.headers['x-data-as-of']).toBe('2026-12-18T21:00:03.000Z');
  });

  it.each(['current-day', 'last-7-days', 'last-quarter'] as const)(
    'serves yahoo history for %s in the existing MarketDataResponse shape',
    async (range) => {
      const res = await request(yahooApp()).get(`/api/history?range=${range}`);
      expect(res.status).toBe(200);
      const data = res.body as MarketDataResponse;
      expect(data).toMatchObject({
        range,
        source: 'yahoo',
        requestedSource: 'yahoo',
        fallback: false,
        dataAsOf: '2026-12-18T21:00:03.000Z',
      });
      expect(typeof data.generatedAt).toBe('string');
      expect(data.quotes).toHaveLength(5);
      expect(data.series).toHaveLength(5);
      for (const s of data.series) {
        expect(s.status).toBe('ok');
        expect(s.prices.length).toBeGreaterThan(0);
        expect(s.prices[0]).toEqual({ date: expect.any(String), close: expect.any(Number) });
      }
      expect(res.headers['x-data-source']).toBe('yahoo');
    },
  );

  it('serves a single-symbol yahoo history as a bare CompanySeries', async () => {
    const res = await request(yahooApp()).get('/api/history?range=last-7-days&symbol=IBM');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ symbol: 'IBM', status: 'ok' });
    expect(res.body).not.toHaveProperty('source');
    expect(res.headers['x-data-source']).toBe('yahoo');
  });

  it('labels fixture fallback when Yahoo is unavailable and never reports yahoo', async () => {
    const app = yahooApp({
      quote: async () => {
        throw new TypeError('fetch failed');
      },
      chart: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const quotes = await request(app).get('/api/quotes?symbol=IBM');
    expect(quotes.status).toBe(200);
    expect(quotes.body).toEqual([getFixtureQuote('IBM')]);
    expect(quotes.headers['x-data-source']).toBe('fixture');
    expect(quotes.headers['x-data-requested-source']).toBe('yahoo');
    expect(quotes.headers['x-data-fallback']).toBe('true');

    const history = await request(app).get('/api/history?range=last-quarter');
    expect(history.status).toBe(200);
    expect(history.body).toMatchObject({
      source: 'fixture',
      requestedSource: 'yahoo',
      fallback: true,
      dataAsOf: FIXTURE_AS_OF,
    });
    expect(JSON.stringify(history.body)).not.toContain('fetch failed');
  });

  it('keeps HTTP 400 validation in yahoo mode without calling Yahoo', async () => {
    const quote = vi.fn<YahooClient['quote']>();
    const chartFn = vi.fn<YahooClient['chart']>();
    const app = yahooApp({ quote, chart: chartFn });
    expect((await request(app).get('/api/quotes?symbol=AAPL')).status).toBe(400);
    expect((await request(app).get('/api/quotes?symbol=')).status).toBe(400);
    expect((await request(app).get('/api/history')).status).toBe(400);
    expect((await request(app).get('/api/history?range=bogus')).status).toBe(400);
    expect((await request(app).get('/api/history?range=last-quarter&symbol=ZZZ')).status).toBe(400);
    expect(quote).not.toHaveBeenCalled();
    expect(chartFn).not.toHaveBeenCalled();
  });

  it('keeps /api/health unchanged', async () => {
    const res = await request(yahooApp()).get('/api/health');
    expect(res.body).toEqual({ status: 'ok' });
  });
});
