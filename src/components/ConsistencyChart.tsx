import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyPoint } from '../utils/meditationStats';

interface ConsistencyChartProps {
  daily: DailyPoint[];
  floorMinutes: number;
}

function ConsistencyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: DailyPoint }>;
}) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">{d.label} ({d.date})</div>
      <div className="chart-tooltip-row">
        <span>30d floor consistency</span>
        <span className="chart-tooltip-val tabular">{d.rolling30Consistency}%</span>
      </div>
      <div className="chart-tooltip-row">
        <span>7d floor consistency</span>
        <span className="chart-tooltip-val tabular">{d.rolling7Consistency}%</span>
      </div>
      <div className="chart-tooltip-row">
        <span>7d showed up (&gt;0m)</span>
        <span className="chart-tooltip-val tabular">{d.rolling7AnyRate}%</span>
      </div>
    </div>
  );
}

export function ConsistencyChart({ daily, floorMinutes }: ConsistencyChartProps) {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Rolling Consistency</h2>
          <p className="card-subtitle">
            % of days meeting {floorMinutes}m floor vs showing up at all — no streak resets
          </p>
        </div>
      </div>

      <div style={{ width: '100%', height: 230 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={daily} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
            <CartesianGrid stroke="#ece8df" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#8f897e' }}
              axisLine={{ stroke: '#e8e3da' }}
              tickLine={false}
              minTickGap={28}
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={{ fontSize: 11, fill: '#8f897e' }}
              axisLine={false}
              tickLine={false}
              unit="%"
            />
            <Tooltip content={<ConsistencyTooltip />} />
            <Line
              type="monotone"
              dataKey="rolling30Consistency"
              stroke="#3d6153"
              strokeWidth={2.5}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="rolling7Consistency"
              stroke="#a86b4c"
              strokeWidth={1.6}
              strokeOpacity={0.8}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="rolling7AnyRate"
              stroke="#9cb9ab"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-line" style={{ background: '#3d6153' }} />
          30d floor ({floorMinutes}m)
        </span>
        <span className="legend-item">
          <span className="legend-line" style={{ background: '#a86b4c' }} />
          7d floor
        </span>
        <span className="legend-item">
          <span className="legend-line" style={{ background: '#9cb9ab' }} />
          7d any sit (&gt;0m)
        </span>
      </div>
    </section>
  );
}
