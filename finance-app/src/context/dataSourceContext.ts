import { createContext, useContext } from 'react';
import type { DataSourceInfo } from '../services/dataSource.ts';

/** `null` while the active view is still loading, so the indicator never shows a stale source. */
export type DataSourceState = DataSourceInfo | null;

export interface DataSourceContextValue {
  info: DataSourceState;
  report: (info: DataSourceState) => void;
}

export const DataSourceContext = createContext<DataSourceContextValue>({
  info: null,
  report: () => undefined,
});

export function useDataSourceContext(): DataSourceContextValue {
  return useContext(DataSourceContext);
}
