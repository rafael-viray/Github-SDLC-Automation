import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import App from './App.tsx';
import type { CompanySeries, MarketDataResponse, StockQuote } from './types/market.ts';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function quote(symbol: string, price: number, changePercent: number): StockQuote {
  return {
    symbol,
    currency: 'USD',
    price,
    previousClose: price - 1,
    change: 1.25,
    changePercent,
    dayHigh: price + 2,
    dayLow: price - 2,
    volume: 1234567,
    asOf: '2025-03-31T20:00:00.000Z',
  };
}

const QUOTES = [
  quote('IBM', 245.1, 1.5),
  quote('MSFT', 400, -0.5),
  quote('ORCL', 150, 0.8),
  quote('SAP', 230, -1.2),
  quote('CRM', 300, 2.1),
];

const SERIES: CompanySeries[] = [
  {
    symbol: 'IBM',
    prices: [
      { date: '2025-03-24', close: 100 },
      { date: '2025-03-25', close: 105 },
    ],
    rangeChangePercent: 5.0,
    status: 'ok',
  },
  {
    symbol: 'MSFT',
    prices: [
      { date: '2025-03-24', close: 200 },
      { date: '2025-03-25', close: 210 },
    ],
    rangeChangePercent: 5.0,
    status: 'ok',
  },
  {
    symbol: 'ORCL',
    prices: [
      { date: '2025-03-24', close: 150 },
      { date: '2025-03-25', close: 145 },
    ],
    rangeChangePercent: -3.33,
    status: 'ok',
  },
  {
    symbol: 'SAP',
    prices: [
      { date: '2025-03-24', close: 250 },
      { date: '2025-03-25', close: 260 },
    ],
    rangeChangePercent: 4.0,
    status: 'ok',
  },
  {
    symbol: 'CRM',
    prices: [
      { date: '2025-03-24', close: 300 },
      { date: '2025-03-25', close: 290 },
    ],
    rangeChangePercent: -3.33,
    status: 'ok',
  },
];

const HISTORY_DATA: MarketDataResponse = {
  range: 'last-7-days',
  source: 'fixture',
  generatedAt: '2025-03-31T20:00:00.000Z',
  quotes: QUOTES,
  series: SERIES,
};

const QUARTER_SERIES: CompanySeries[] = [
  {
    symbol: 'IBM',
    prices: [
      { date: '2025-01-02', close: 100 },
      { date: '2025-03-31', close: 112 },
    ],
    rangeChangePercent: 12.0,
    status: 'ok',
  },
  {
    symbol: 'MSFT',
    prices: [
      { date: '2025-01-02', close: 200 },
      { date: '2025-03-31', close: 212 },
    ],
    rangeChangePercent: 6.0,
    status: 'ok',
  },
  {
    symbol: 'ORCL',
    prices: [
      { date: '2025-01-02', close: 150 },
      { date: '2025-03-31', close: 144 },
    ],
    rangeChangePercent: -4.0,
    status: 'ok',
  },
  {
    symbol: 'SAP',
    prices: [
      { date: '2025-01-02', close: 250 },
      { date: '2025-03-31', close: 272.5 },
    ],
    rangeChangePercent: 9.0,
    status: 'ok',
  },
  {
    symbol: 'CRM',
    prices: [
      { date: '2025-01-02', close: 300 },
      { date: '2025-03-31', close: 276 },
    ],
    rangeChangePercent: -8.0,
    status: 'ok',
  },
];

const QUARTER_DATA: MarketDataResponse = {
  range: 'last-quarter',
  source: 'fixture',
  generatedAt: '2025-03-31T20:00:00.000Z',
  quotes: QUOTES,
  series: QUARTER_SERIES,
};

function mockFetch(impl: (url: string | URL | Request) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal('fetch', fn);
  return fn;
}

const FIXTURE_HEADERS: Record<string, string> = {
  'X-Data-Source': 'fixture',
  'X-Data-Requested-Source': 'fixture',
  'X-Data-Fallback': 'false',
  'X-Data-As-Of': '2025-03-31T20:00:00.000Z',
};

/** Mock API response; defaults to the headers the server sends in fixture mode. */
function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = FIXTURE_HEADERS,
): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers }));
}

describe('Dashboard and navigation', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a loading state, then five stock cards with the fixture data label', async () => {
    const fetchMock = mockFetch(() => json(QUOTES));
    render(<App />);

    expect(screen.getByText(/loading market data/i)).toBeInTheDocument();
    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledWith('/api/quotes', expect.anything());
    expect(screen.getAllByRole('article')).toHaveLength(5);
    expect(screen.getByText('Synthetic Demonstration Data')).toBeInTheDocument();
    expect(screen.getByText('Benchmark')).toBeInTheDocument();
    expect(screen.getByText('$245.10')).toBeInTheDocument();
    expect(screen.getAllByText('1,234,567').length).toBe(5);
    expect(
      screen.getByRole('heading', { name: /daily percentage performance/i }),
    ).toBeInTheDocument();
  });

  it('shows an empty state when no quotes are returned', async () => {
    mockFetch(() => json([]));
    render(<App />);
    expect(await screen.findByText(/no market data available/i)).toBeInTheDocument();
  });

  it('shows an error state and retries', async () => {
    const fetchMock = mockFetch(() => json({ error: 'x' }, 500));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to load market data/i);

    fetchMock.mockImplementation(() => json(QUOTES));
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findAllByRole('article')).toHaveLength(5);
  });

  it('navigates to Last 7 Days dashboard, displays 7-day performance and multi-line chart', async () => {
    const fetchMock = mockFetch((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-7-days')) {
        return json(HISTORY_DATA);
      }
      return json(QUOTES);
    });

    render(<App />);

    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();

    const last7DaysButton = screen.getByRole('button', { name: /last 7 days/i });
    await userEvent.click(last7DaysButton);

    expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledWith('/api/history?range=last-7-days', expect.anything());
    expect(screen.getAllByRole('article')).toHaveLength(5);
    expect(screen.getByText('Synthetic Demonstration Data')).toBeInTheDocument();
    expect(screen.getByText('Benchmark')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /7-day normalized price performance/i }),
    ).toBeInTheDocument();

    // Verify navigating back to Current Day
    const currentDayButton = screen.getByRole('button', { name: /current day/i });
    await userEvent.click(currentDayButton);
    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /daily percentage performance/i }),
    ).toBeInTheDocument();
  });

  it('handles empty and error states in Last 7 Days view', async () => {
    const fetchMock = mockFetch((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-7-days')) {
        return json({
          range: 'last-7-days',
          source: 'fixture',
          generatedAt: '',
          quotes: [],
          series: [],
        });
      }
      return json(QUOTES);
    });

    render(<App />);
    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /last 7 days/i }));
    expect(await screen.findByText(/no historical data available/i)).toBeInTheDocument();

    // Test error and retry
    fetchMock.mockImplementation((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-7-days')) {
        return json({ error: 'fail' }, 500);
      }
      return json(QUOTES);
    });

    // Re-render or switch tab to trigger reload
    await userEvent.click(screen.getByRole('button', { name: /current day/i }));
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
    await userEvent.click(screen.getByRole('button', { name: /last 7 days/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to load 7-day market data/i);

    fetchMock.mockImplementation((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-7-days')) {
        return json(HISTORY_DATA);
      }
      return json(QUOTES);
    });

    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();
  });

  it('navigates to Last Quarter dashboard, displays quarterly cards, historical chart, and performance ranking', async () => {
    const fetchMock = mockFetch((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-quarter')) {
        return json(QUARTER_DATA);
      }
      return json(QUOTES);
    });

    render(<App />);

    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();

    const lastQuarterButton = screen.getByRole('button', { name: /last quarter/i });
    await userEvent.click(lastQuarterButton);

    expect(await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i)).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledWith('/api/history?range=last-quarter', expect.anything());
    expect(screen.getAllByRole('article')).toHaveLength(5);
    expect(screen.getByText('Synthetic Demonstration Data')).toBeInTheDocument();
    expect(screen.getAllByText('Benchmark').length).toBeGreaterThanOrEqual(1);

    // Chart header
    expect(
      screen.getByRole('heading', { name: /quarterly normalized price performance/i }),
    ).toBeInTheDocument();

    // Performance Ranking table
    expect(
      screen.getByRole('heading', { name: /quarterly performance ranking/i }),
    ).toBeInTheDocument();

    const rankingTable = screen.getByRole('table', { name: /quarterly performance ranking/i });
    expect(rankingTable).toBeInTheDocument();

    // Check rows in ranking table: IBM (+12%), SAP (+9%), MSFT (+6%), ORCL (-4%), CRM (-8%)
    const rows = screen.getAllByRole('row');
    // 1 header row + 5 company rows = 6 rows
    expect(rows).toHaveLength(6);
    expect(rows[1]).toHaveTextContent('#1');
    expect(rows[1]).toHaveTextContent('IBM');
    expect(rows[1]).toHaveTextContent('+12.00%');

    expect(rows[2]).toHaveTextContent('#2');
    expect(rows[2]).toHaveTextContent('SAP');
    expect(rows[2]).toHaveTextContent('+9.00%');

    expect(rows[3]).toHaveTextContent('#3');
    expect(rows[3]).toHaveTextContent('Microsoft');
    expect(rows[3]).toHaveTextContent('+6.00%');

    expect(rows[4]).toHaveTextContent('#4');
    expect(rows[4]).toHaveTextContent('Oracle');
    expect(rows[4]).toHaveTextContent('-4.00%');

    expect(rows[5]).toHaveTextContent('#5');
    expect(rows[5]).toHaveTextContent('Salesforce');
    expect(rows[5]).toHaveTextContent('-8.00%');
  });

  it('navigates seamlessly across all three views (Current Day, Last 7 Days, Last Quarter)', async () => {
    mockFetch((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-quarter')) {
        return json(QUARTER_DATA);
      }
      if (urlStr.includes('/api/history?range=last-7-days')) {
        return json(HISTORY_DATA);
      }
      return json(QUOTES);
    });

    render(<App />);

    // 1. Current Day view
    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /current day/i })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: /last 7 days/i })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByRole('button', { name: /last quarter/i })).not.toHaveAttribute(
      'aria-current',
    );

    // 2. Navigate to Last 7 Days
    await userEvent.click(screen.getByRole('button', { name: /last 7 days/i }));
    expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /last 7 days/i })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // 3. Navigate to Last Quarter
    await userEvent.click(screen.getByRole('button', { name: /last quarter/i }));
    expect(await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /last quarter/i })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByRole('table', { name: /quarterly performance ranking/i }),
    ).toBeInTheDocument();

    // 4. Navigate back to Current Day
    await userEvent.click(screen.getByRole('button', { name: /current day/i }));
    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /current day/i })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('handles empty and error states in Last Quarter view', async () => {
    const fetchMock = mockFetch((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-quarter')) {
        return json({
          range: 'last-quarter',
          source: 'fixture',
          generatedAt: '',
          quotes: [],
          series: [],
        });
      }
      return json(QUOTES);
    });

    render(<App />);
    expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /last quarter/i }));
    expect(await screen.findByText(/no historical data available/i)).toBeInTheDocument();

    // Test error and retry
    fetchMock.mockImplementation((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-quarter')) {
        return json({ error: 'fail' }, 500);
      }
      return json(QUOTES);
    });

    await userEvent.click(screen.getByRole('button', { name: /current day/i }));
    await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
    await userEvent.click(screen.getByRole('button', { name: /last quarter/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /unable to load quarterly market data/i,
    );

    fetchMock.mockImplementation((url) => {
      const urlStr = String(url);
      if (urlStr.includes('/api/history?range=last-quarter')) {
        return json(QUARTER_DATA);
      }
      return json(QUOTES);
    });

    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i)).toBeInTheDocument();
  });
});
