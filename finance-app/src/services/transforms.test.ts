import type { CompanySeries, HistoricalPrice } from '../types/market.ts';
import {
  calculateAbsoluteChange,
  calculateHistoricalPerformance,
  calculatePercentChange,
  getValidPrices,
  isValidNumber,
  normalizePrices,
  rankByPerformance,
  rankSeriesByPerformance,
  valueOrDefault,
} from './transforms.ts';

const prices = (...closes: (number | null)[]): HistoricalPrice[] =>
  closes.map((close, index) => ({ date: `2025-01-${String(index + 1).padStart(2, '0')}`, close }));

describe('calculatePercentChange', () => {
  it('returns a positive percentage for a price increase', () => {
    expect(calculatePercentChange(110, 100)).toBeCloseTo(10);
    expect(calculatePercentChange(150, 100)).toBeCloseTo(50);
  });

  it('returns a negative percentage for a price decrease', () => {
    expect(calculatePercentChange(90, 100)).toBeCloseTo(-10);
    expect(calculatePercentChange(25, 100)).toBeCloseTo(-75);
  });

  it('returns 0 when the price is unchanged', () => {
    expect(calculatePercentChange(100, 100)).toBe(0);
  });

  it('returns null when the previous price is zero', () => {
    expect(calculatePercentChange(100, 0)).toBeNull();
    expect(calculatePercentChange(0, 0)).toBeNull();
  });

  it('returns null for null or undefined inputs', () => {
    expect(calculatePercentChange(null, 100)).toBeNull();
    expect(calculatePercentChange(100, null)).toBeNull();
    expect(calculatePercentChange(undefined, 100)).toBeNull();
    expect(calculatePercentChange(100, undefined)).toBeNull();
    expect(calculatePercentChange(null, null)).toBeNull();
  });

  it('returns null for NaN and Infinity inputs', () => {
    expect(calculatePercentChange(NaN, 100)).toBeNull();
    expect(calculatePercentChange(100, NaN)).toBeNull();
    expect(calculatePercentChange(Infinity, 100)).toBeNull();
    expect(calculatePercentChange(100, -Infinity)).toBeNull();
  });
});

describe('calculateAbsoluteChange', () => {
  it('returns positive and negative differences', () => {
    expect(calculateAbsoluteChange(125.5, 100)).toBeCloseTo(25.5);
    expect(calculateAbsoluteChange(80, 100)).toBe(-20);
    expect(calculateAbsoluteChange(100, 100)).toBe(0);
  });

  it('returns null for null or undefined inputs', () => {
    expect(calculateAbsoluteChange(null, 100)).toBeNull();
    expect(calculateAbsoluteChange(100, null)).toBeNull();
    expect(calculateAbsoluteChange(undefined, undefined)).toBeNull();
  });

  it('returns null for NaN and Infinity inputs', () => {
    expect(calculateAbsoluteChange(NaN, 100)).toBeNull();
    expect(calculateAbsoluteChange(100, Infinity)).toBeNull();
    expect(calculateAbsoluteChange(-Infinity, 100)).toBeNull();
  });
});

describe('isValidNumber and valueOrDefault', () => {
  it('accepts only finite numbers', () => {
    expect(isValidNumber(0)).toBe(true);
    expect(isValidNumber(-3.5)).toBe(true);
    expect(isValidNumber(null)).toBe(false);
    expect(isValidNumber(undefined)).toBe(false);
    expect(isValidNumber(NaN)).toBe(false);
    expect(isValidNumber(Infinity)).toBe(false);
    expect(isValidNumber(-Infinity)).toBe(false);
  });

  it('falls back when the value is missing or non-finite', () => {
    expect(valueOrDefault(42, 0)).toBe(42);
    expect(valueOrDefault(0, 7)).toBe(0);
    expect(valueOrDefault(null, 7)).toBe(7);
    expect(valueOrDefault(undefined, null)).toBeNull();
    expect(valueOrDefault(NaN, 7)).toBe(7);
    expect(valueOrDefault(Infinity, 7)).toBe(7);
  });
});

describe('getValidPrices', () => {
  it('drops null, NaN and Infinity closes while preserving order', () => {
    const result = getValidPrices(prices(10, null, NaN, 12, Infinity, 14));
    expect(result.map((p) => p.close)).toEqual([10, 12, 14]);
    expect(result.map((p) => p.date)).toEqual(['2025-01-01', '2025-01-04', '2025-01-06']);
  });

  it('returns an empty array for empty input', () => {
    expect(getValidPrices([])).toEqual([]);
  });
});

describe('calculateHistoricalPerformance', () => {
  it('computes performance from the first to the last close', () => {
    expect(calculateHistoricalPerformance(prices(100, 105, 120))).toEqual({
      startDate: '2025-01-01',
      endDate: '2025-01-03',
      startPrice: 100,
      endPrice: 120,
      absoluteChange: 20,
      percentChange: 20,
    });
  });

  it('reports negative performance', () => {
    const result = calculateHistoricalPerformance(prices(200, 150));
    expect(result?.absoluteChange).toBe(-50);
    expect(result?.percentChange).toBeCloseTo(-25);
  });

  it('uses the first and last valid closes when edges are missing', () => {
    const result = calculateHistoricalPerformance(prices(null, 50, null, 75, NaN));
    expect(result).toEqual({
      startDate: '2025-01-02',
      endDate: '2025-01-04',
      startPrice: 50,
      endPrice: 75,
      absoluteChange: 25,
      percentChange: 50,
    });
  });

  it('returns zero change for a single valid close', () => {
    const result = calculateHistoricalPerformance(prices(null, 80, null));
    expect(result?.absoluteChange).toBe(0);
    expect(result?.percentChange).toBe(0);
  });

  it('returns null when there are no valid closes', () => {
    expect(calculateHistoricalPerformance([])).toBeNull();
    expect(calculateHistoricalPerformance(prices(null, NaN, Infinity))).toBeNull();
  });

  it('returns a null percentage when the first close is zero', () => {
    const result = calculateHistoricalPerformance(prices(0, 10));
    expect(result?.absoluteChange).toBe(10);
    expect(result?.percentChange).toBeNull();
  });
});

describe('normalizePrices', () => {
  it('rebases the first close to 100', () => {
    const result = normalizePrices(prices(50, 55, 40));
    expect(result[0]?.value).toBe(100);
    expect(result[1]?.value).toBeCloseTo(110);
    expect(result[2]?.value).toBeCloseTo(80);
    expect(result.map((p) => p.date)).toEqual(['2025-01-01', '2025-01-02', '2025-01-03']);
  });

  it('supports a custom base', () => {
    expect(normalizePrices(prices(20, 30), 1).map((p) => p.value)).toEqual([1, 1.5]);
  });

  it('keeps null for missing points and rebases on the first valid close', () => {
    const result = normalizePrices(prices(null, 40, null, NaN, 60));
    expect(result.map((p) => p.value)).toEqual([null, 100, null, null, 150]);
  });

  it('returns all null values when no close is valid', () => {
    expect(normalizePrices(prices(null, NaN)).map((p) => p.value)).toEqual([null, null]);
  });

  it('returns all null values when the first valid close is zero', () => {
    expect(normalizePrices(prices(0, 10)).map((p) => p.value)).toEqual([null, null]);
  });

  it('returns an empty array for empty input', () => {
    expect(normalizePrices([])).toEqual([]);
  });
});

describe('rankByPerformance', () => {
  it('ranks best performer first', () => {
    const result = rankByPerformance([
      { symbol: 'IBM', percentChange: 2 },
      { symbol: 'MSFT', percentChange: 8 },
      { symbol: 'ORCL', percentChange: -3 },
    ]);
    expect(result).toEqual([
      { symbol: 'MSFT', percentChange: 8, rank: 1 },
      { symbol: 'IBM', percentChange: 2, rank: 2 },
      { symbol: 'ORCL', percentChange: -3, rank: 3 },
    ]);
  });

  it('gives tied companies the same rank', () => {
    const result = rankByPerformance([
      { symbol: 'IBM', percentChange: 5 },
      { symbol: 'MSFT', percentChange: 5 },
      { symbol: 'SAP', percentChange: 1 },
    ]);
    expect(result.map((r) => r.rank)).toEqual([1, 1, 3]);
  });

  it('lists companies without computable performance last with a null rank', () => {
    const result = rankByPerformance([
      { symbol: 'CRM', percentChange: null },
      { symbol: 'IBM', percentChange: 1 },
      { symbol: 'SAP', percentChange: NaN },
      { symbol: 'MSFT', percentChange: undefined },
      { symbol: 'ORCL', percentChange: Infinity },
    ]);
    expect(result.map((r) => r.symbol)).toEqual(['IBM', 'CRM', 'SAP', 'MSFT', 'ORCL']);
    expect(result.map((r) => r.rank)).toEqual([1, null, null, null, null]);
    expect(result.slice(1).every((r) => r.percentChange === null)).toBe(true);
  });

  it('returns an empty array for empty input', () => {
    expect(rankByPerformance([])).toEqual([]);
  });

  it('does not mutate its input', () => {
    const input = [
      { symbol: 'A', percentChange: 1 },
      { symbol: 'B', percentChange: 2 },
    ];
    rankByPerformance(input);
    expect(input.map((c) => c.symbol)).toEqual(['A', 'B']);
  });
});

describe('rankSeriesByPerformance', () => {
  const series = (
    symbol: string,
    closes: (number | null)[],
    status: CompanySeries['status'] = 'ok',
  ): CompanySeries => ({
    symbol,
    prices: prices(...closes),
    rangeChangePercent: null,
    status,
  });

  it('ranks series by performance computed from prices', () => {
    const result = rankSeriesByPerformance([
      series('IBM', [100, 110]),
      series('MSFT', [100, 130]),
      series('ORCL', [100, 90]),
    ]);
    expect(result.map((r) => [r.symbol, r.rank])).toEqual([
      ['MSFT', 1],
      ['IBM', 2],
      ['ORCL', 3],
    ]);
  });

  it('places error series and series with no valid prices last', () => {
    const result = rankSeriesByPerformance([
      series('SAP', [100, 120], 'error'),
      series('CRM', [null, null]),
      series('IBM', [100, 101]),
    ]);
    expect(result.map((r) => [r.symbol, r.rank])).toEqual([
      ['IBM', 1],
      ['SAP', null],
      ['CRM', null],
    ]);
  });
});
