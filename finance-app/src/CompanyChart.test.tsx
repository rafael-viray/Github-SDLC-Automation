import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import App from './App.tsx';
import type {
  CompanySeries,
  DateRangeKey,
  MarketDataResponse,
  StockQuote,
} from './types/market.ts';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const SYMBOLS = ['IBM', 'MSFT', 'ORCL', 'SAP', 'CRM'] as const;
type Symbol = (typeof SYMBOLS)[number];

const NAMES: Record<Symbol, string> = {
  IBM: 'IBM',
  MSFT: 'Microsoft',
  ORCL: 'Oracle',
  SAP: 'SAP',
  CRM: 'Salesforce',
};

/** Distinct, deterministic closing prices so each company and range is distinguishable. */
const CLOSES: Record<DateRangeKey, Record<Symbol, [number, number]>> = {
  'current-day': {
    IBM: [100, 101],
    MSFT: [200, 201],
    ORCL: [300, 301],
    SAP: [400, 401],
    CRM: [500, 501],
  },
  'last-7-days': {
    IBM: [100, 105], // +5.00%
    MSFT: [200, 210], // +5.00%
    ORCL: [150, 135], // -10.00%
    SAP: [250, 275], // +10.00%
    CRM: [300, 306], // +2.00%
  },
  'last-quarter': {
    IBM: [100, 120], // +20.00%
    MSFT: [200, 190], // -5.00%
    ORCL: [150, 165], // +10.00%
    SAP: [250, 300], // +20.00%
    CRM: [300, 261], // -13.00%
  },
};

const PRICES: Record<Symbol, number> = {
  IBM: 245.1,
  MSFT: 410.2,
  ORCL: 155.3,
  SAP: 230.4,
  CRM: 310.5,
};

function quote(symbol: Symbol): StockQuote {
  return {
    symbol,
    currency: 'USD',
    price: PRICES[symbol],
    previousClose: PRICES[symbol] - 1,
    change: 1,
    changePercent: 0.5,
    dayHigh: PRICES[symbol] + 2,
    dayLow: PRICES[symbol] - 2,
    volume: 1234567,
    asOf: '2026-12-18T21:00:03.000Z',
  };
}

const QUOTES: StockQuote[] = SYMBOLS.map(quote);

function seriesFor(range: DateRangeKey, symbol: Symbol): CompanySeries {
  const [first, last] = CLOSES[range][symbol];
  return {
    symbol,
    prices: [
      { date: '2026-12-10', close: first },
      { date: '2026-12-11', close: (first + last) / 2 },
      { date: '2026-12-18', close: last },
    ],
    rangeChangePercent: ((last - first) / first) * 100,
    status: 'ok',
  };
}

function history(
  range: DateRangeKey,
  mutate?: (series: CompanySeries[]) => CompanySeries[],
): MarketDataResponse {
  const series = SYMBOLS.map((symbol) => seriesFor(range, symbol));
  return {
    range,
    source: 'fixture',
    generatedAt: '2026-12-20T22:00:00.000Z',
    quotes: QUOTES,
    series: mutate ? mutate(series) : series,
  };
}

const FIXTURE_HEADERS: Record<string, string> = {
  'X-Data-Source': 'fixture',
  'X-Data-Requested-Source': 'fixture',
  'X-Data-Fallback': 'false',
  'X-Data-As-Of': '2026-12-18T21:00:03.000Z',
};
const YAHOO_HEADERS: Record<string, string> = {
  'X-Data-Source': 'yahoo',
  'X-Data-Requested-Source': 'yahoo',
  'X-Data-Fallback': 'false',
  'X-Data-As-Of': '2026-12-18T21:00:03.000Z',
};
const FALLBACK_HEADERS: Record<string, string> = {
  'X-Data-Source': 'fixture',
  'X-Data-Requested-Source': 'yahoo',
  'X-Data-Fallback': 'true',
  'X-Data-As-Of': '2026-12-18T21:00:03.000Z',
};

function respond(body: unknown, status = 200, headers = FIXTURE_HEADERS): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers }));
}

type Handler = (range: DateRangeKey) => Promise<Response>;

/** Mocks the API. `/api/quotes` always succeeds; `/api/history` is delegated to `onHistory`. */
function mockApi(onHistory: Handler = (range) => respond(history(range))) {
  const fn = vi.fn((input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('/api/quotes')) return respond(QUOTES);
    if (url.includes('range=last-7-days')) return onHistory('last-7-days');
    if (url.includes('range=last-quarter')) return onHistory('last-quarter');
    return onHistory('current-day');
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

function historyCalls(fn: ReturnType<typeof mockApi>): string[] {
  return fn.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/api/history'));
}

/** A promise the test resolves manually, to hold a request in the loading state. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function nav() {
  return screen.getByRole('navigation', { name: /dashboard views/i });
}
function rangeToggle() {
  return screen.getByRole('group', { name: /date range/i });
}
function companySelect() {
  return screen.getByRole('combobox', { name: /company/i });
}
function banner() {
  return screen.getByRole('note');
}
function chartTitle(company: Symbol, range: 'Last 7 Days' | 'Last Quarter') {
  return screen.getByRole('heading', {
    name: `${NAMES[company]} (${company}) Closing Price: ${range}`,
  });
}
function chartImage(company: Symbol, range: 'Last 7 Days' | 'Last Quarter', percent: string) {
  return screen.getByRole('img', {
    name: `${NAMES[company]} (${company}) Closing Price: ${range}. Performance ${percent}.`,
  });
}

/** Opens the Company Chart tab after the default Current Day dashboard has loaded. */
async function openCompanyChart() {
  render(<App />);
  await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
  await userEvent.click(within(nav()).getByRole('button', { name: 'Company Chart' }));
}

describe('Company Chart view', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('navigation and selector', () => {
    it('adds a fourth "Company Chart" tab after the three existing tabs', async () => {
      mockApi();
      render(<App />);
      await screen.findByLabelText(/IBM \(IBM\) stock summary/i);

      expect(
        within(nav())
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['Current Day', 'Last 7 Days', 'Last Quarter', 'Company Chart']);
    });

    it('marks the Company Chart tab as the current page when opened', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      const tab = within(nav()).getByRole('button', { name: 'Company Chart' });
      expect(tab).toHaveAttribute('aria-current', 'page');
      expect(within(nav()).getByRole('button', { name: 'Current Day' })).not.toHaveAttribute(
        'aria-current',
      );
    });

    it('lists all five companies in the selector', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      const options = within(companySelect()).getAllByRole('option');
      expect(options.map((o) => o.textContent)).toEqual([
        'IBM',
        'Microsoft',
        'Oracle',
        'SAP',
        'Salesforce',
      ]);
      expect(options.map((o) => (o as HTMLOptionElement).value)).toEqual([...SYMBOLS]);
    });

    it('selects IBM and Last 7 Days by default', async () => {
      const fetchMock = mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      expect(companySelect()).toHaveValue('IBM');
      expect(within(rangeToggle()).getByRole('button', { name: 'Last 7 Days' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      chartTitle('IBM', 'Last 7 Days');
      expect(historyCalls(fetchMock)).toEqual(['/api/history?range=last-7-days']);
    });

    it('shows the selected company summary card with price and performance', async () => {
      mockApi();
      await openCompanyChart();

      const card = await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      expect(card).toHaveTextContent('$245.10');
      expect(card).toHaveTextContent('7-day change:');
      expect(card).toHaveTextContent('+5.00%');
      expect(card).toHaveTextContent('Benchmark');
      expect(screen.getAllByRole('article')).toHaveLength(1);
    });
  });

  describe('selecting a company', () => {
    it('updates the chart and card when Microsoft is selected', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'MSFT');

      expect(companySelect()).toHaveValue('MSFT');
      chartTitle('MSFT', 'Last 7 Days');
      chartImage('MSFT', 'Last 7 Days', '+5.00%');
      const card = screen.getByLabelText(/Microsoft \(MSFT\) 7-day summary/i);
      expect(card).toHaveTextContent('$410.20');
      expect(card).not.toHaveTextContent('Benchmark');
      expect(screen.queryByLabelText(/IBM \(IBM\) 7-day summary/i)).not.toBeInTheDocument();
    });

    it.each([
      ['ORCL', 'Oracle', '$155.30', '-10.00%'],
      ['SAP', 'SAP', '$230.40', '+10.00%'],
      ['CRM', 'Salesforce', '$310.50', '+2.00%'],
    ] as const)(
      'selecting %s (%s) shows its price and performance',
      async (symbol, name, price, percent) => {
        mockApi();
        await openCompanyChart();
        await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

        await userEvent.selectOptions(companySelect(), symbol);

        chartTitle(symbol, 'Last 7 Days');
        chartImage(symbol, 'Last 7 Days', percent);
        const card = screen.getByLabelText(
          new RegExp(`${name} \\(${symbol}\\) 7-day summary`, 'i'),
        );
        expect(card).toHaveTextContent(price);
        expect(card).toHaveTextContent(percent);
      },
    );

    it('can cycle through every company and back to IBM', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      for (const symbol of ['MSFT', 'ORCL', 'SAP', 'CRM', 'IBM'] as const) {
        await userEvent.selectOptions(companySelect(), symbol);
        chartTitle(symbol, 'Last 7 Days');
      }
    });

    it("shows the selected company's percentage performance in the legend line", async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'ORCL');

      const legend = screen.getByText(/Daily closing price in USD/i);
      expect(legend).toHaveTextContent('Last 7 Days performance: -10.00%');
    });

    it('does not make additional API requests when the company changes', async () => {
      const fetchMock = mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      const callsBefore = fetchMock.mock.calls.length;

      for (const symbol of ['MSFT', 'ORCL', 'SAP', 'CRM', 'IBM'] as const) {
        await userEvent.selectOptions(companySelect(), symbol);
        chartTitle(symbol, 'Last 7 Days');
      }

      expect(fetchMock.mock.calls.length).toBe(callsBefore);
      expect(historyCalls(fetchMock)).toEqual(['/api/history?range=last-7-days']);
    });
  });

  describe('invalid company selections', () => {
    it('ignores an unknown symbol and keeps the current valid selection', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.selectOptions(companySelect(), 'ORCL');
      chartTitle('ORCL', 'Last 7 Days');

      fireEvent.change(companySelect(), { target: { value: 'AAPL' } });

      expect(companySelect()).toHaveValue('ORCL');
      chartTitle('ORCL', 'Last 7 Days');
      expect(screen.getByLabelText(/Oracle \(ORCL\) 7-day summary/i)).toBeInTheDocument();
    });

    it('ignores empty and injection-style values without crashing or fetching', async () => {
      const fetchMock = mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      const callsBefore = fetchMock.mock.calls.length;

      fireEvent.change(companySelect(), { target: { value: '' } });
      fireEvent.change(companySelect(), { target: { value: "IBM'; DROP TABLE x;--" } });
      fireEvent.change(companySelect(), { target: { value: '<script>alert(1)</script>' } });

      expect(companySelect()).toHaveValue('IBM');
      chartTitle('IBM', 'Last 7 Days');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(fetchMock.mock.calls.length).toBe(callsBefore);
    });

    it('never sends the selected symbol to the API', async () => {
      const fetchMock = mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.selectOptions(companySelect(), 'CRM');

      for (const call of fetchMock.mock.calls) {
        expect(String(call[0])).not.toMatch(/symbol=/i);
      }
    });
  });

  describe('date ranges', () => {
    it('loads Last Quarter data when the Last Quarter toggle is clicked', async () => {
      const fetchMock = mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));

      const card = await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i);
      expect(card).toHaveTextContent('Quarterly change:');
      expect(card).toHaveTextContent('+20.00%');
      chartTitle('IBM', 'Last Quarter');
      chartImage('IBM', 'Last Quarter', '+20.00%');
      expect(historyCalls(fetchMock)).toEqual([
        '/api/history?range=last-7-days',
        '/api/history?range=last-quarter',
      ]);
      expect(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(rangeToggle()).getByRole('button', { name: 'Last 7 Days' })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });

    it('can switch back from Last Quarter to Last 7 Days', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));
      await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i);

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last 7 Days' }));

      expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toHaveTextContent(
        '+5.00%',
      );
      chartTitle('IBM', 'Last 7 Days');
    });

    it('preserves the selected company when the range changes', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.selectOptions(companySelect(), 'CRM');
      chartTitle('CRM', 'Last 7 Days');

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));

      const card = await screen.findByLabelText(/Salesforce \(CRM\) Quarterly summary/i);
      expect(card).toHaveTextContent('-13.00%');
      expect(companySelect()).toHaveValue('CRM');
      chartTitle('CRM', 'Last Quarter');

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last 7 Days' }));
      expect(await screen.findByLabelText(/Salesforce \(CRM\) 7-day summary/i)).toBeInTheDocument();
      expect(companySelect()).toHaveValue('CRM');
    });

    it('works for every company in the Last Quarter range', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));
      await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i);

      const expected: Record<Symbol, string> = {
        IBM: '+20.00%',
        MSFT: '-5.00%',
        ORCL: '+10.00%',
        SAP: '+20.00%',
        CRM: '-13.00%',
      };
      for (const symbol of SYMBOLS) {
        await userEvent.selectOptions(companySelect(), symbol);
        chartTitle(symbol, 'Last Quarter');
        chartImage(symbol, 'Last Quarter', expected[symbol]);
      }
    });

    it('does not refetch when only the company changes after a range switch', async () => {
      const fetchMock = mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));
      await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i);
      const callsBefore = fetchMock.mock.calls.length;

      await userEvent.selectOptions(companySelect(), 'SAP');
      await userEvent.selectOptions(companySelect(), 'MSFT');

      expect(fetchMock.mock.calls.length).toBe(callsBefore);
    });

    it("never shows the previous range's data while the new range is loading", async () => {
      const quarter = deferred<Response>();
      mockApi((range) => (range === 'last-quarter' ? quarter.promise : respond(history(range))));
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));

      expect(screen.getByText(/loading company market data/i)).toBeInTheDocument();
      expect(screen.queryByLabelText(/IBM \(IBM\) 7-day summary/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /Closing Price/i })).not.toBeInTheDocument();
      // The controls stay usable during loading.
      expect(companySelect()).toBeEnabled();

      quarter.resolve(await respond(history('last-quarter')));
      expect(await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i)).toBeInTheDocument();
      expect(screen.queryByText(/loading company market data/i)).not.toBeInTheDocument();
    });

    it('ignores a late response for a range that is no longer selected', async () => {
      const slowQuarter = deferred<Response>();
      mockApi((range) =>
        range === 'last-quarter' ? slowQuarter.promise : respond(history(range)),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));
      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last 7 Days' }));
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      slowQuarter.resolve(await respond(history('last-quarter')));
      await waitFor(() => {
        expect(screen.queryByLabelText(/IBM \(IBM\) Quarterly summary/i)).not.toBeInTheDocument();
      });
      chartTitle('IBM', 'Last 7 Days');
    });
  });

  describe('loading, error and retry', () => {
    it('shows a loading state before data arrives', async () => {
      const pending = deferred<Response>();
      mockApi((range) => (range === 'last-7-days' ? pending.promise : respond(history(range))));
      render(<App />);
      await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
      await userEvent.click(within(nav()).getByRole('button', { name: 'Company Chart' }));

      const status = screen.getByRole('status');
      expect(status).toHaveTextContent(/loading company market data/i);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      // The selector is available while loading.
      expect(companySelect()).toHaveValue('IBM');

      pending.resolve(await respond(history('last-7-days')));
      expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();
    });

    it('shows an error with a Retry button when the API returns 500', async () => {
      mockApi((range) =>
        range === 'last-7-days' ? respond({ error: 'x' }, 500) : respond(history(range)),
      );
      await openCompanyChart();

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/unable to load company market data/i);
      expect(within(alert).getByRole('button', { name: /retry/i })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /Closing Price/i })).not.toBeInTheDocument();
    });

    it('shows a generic error when the network request rejects, without leaking details', async () => {
      const fetchMock = mockApi();
      fetchMock.mockImplementation((input) => {
        if (String(input).includes('/api/quotes')) return respond(QUOTES);
        return Promise.reject(new TypeError('connect ECONNREFUSED 10.0.0.1:3001'));
      });
      await openCompanyChart();

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/unable to load company market data/i);
      expect(alert).not.toHaveTextContent(/ECONNREFUSED|10\.0\.0\.1|TypeError/);
    });

    it('shows an error for a malformed response body', async () => {
      mockApi((range) =>
        range === 'last-7-days' ? respond({ unexpected: true }) : respond(history(range)),
      );
      await openCompanyChart();

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /unable to load company market data/i,
      );
    });

    it('recovers after Retry succeeds', async () => {
      let fail = true;
      const fetchMock = mockApi((range) =>
        range === 'last-7-days' && fail ? respond({ error: 'x' }, 500) : respond(history(range)),
      );
      await openCompanyChart();
      await screen.findByRole('alert');
      expect(historyCalls(fetchMock)).toHaveLength(1);

      fail = false;
      await userEvent.click(screen.getByRole('button', { name: /retry/i }));

      expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();
      chartTitle('IBM', 'Last 7 Days');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(historyCalls(fetchMock)).toHaveLength(2);
    });

    it('stays in the error state if Retry fails again, and can retry once more', async () => {
      let fail = true;
      const fetchMock = mockApi((range) =>
        range === 'last-7-days' && fail ? respond({ error: 'x' }, 500) : respond(history(range)),
      );
      await openCompanyChart();
      await screen.findByRole('alert');

      await userEvent.click(screen.getByRole('button', { name: /retry/i }));
      await waitFor(() => expect(historyCalls(fetchMock)).toHaveLength(2));
      expect(await screen.findByRole('alert')).toBeInTheDocument();

      fail = false;
      await userEvent.click(screen.getByRole('button', { name: /retry/i }));
      expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();
    });

    it('retries the Last Quarter request after a quarterly error and keeps the company', async () => {
      let fail = true;
      mockApi((range) =>
        range === 'last-quarter' && fail ? respond({ error: 'x' }, 500) : respond(history(range)),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.selectOptions(companySelect(), 'SAP');
      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));
      await screen.findByRole('alert');
      expect(companySelect()).toHaveValue('SAP');

      fail = false;
      await userEvent.click(screen.getByRole('button', { name: /retry/i }));

      expect(await screen.findByLabelText(/SAP \(SAP\) Quarterly summary/i)).toHaveTextContent(
        '+20.00%',
      );
    });

    it('can recover from an error by switching ranges', async () => {
      mockApi((range) =>
        range === 'last-7-days' ? respond({ error: 'x' }, 500) : respond(history(range)),
      );
      await openCompanyChart();
      await screen.findByRole('alert');

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));

      expect(await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('empty and invalid historical data', () => {
    it('shows an empty state when the API returns no data at all', async () => {
      mockApi((range) =>
        range === 'last-7-days'
          ? respond({ ...history(range), quotes: [], series: [] })
          : respond(history(range)),
      );
      await openCompanyChart();

      expect(await screen.findByText(/no historical data available/i)).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(/last 7 days data for IBM/i);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /Closing Price/i })).not.toBeInTheDocument();
    });

    it('shows an empty state when the selected company is missing from the response', async () => {
      mockApi((range) =>
        respond(history(range, (series) => series.filter((s) => s.symbol !== 'MSFT'))),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'MSFT');

      expect(screen.getByText(/no historical data available/i)).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(/for Microsoft/i);
      expect(companySelect()).toHaveValue('MSFT');
      expect(screen.queryByLabelText(/Microsoft \(MSFT\)/i)).not.toBeInTheDocument();
    });

    it("shows an empty state when the selected company's series failed (status: error)", async () => {
      mockApi((range) =>
        respond(
          history(range, (series) =>
            series.map((s) =>
              s.symbol === 'ORCL'
                ? { ...s, status: 'error', errorMessage: 'Unable to load data.' }
                : s,
            ),
          ),
        ),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'ORCL');

      expect(screen.getByText(/no historical data available/i)).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(/for Oracle/i);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows an empty state when every close is null', async () => {
      mockApi((range) =>
        respond(
          history(range, (series) =>
            series.map((s) =>
              s.symbol === 'SAP'
                ? { ...s, prices: s.prices.map((p) => ({ ...p, close: null })) }
                : s,
            ),
          ),
        ),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'SAP');

      expect(screen.getByText(/no historical data available/i)).toBeInTheDocument();
    });

    it('shows an empty state when the selected company has an empty price list', async () => {
      mockApi((range) =>
        respond(
          history(range, (series) =>
            series.map((s) => (s.symbol === 'CRM' ? { ...s, prices: [] } : s)),
          ),
        ),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'CRM');

      expect(screen.getByText(/no historical data available/i)).toBeInTheDocument();
    });

    it('still renders a company whose series has some missing closes', async () => {
      mockApi((range) =>
        respond(
          history(range, (series) =>
            series.map((s) =>
              s.symbol === 'IBM'
                ? {
                    ...s,
                    prices: [
                      { date: '2026-12-10', close: 100 },
                      { date: '2026-12-11', close: null },
                      { date: '2026-12-18', close: 110 },
                    ],
                  }
                : s,
            ),
          ),
        ),
      );
      await openCompanyChart();

      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      chartImage('IBM', 'Last 7 Days', '+10.00%');
    });

    it('only the affected company is empty; other companies still render', async () => {
      mockApi((range) =>
        respond(history(range, (series) => series.filter((s) => s.symbol !== 'MSFT'))),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'MSFT');
      expect(screen.getByText(/no historical data available/i)).toBeInTheDocument();

      await userEvent.selectOptions(companySelect(), 'SAP');
      expect(screen.getByLabelText(/SAP \(SAP\) 7-day summary/i)).toBeInTheDocument();
      expect(screen.queryByText(/no historical data available/i)).not.toBeInTheDocument();
    });

    it('renders placeholders and defaults to USD when the quote is missing', async () => {
      mockApi((range) => respond({ ...history(range), quotes: [] }));
      await openCompanyChart();

      const card = await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      expect(card).toHaveTextContent('—');
      expect(screen.getByText(/Daily closing price in USD/i)).toBeInTheDocument();
    });
  });

  describe('data-source banner and timestamp', () => {
    it('shows the fixture banner and Data as of timestamp', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      expect(within(banner()).getByText('Synthetic Demonstration Data')).toBeInTheDocument();
      expect(banner()).toHaveAttribute('data-source-kind', 'fixture');
      expect(banner()).toHaveTextContent('Data as of Dec 18, 2026, 9:00 PM UTC');
    });

    it('shows the Yahoo Finance banner without a real-time claim', async () => {
      mockApi((range) => respond(history(range), 200, YAHOO_HEADERS));
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      expect(within(banner()).getByText('Yahoo Finance Market Data')).toBeInTheDocument();
      expect(banner()).toHaveAttribute('data-source-kind', 'yahoo');
      expect(banner()).toHaveTextContent('Data as of Dec 18, 2026, 9:00 PM UTC');
      expect(banner()).toHaveTextContent(/not guaranteed real-time/i);
    });

    it('shows the fallback banner when Yahoo is unavailable', async () => {
      mockApi((range) => respond(history(range), 200, FALLBACK_HEADERS));
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      expect(banner()).toHaveAttribute('data-source-kind', 'fallback');
      expect(banner()).toHaveTextContent(/Yahoo Finance Unavailable: Showing Synthetic Data/i);
      expect(banner()).toHaveTextContent(/not real market prices/i);
    });

    it('reports an unverified source, never live data, when headers are missing', async () => {
      mockApi((range) => respond(history(range), 200, {}));
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      expect(banner()).toHaveAttribute('data-source-kind', 'unverified');
      expect(banner()).toHaveTextContent('Data timestamp unavailable');
      expect(banner()).not.toHaveTextContent(/Yahoo Finance Market Data/);
    });

    it('shows an unverified source when the request fails', async () => {
      mockApi((range) =>
        range === 'last-7-days' ? respond({ error: 'x' }, 500) : respond(history(range)),
      );
      await openCompanyChart();
      await screen.findByRole('alert');

      expect(banner()).toHaveAttribute('data-source-kind', 'unverified');
    });

    it('shows a checking state, not a stale source, while a range is loading', async () => {
      const quarter = deferred<Response>();
      mockApi((range) => (range === 'last-quarter' ? quarter.promise : respond(history(range))));
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      expect(banner()).toHaveAttribute('data-source-kind', 'fixture');

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));
      expect(banner()).toHaveAttribute('data-source-kind', 'checking');
      expect(banner()).toHaveTextContent(/checking data source/i);

      quarter.resolve(await respond(history('last-quarter'), 200, YAHOO_HEADERS));
      await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i);
      expect(banner()).toHaveAttribute('data-source-kind', 'yahoo');
    });

    it('keeps the banner and timestamp visible when the company changes', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);

      await userEvent.selectOptions(companySelect(), 'ORCL');

      expect(banner()).toHaveAttribute('data-source-kind', 'fixture');
      expect(banner()).toHaveTextContent('Data as of Dec 18, 2026, 9:00 PM UTC');
    });

    it('updates the timestamp to the newly loaded range', async () => {
      mockApi((range) =>
        respond(
          history(range),
          200,
          range === 'last-quarter'
            ? { ...FIXTURE_HEADERS, 'X-Data-As-Of': '2026-12-19T15:30:00.000Z' }
            : FIXTURE_HEADERS,
        ),
      );
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      expect(banner()).toHaveTextContent('Dec 18, 2026, 9:00 PM UTC');

      await userEvent.click(within(rangeToggle()).getByRole('button', { name: 'Last Quarter' }));
      await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i);

      expect(banner()).toHaveTextContent('Data as of Dec 19, 2026, 3:30 PM UTC');
    });
  });

  describe('existing dashboards are preserved', () => {
    it('Current Day, Last 7 Days and Last Quarter still render their dashboards', async () => {
      mockApi();
      render(<App />);

      // Current Day (default view)
      expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(5);
      expect(
        screen.getByRole('heading', { name: /daily percentage performance/i }),
      ).toBeInTheDocument();
      expect(within(nav()).getByRole('button', { name: 'Current Day' })).toHaveAttribute(
        'aria-current',
        'page',
      );

      // Last 7 Days
      await userEvent.click(within(nav()).getByRole('button', { name: 'Last 7 Days' }));
      expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(5);
      expect(
        screen.getByRole('heading', { name: /7-day normalized price performance/i }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

      // Last Quarter
      await userEvent.click(within(nav()).getByRole('button', { name: 'Last Quarter' }));
      expect(await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i)).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(5);
      expect(
        screen.getByRole('heading', { name: /quarterly normalized price performance/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('table', { name: /quarterly performance ranking/i }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    });

    it('can move between the Company Chart tab and every existing dashboard', async () => {
      mockApi();
      render(<App />);
      await screen.findByLabelText(/IBM \(IBM\) stock summary/i);

      await userEvent.click(within(nav()).getByRole('button', { name: 'Company Chart' }));
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      expect(companySelect()).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(1);

      await userEvent.click(within(nav()).getByRole('button', { name: 'Current Day' }));
      expect(await screen.findByLabelText(/IBM \(IBM\) stock summary/i)).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(5);
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

      await userEvent.click(within(nav()).getByRole('button', { name: 'Company Chart' }));
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.click(within(nav()).getByRole('button', { name: 'Last Quarter' }));
      expect(await screen.findByLabelText(/IBM \(IBM\) Quarterly summary/i)).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(5);
      expect(
        screen.getByRole('table', { name: /quarterly performance ranking/i }),
      ).toBeInTheDocument();

      await userEvent.click(within(nav()).getByRole('button', { name: 'Company Chart' }));
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.click(within(nav()).getByRole('button', { name: 'Last 7 Days' }));
      expect(await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i)).toBeInTheDocument();
      expect(screen.getAllByRole('article')).toHaveLength(5);
    });

    it('existing dashboards show all five companies, not just the Company Chart selection', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.selectOptions(companySelect(), 'MSFT');

      await userEvent.click(within(nav()).getByRole('button', { name: 'Last 7 Days' }));

      for (const symbol of SYMBOLS) {
        expect(
          await screen.findByLabelText(new RegExp(`\\(${symbol}\\) 7-day summary`, 'i')),
        ).toBeInTheDocument();
      }
    });

    it('resets the Company Chart view to IBM after leaving and returning', async () => {
      mockApi();
      await openCompanyChart();
      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      await userEvent.selectOptions(companySelect(), 'MSFT');

      await userEvent.click(within(nav()).getByRole('button', { name: 'Current Day' }));
      await screen.findByLabelText(/IBM \(IBM\) stock summary/i);
      await userEvent.click(within(nav()).getByRole('button', { name: 'Company Chart' }));

      await screen.findByLabelText(/IBM \(IBM\) 7-day summary/i);
      expect(companySelect()).toHaveValue('IBM');
    });
  });
});
