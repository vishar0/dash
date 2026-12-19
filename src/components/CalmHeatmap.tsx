import { useMemo, useState } from 'react';
import { addDays, parseLocalDate, type DailyPoint } from '../utils/meditationStats';

interface CalmHeatmapProps {
  allDaily: DailyPoint[];
  floorMinutes: number;
}

const LEVELS = [
  { label: 'Rest', color: '#eeebe4' },
  { label: '< 50%', color: '#d5e4dc' },
  { label: '50–99%', color: '#9cb9ab' },
  { label: 'Floor', color: '#5c8373' },
  { label: 'Deep (1.5x+)', color: '#294439' },
];

function getColor(minutes: number, floor: number): string {
  if (minutes <= 0) return LEVELS[0].color;
  if (minutes < floor * 0.5) return LEVELS[1].color;
  if (minutes < floor) return LEVELS[2].color;
  if (minutes < floor * 1.5) return LEVELS[3].color;
  return LEVELS[4].color;
}

export function CalmHeatmap({ allDaily, floorMinutes }: CalmHeatmapProps) {
  const [weeksToShow, setWeeksToShow] = useState<26 | 52>(26);
  const [hovered, setHovered] = useState<DailyPoint | null>(null);

  const weeks = useMemo(() => {
    const byDate = new Map<string, DailyPoint>();
    for (const d of allDaily) {
      byDate.set(d.date, d);
    }

    const endDate = allDaily.length > 0 ? allDaily[allDaily.length - 1].date : '2026-12-19';
    const endObj = parseLocalDate(endDate);
    // Align end to Sunday (or keep exact end date in final partial week)
    const endDow = endObj.getDay(); // 0=Sun..6=Sat
    const mondayOffset = endDow === 0 ? -6 : 1 - endDow;
    const lastMonday = addDays(endDate, mondayOffset);
    const firstMonday = addDays(lastMonday, -(weeksToShow - 1) * 7);

    const grid: Array<Array<{ date: string; point: DailyPoint | null; isFuture: boolean }>> = [];
    for (let w = 0; w < weeksToShow; w++) {
      const col: Array<{ date: string; point: DailyPoint | null; isFuture: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const cur = addDays(firstMonday, w * 7 + d);
        col.push({
          date: cur,
          point: byDate.get(cur) ?? null,
          isFuture: cur > endDate,
        });
      }
      grid.push(col);
    }
    return grid;
  }, [allDaily, weeksToShow]);

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Horizontal Dots</h2>
          <p className="card-subtitle">
            Every day&apos;s sit is its own quiet mark — hover any square to inspect
          </p>
        </div>

        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${weeksToShow === 26 ? 'active' : ''}`}
            onClick={() => setWeeksToShow(26)}
          >
            6 Months
          </button>
          <button
            type="button"
            className={`segmented-btn ${weeksToShow === 52 ? 'active' : ''}`}
            onClick={() => setWeeksToShow(52)}
          >
            1 Year
          </button>
        </div>
      </div>

      <div className="heatmap-scroll">
        <div className="heatmap-grid">
          <div className="heatmap-day-labels" aria-hidden="true">
            <span>Mon</span>
            <span />
            <span>Wed</span>
            <span />
            <span>Fri</span>
            <span />
            <span>Sun</span>
          </div>

          {weeks.map((week, wi) => (
            <div className="heatmap-week" key={wi}>
              {week.map((cell) => {
                if (cell.isFuture) {
                  return (
                    <div
                      key={cell.date}
                      style={{ width: 13, height: 13, opacity: 0 }}
                    />
                  );
                }
                const mins = cell.point?.totalMinutes ?? 0;
                return (
                  <div
                    key={cell.date}
                    className="heatmap-cell"
                    style={{ background: getColor(mins, floorMinutes) }}
                    onMouseEnter={() =>
                      setHovered(
                        cell.point ?? {
                          date: cell.date,
                          label: cell.date,
                          totalMinutes: 0,
                          sessionCount: 0,
                          sessions: [],
                          metFloor: false,
                          anyPractice: false,
                          rolling7Avg: 0,
                          rolling30Avg: 0,
                          rolling7Consistency: 0,
                          rolling30Consistency: 0,
                          rolling7AnyRate: 0,
                          cumulativeMinutes: 0,
                          cumulativeHours: 0,
                        }
                      )
                    }
                    onMouseLeave={() => setHovered(null)}
                    title={`${cell.date}: ${mins} min`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="heatmap-footer">
        <div className="heatmap-inspect">
          {hovered ? (
            <span>
              <strong>{hovered.date}</strong> —{' '}
              {hovered.totalMinutes > 0
                ? `${hovered.totalMinutes} min across ${hovered.sessionCount} session${hovered.sessionCount === 1 ? '' : 's'}`
                : 'No sit logged'}
            </span>
          ) : (
            <span>Rest days stay quiet — focus on the long arc.</span>
          )}
        </div>

        <div className="heatmap-legend">
          <span>Rest</span>
          {LEVELS.map((l) => (
            <span
              key={l.label}
              title={l.label}
              style={{
                width: 11,
                height: 11,
                borderRadius: 2.5,
                background: l.color,
                display: 'inline-block',
              }}
            />
          ))}
          <span>{Math.round(floorMinutes * 1.5)}m+</span>
        </div>
      </div>
    </section>
  );
}
