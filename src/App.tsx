import { useEffect, useMemo, useState } from 'react';
import { Activity, Plus, Upload } from 'lucide-react';
import { CalmHeatmap } from './components/CalmHeatmap';
import { ConsistencyChart } from './components/ConsistencyChart';
import { DurationCharts } from './components/DurationCharts';
import { ImportModal } from './components/ImportModal';
import { QuickLogModal } from './components/QuickLogModal';
import {
  MODULES,
  type ChartView,
  type MeditationDataset,
  type MeditationSession,
  type Timescale,
} from './types/modules';
import {
  buildDailySeries,
  buildMonthlySeries,
  buildWeeklySeries,
  computeSummary,
  computeTimeOfDayBuckets,
  sliceByTimescale,
} from './utils/meditationStats';

const STORAGE_KEY = 'vish-dash:meditation:v1';

export function App() {
  const [dataset, setDataset] = useState<MeditationDataset | null>(null);
  const [floorMinutes, setFloorMinutes] = useState<number>(30);
  const [timescale, setTimescale] = useState<Timescale>('90d');
  const [chartView, setChartView] = useState<ChartView>('daily');
  const [showImport, setShowImport] = useState(false);
  const [showQuickLog, setShowQuickLog] = useState(false);

  async function loadRepoData() {
    const res = await fetch('./data/meditation.json');
    const json = (await res.json()) as MeditationDataset;
    setDataset(json);
    setFloorMinutes(json.dailyFloorMinutes || 30);
  }

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as MeditationDataset;
        if (Array.isArray(parsed.sessions)) {
          setDataset(parsed);
          setFloorMinutes(parsed.dailyFloorMinutes || 30);
          return;
        }
      } catch {
        // Fall through to repo JSON
      }
    }
    void loadRepoData();
  }, []);

  function persistDataset(next: MeditationDataset) {
    setDataset(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues for massive histories
    }
  }

  function handleImport(imported: MeditationDataset) {
    persistDataset(imported);
    setFloorMinutes(imported.dailyFloorMinutes || 30);
  }

  function handleResetToRepo() {
    localStorage.removeItem(STORAGE_KEY);
    void loadRepoData();
    setShowImport(false);
  }

  function handleAddSession(session: MeditationSession) {
    if (!dataset) return;
    const next: MeditationDataset = {
      ...dataset,
      source: dataset.source === 'apple-health' ? 'mixed' : dataset.source,
      isSample: false,
      updatedAt: new Date().toISOString(),
      dailyFloorMinutes: floorMinutes,
      sessions: [...dataset.sessions, session],
    };
    persistDataset(next);
  }

  const allDaily = useMemo(
    () => (dataset ? buildDailySeries(dataset.sessions, floorMinutes) : []),
    [dataset, floorMinutes]
  );

  const rangeDaily = useMemo(
    () => sliceByTimescale(allDaily, timescale),
    [allDaily, timescale]
  );

  const weekly = useMemo(() => buildWeeklySeries(rangeDaily), [rangeDaily]);
  const monthly = useMemo(() => buildMonthlySeries(rangeDaily), [rangeDaily]);
  const summary = useMemo(() => computeSummary(allDaily, rangeDaily), [allDaily, rangeDaily]);
  const timeOfDay = useMemo(() => computeTimeOfDayBuckets(rangeDaily), [rangeDaily]);

  const recentSessions = useMemo(() => {
    if (!dataset) return [];
    return [...dataset.sessions]
      .sort((a, b) => b.startTime.localeCompare(a.startTime))
      .slice(0, 5);
  }, [dataset]);

  if (!dataset) {
    return (
      <div className="app-shell">
        <p style={{ color: 'var(--ink-muted)', fontSize: 14 }}>Loading practice data…</p>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1 className="brand-title">vish-dash</h1>
          <span className="brand-tag">2027 Q1 · Quiet Practice</span>
        </div>

        <div className="topbar-actions">
          <button type="button" className="btn" onClick={() => setShowImport(true)}>
            <Upload size={14} />
            Apple Health
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setShowQuickLog(true)}>
            <Plus size={14} />
            Log Sit
          </button>
        </div>
      </header>

      <nav className="module-nav" aria-label="Dashboard modules">
        {MODULES.map((mod) => (
          <span
            key={mod.id}
            className={`module-pill ${mod.status}`}
            title={mod.status === 'planned' ? `${mod.subtitle} (coming next)` : mod.subtitle}
          >
            <span className="module-pill-dot" />
            {mod.name}
          </span>
        ))}
      </nav>

      {dataset.isSample && (
        <div className="sample-banner">
          <div className="sample-banner-text">
            <Activity size={15} />
            <span>
              Viewing sample Apple Health data (180 days). Import your <code>export.xml</code> or
              run <code>scripts/import_apple_health.py</code> to load your real sits.
            </span>
          </div>
          <button type="button" className="btn" onClick={() => setShowImport(true)}>
            Import Data
          </button>
        </div>
      )}

      <div className="hero-row">
        <div>
          <h2 className="hero-title">Meditation</h2>
          <p className="hero-subtitle">
            {floorMinutes} min daily — anytime, split however you like. Every sit is the win.
          </p>
        </div>

        <label className="floor-control">
          <span>Daily floor</span>
          <select
            className="floor-select"
            value={floorMinutes}
            onChange={(e) => setFloorMinutes(Number(e.target.value))}
          >
            <option value={10}>10 min</option>
            <option value={15}>15 min</option>
            <option value={20}>20 min</option>
            <option value={30}>30 min</option>
            <option value={45}>45 min</option>
          </select>
        </label>
      </div>

      {/* Calm Summary Strip */}
      <section className="kpi-grid" aria-label="Summary metrics">
        <div className="kpi-card">
          <div className="kpi-label">7-Day Consistency</div>
          <div className="kpi-value tabular">{summary.rolling7Consistency}%</div>
          <div className="kpi-sub tabular">
            {summary.rolling7DaysMet} of 7 days ≥ {floorMinutes}m · {summary.rolling7AvgMinutes}m/d
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">30-Day Consistency</div>
          <div className="kpi-value tabular">{summary.rolling30Consistency}%</div>
          <div className="kpi-sub tabular">
            {summary.rolling30DaysMet} of 30 days ≥ {floorMinutes}m · {summary.rolling30AvgMinutes}m/d
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Cumulative ({timescale.toUpperCase()})</div>
          <div className="kpi-value tabular">{summary.rangeTotalHours} hrs</div>
          <div className="kpi-sub tabular">
            {Math.round(summary.rangeTotalMinutes).toLocaleString()} min · {summary.rangeSessionCount} sits
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Daily Average ({timescale.toUpperCase()})</div>
          <div className="kpi-value tabular">{summary.rangeAvgMinutes} min</div>
          <div className="kpi-sub tabular">
            Showed up {summary.rangeDaysAny} / {summary.rangeTotalDays} days
          </div>
        </div>
      </section>

      {/* Main Multi-Timescale Chart */}
      <DurationCharts
        daily={rangeDaily}
        weekly={weekly}
        monthly={monthly}
        floorMinutes={floorMinutes}
        timescale={timescale}
        onTimescaleChange={setTimescale}
        chartView={chartView}
        onChartViewChange={setChartView}
      />

      {/* Lower Row: Rolling Consistency + Rhythm & Recent Sits */}
      <div className="two-col">
        <ConsistencyChart daily={rangeDaily} floorMinutes={floorMinutes} />

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Daily Rhythm</h2>
              <p className="card-subtitle">When sits happen ({timescale.toUpperCase()})</p>
            </div>
          </div>

          <div className="rhythm-list">
            {timeOfDay.map((b) => (
              <div key={b.bucket}>
                <div className="rhythm-row-top">
                  <span>
                    <span className="rhythm-name">{b.bucket}</span>
                    <span className="rhythm-hours">{b.hoursLabel}</span>
                  </span>
                  <span className="tabular" style={{ color: 'var(--ink-secondary)' }}>
                    {b.pct}% · {b.minutes}m
                  </span>
                </div>
                <div className="rhythm-bar-track">
                  <div className="rhythm-bar-fill" style={{ width: `${b.pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          <h3 className="recent-title">Recent Sits</h3>
          <div className="session-list">
            {recentSessions.map((s) => {
              const timePart = s.startTime.match(/T(\d{2}:\d{2})/)?.[1] ?? '';
              return (
                <div className="session-item" key={s.id}>
                  <div className="session-meta">
                    <span className="session-date">
                      {s.date} {timePart ? `· ${timePart}` : ''}
                    </span>
                    <span className="session-source">
                      {s.sourceName}
                      {s.note ? ` — ${s.note}` : ''}
                    </span>
                  </div>
                  <span className="session-dur tabular">{s.durationMinutes}m</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Horizontal Dots Heatmap */}
      <CalmHeatmap allDaily={allDaily} floorMinutes={floorMinutes} />

      <footer className="footer-note">
        <span>
          Source: <strong>{dataset.source}</strong>
          {dataset.isSample ? ' (sample)' : ''} · {dataset.sessions.length} total sessions
        </span>
        <span>Horizontal dots, not vertical ladders.</span>
      </footer>

      {showImport && (
        <ImportModal
          dataset={dataset}
          floorMinutes={floorMinutes}
          onImport={handleImport}
          onResetToRepoData={handleResetToRepo}
          onClose={() => setShowImport(false)}
        />
      )}

      {showQuickLog && (
        <QuickLogModal
          onAddSession={handleAddSession}
          onClose={() => setShowQuickLog(false)}
        />
      )}
    </div>
  );
}
export default App;
