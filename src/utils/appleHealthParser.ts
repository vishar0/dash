import type { MeditationDataset, MeditationSession } from '../types/modules';

const MINDFUL_TYPE = 'HKCategoryTypeIdentifierMindfulSession';

/**
 * Parse Apple Health date string like "2026-12-19 07:15:00 +0530" into Date & local YYYY-MM-DD.
 */
function parseAppleHealthDate(raw: string): { date: Date; localDate: string; iso: string } | null {
  const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\s+([+-]\d{2})(\d{2})$/);
  if (!match) return null;
  const [, localDate, time, tzH, tzM] = match;
  const iso = `${localDate}T${time}${tzH}:${tzM}`;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return { date, localDate, iso };
}

function extractAttr(tag: string, name: string): string | null {
  const re = new RegExp(`${name}="([^"]*)"`);
  const m = tag.match(re);
  return m ? m[1] : null;
}

function deduplicateSessions(sessions: MeditationSession[]): MeditationSession[] {
  if (sessions.length <= 1) return sessions;

  const sorted = [...sessions].sort((a, b) => {
    const tDiff = new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
    if (tDiff !== 0) return tDiff;
    return b.durationMinutes - a.durationMinutes;
  });

  const kept: MeditationSession[] = [];
  for (const s of sorted) {
    const prev = kept[kept.length - 1];
    if (prev) {
      const prevStart = new Date(prev.startTime).getTime();
      const prevEnd = new Date(prev.endTime).getTime();
      const curStart = new Date(s.startTime).getTime();
      const curEnd = new Date(s.endTime).getTime();
      const overlap = Math.min(prevEnd, curEnd) - Math.max(prevStart, curStart);
      const curDur = curEnd - curStart;
      if (overlap > 0 && curDur > 0 && overlap / curDur >= 0.7) {
        continue;
      }
    }
    kept.push(s);
  }
  return kept;
}

/**
 * Stream-read an Apple Health export.xml File in chunks so even 500MB+ exports
 * parse cleanly in-browser without freezing or blowing up memory.
 */
export async function parseAppleHealthXmlFile(
  file: File,
  dailyFloorMinutes = 30,
  onProgress?: (pct: number) => void
): Promise<MeditationDataset> {
  const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks
  const decoder = new TextDecoder('utf-8');
  const sessions: MeditationSession[] = [];

  let offset = 0;
  let leftover = '';

  while (offset < file.size) {
    const slice = file.slice(offset, offset + CHUNK_SIZE);
    const buffer = await slice.arrayBuffer();
    const text = leftover + decoder.decode(buffer, { stream: offset + CHUNK_SIZE < file.size });

    const lastNewline = text.lastIndexOf('\n');
    const processable = lastNewline >= 0 ? text.slice(0, lastNewline) : text;
    leftover = lastNewline >= 0 ? text.slice(lastNewline + 1) : '';

    // Fast line scan — only touch lines mentioning MindfulSession
    if (processable.includes(MINDFUL_TYPE)) {
      const lines = processable.split('\n');
      for (const line of lines) {
        if (!line.includes(MINDFUL_TYPE)) continue;
        const startRaw = extractAttr(line, 'startDate');
        const endRaw = extractAttr(line, 'endDate');
        const sourceName = extractAttr(line, 'sourceName') || 'Apple Health';
        if (!startRaw || !endRaw) continue;

        const start = parseAppleHealthDate(startRaw);
        const end = parseAppleHealthDate(endRaw);
        if (!start || !end) continue;

        const durationMinutes = Math.round(((end.date.getTime() - start.date.getTime()) / 60000) * 10) / 10;
        if (durationMinutes < 0.5 || durationMinutes > 240) continue;

        sessions.push({
          id: `ah-${start.localDate}-${start.date.getTime()}`,
          date: start.localDate,
          startTime: start.iso,
          endTime: end.iso,
          durationMinutes,
          sourceName,
        });
      }
    }

    offset += CHUNK_SIZE;
    onProgress?.(Math.min(100, Math.round((offset / file.size) * 100)));
  }

  const deduped = deduplicateSessions(sessions);

  return {
    version: 1,
    source: 'apple-health',
    isSample: false,
    updatedAt: new Date().toISOString(),
    dailyFloorMinutes,
    sessions: deduped,
  };
}

/**
 * Parse either vish-dash meditation.json OR Health Auto Export JSON format.
 */
export function parseMeditationJsonText(text: string, dailyFloorMinutes = 30): MeditationDataset {
  const parsed = JSON.parse(text);

  // Native vish-dash meditation.json
  if (parsed && Array.isArray(parsed.sessions)) {
    return {
      version: parsed.version ?? 1,
      source: parsed.source ?? 'apple-health',
      isSample: Boolean(parsed.isSample),
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      dailyFloorMinutes: parsed.dailyFloorMinutes ?? dailyFloorMinutes,
      sessions: parsed.sessions,
    };
  }

  // Health Auto Export JSON format: { data: { metrics: [{ name: "mindful_minutes", data: [...] }] } }
  const metrics = parsed?.data?.metrics;
  if (Array.isArray(metrics)) {
    const mindfulMetric = metrics.find(
      (m: { name?: string }) =>
        typeof m.name === 'string' &&
        (m.name.toLowerCase().includes('mindful') || m.name.toLowerCase().includes('meditat'))
    );
    if (mindfulMetric && Array.isArray(mindfulMetric.data)) {
      const sessions: MeditationSession[] = [];
      for (const item of mindfulMetric.data) {
        const rawDate: string = item.date || item.start || '';
        const qty = Number(item.qty ?? item.value ?? item.duration ?? 0);
        if (!rawDate || !Number.isFinite(qty) || qty <= 0) continue;
        const parsedDate = parseAppleHealthDate(rawDate);
        const startDate = parsedDate ? parsedDate.date : new Date(rawDate);
        if (Number.isNaN(startDate.getTime())) continue;
        const localDate = parsedDate
          ? parsedDate.localDate
          : startDate.toISOString().slice(0, 10);
        const endDate = new Date(startDate.getTime() + qty * 60000);
        sessions.push({
          id: `hae-${localDate}-${startDate.getTime()}`,
          date: localDate,
          startTime: startDate.toISOString(),
          endTime: endDate.toISOString(),
          durationMinutes: Math.round(qty * 10) / 10,
          sourceName: item.source || 'Apple Health',
        });
      }
      return {
        version: 1,
        source: 'apple-health',
        isSample: false,
        updatedAt: new Date().toISOString(),
        dailyFloorMinutes,
        sessions: deduplicateSessions(sessions),
      };
    }
  }

  throw new Error('Unrecognized JSON structure. Expected vish-dash meditation.json or Health Auto Export JSON.');
}
