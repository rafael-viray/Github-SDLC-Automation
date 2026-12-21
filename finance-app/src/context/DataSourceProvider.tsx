import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { DataSourceContext } from './dataSourceContext.ts';
import type { DataSourceState } from './dataSourceContext.ts';

/** Holds the data source reported by whichever dashboard view is currently loaded. */
export default function DataSourceProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<DataSourceState>(null);
  const value = useMemo(() => ({ info, report: setInfo }), [info]);
  return <DataSourceContext.Provider value={value}>{children}</DataSourceContext.Provider>;
}
