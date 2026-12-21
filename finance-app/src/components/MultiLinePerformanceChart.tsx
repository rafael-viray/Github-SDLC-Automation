import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Company } from '../types/market.ts';
import type { MultiLineChartPoint } from '../services/performance.ts';
import { formatChartDate } from '../services/performance.ts';

const IBM_COLOR = '#0f62fe'; // IBM Blue
const PEER_COLORS: Record<string, string> = {
  MSFT: '#8a3ffc', // Purple
  ORCL: '#ff832b', // Orange
  SAP: '#0072c3', // Cyan/Teal
  CRM: '#009d9a', // Teal/Green
};

interface MultiLinePerformanceChartProps {
  title: string;
  yAxisLabel: string;
  companies: readonly Company[];
  data: readonly MultiLineChartPoint[];
}

export default function MultiLinePerformanceChart({
  title,
  yAxisLabel,
  companies,
  data,
}: MultiLinePerformanceChartProps) {
  return (
    <section className="panel" aria-labelledby="historical-chart-title">
      <h2 id="historical-chart-title" className="panel__title">
        {title}
      </h2>
      <p className="panel__legend">
        <span className="legend-swatch legend-swatch--ibm" /> IBM (benchmark: bold line)
        <span className="legend-swatch legend-swatch--peer" /> Peers (normalized to 100 at start of
        period)
      </p>
      <div className="chart" role="img" aria-label={title}>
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
              tick={{ fill: '#525252', fontSize: 12 }}
              label={{
                value: yAxisLabel,
                angle: -90,
                position: 'insideLeft',
                style: { fill: '#525252', fontSize: 12, textAnchor: 'middle' },
              }}
            />
            <Tooltip
              labelFormatter={(label) => formatChartDate(String(label))}
              formatter={(value, name) => [
                typeof value === 'number' ? value.toFixed(2) : '—',
                name,
              ]}
            />
            <Legend verticalAlign="top" height={36} />
            <ReferenceLine y={100} stroke="#a8a8a8" strokeDasharray="3 3" />
            {companies.map((company) => {
              const isBenchmark = company.isBenchmark;
              const color = isBenchmark ? IBM_COLOR : (PEER_COLORS[company.symbol] ?? '#6f6f6f');
              return (
                <Line
                  key={company.symbol}
                  type="monotone"
                  dataKey={company.symbol}
                  name={company.isBenchmark ? `${company.name} (Benchmark)` : company.name}
                  stroke={color}
                  strokeWidth={isBenchmark ? 3.5 : 2}
                  dot={{ r: isBenchmark ? 4 : 3 }}
                  activeDot={{ r: isBenchmark ? 6 : 5 }}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
