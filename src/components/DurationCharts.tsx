import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ChartView, Timescale } from '../types/modules';
import type { DailyPoint, MonthlyPoint, WeeklyPoint } from '../utils/meditationStats';

interface DurationChartsProps {
  daily: DailyPoint[];
  weekly: WeeklyPoint[];
  monthly: MonthlyPoint[];
  floorMinutes: number;
  timescale: Timescale;
  onTimescaleChange: (t: Timescale) => void;
  chartView: ChartView;
  onChartViewChange: (v: ChartView) => void;
}

const TIMESCALES: Array<{ id: Timescale; label: string }> = [
  { id: '14d', label: '14D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: 'Q1 (90D)' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
];

const VIEWS: Array<{ id: ChartView; label: string }> = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'cumulative', label: 'Cumulative' },
];

function DailyTooltip({
  active,
  payload,
  floorMinutes,
}: {
  active?: boolean;
  payload?: Array<{ payload: DailyPoint }>;
  floorMinutes: number;
}) {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">{d.label} ({d.date})</div>
      <div className="chart-tooltip-row">
        <span>Total duration</span>
        <span className="chart-tooltip-val tabular">{d.totalMinutes} min</span>
      </div>
      <div className="chart-tooltip-row">
        <span>7d rolling avg</span>
        <span className="chart-tooltip-val tabular">{d.rolling7Avg} min/d</span>
      </div>
      <div className="chart-tooltip-row">
        <span>Floor ({floorMinutes}m)</span>
        <span className="chart-tooltip-val">
          {d.metFloor ? 'Met' : d.anyPractice ? 'Partial sit' : 'Rest day'}
        </span>
      </div>
      {d.sessions.length > 0 && (
        <div className="chart-tooltip-sessions">
          {d.sessions.map((s) => {
            const timePart = s.startTime.match(/T(\d{2}:\d{2})/)?.[1] ?? '';
            return (
              <div key={s.id}>
                {timePart ? `${timePart} · ` : ''}
                {s.durationMinutes}m ({s.sourceName})
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function WeeklyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: WeeklyPoint }>;
}) {
  if (!active || !payload || !payload.length) return null;
  const w = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">Week of {w.label}</div>
      <div className="chart-tooltip-row">
        <span>Daily avg</span>
        <span className="chart-tooltip-val tabular">{w.avgMinutesPerDay} min/d</span>
      </div>
      <div className="chart-tooltip-row">
        <span>Total time</span>
        <span className="chart-tooltip-val tabular">
          {w.totalMinutes} min ({(w.totalMinutes / 60).toFixed(1)}h)
        </span>
      </div>
      <div className="chart-tooltip-row">
        <span>Floor consistency</span>
        <span className="chart-tooltip-val tabular">
          {w.daysMetFloor}/{w.daysTracked} days ({w.consistencyPct}%)
        </span>
      </div>
    </div>
  );
}

function MonthlyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MonthlyPoint }>;
}) {
  if (!active || !payload || !payload.length) return null;
  const m = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">{m.label}</div>
      <div className="chart-tooltip-row">
        <span>Total hours</span>
        <span className="chart-tooltip-val tabular">{m.totalHours} hrs</span>
      </div>
      <div className="chart-tooltip-row">
        <span>Daily avg</span>
        <span className="chart-tooltip-val tabular">{m.avgMinutesPerDay} min/d</span>
      </div>
      <div className="chart-tooltip-row">
        <span>Floor consistency</span>
        <span className="chart-tooltip-val tabular">
          {m.daysMetFloor}/{m.daysInWindow} days ({m.consistencyPct}%)
        </span>
      </div>
    </div>
  );
}

function CumulativeTooltip({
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
        <span>Cumulative</span>
        <span className="chart-tooltip-val tabular">{d.cumulativeHours} hrs</span>
      </div>
      <div className="chart-tooltip-row">
        <span>Total minutes</span>
        <span className="chart-tooltip-val tabular">{Math.round(d.cumulativeMinutes)} min</span>
      </div>
      <div className="chart-tooltip-row">
        <span>Day&apos;s sit</span>
        <span className="chart-tooltip-val tabular">{d.totalMinutes} min</span>
      </div>
    </div>
  );
}

export function DurationCharts({
  daily,
  weekly,
  monthly,
  floorMinutes,
  timescale,
  onTimescaleChange,
  chartView,
  onChartViewChange,
}: DurationChartsProps) {
  const subtitleMap: Record<ChartView, string> = {
    daily: `Daily minutes with 7-day rolling average vs ${floorMinutes}m floor`,
    weekly: `Weekly average minutes per day and floor consistency`,
    monthly: `Monthly total meditative hours across the selected window`,
    cumulative: `Cumulative hours of practice — every sit adds up`,
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Practice Duration</h2>
          <p className="card-subtitle">{subtitleMap[chartView]}</p>
        </div>

        <div className="controls-row">
          <div className="segmented" role="tablist" aria-label="Chart view">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={chartView === v.id}
                className={`segmented-btn ${chartView === v.id ? 'active' : ''}`}
                onClick={() => onChartViewChange(v.id)}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div className="segmented" role="tablist" aria-label="Timescale">
            {TIMESCALES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={timescale === t.id}
                className={`segmented-btn ${timescale === t.id ? 'active' : ''}`}
                onClick={() => onTimescaleChange(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ width: '100%', height: 300 }}>
        {chartView === 'daily' && (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={daily} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#ece8df" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={{ stroke: '#e8e3da' }}
                tickLine={false}
                minTickGap={26}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={false}
                tickLine={false}
                unit="m"
              />
              <Tooltip content={<DailyTooltip floorMinutes={floorMinutes} />} />
              <ReferenceLine
                y={floorMinutes}
                stroke="#3d6153"
                strokeDasharray="4 4"
                strokeOpacity={0.65}
              />
              <Bar dataKey="totalMinutes" radius={[4, 4, 0, 0]} maxBarSize={24}>
                {daily.map((entry) => (
                  <Cell
                    key={entry.date}
                    fill={
                      entry.metFloor
                        ? '#3d6153'
                        : entry.anyPractice
                          ? '#9cb9ab'
                          : '#ece8df'
                    }
                  />
                ))}
              </Bar>
              <Line
                type="monotone"
                dataKey="rolling7Avg"
                stroke="#a86b4c"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: '#a86b4c' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}

        {chartView === 'weekly' && (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={weekly} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#ece8df" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={{ stroke: '#e8e3da' }}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                yAxisId="min"
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={false}
                tickLine={false}
                unit="m"
              />
              <YAxis
                yAxisId="pct"
                orientation="right"
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={false}
                tickLine={false}
                unit="%"
              />
              <Tooltip content={<WeeklyTooltip />} />
              <ReferenceLine
                yAxisId="min"
                y={floorMinutes}
                stroke="#3d6153"
                strokeDasharray="4 4"
                strokeOpacity={0.65}
              />
              <Bar
                yAxisId="min"
                dataKey="avgMinutesPerDay"
                fill="#5c8373"
                radius={[5, 5, 0, 0]}
                maxBarSize={32}
              />
              <Line
                yAxisId="pct"
                type="monotone"
                dataKey="consistencyPct"
                stroke="#a86b4c"
                strokeWidth={2}
                dot={{ r: 3, fill: '#a86b4c' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}

        {chartView === 'monthly' && (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthly} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="#ece8df" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={{ stroke: '#e8e3da' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={false}
                tickLine={false}
                unit="h"
              />
              <Tooltip content={<MonthlyTooltip />} />
              <Bar dataKey="totalHours" fill="#3d6153" radius={[6, 6, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        )}

        {chartView === 'cumulative' && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={daily} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="mossFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3d6153" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#3d6153" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#ece8df" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={{ stroke: '#e8e3da' }}
                tickLine={false}
                minTickGap={26}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#8f897e' }}
                axisLine={false}
                tickLine={false}
                unit="h"
              />
              <Tooltip content={<CumulativeTooltip />} />
              <Area
                type="monotone"
                dataKey="cumulativeHours"
                stroke="#3d6153"
                strokeWidth={2}
                fill="url(#mossFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {chartView === 'daily' && (
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#3d6153' }} />
            Met {floorMinutes}m floor
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#9cb9ab' }} />
            Partial practice
          </span>
          <span className="legend-item">
            <span className="legend-line" style={{ background: '#a86b4c' }} />
            7-day rolling average
          </span>
        </div>
      )}

      {chartView === 'weekly' && (
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: '#5c8373' }} />
            Avg min / day
          </span>
          <span className="legend-item">
            <span className="legend-line" style={{ background: '#a86b4c' }} />
            % days meeting {floorMinutes}m floor
          </span>
        </div>
      )}
    </section>
  );
}
