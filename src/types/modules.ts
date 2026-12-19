export type MetricType =
  | 'daily_duration'
  | 'daily_binary'
  | 'daily_nutrition'
  | 'periodic_snapshot'
  | 'cumulative_log';

export type ModuleId =
  | 'meditation'
  | 'mobility'
  | 'nutrition'
  | 'writing'
  | 'reading'
  | 'presence';

export interface ModuleDefinition {
  id: ModuleId;
  name: string;
  subtitle: string;
  metricType: MetricType;
  status: 'active' | 'planned';
  goalLabel: string;
}

export const MODULES: ModuleDefinition[] = [
  {
    id: 'meditation',
    name: 'Meditation',
    subtitle: '2027 Q1 · 30m daily floor',
    metricType: 'daily_duration',
    status: 'active',
    goalLabel: '30 min / day',
  },
  {
    id: 'mobility',
    name: 'Mobility',
    subtitle: '15m daily follow-along',
    metricType: 'daily_duration',
    status: 'planned',
    goalLabel: '15 min / day',
  },
  {
    id: 'nutrition',
    name: 'Nutrition',
    subtitle: 'MyFitnessPal & macros',
    metricType: 'daily_nutrition',
    status: 'planned',
    goalLabel: 'Daily log',
  },
  {
    id: 'writing',
    name: 'Writing',
    subtitle: 'Public essays & notes',
    metricType: 'cumulative_log',
    status: 'planned',
    goalLabel: '1 post / week',
  },
  {
    id: 'reading',
    name: 'Reading',
    subtitle: 'Total words read',
    metricType: 'cumulative_log',
    status: 'planned',
    goalLabel: 'Deep reading',
  },
];

export interface MeditationSession {
  id: string;
  /** Local calendar date YYYY-MM-DD */
  date: string;
  /** ISO-8601 timestamp */
  startTime: string;
  /** ISO-8601 timestamp */
  endTime: string;
  durationMinutes: number;
  sourceName: string;
  note?: string;
}

export interface MeditationDataset {
  version: number;
  source: 'apple-health' | 'manual' | 'mixed';
  isSample?: boolean;
  updatedAt: string;
  dailyFloorMinutes: number;
  sessions: MeditationSession[];
}

export type Timescale = '14d' | '30d' | '90d' | '1y' | 'all';
export type ChartView = 'daily' | 'weekly' | 'monthly' | 'cumulative';
