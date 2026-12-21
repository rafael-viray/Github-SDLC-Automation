import type { Company } from '../types/market.ts';
import type { RankedCompany } from '../services/transforms.ts';
import { formatSignedPercent, getTrend } from '../services/format.ts';

interface PerformanceRankingProps {
  title?: string;
  rankings: readonly RankedCompany[];
  companies: readonly Company[];
}

/** Table displaying company rankings sorted from highest to lowest quarterly return, highlighting IBM as benchmark. */
export default function PerformanceRanking({
  title = 'Quarterly Performance Ranking',
  rankings,
  companies,
}: PerformanceRankingProps) {
  const companyMap = new Map(companies.map((c) => [c.symbol, c]));

  return (
    <section className="panel" aria-labelledby="ranking-panel-title">
      <h2 id="ranking-panel-title" className="panel__title">
        {title}
      </h2>
      <div className="ranking-table-container">
        <table className="ranking-table" aria-label={title}>
          <thead>
            <tr>
              <th scope="col" className="ranking-table__th ranking-table__th--rank">
                Rank
              </th>
              <th scope="col" className="ranking-table__th">
                Company
              </th>
              <th scope="col" className="ranking-table__th ranking-table__th--symbol">
                Symbol
              </th>
              <th scope="col" className="ranking-table__th ranking-table__th--return">
                Quarterly Return
              </th>
            </tr>
          </thead>
          <tbody>
            {rankings.map((item) => {
              const company = companyMap.get(item.symbol);
              const isBenchmark = company?.isBenchmark ?? false;
              const name = company?.name ?? item.symbol;
              const trend = getTrend(item.percentChange);
              const trendSymbol = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '';

              return (
                <tr
                  key={item.symbol}
                  className={`ranking-table__row${isBenchmark ? ' ranking-table__row--benchmark' : ''}`}
                >
                  <td className="ranking-table__td ranking-table__td--rank">
                    {item.rank !== null ? `#${item.rank}` : '—'}
                  </td>
                  <td className="ranking-table__td ranking-table__td--name">
                    <span className="ranking-table__company-name">{name}</span>
                    {isBenchmark && <span className="badge ranking-table__badge">Benchmark</span>}
                  </td>
                  <td className="ranking-table__td ranking-table__td--symbol">{item.symbol}</td>
                  <td
                    className={`ranking-table__td ranking-table__td--return ranking-table__return--${trend}`}
                  >
                    <span aria-hidden="true">{trendSymbol}</span>{' '}
                    <span>{formatSignedPercent(item.percentChange)}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
