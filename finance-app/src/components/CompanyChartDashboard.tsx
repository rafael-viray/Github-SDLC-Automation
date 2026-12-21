import { useState } from 'react';
import { useHistory } from '../hooks/useHistory.ts';
import {
  COMPANY_CHART_RANGES,
  DEFAULT_COMPANY,
  buildCompanyChartData,
  findCompanySeries,
  getCompanyPerformancePercent,
  resolveCompany,
} from '../services/companySelection.ts';
import type { CompanyChartRange, CompanyChartRangeOption } from '../services/companySelection.ts';
import type { Company } from '../types/market.ts';
import CompanyPerformanceChart from './CompanyPerformanceChart.tsx';
import CompanySelector from './CompanySelector.tsx';
import HistoricalStockCard from './HistoricalStockCard.tsx';
import StatusMessage from './StatusMessage.tsx';

interface CompanyChartPanelProps {
  company: Company;
  range: CompanyChartRangeOption;
}

/** Loads and renders one company/range. Remounted (via `key`) whenever the range changes. */
function CompanyChartPanel({ company, range }: CompanyChartPanelProps) {
  const { state, retry } = useHistory(range.key);

  if (state.status === 'loading') {
    return <StatusMessage kind="loading" title="Loading company market data…" />;
  }

  if (state.status === 'error') {
    return (
      <StatusMessage
        kind="error"
        title="Unable to load company market data"
        message="The data service did not respond as expected. Please try again."
        onRetry={retry}
      />
    );
  }

  const { data } = state;
  const quotes = data.quotes ?? [];
  const seriesList = data.series ?? [];
  const series = findCompanySeries(seriesList, company.symbol);
  const chartData = buildCompanyChartData(series);

  if (series === undefined || chartData.length === 0) {
    return (
      <StatusMessage
        kind="empty"
        title="No historical data available"
        message={`The data service returned no ${range.label.toLowerCase()} data for ${company.name}.`}
      />
    );
  }

  const quote = quotes.find((q) => q.symbol === company.symbol);

  return (
    <>
      <section aria-label="Selected company summary" className="card-grid card-grid--single">
        <HistoricalStockCard
          company={company}
          quote={quote}
          series={series}
          periodLabel={range.periodLabel}
        />
      </section>
      <CompanyPerformanceChart
        company={company}
        rangeLabel={range.label}
        currency={quote?.currency ?? 'USD'}
        data={chartData}
        percentChange={getCompanyPerformancePercent(series)}
      />
    </>
  );
}

/** Company Chart view: choose a company and range to see its closing-price history. */
export default function CompanyChartDashboard() {
  const [company, setCompany] = useState<Company>(DEFAULT_COMPANY);
  const [rangeKey, setRangeKey] = useState<CompanyChartRange>('last-7-days');
  const range = COMPANY_CHART_RANGES.find((r) => r.key === rangeKey) ?? COMPANY_CHART_RANGES[0]!;

  return (
    <>
      <CompanySelector
        selectedSymbol={company.symbol}
        // Unknown symbols are rejected: the current valid selection is kept.
        onCompanyChange={(symbol) => setCompany((current) => resolveCompany(symbol, current))}
        range={range.key}
        onRangeChange={setRangeKey}
      />
      {/* Keyed by range so a range switch remounts the panel and never shows stale data. */}
      <CompanyChartPanel key={range.key} company={company} range={range} />
    </>
  );
}
