import { useRef, useState } from 'react';
import { Download, RotateCcw, Upload, X } from 'lucide-react';
import type { MeditationDataset } from '../types/modules';
import {
  parseAppleHealthXmlFile,
  parseMeditationJsonText,
} from '../utils/appleHealthParser';

interface ImportModalProps {
  dataset: MeditationDataset;
  floorMinutes: number;
  onImport: (ds: MeditationDataset) => void;
  onResetToRepoData: () => void;
  onClose: () => void;
}

export function ImportModal({
  dataset,
  floorMinutes,
  onImport,
  onResetToRepoData,
  onClose,
}: ImportModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setStatus(null);

    try {
      if (file.name.toLowerCase().endsWith('.xml')) {
        setProgress(0);
        setStatus(`Scanning ${file.name} locally in your browser...`);
        const parsed = await parseAppleHealthXmlFile(file, floorMinutes, (pct) => {
          setProgress(pct);
        });
        setProgress(null);
        if (parsed.sessions.length === 0) {
          setError('No MindfulSession records found in this export.xml.');
          return;
        }
        onImport(parsed);
        setStatus(`Imported ${parsed.sessions.length} mindful sessions from Apple Health.`);
      } else if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = parseMeditationJsonText(text, floorMinutes);
        onImport(parsed);
        setStatus(`Imported ${parsed.sessions.length} mindful sessions from JSON.`);
      } else {
        setError(
          'Please select export.xml (unzip export.zip first) or a meditation.json / Health Auto Export JSON file.'
        );
      }
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : 'Failed to parse file.');
    }
  }

  function handleDownloadJson() {
    const blob = new Blob([JSON.stringify(dataset, null, 2) + '\n'], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meditation.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Apple Health Data</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--ink-secondary)' }}>
          Everything parses <strong>100% locally in your browser</strong> — your Apple Health file
          never leaves your device.
        </p>

        <div
          className={`dropzone ${dragging ? 'dragging' : ''}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
        >
          <Upload size={22} style={{ color: 'var(--moss-700)', marginBottom: 8 }} />
          <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>
            Drop Apple Health <code>export.xml</code> or <code>meditation.json</code>
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            Also supports Health Auto Export JSON · Click to browse
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".xml,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />
        </div>

        {progress !== null && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 4 }}>
              {status} ({progress}%)
            </div>
            <div className="rhythm-bar-track">
              <div className="rhythm-bar-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}

        {status && progress === null && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              background: 'var(--moss-50)',
              color: 'var(--moss-900)',
              fontSize: 13,
              marginBottom: 14,
            }}
          >
            {status}
          </div>
        )}

        {error && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              background: '#f8efec',
              color: '#7a3b26',
              fontSize: 13,
              marginBottom: 14,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
            CLI Import (Recommended for GitHub Pages)
          </div>
          <p style={{ margin: '0 0 6px', fontSize: 12, color: 'var(--ink-secondary)' }}>
            On iPhone: <strong>Health app → Profile → Export All Health Data</strong>, then run:
          </p>
          <pre className="code-block">
            python3 scripts/import_apple_health.py ~/Downloads/export.zip
          </pre>
          <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--ink-muted)' }}>
            This writes directly to <code>public/data/meditation.json</code>. Commit &amp; push to
            update your hosted dashboard.
          </p>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={handleDownloadJson}>
              <Download size={14} />
              Download meditation.json
            </button>
            <button type="button" className="btn btn-ghost" onClick={onResetToRepoData}>
              <RotateCcw size={14} />
              Reset to repo data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
