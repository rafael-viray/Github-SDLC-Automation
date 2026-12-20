import { COMPANIES } from '../config/companies.ts';
import { useHistory } from '../hooks/useHistory.ts';
import { buildNormalizedChartData } from '../services/performance.ts';
import HistoricalStockCard from './HistoricalStockCard.tsx';
import MultiLinePerformanceChart from './MultiLinePerformanceChart.tsx';
import StatusMessage from './StatusMessage.tsx';

/** Last 7 Days dashboard view. */
export default function Last7DaysDashboard() {
  const { state, retry } = useHistory('last-7-days');

  if (state.status === 'loading') {
    return <StatusMessage kind="loading" title="Loading 7-day market data…" />;
  }

  if (state.status === 'error') {
    return (
      <StatusMessage
        kind="error"
        title="Unable to load 7-day market data"
        message="The data service did not respond as expected. Please try again."
        onRetry={retry}
      />
    );
  }

  const { data } = state;
  const quotes = data.quotes ?? [];
  const seriesList = data.series ?? [];

  if (quotes.length === 0 && seriesList.length === 0) {
    return (
      <StatusMessage
        kind="empty"
        title="No historical data available"
        message="The data service returned no data for the last 7 days."
      />
    );
  }

  const chartData = buildNormalizedChartData(seriesList);

  return (
    <>
      <section aria-label="Stock summaries" className="card-grid">
        {COMPANIES.map((company) => (
          <HistoricalStockCard
            key={company.symbol}
            company={company}
            quote={quotes.find((q) => q.symbol === company.symbol)}
            series={seriesList.find((s) => s.symbol === company.symbol)}
          />
        ))}
      </section>
      <MultiLinePerformanceChart
        title="7-Day Normalized Price Performance (Base 100)"
        yAxisLabel="Normalized Price (Base 100)"
        companies={COMPANIES}
        data={chartData}
      />
    </>
  );
}
