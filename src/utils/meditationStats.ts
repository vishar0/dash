import type { MeditationSession, Timescale } from '../types/modules';

export interface DailyPoint {
  date: string; // YYYY-MM-DD
  label: string; // e.g. "Dec 19"
  totalMinutes: number;
  sessionCount: number;
  sessions: MeditationSession[];
  metFloor: boolean;
  anyPractice: boolean;
  rolling7Avg: number;
  rolling30Avg: number;
  rolling7Consistency: number; // 0-100 (% days hitting floor)
  rolling30Consistency: number; // 0-100 (% days hitting floor)
  rolling7AnyRate: number; // 0-100 (% days > 0 min)
  cumulativeMinutes: number;
  cumulativeHours: number;
}

export interface WeeklyPoint {
  weekStart: string; // YYYY-MM-DD (Monday)
  label: string; // e.g. "Dec 14"
  totalMinutes: number;
  avgMinutesPerDay: number;
  daysTracked: number;
  daysMetFloor: number;
  daysAnyPractice: number;
  consistencyPct: number;
  sessionCount: number;
}

export interface MonthlyPoint {
  month: string; // YYYY-MM
  label: string; // e.g. "Dec '26"
  totalMinutes: number;
  totalHours: number;
  avgMinutesPerDay: number;
  daysInWindow: number;
  daysMetFloor: number;
  daysAnyPractice: number;
  consistencyPct: number;
  sessionCount: number;
}

export interface TimeOfDayBucket {
  bucket: 'Morning' | 'Midday' | 'Evening' | 'Night';
  hoursLabel: string;
  sessions: number;
  minutes: number;
  pct: number;
}

export interface MeditationSummary {
  rolling7Consistency: number;
  rolling7DaysMet: number;
  rolling7AvgMinutes: number;
  rolling30Consistency: number;
  rolling30DaysMet: number;
  rolling30AvgMinutes: number;
  rangeTotalMinutes: number;
  rangeTotalHours: number;
  rangeSessionCount: number;
  rangeAvgMinutes: number;
  rangeDaysMetFloor: number;
  rangeDaysAny: number;
  rangeTotalDays: number;
  rangeConsistency: number;
  todayMinutes: number;
}

export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr: string, delta: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + delta);
  return formatLocalDate(d);
}

function formatShortLabel(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getMonday(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return formatLocalDate(d);
}

/**
 * Build a contiguous daily time series from the earliest session (or at least 365 days
 * back if needed) up through the reference end date (today or latest session date).
 */
export function buildDailySeries(
  sessions: MeditationSession[],
  floorMinutes: number,
  referenceEndDate?: string
): DailyPoint[] {
  const byDate = new Map<string, MeditationSession[]>();
  let minDate: string | null = null;
  let maxSessionDate: string | null = null;

  for (const s of sessions) {
    const list = byDate.get(s.date) ?? [];
    list.push(s);
    byDate.set(s.date, list);
    if (!minDate || s.date < minDate) minDate = s.date;
    if (!maxSessionDate || s.date > maxSessionDate) maxSessionDate = s.date;
  }

  const todayStr = formatLocalDate(new Date());
  const endDate = referenceEndDate ?? (maxSessionDate && maxSessionDate > todayStr ? maxSessionDate : todayStr);
  const defaultStart = addDays(endDate, -89);
  const startDate = minDate && minDate < defaultStart ? minDate : defaultStart;

  const rawDays: Array<{
    date: string;
    totalMinutes: number;
    sessions: MeditationSession[];
    metFloor: boolean;
    anyPractice: boolean;
  }> = [];

  let cursor = startDate;
  while (cursor <= endDate) {
    const daySessions = (byDate.get(cursor) ?? []).sort((a, b) =>
      a.startTime.localeCompare(b.startTime)
    );
    const totalMinutes =
      Math.round(daySessions.reduce((acc, s) => acc + s.durationMinutes, 0) * 10) / 10;
    rawDays.push({
      date: cursor,
      totalMinutes,
      sessions: daySessions,
      metFloor: totalMinutes >= floorMinutes,
      anyPractice: totalMinutes > 0,
    });
    cursor = addDays(cursor, 1);
  }

  const result: DailyPoint[] = [];
  let runningTotal = 0;

  for (let i = 0; i < rawDays.length; i++) {
    const d = rawDays[i];
    runningTotal = Math.round((runningTotal + d.totalMinutes) * 10) / 10;

    // Rolling 7d
    const win7Start = Math.max(0, i - 6);
    const win7 = rawDays.slice(win7Start, i + 1);
    const win7Sum = win7.reduce((acc, x) => acc + x.totalMinutes, 0);
    const win7Met = win7.filter((x) => x.metFloor).length;
    const win7Any = win7.filter((x) => x.anyPractice).length;

    // Rolling 30d
    const win30Start = Math.max(0, i - 29);
    const win30 = rawDays.slice(win30Start, i + 1);
    const win30Sum = win30.reduce((acc, x) => acc + x.totalMinutes, 0);
    const win30Met = win30.filter((x) => x.metFloor).length;

    result.push({
      date: d.date,
      label: formatShortLabel(d.date),
      totalMinutes: d.totalMinutes,
      sessionCount: d.sessions.length,
      sessions: d.sessions,
      metFloor: d.metFloor,
      anyPractice: d.anyPractice,
      rolling7Avg: Math.round((win7Sum / win7.length) * 10) / 10,
      rolling30Avg: Math.round((win30Sum / win30.length) * 10) / 10,
      rolling7Consistency: Math.round((win7Met / win7.length) * 100),
      rolling30Consistency: Math.round((win30Met / win30.length) * 100),
      rolling7AnyRate: Math.round((win7Any / win7.length) * 100),
      cumulativeMinutes: runningTotal,
      cumulativeHours: Math.round((runningTotal / 60) * 10) / 10,
    });
  }

  return result;
}

export function sliceByTimescale(series: DailyPoint[], timescale: Timescale): DailyPoint[] {
  if (series.length === 0) return [];
  const daysMap: Record<Exclude<Timescale, 'all'>, number> = {
    '14d': 14,
    '30d': 30,
    '90d': 90,
    '1y': 365,
  };
  if (timescale === 'all') {
    return recomputeCumulative(series);
  }
  const n = daysMap[timescale];
  const sliced = series.slice(Math.max(0, series.length - n));
  return recomputeCumulative(sliced);
}

function recomputeCumulative(points: DailyPoint[]): DailyPoint[] {
  let running = 0;
  return points.map((p) => {
    running = Math.round((running + p.totalMinutes) * 10) / 10;
    return {
      ...p,
      cumulativeMinutes: running,
      cumulativeHours: Math.round((running / 60) * 10) / 10,
    };
  });
}

export function buildWeeklySeries(daily: DailyPoint[]): WeeklyPoint[] {
  const map = new Map<string, DailyPoint[]>();
  for (const d of daily) {
    const mon = getMonday(d.date);
    const list = map.get(mon) ?? [];
    list.push(d);
    map.set(mon, list);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, days]) => {
      const totalMinutes = Math.round(days.reduce((s, d) => s + d.totalMinutes, 0) * 10) / 10;
      const daysMetFloor = days.filter((d) => d.metFloor).length;
      const daysAnyPractice = days.filter((d) => d.anyPractice).length;
      const sessionCount = days.reduce((s, d) => s + d.sessionCount, 0);
      return {
        weekStart,
        label: formatShortLabel(weekStart),
        totalMinutes,
        avgMinutesPerDay: Math.round((totalMinutes / days.length) * 10) / 10,
        daysTracked: days.length,
        daysMetFloor,
        daysAnyPractice,
        consistencyPct: Math.round((daysMetFloor / days.length) * 100),
        sessionCount,
      };
    });
}

export function buildMonthlySeries(daily: DailyPoint[]): MonthlyPoint[] {
  const map = new Map<string, DailyPoint[]>();
  for (const d of daily) {
    const month = d.date.slice(0, 7);
    const list = map.get(month) ?? [];
    list.push(d);
    map.set(month, list);
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, days]) => {
      const totalMinutes = Math.round(days.reduce((s, d) => s + d.totalMinutes, 0) * 10) / 10;
      const daysMetFloor = days.filter((d) => d.metFloor).length;
      const daysAnyPractice = days.filter((d) => d.anyPractice).length;
      const sessionCount = days.reduce((s, d) => s + d.sessionCount, 0);
      const [y, m] = month.split('-').map(Number);
      const label = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
        month: 'short',
        year: '2-digit',
      });
      return {
        month,
        label,
        totalMinutes,
        totalHours: Math.round((totalMinutes / 60) * 10) / 10,
        avgMinutesPerDay: Math.round((totalMinutes / days.length) * 10) / 10,
        daysInWindow: days.length,
        daysMetFloor,
        daysAnyPractice,
        consistencyPct: Math.round((daysMetFloor / days.length) * 100),
        sessionCount,
      };
    });
}

export function computeSummary(allDaily: DailyPoint[], rangeDaily: DailyPoint[]): MeditationSummary {
  const last7 = allDaily.slice(-7);
  const last30 = allDaily.slice(-30);

  const rolling7DaysMet = last7.filter((d) => d.metFloor).length;
  const rolling30DaysMet = last30.filter((d) => d.metFloor).length;

  const rolling7AvgMinutes =
    last7.length > 0
      ? Math.round((last7.reduce((s, d) => s + d.totalMinutes, 0) / last7.length) * 10) / 10
      : 0;
  const rolling30AvgMinutes =
    last30.length > 0
      ? Math.round((last30.reduce((s, d) => s + d.totalMinutes, 0) / last30.length) * 10) / 10
      : 0;

  const rangeTotalMinutes =
    Math.round(rangeDaily.reduce((s, d) => s + d.totalMinutes, 0) * 10) / 10;
  const rangeSessionCount = rangeDaily.reduce((s, d) => s + d.sessionCount, 0);
  const rangeDaysMetFloor = rangeDaily.filter((d) => d.metFloor).length;
  const rangeDaysAny = rangeDaily.filter((d) => d.anyPractice).length;
  const rangeTotalDays = rangeDaily.length;

  const todayPoint = allDaily[allDaily.length - 1];

  return {
    rolling7Consistency: last7.length > 0 ? Math.round((rolling7DaysMet / last7.length) * 100) : 0,
    rolling7DaysMet,
    rolling7AvgMinutes,
    rolling30Consistency: last30.length > 0 ? Math.round((rolling30DaysMet / last30.length) * 100) : 0,
    rolling30DaysMet,
    rolling30AvgMinutes,
    rangeTotalMinutes,
    rangeTotalHours: Math.round((rangeTotalMinutes / 60) * 10) / 10,
    rangeSessionCount,
    rangeAvgMinutes:
      rangeTotalDays > 0 ? Math.round((rangeTotalMinutes / rangeTotalDays) * 10) / 10 : 0,
    rangeDaysMetFloor,
    rangeDaysAny,
    rangeTotalDays,
    rangeConsistency:
      rangeTotalDays > 0 ? Math.round((rangeDaysMetFloor / rangeTotalDays) * 100) : 0,
    todayMinutes: todayPoint ? todayPoint.totalMinutes : 0,
  };
}

export function computeTimeOfDayBuckets(daily: DailyPoint[]): TimeOfDayBucket[] {
  const buckets: Record<TimeOfDayBucket['bucket'], { hoursLabel: string; sessions: number; minutes: number }> = {
    Morning: { hoursLabel: '5a – 11a', sessions: 0, minutes: 0 },
    Midday: { hoursLabel: '11a – 5p', sessions: 0, minutes: 0 },
    Evening: { hoursLabel: '5p – 9p', sessions: 0, minutes: 0 },
    Night: { hoursLabel: '9p – 5a', sessions: 0, minutes: 0 },
  };

  let totalMinutes = 0;

  for (const d of daily) {
    for (const s of d.sessions) {
      const m = s.startTime.match(/T(\d{2}):/);
      const hour = m ? Number(m[1]) : new Date(s.startTime).getHours();
      let key: TimeOfDayBucket['bucket'] = 'Night';
      if (hour >= 5 && hour < 11) key = 'Morning';
      else if (hour >= 11 && hour < 17) key = 'Midday';
      else if (hour >= 17 && hour < 21) key = 'Evening';
      buckets[key].sessions += 1;
      buckets[key].minutes += s.durationMinutes;
      totalMinutes += s.durationMinutes;
    }
  }

  return (['Morning', 'Midday', 'Evening', 'Night'] as const).map((bucket) => ({
    bucket,
    hoursLabel: buckets[bucket].hoursLabel,
    sessions: buckets[bucket].sessions,
    minutes: Math.round(buckets[bucket].minutes),
    pct: totalMinutes > 0 ? Math.round((buckets[bucket].minutes / totalMinutes) * 100) : 0,
  }));
}
