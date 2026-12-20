import { useCallback, useEffect, useState } from 'react';
import { useDataSourceContext } from '../context/dataSourceContext.ts';
import { fetchQuotesWithSource } from '../services/apiClient.ts';
import { UNVERIFIED_DATA_SOURCE } from '../services/dataSource.ts';
import type { StockQuote } from '../types/market.ts';

export type QuotesState =
  { status: 'loading' } | { status: 'error' } | { status: 'success'; quotes: StockQuote[] };

/** Loads current quotes from the Express API; `retry` reloads after a failure. */
export function useQuotes(): { state: QuotesState; retry: () => void } {
  const [state, setState] = useState<QuotesState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { report } = useDataSourceContext();

  useEffect(() => {
    const controller = new AbortController();
    fetchQuotesWithSource(controller.signal)
      .then(({ data, dataSource }) => {
        setState({ status: 'success', quotes: data });
        report(dataSource);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setState({ status: 'error' });
        report(UNVERIFIED_DATA_SOURCE);
      });
    return () => {
      controller.abort();
      // Never leave the previous view's source on screen while the next view loads.
      report(null);
    };
  }, [attempt, report]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  return { state, retry };
}
