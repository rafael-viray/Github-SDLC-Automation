import { COMPANIES } from '../config/companies.ts';
import type { QuotesState } from '../hooks/useQuotes.ts';
import DashboardShell from './DashboardShell.tsx';
import { buildPerformanceData } from '../services/performance.ts';
import PerformanceChart from './PerformanceChart.tsx';
import StatusMessage from './StatusMessage.tsx';
import StockCard from './StockCard.tsx';

interface QuoteDashboardProps {
  viewLabel: string;
  chartTitle: string;
  yAxisLabel: string;
  state: QuotesState;
  onRetry: () => void;
}

/** Cards + chart layout driven by a loading/error/success state; reusable across date ranges. */
export default function QuoteDashboard({
  viewLabel,
  chartTitle,
  yAxisLabel,
  state,
  onRetry,
}: QuoteDashboardProps) {
  let content;
  if (state.status === 'loading') {
    content = <StatusMessage kind="loading" title="Loading market data…" />;
  } else if (state.status === 'error') {
    content = (
      <StatusMessage
        kind="error"
        title="Unable to load market data"
        message="The data service did not respond as expected. Please try again."
        onRetry={onRetry}
      />
    );
  } else if (state.quotes.length === 0) {
    content = (
      <StatusMessage
        kind="empty"
        title="No market data available"
        message="The data service returned no quotes."
      />
    );
  } else {
    const { quotes } = state;
    content = (
      <>
        <section aria-label="Stock summaries" className="card-grid">
          {COMPANIES.map((company) => (
            <StockCard
              key={company.symbol}
              company={company}
              quote={quotes.find((q) => q.symbol === company.symbol)}
            />
          ))}
        </section>
        <PerformanceChart
          title={chartTitle}
          yAxisLabel={yAxisLabel}
          data={buildPerformanceData(COMPANIES, quotes)}
        />
      </>
    );
  }

  return <DashboardShell viewLabel={viewLabel}>{content}</DashboardShell>;
}
