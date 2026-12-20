import { useCallback, useEffect, useState } from 'react';
import { useDataSourceContext } from '../context/dataSourceContext.ts';
import { fetchHistoryWithSource } from '../services/apiClient.ts';
import { UNVERIFIED_DATA_SOURCE } from '../services/dataSource.ts';
import type { DateRangeKey, MarketDataResponse } from '../types/market.ts';

export type HistoryState =
  { status: 'loading' } | { status: 'error' } | { status: 'success'; data: MarketDataResponse };

/** Loads historical market data from the Express API for the specified range; `retry` reloads after a failure. */
export function useHistory(range: DateRangeKey): { state: HistoryState; retry: () => void } {
  const [state, setState] = useState<HistoryState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const { report } = useDataSourceContext();

  useEffect(() => {
    const controller = new AbortController();
    fetchHistoryWithSource(range, controller.signal)
      .then(({ data, dataSource }) => {
        setState({ status: 'success', data });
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
  }, [range, attempt, report]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  return { state, retry };
}
