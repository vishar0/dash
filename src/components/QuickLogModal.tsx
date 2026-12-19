import { useState } from 'react';
import { X } from 'lucide-react';
import type { MeditationSession } from '../types/modules';
import { formatLocalDate } from '../utils/meditationStats';

interface QuickLogModalProps {
  onAddSession: (session: MeditationSession) => void;
  onClose: () => void;
}

const PRESETS = [10, 15, 20, 30, 45];

export function QuickLogModal({ onAddSession, onClose }: QuickLogModalProps) {
  const [date, setDate] = useState(() => formatLocalDate(new Date()));
  const [minutes, setMinutes] = useState<number>(30);
  const [note, setNote] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!Number.isFinite(minutes) || minutes <= 0) return;

    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const startIso = `${date}T${hh}:${mm}:00`;
    const endDate = new Date(new Date(startIso).getTime() + minutes * 60000);

    onAddSession({
      id: `manual-${date}-${Date.now()}`,
      date,
      startTime: startIso,
      endTime: endDate.toISOString(),
      durationMinutes: Math.round(minutes * 10) / 10,
      sourceName: 'Manual',
      note: note.trim() || undefined,
    });
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Log a Sit</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label className="form-label" htmlFor="log-date">
              Date
            </label>
            <input
              id="log-date"
              type="date"
              className="form-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="log-mins">
              Duration (minutes)
            </label>
            <div className="preset-row">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`preset-chip ${minutes === p ? 'active' : ''}`}
                  onClick={() => setMinutes(p)}
                >
                  {p}m
                </button>
              ))}
            </div>
            <input
              id="log-mins"
              type="number"
              min={1}
              max={240}
              step={1}
              className="form-input"
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="log-note">
              Optional note (e.g. Zendo, walking, morning sit)
            </label>
            <input
              id="log-note"
              type="text"
              className="form-input"
              placeholder="Quiet sit before breakfast"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
