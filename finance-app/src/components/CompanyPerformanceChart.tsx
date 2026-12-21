import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Company } from '../types/market.ts';
import type { CompanyChartPoint } from '../services/companySelection.ts';
import { formatCurrency, formatSignedPercent } from '../services/format.ts';
import { formatChartDate } from '../services/performance.ts';

const IBM_COLOR = '#0f62fe'; // IBM Blue
const PEER_COLOR = '#525252';

interface CompanyPerformanceChartProps {
  company: Company;
  /** Display label of the selected range, e.g. "Last Quarter". */
  rangeLabel: string;
  /** ISO currency code of the plotted closing prices. */
  currency: string;
  data: readonly CompanyChartPoint[];
  /** Percentage change over the range; `null` when not computable. */
  percentChange: number | null;
}

/** Line chart of one company's actual closing prices over the selected range. */
export default function CompanyPerformanceChart({
  company,
  rangeLabel,
  currency,
  data,
  percentChange,
}: CompanyPerformanceChartProps) {
  const title = `${company.name} (${company.symbol}) Closing Price: ${rangeLabel}`;
  const color = company.isBenchmark ? IBM_COLOR : PEER_COLOR;

  return (
    <section className="panel" aria-labelledby="company-chart-title">
      <h2 id="company-chart-title" className="panel__title">
        {title}
      </h2>
      <p className="panel__legend">
        Daily closing price in {currency}. {rangeLabel} performance:{' '}
        <strong>{formatSignedPercent(percentChange)}</strong>
      </p>
      <div
        className="chart"
        role="img"
        aria-label={`${title}. Performance ${formatSignedPercent(percentChange)}.`}
      >
        <ResponsiveContainer width="100%" height={360}>
          <LineChart data={[...data]} margin={{ top: 24, right: 24, bottom: 8, left: 8 }}>
            <CartesianGrid stroke="#e0e0e0" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatChartDate}
              tick={{ fill: '#161616', fontSize: 13 }}
            />
            <YAxis
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => formatCurrency(v, currency)}
              tick={{ fill: '#525252', fontSize: 12 }}
              width={72}
              label={{
                value: `Closing price (${currency})`,
                angle: -90,
                position: 'insideLeft',
                style: { fill: '#525252', fontSize: 12, textAnchor: 'middle' },
              }}
            />
            <Tooltip
              labelFormatter={(label) => formatChartDate(String(label))}
              formatter={(value) => [
                typeof value === 'number' ? formatCurrency(value, currency) : '—',
                'Close',
              ]}
            />
            <Line
              type="monotone"
              dataKey="close"
              name={`${company.name} close`}
              stroke={color}
              strokeWidth={3}
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
