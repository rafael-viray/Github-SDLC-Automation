import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PerformancePoint } from '../services/performance.ts';
import { formatSignedPercent } from '../services/format.ts';

const IBM_BLUE = '#0f62fe';
const PEER_GRAY = '#6f6f6f';

interface PerformanceChartProps {
  title: string;
  /** Describes the measured period for the axis label, e.g. "Daily change (%)". */
  yAxisLabel: string;
  data: readonly PerformancePoint[];
}

/** Reusable bar chart comparing percentage performance across companies. */
export default function PerformanceChart({ title, yAxisLabel, data }: PerformanceChartProps) {
  const summary = data.map((d) => `${d.symbol} ${formatSignedPercent(d.percent)}`).join(', ');

  return (
    <section className="panel" aria-labelledby="performance-chart-title">
      <h2 id="performance-chart-title" className="panel__title">
        {title}
      </h2>
      <p className="panel__legend">
        <span className="legend-swatch legend-swatch--ibm" /> IBM (benchmark)
        <span className="legend-swatch legend-swatch--peer" /> Peers
      </p>
      <div className="chart" role="img" aria-label={`${title}: ${summary}`}>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={[...data]} margin={{ top: 24, right: 16, bottom: 8, left: 8 }}>
            <CartesianGrid stroke="#e0e0e0" vertical={false} />
            <XAxis dataKey="symbol" tick={{ fill: '#161616', fontSize: 13 }} />
            <YAxis
              tickFormatter={(v: number) => `${v}%`}
              tick={{ fill: '#525252', fontSize: 12 }}
              label={{
                value: yAxisLabel,
                angle: -90,
                position: 'insideLeft',
                style: { fill: '#525252', fontSize: 12, textAnchor: 'middle' },
              }}
            />
            <Tooltip formatter={(v) => formatSignedPercent(Number(v))} />
            <ReferenceLine y={0} stroke="#161616" />
            <Bar dataKey="percent" name={yAxisLabel} maxBarSize={72}>
              {data.map((d) => (
                <Cell key={d.symbol} fill={d.isBenchmark ? IBM_BLUE : PEER_GRAY} />
              ))}
              <LabelList
                dataKey="percent"
                position="top"
                formatter={(v) => formatSignedPercent(Number(v))}
                style={{ fill: '#161616', fontSize: 12 }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
