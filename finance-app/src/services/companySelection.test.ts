import { COMPANIES } from '../config/companies.ts';
import type { CompanySeries } from '../types/market.ts';
import {
  COMPANY_CHART_RANGES,
  DEFAULT_COMPANY,
  buildCompanyChartData,
  findCompanySeries,
  getCompanyPerformancePercent,
  resolveCompany,
} from './companySelection.ts';

function series(
  symbol: string,
  closes: (number | null)[],
  status: CompanySeries['status'] = 'ok',
): CompanySeries {
  return {
    symbol,
    prices: closes.map((close, index) => ({
      date: `2026-12-${String(10 + index).padStart(2, '0')}`,
      close,
    })),
    rangeChangePercent: null,
    status,
  };
}

describe('company chart configuration', () => {
  it('defaults to IBM, the benchmark company', () => {
    expect(DEFAULT_COMPANY.symbol).toBe('IBM');
    expect(DEFAULT_COMPANY.isBenchmark).toBe(true);
    expect(COMPANIES).toContain(DEFAULT_COMPANY);
  });

  it('supports exactly Last 7 Days and Last Quarter, in that order', () => {
    expect(COMPANY_CHART_RANGES.map((r) => r.key)).toEqual(['last-7-days', 'last-quarter']);
    expect(COMPANY_CHART_RANGES.map((r) => r.label)).toEqual(['Last 7 Days', 'Last Quarter']);
    expect(COMPANY_CHART_RANGES.map((r) => r.periodLabel)).toEqual(['7-day', 'Quarterly']);
  });
});

describe('resolveCompany', () => {
  it.each([
    ['IBM', 'IBM'],
    ['MSFT', 'Microsoft'],
    ['ORCL', 'Oracle'],
    ['SAP', 'SAP'],
    ['CRM', 'Salesforce'],
  ])('resolves supported symbol %s to %s', (symbol, name) => {
    const company = resolveCompany(symbol);
    expect(company.symbol).toBe(symbol);
    expect(company.name).toBe(name);
  });

  it('returns the exact COMPANIES entry, not a copy', () => {
    const msft = COMPANIES.find((c) => c.symbol === 'MSFT');
    expect(resolveCompany('MSFT')).toBe(msft);
  });

  it.each([
    ['an unknown ticker', 'AAPL'],
    ['an empty string', ''],
    ['whitespace', '   '],
    ['a lowercase symbol (match is exact)', 'ibm'],
    ['a padded symbol', ' IBM '],
    ['a company name instead of a symbol', 'Microsoft'],
    ['an injection-style string', "IBM'; DROP TABLE quotes;--"],
    ['a markup string', '<script>alert(1)</script>'],
    ['a comma-separated list', 'IBM,MSFT'],
    ['an object-prototype key', '__proto__'],
  ])('falls back to the default for %s', (_label, input) => {
    expect(resolveCompany(input)).toBe(DEFAULT_COMPANY);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a number', 42],
    ['NaN', Number.NaN],
    ['an object', { symbol: 'IBM' }],
    ['an array', ['IBM']],
    ['a boolean', true],
  ])('falls back for a non-string input (%s)', (_label, input) => {
    expect(resolveCompany(input)).toBe(DEFAULT_COMPANY);
  });

  it('uses a caller-supplied fallback so an invalid choice keeps the current selection', () => {
    const oracle = resolveCompany('ORCL');
    expect(resolveCompany('NOPE', oracle)).toBe(oracle);
    expect(resolveCompany(undefined, oracle)).toBe(oracle);
    expect(resolveCompany('SAP', oracle).symbol).toBe('SAP');
  });
});

describe('findCompanySeries', () => {
  const list = [
    series('IBM', [100, 110]),
    series('MSFT', [200, 190]),
    series('ORCL', [1], 'error'),
  ];

  it('finds the series for a symbol', () => {
    expect(findCompanySeries(list, 'MSFT')).toBe(list[1]);
  });

  it('returns undefined for a missing symbol', () => {
    expect(findCompanySeries(list, 'SAP')).toBeUndefined();
  });

  it('returns undefined when the series failed to load', () => {
    expect(findCompanySeries(list, 'ORCL')).toBeUndefined();
  });

  it('returns undefined for an empty list', () => {
    expect(findCompanySeries([], 'IBM')).toBeUndefined();
  });

  it('is case-sensitive', () => {
    expect(findCompanySeries(list, 'ibm')).toBeUndefined();
  });
});

describe('buildCompanyChartData', () => {
  it('returns an empty array for an undefined series', () => {
    expect(buildCompanyChartData(undefined)).toEqual([]);
  });

  it('returns an empty array for a series with no prices', () => {
    expect(buildCompanyChartData(series('IBM', []))).toEqual([]);
  });

  it('keeps actual closing prices (not normalized) in date order', () => {
    expect(buildCompanyChartData(series('IBM', [245.1, 250.25, 248]))).toEqual([
      { date: '2026-12-10', close: 245.1 },
      { date: '2026-12-11', close: 250.25 },
      { date: '2026-12-12', close: 248 },
    ]);
  });

  it('drops points whose close is null', () => {
    expect(buildCompanyChartData(series('IBM', [100, null, 102]))).toEqual([
      { date: '2026-12-10', close: 100 },
      { date: '2026-12-12', close: 102 },
    ]);
  });

  it('drops non-finite closes (NaN, Infinity, -Infinity)', () => {
    const result = buildCompanyChartData(
      series('IBM', [100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 105]),
    );
    expect(result).toEqual([
      { date: '2026-12-10', close: 100 },
      { date: '2026-12-14', close: 105 },
    ]);
  });

  it('returns an empty array when every close is missing or invalid', () => {
    expect(buildCompanyChartData(series('IBM', [null, Number.NaN, null]))).toEqual([]);
  });

  it('keeps a legitimate zero close', () => {
    expect(buildCompanyChartData(series('IBM', [0, 5]))).toEqual([
      { date: '2026-12-10', close: 0 },
      { date: '2026-12-11', close: 5 },
    ]);
  });
});

describe('getCompanyPerformancePercent', () => {
  it('returns null for an undefined series', () => {
    expect(getCompanyPerformancePercent(undefined)).toBeNull();
  });

  it('calculates a positive change from first to last close', () => {
    expect(getCompanyPerformancePercent(series('IBM', [100, 105, 110]))).toBeCloseTo(10, 10);
  });

  it('calculates a negative change', () => {
    expect(getCompanyPerformancePercent(series('IBM', [200, 150]))).toBeCloseTo(-25, 10);
  });

  it('returns 0 when the price is unchanged', () => {
    expect(getCompanyPerformancePercent(series('IBM', [100, 120, 100]))).toBe(0);
  });

  it('returns 0 for a single valid close', () => {
    expect(getCompanyPerformancePercent(series('IBM', [100]))).toBe(0);
  });

  it('ignores missing closes at the start and end of the range', () => {
    expect(getCompanyPerformancePercent(series('IBM', [null, 100, 150, null]))).toBeCloseTo(50, 10);
  });

  it('ignores non-finite closes', () => {
    expect(
      getCompanyPerformancePercent(series('IBM', [Number.NaN, 100, Number.POSITIVE_INFINITY, 120])),
    ).toBeCloseTo(20, 10);
  });

  it('returns null when there are no valid closes', () => {
    expect(getCompanyPerformancePercent(series('IBM', []))).toBeNull();
    expect(getCompanyPerformancePercent(series('IBM', [null, Number.NaN]))).toBeNull();
  });

  it('returns null when the starting close is zero (division undefined)', () => {
    expect(getCompanyPerformancePercent(series('IBM', [0, 50]))).toBeNull();
  });

  it('does not use the series rangeChangePercent field', () => {
    const s = { ...series('IBM', [100, 110]), rangeChangePercent: 999 };
    expect(getCompanyPerformancePercent(s)).toBeCloseTo(10, 10);
  });
});
