import type { ReactNode } from 'react';
import type { DashboardViewKey } from '../types/market.ts';
import DataSourceBanner from './DataSourceBanner.tsx';

interface DashboardShellProps {
  /** Active view label, e.g. "Current Day". */
  viewLabel?: string;
  activeRange?: DashboardViewKey;
  onRangeChange?: (range: DashboardViewKey) => void;
  children: ReactNode;
}

/** Page frame (header, navigation tabs, data-source banner, content) shared by every dashboard view. */
export default function DashboardShell({
  viewLabel,
  activeRange,
  onRangeChange,
  children,
}: DashboardShellProps) {
  return (
    <div className="app">
      <header className="app__header">
        <div className="app__header-inner">
          <p className="app__eyebrow">IBM vs. enterprise software peers</p>
          <h1 className="app__title">IBM Finance Dashboard</h1>
          {onRangeChange ? (
            <nav className="app__nav" aria-label="Dashboard views">
              <button
                type="button"
                className={`app__nav-button${activeRange === 'current-day' ? ' app__nav-button--active' : ''}`}
                onClick={() => onRangeChange('current-day')}
                aria-current={activeRange === 'current-day' ? 'page' : undefined}
              >
                Current Day
              </button>
              <button
                type="button"
                className={`app__nav-button${activeRange === 'last-7-days' ? ' app__nav-button--active' : ''}`}
                onClick={() => onRangeChange('last-7-days')}
                aria-current={activeRange === 'last-7-days' ? 'page' : undefined}
              >
                Last 7 Days
              </button>
              <button
                type="button"
                className={`app__nav-button${activeRange === 'last-quarter' ? ' app__nav-button--active' : ''}`}
                onClick={() => onRangeChange('last-quarter')}
                aria-current={activeRange === 'last-quarter' ? 'page' : undefined}
              >
                Last Quarter
              </button>
              <button
                type="button"
                className={`app__nav-button${activeRange === 'company-chart' ? ' app__nav-button--active' : ''}`}
                onClick={() => onRangeChange('company-chart')}
                aria-current={activeRange === 'company-chart' ? 'page' : undefined}
              >
                Company Chart
              </button>
            </nav>
          ) : (
            viewLabel && <p className="app__view">{viewLabel}</p>
          )}
        </div>
      </header>
      <DataSourceBanner />
      <main className="app__main">{children}</main>
    </div>
  );
}
