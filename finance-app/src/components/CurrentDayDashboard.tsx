import { COMPANIES } from '../config/companies.ts';
import { useQuotes } from '../hooks/useQuotes.ts';
import { buildPerformanceData } from '../services/performance.ts';
import PerformanceChart from './PerformanceChart.tsx';
import StatusMessage from './StatusMessage.tsx';
import StockCard from './StockCard.tsx';

/** Current Day view content: live quotes from `GET /api/quotes`. */
export default function CurrentDayDashboard() {
  const { state, retry } = useQuotes();

  if (state.status === 'loading') {
    return <StatusMessage kind="loading" title="Loading market data…" />;
  }

  if (state.status === 'error') {
    return (
      <StatusMessage
        kind="error"
        title="Unable to load market data"
        message="The data service did not respond as expected. Please try again."
        onRetry={retry}
      />
    );
  }

  const { quotes } = state;
  if (quotes.length === 0) {
    return (
      <StatusMessage
        kind="empty"
        title="No market data available"
        message="The data service returned no quotes."
      />
    );
  }

  return (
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
        title="Daily percentage performance"
        yAxisLabel="Daily change (%)"
        data={buildPerformanceData(COMPANIES, quotes)}
      />
    </>
  );
}
