import { COMPANIES } from '../config/companies.ts';
import { useHistory } from '../hooks/useHistory.ts';
import { buildNormalizedChartData } from '../services/performance.ts';
import { rankSeriesByPerformance } from '../services/transforms.ts';
import HistoricalStockCard from './HistoricalStockCard.tsx';
import MultiLinePerformanceChart from './MultiLinePerformanceChart.tsx';
import PerformanceRanking from './PerformanceRanking.tsx';
import StatusMessage from './StatusMessage.tsx';

/** Last Quarter dashboard view. */
export default function LastQuarterDashboard() {
  const { state, retry } = useHistory('last-quarter');

  if (state.status === 'loading') {
    return <StatusMessage kind="loading" title="Loading quarterly market data…" />;
  }

  if (state.status === 'error') {
    return (
      <StatusMessage
        kind="error"
        title="Unable to load quarterly market data"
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
        message="The data service returned no data for the last quarter."
      />
    );
  }

  const chartData = buildNormalizedChartData(seriesList);
  const rankings = rankSeriesByPerformance(seriesList);

  return (
    <>
      <section aria-label="Stock summaries" className="card-grid">
        {COMPANIES.map((company) => (
          <HistoricalStockCard
            key={company.symbol}
            company={company}
            quote={quotes.find((q) => q.symbol === company.symbol)}
            series={seriesList.find((s) => s.symbol === company.symbol)}
            periodLabel="Quarterly"
          />
        ))}
      </section>
      <MultiLinePerformanceChart
        title="Quarterly Normalized Price Performance (Base 100)"
        yAxisLabel="Normalized Price (Base 100)"
        companies={COMPANIES}
        data={chartData}
      />
      <PerformanceRanking
        title="Quarterly Performance Ranking"
        rankings={rankings}
        companies={COMPANIES}
      />
    </>
  );
}
