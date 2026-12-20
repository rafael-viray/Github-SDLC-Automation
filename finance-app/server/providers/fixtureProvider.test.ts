import { describe, expect, it } from 'vitest';
import { DATE_RANGES } from '../../src/config/companies.ts';
import {
  calculateHistoricalPerformance,
  calculatePercentChange,
} from '../../src/services/transforms.ts';
import type { DateRangeKey } from '../../src/types/market.ts';
import {
  FIXTURE_AS_OF,
  FIXTURE_AS_OF_DATE,
  FIXTURE_DATA_LABEL,
  getFixtureMarketData,
  getFixturePerformance,
  getFixtureQuote,
  getFixtureSeries,
  getFixtureSupportedSymbols,
  isSupportedRange,
} from './fixtureProvider.ts';

describe('fixtureProvider', () => {
  const supportedSymbols = ['IBM', 'MSFT', 'ORCL', 'SAP', 'CRM'];

  describe('1. All five supported companies return valid quotes', () => {
    it('returns all five supported companies from getFixtureSupportedSymbols', () => {
      const symbols = getFixtureSupportedSymbols();
      expect(symbols).toEqual(supportedSymbols);
    });

    it('returns valid and complete quotes for each supported company', () => {
      for (const symbol of supportedSymbols) {
        const quote = getFixtureQuote(symbol);
        expect(quote.symbol).toBe(symbol);
        expect(quote.currency).toBe('USD');
        expect(typeof quote.price).toBe('number');
        expect(quote.price).toBeGreaterThan(0);
        expect(typeof quote.previousClose).toBe('number');
        expect(quote.previousClose).toBeGreaterThan(0);
        expect(typeof quote.change).toBe('number');
        expect(typeof quote.changePercent).toBe('number');
        expect(typeof quote.dayHigh).toBe('number');
        expect(typeof quote.dayLow).toBe('number');
        expect(quote.dayHigh).toBeGreaterThanOrEqual(quote.dayLow!);
        expect(quote.price).toBeGreaterThanOrEqual(quote.dayLow!);
        expect(quote.price).toBeLessThanOrEqual(quote.dayHigh!);
        expect(typeof quote.volume).toBe('number');
        expect(quote.volume).toBeGreaterThan(0);
        expect(quote.asOf).toBe(FIXTURE_AS_OF);
      }
    });
  });

  describe('2. Current Day returns 14 intraday data points', () => {
    it('returns exactly 14 intraday data points for every supported symbol', () => {
      for (const symbol of supportedSymbols) {
        const series = getFixtureSeries(symbol, 'current-day');
        expect(series.status).toBe('ok');
        expect(series.prices).toHaveLength(14);

        for (const point of series.prices) {
          expect(point.date.startsWith(FIXTURE_AS_OF_DATE)).toBe(true);
          expect(typeof point.close).toBe('number');
          expect(point.close).toBeGreaterThan(0);
        }

        // Verify time sequence spacing (30-min intervals)
        const times = series.prices.map((p) => new Date(p.date).getTime());
        for (let i = 1; i < times.length; i++) {
          const current = times[i];
          const prev = times[i - 1];
          expect(current).toBeDefined();
          expect(prev).toBeDefined();
          expect((current ?? 0) - (prev ?? 0)).toBe(30 * 60 * 1000);
        }
      }
    });
  });

  describe('3. Last 7 Days returns 5 trading-day points', () => {
    it('returns exactly 5 trading-day points for every supported symbol', () => {
      for (const symbol of supportedSymbols) {
        const series = getFixtureSeries(symbol, 'last-7-days');
        expect(series.status).toBe('ok');
        expect(series.prices).toHaveLength(5);

        for (const point of series.prices) {
          expect(typeof point.close).toBe('number');
          expect(point.close).toBeGreaterThan(0);
          expect(point.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }

        // Verify dates are monotonically increasing
        const dates = series.prices.map((p) => p.date);
        const sortedDates = [...dates].sort();
        expect(dates).toEqual(sortedDates);
      }
    });
  });

  describe('4. Last Quarter returns 64 trading-day points', () => {
    it('returns exactly 64 trading-day points for every supported symbol', () => {
      for (const symbol of supportedSymbols) {
        const series = getFixtureSeries(symbol, 'last-quarter');
        expect(series.status).toBe('ok');
        expect(series.prices).toHaveLength(64);

        for (const point of series.prices) {
          expect(typeof point.close).toBe('number');
          expect(point.close).toBeGreaterThan(0);
          expect(point.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }

        // The last point date should match FIXTURE_AS_OF_DATE
        expect(series.prices[series.prices.length - 1]?.date).toBe(FIXTURE_AS_OF_DATE);

        // Verify dates are weekdays and monotonically increasing
        const dates = series.prices.map((p) => p.date);
        const sortedDates = [...dates].sort();
        expect(dates).toEqual(sortedDates);
        for (const dateStr of dates) {
          const day = new Date(`${dateStr}T00:00:00.000Z`).getUTCDay();
          expect(day).not.toBe(0); // Not Sunday
          expect(day).not.toBe(6); // Not Saturday
        }
      }
    });
  });

  describe('5. Identical requests return identical results', () => {
    it('returns identical quotes across multiple calls', () => {
      for (const symbol of supportedSymbols) {
        const first = getFixtureQuote(symbol);
        const second = getFixtureQuote(symbol);
        expect(first).toEqual(second);
      }
    });

    it('returns identical series across multiple calls for all ranges', () => {
      const ranges: DateRangeKey[] = ['current-day', 'last-7-days', 'last-quarter'];
      for (const symbol of supportedSymbols) {
        for (const range of ranges) {
          const first = getFixtureSeries(symbol, range);
          const second = getFixtureSeries(symbol, range);
          expect(first).toEqual(second);
        }
      }
    });

    it('returns identical market data responses across multiple calls', () => {
      const ranges: DateRangeKey[] = ['current-day', 'last-7-days', 'last-quarter'];
      for (const range of ranges) {
        const first = getFixtureMarketData(range);
        const second = getFixtureMarketData(range);
        expect(first).toEqual(second);
      }
    });
  });

  describe('6. All responses identify their source as fixture', () => {
    it('marks source as fixture in getFixtureMarketData for all supported ranges', () => {
      for (const range of DATE_RANGES) {
        const marketData = getFixtureMarketData(range.key);
        expect(marketData.source).toBe('fixture');
      }
    });

    it('provides the FIXTURE_DATA_LABEL constant for identification', () => {
      expect(FIXTURE_DATA_LABEL).toContain('SYNTHETIC DEMONSTRATION DATA');
    });
  });

  describe('7. Unsupported symbols return safe error results', () => {
    const invalidSymbols = ['UNKNOWN', 'INVALID_TICKER', 'XYZ123', 'AAPL', ''];

    it('returns empty null quote for unsupported symbols', () => {
      for (const symbol of invalidSymbols) {
        const quote = getFixtureQuote(symbol);
        expect(quote.price).toBeNull();
        expect(quote.currency).toBeNull();
        expect(quote.previousClose).toBeNull();
        expect(quote.change).toBeNull();
        expect(quote.changePercent).toBeNull();
        expect(quote.dayHigh).toBeNull();
        expect(quote.dayLow).toBeNull();
        expect(quote.volume).toBeNull();
        expect(quote.asOf).toBeNull();
      }
    });

    it('returns error series with empty prices and error message for unsupported symbols', () => {
      for (const symbol of invalidSymbols) {
        const series = getFixtureSeries(symbol, 'current-day');
        expect(series.status).toBe('error');
        expect(series.prices).toEqual([]);
        expect(series.rangeChangePercent).toBeNull();
        expect(series.errorMessage).toBe('No fixture data is available for this symbol.');
      }
    });

    it('returns null performance for unsupported symbols', () => {
      for (const symbol of invalidSymbols) {
        expect(getFixturePerformance(symbol)).toBeNull();
      }
    });

    it('handles unsupported symbols in getFixtureMarketData gracefully without throwing', () => {
      const marketData = getFixtureMarketData('current-day', ['IBM', 'UNKNOWN', 'INVALID']);
      expect(marketData.quotes).toHaveLength(3);
      expect(marketData.series).toHaveLength(3);

      expect(marketData.quotes[0]?.price).not.toBeNull();
      expect(marketData.quotes[1]?.price).toBeNull();
      expect(marketData.quotes[2]?.price).toBeNull();

      expect(marketData.series[0]?.status).toBe('ok');
      expect(marketData.series[1]?.status).toBe('error');
      expect(marketData.series[2]?.status).toBe('error');
    });
  });

  describe('8. Daily percentage changes are calculated correctly', () => {
    it('calculates daily percentage change matching calculatePercentChange formula', () => {
      for (const symbol of supportedSymbols) {
        const quote = getFixtureQuote(symbol);
        expect(quote.price).not.toBeNull();
        expect(quote.previousClose).not.toBeNull();

        const expectedPercent = calculatePercentChange(quote.price, quote.previousClose);
        expect(quote.changePercent).toBeCloseTo(expectedPercent!, 2);

        const expectedAbsolute = quote.price! - quote.previousClose!;
        expect(quote.change).toBeCloseTo(expectedAbsolute, 2);
      }
    });
  });

  describe('9. Historical performance values match the generated closing prices', () => {
    const ranges: DateRangeKey[] = ['current-day', 'last-7-days', 'last-quarter'];

    it('matches calculateHistoricalPerformance for each series', () => {
      for (const symbol of supportedSymbols) {
        for (const range of ranges) {
          const series = getFixtureSeries(symbol, range);
          const perf = calculateHistoricalPerformance(series.prices);
          expect(perf).not.toBeNull();
          expect(series.rangeChangePercent).toBeCloseTo(perf!.percentChange!, 2);
        }
      }
    });

    it('matches getFixturePerformance results with individual series rangeChangePercent', () => {
      for (const symbol of supportedSymbols) {
        const perf = getFixturePerformance(symbol);
        expect(perf).not.toBeNull();
        expect(perf?.symbol).toBe(symbol);

        const sevenDaySeries = getFixtureSeries(symbol, 'last-7-days');
        const quarterSeries = getFixtureSeries(symbol, 'last-quarter');

        expect(perf?.sevenDayChangePercent).toBe(sevenDaySeries.rangeChangePercent);
        expect(perf?.quarterChangePercent).toBe(quarterSeries.rangeChangePercent);
      }
    });
  });

  describe('10. Invalid date ranges are handled as designed', () => {
    it('isSupportedRange returns true for supported ranges and false for unsupported ranges', () => {
      expect(isSupportedRange('current-day')).toBe(true);
      expect(isSupportedRange('last-7-days')).toBe(true);
      expect(isSupportedRange('last-quarter')).toBe(true);
      expect(isSupportedRange('invalid-range')).toBe(false);
      expect(isSupportedRange('1year')).toBe(false);
      expect(isSupportedRange('')).toBe(false);
    });

    it('throws RangeError when getFixtureMarketData is called with an unsupported range', () => {
      expect(() => getFixtureMarketData('invalid-range' as unknown as DateRangeKey)).toThrowError(
        RangeError,
      );
      expect(() => getFixtureMarketData('invalid-range' as unknown as DateRangeKey)).toThrowError(
        'Unsupported date range.',
      );
      expect(() => getFixtureMarketData('1year' as unknown as DateRangeKey)).toThrowError(
        RangeError,
      );
    });
  });
});
