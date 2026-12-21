import type { CompanySeries } from '../types/market.ts';
import { buildNormalizedChartData, formatChartDate } from './performance.ts';

const prices = (...closes: (number | null)[]) =>
  closes.map((close, index) => ({ date: `2025-03-${String(index + 24).padStart(2, '0')}`, close }));

const createSeries = (
  symbol: string,
  closes: (number | null)[],
  status: 'ok' | 'error' = 'ok',
): CompanySeries => ({
  symbol,
  prices: prices(...closes),
  rangeChangePercent: null,
  status,
});

describe('performance utilities', () => {
  describe('formatChartDate', () => {
    it('formats ISO date strings to Month Day format', () => {
      expect(formatChartDate('2025-03-25')).toBe('Mar 25');
      expect(formatChartDate('2025-03-31T20:00:00.000Z')).toBe('Mar 31');
    });

    it('returns original string on invalid date', () => {
      expect(formatChartDate('invalid-date')).toBe('invalid-date');
    });
  });

  describe('buildNormalizedChartData', () => {
    it('normalizes each series starting at 100 and aligns by date', () => {
      const seriesList: CompanySeries[] = [
        createSeries('IBM', [100, 105, 110]),
        createSeries('MSFT', [200, 210, 190]),
      ];

      const result = buildNormalizedChartData(seriesList);

      expect(result).toHaveLength(3);
      expect(result[0]).toEqual({
        date: '2025-03-24',
        IBM: 100,
        MSFT: 100,
      });
      expect(result[1]).toEqual({
        date: '2025-03-25',
        IBM: 105,
        MSFT: 105,
      });
      expect(result[2]).toEqual({
        date: '2025-03-26',
        IBM: 110,
        MSFT: 95,
      });
    });

    it('skips series with error status', () => {
      const seriesList: CompanySeries[] = [
        createSeries('IBM', [100, 110]),
        createSeries('ERR', [50, 60], 'error'),
      ];

      const result = buildNormalizedChartData(seriesList);
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        date: '2025-03-24',
        IBM: 100,
      });
      expect(result[0]?.ERR).toBeUndefined();
    });
  });
});
