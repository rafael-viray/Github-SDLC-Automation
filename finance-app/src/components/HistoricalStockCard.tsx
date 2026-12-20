import type { Company, CompanySeries, StockQuote } from '../types/market.ts';
import { formatCurrency, formatSignedPercent, formatVolume, getTrend } from '../services/format.ts';

interface HistoricalStockCardProps {
  company: Company;
  quote: StockQuote | undefined;
  series: CompanySeries | undefined;
  /** Period label prefix for the change line, e.g. "7-day" (default) or "Quarterly". */
  periodLabel?: string;
}

/** Summary card for one company showing historical performance. */
export default function HistoricalStockCard({
  company,
  quote,
  series,
  periodLabel = '7-day',
}: HistoricalStockCardProps) {
  const currency = quote?.currency ?? 'USD';
  const changePercent = series?.rangeChangePercent ?? null;
  const trend = getTrend(changePercent);
  const trendSymbol = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '';

  return (
    <article
      className={`stock-card${company.isBenchmark ? ' stock-card--benchmark' : ''}`}
      aria-label={`${company.name} (${company.symbol}) ${periodLabel} summary`}
    >
      <header className="stock-card__header">
        <div>
          <h3 className="stock-card__name">{company.name}</h3>
          <p className="stock-card__symbol">{company.symbol}</p>
        </div>
        {company.isBenchmark && <span className="badge">Benchmark</span>}
      </header>

      <p className="stock-card__price">{formatCurrency(quote?.price, currency)}</p>
      <p className={`stock-card__change stock-card__change--${trend}`}>
        <span aria-hidden="true">{trendSymbol}</span>{' '}
        <span className="stock-card__percent-label">{periodLabel} change:</span>{' '}
        <span className="stock-card__percent">{formatSignedPercent(changePercent)}</span>
      </p>

      <dl className="stock-card__stats">
        <div>
          <dt>Day high</dt>
          <dd>{formatCurrency(quote?.dayHigh, currency)}</dd>
        </div>
        <div>
          <dt>Day low</dt>
          <dd>{formatCurrency(quote?.dayLow, currency)}</dd>
        </div>
        <div>
          <dt>Volume</dt>
          <dd>{formatVolume(quote?.volume)}</dd>
        </div>
      </dl>
    </article>
  );
}
