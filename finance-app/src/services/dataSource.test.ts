import {
  UNVERIFIED_DATA_SOURCE,
  classifyDataSource,
  describeDataSource,
  formatDataAsOf,
  parseDataSourceHeaders,
} from './dataSource.ts';

function headers(values: Record<string, string>): Headers {
  return new Headers(values);
}

const YAHOO = {
  'X-Data-Source': 'yahoo',
  'X-Data-Requested-Source': 'yahoo',
  'X-Data-Fallback': 'false',
  'X-Data-As-Of': '2026-12-18T21:00:03.000Z',
};

describe('parseDataSourceHeaders', () => {
  it('parses all four headers', () => {
    expect(parseDataSourceHeaders(headers(YAHOO))).toEqual({
      source: 'yahoo',
      requestedSource: 'yahoo',
      fallback: false,
      asOf: '2026-12-18T21:00:03.000Z',
    });
  });

  it('treats missing, unknown and malformed values as null', () => {
    expect(parseDataSourceHeaders(headers({}))).toEqual(UNVERIFIED_DATA_SOURCE);
    expect(
      parseDataSourceHeaders(
        headers({
          'X-Data-Source': 'bloomberg',
          'X-Data-Fallback': 'maybe',
          'X-Data-As-Of': 'unknown',
        }),
      ),
    ).toEqual(UNVERIFIED_DATA_SOURCE);
  });
});

describe('classifyDataSource', () => {
  it('reports yahoo only for a verified, non-fallback yahoo response', () => {
    expect(classifyDataSource(parseDataSourceHeaders(headers(YAHOO)))).toBe('yahoo');
  });

  it('never reports yahoo when the fallback flag is missing or true', () => {
    const withoutFallback: Record<string, string> = { ...YAHOO };
    delete withoutFallback['X-Data-Fallback'];
    expect(classifyDataSource(parseDataSourceHeaders(headers(withoutFallback)))).toBe('unverified');
    expect(
      classifyDataSource(parseDataSourceHeaders(headers({ ...YAHOO, 'X-Data-Fallback': 'true' }))),
    ).toBe('unverified');
  });

  it('never reports yahoo when the requested source contradicts it', () => {
    expect(
      classifyDataSource(
        parseDataSourceHeaders(headers({ ...YAHOO, 'X-Data-Requested-Source': 'fixture' })),
      ),
    ).toBe('unverified');
  });

  it('classifies fixture and yahoo fallback', () => {
    expect(
      classifyDataSource(
        parseDataSourceHeaders(
          headers({ ...YAHOO, 'X-Data-Source': 'fixture', 'X-Data-Requested-Source': 'fixture' }),
        ),
      ),
    ).toBe('fixture');
    expect(
      classifyDataSource(
        parseDataSourceHeaders(
          headers({ ...YAHOO, 'X-Data-Source': 'fixture', 'X-Data-Fallback': 'true' }),
        ),
      ),
    ).toBe('fallback');
  });
});

describe('formatDataAsOf', () => {
  it('formats ISO timestamps in UTC', () => {
    expect(formatDataAsOf('2026-12-18T21:00:03.000Z')).toBe('Dec 18, 2026, 9:00 PM UTC');
  });

  it('returns null for missing or invalid timestamps', () => {
    expect(formatDataAsOf(null)).toBeNull();
    expect(formatDataAsOf('not a date')).toBeNull();
  });
});

describe('describeDataSource', () => {
  it('does not claim yahoo data is real-time', () => {
    const description = describeDataSource(parseDataSourceHeaders(headers(YAHOO)));
    expect(description.title).toBe('Yahoo Finance Market Data');
    expect(description.detail).toMatch(/delayed or end-of-day/i);
    expect(description.detail).toMatch(/not guaranteed real-time/i);
    expect(description.asOfText).toBe('Data as of Dec 18, 2026, 9:00 PM UTC');
  });

  it('says the timestamp is unavailable when it is missing', () => {
    expect(describeDataSource(UNVERIFIED_DATA_SOURCE).asOfText).toBe('Data timestamp unavailable');
  });
});
