import type { Company, StockQuote } from '../types/market.ts';
import {
  formatCurrency,
  formatSignedCurrency,
  formatSignedPercent,
  formatVolume,
  getTrend,
} from '../services/format.ts';

interface StockCardProps {
  company: Company;
  /** `undefined` when the API returned no quote for this company. */
  quote: StockQuote | undefined;
}

/** Reusable summary card for one company; independent of the selected date range. */
export default function StockCard({ company, quote }: StockCardProps) {
  const currency = quote?.currency ?? 'USD';
  const trend = getTrend(quote?.change);
  const trendSymbol = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '';

  return (
    <article
      className={`stock-card${company.isBenchmark ? ' stock-card--benchmark' : ''}`}
      aria-label={`${company.name} (${company.symbol}) stock summary`}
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
        <span>{formatSignedCurrency(quote?.change, currency)}</span>
        <span className="stock-card__percent">({formatSignedPercent(quote?.changePercent)})</span>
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
