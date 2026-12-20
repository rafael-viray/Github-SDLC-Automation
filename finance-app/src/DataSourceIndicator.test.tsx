import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import App from './App.tsx';
import type { CompanySeries, MarketDataResponse, StockQuote } from './types/market.ts';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const SYMBOLS = ['IBM', 'MSFT', 'ORCL', 'SAP', 'CRM'];

const QUOTES: StockQuote[] = SYMBOLS.map((symbol, index) => ({
  symbol,
  currency: 'USD',
  price: 100 + index,
  previousClose: 99 + index,
  change: 1,
  changePercent: 1,
  dayHigh: 110,
  dayLow: 90,
  volume: 1000,
  asOf: '2026-12-18T21:00:03.000Z',
}));

const SERIES: CompanySeries[] = SYMBOLS.map((symbol) => ({
  symbol,
  prices: [
    { date: '2026-12-17', close: 100 },
    { date: '2026-12-18', close: 102 },
  ],
  rangeChangePercent: 2,
  status: 'ok',
}));

function history(range: MarketDataResponse['range']): MarketDataResponse {
  return {
    range,
    source: 'fixture',
    generatedAt: '2026-12-20T22:00:00.000Z',
    quotes: QUOTES,
    series: SERIES,
  };
}

const YAHOO_HEADERS = {
  'X-Data-Source': 'yahoo',
  'X-Data-Requested-Source': 'yahoo',
  'X-Data-Fallback': 'false',
  'X-Data-As-Of': '2026-12-18T21:00:03.000Z',
};
const FIXTURE_HEADERS = {
  'X-Data-Source': 'fixture',
  'X-Data-Requested-Source': 'fixture',
  'X-Data-Fallback': 'false',
  'X-Data-As-Of': '2025-03-31T20:00:00.000Z',
};
const FALLBACK_HEADERS = {
  'X-Data-Source': 'fixture',
  'X-Data-Requested-Source': 'yahoo',
  'X-Data-Fallback': 'true',
  'X-Data-As-Of': '2025-03-31T20:00:00.000Z',
};

type HeaderSet = Record<string, string>;

/** Routes mocked API calls; `perUrl` overrides the default headers for matching URLs. */
function mockApi(defaultHeaders: HeaderSet, perUrl: Record<string, HeaderSet> = {}) {
  const fn = vi.fn((input: string | URL | Request) => {
    const url = String(input);
    const headers =
      Object.entries(perUrl).find(([fragment]) => url.includes(fragment))?.[1] ?? defaultHeaders;
    let body: unknown;
    if (url.includes('/api/quotes')) {
      body = QUOTES;
    } else if (url.includes('range=last-7-days')) {
      body = history('last-7-days');
    } else {
      body = history('last-quarter');
    }
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers }));
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

function banner(): HTMLElement {
  return screen.getByRole('note');
}

describe('Data source indicator', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows Yahoo Finance data with a readable timestamp and no real-time claim', async () => {
    mockApi(YAHOO_HEADERS);
    render(<App />);
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);

    expect(within(banner()).getByText('Yahoo Finance Market Data')).toBeInTheDocument();
    expect(banner()).toHaveAttribute('data-source-kind', 'yahoo');
    expect(banner()).toHaveTextContent('Data as of Dec 18, 2026, 9:00 PM UTC');
    expect(banner()).toHaveTextContent(/delayed or end-of-day/i);
    expect(banner()).toHaveTextContent(/not guaranteed real-time/i);
    expect(banner()).not.toHaveTextContent(/synthetic/i);
  });

  it('shows Synthetic Demonstration Data in fixture mode', async () => {
    mockApi(FIXTURE_HEADERS);
    render(<App />);
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);

    expect(within(banner()).getByText('Synthetic Demonstration Data')).toBeInTheDocument();
    expect(banner()).toHaveAttribute('data-source-kind', 'fixture');
    expect(banner()).toHaveTextContent('Data as of Mar 31, 2025, 8:00 PM UTC');
    expect(banner()).not.toHaveTextContent(/yahoo/i);
  });

  it('shows the fallback message when Yahoo is unavailable', async () => {
    mockApi(FALLBACK_HEADERS);
    render(<App />);
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);

    expect(
      within(banner()).getByText('Yahoo Finance Unavailable: Showing Synthetic Data'),
    ).toBeInTheDocument();
    expect(banner()).toHaveAttribute('data-source-kind', 'fallback');
    expect(banner()).not.toHaveTextContent('Yahoo Finance Market Data');
  });

  it('does not assume live data when the metadata headers are missing', async () => {
    mockApi({});
    render(<App />);
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);

    expect(within(banner()).getByText('Data Source Unverified')).toBeInTheDocument();
    expect(banner()).toHaveAttribute('data-source-kind', 'unverified');
    expect(banner()).toHaveTextContent('Data timestamp unavailable');
    expect(banner()).not.toHaveTextContent('Yahoo Finance Market Data');
  });

  it('does not report Yahoo when the headers contradict each other', async () => {
    mockApi({ ...YAHOO_HEADERS, 'X-Data-Fallback': 'true' });
    render(<App />);
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
    expect(banner()).toHaveAttribute('data-source-kind', 'unverified');
  });

  it('shows an unverified source when the API call fails, and recovers on retry', async () => {
    const fn = vi.fn(() => Promise.resolve(new Response('{}', { status: 500 })));
    vi.stubGlobal('fetch', fn);
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to load market data/i);
    expect(banner()).toHaveAttribute('data-source-kind', 'unverified');

    mockApi(YAHOO_HEADERS);
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
    expect(banner()).toHaveAttribute('data-source-kind', 'yahoo');
  });

  it('updates the indicator when switching between the three dashboard views', async () => {
    mockApi(YAHOO_HEADERS, {
      'range=last-7-days': FALLBACK_HEADERS,
      'range=last-quarter': FIXTURE_HEADERS,
    });
    render(<App />);

    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
    expect(banner()).toHaveAttribute('data-source-kind', 'yahoo');

    await userEvent.click(screen.getByRole('button', { name: /last 7 days/i }));
    await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
    expect(banner()).toHaveAttribute('data-source-kind', 'fallback');
    expect(banner()).toHaveTextContent('Yahoo Finance Unavailable: Showing Synthetic Data');

    await userEvent.click(screen.getByRole('button', { name: /last quarter/i }));
    await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i);
    expect(banner()).toHaveAttribute('data-source-kind', 'fixture');

    await userEvent.click(screen.getByRole('button', { name: /current day/i }));
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
    expect(banner()).toHaveAttribute('data-source-kind', 'yahoo');
  });

  it('shows a neutral checking state, not the previous source, while a view loads', async () => {
    mockApi(YAHOO_HEADERS);
    render(<App />);
    expect(banner()).toHaveAttribute('data-source-kind', 'checking');
    expect(banner()).not.toHaveTextContent('Yahoo Finance Market Data');
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
  });
});
