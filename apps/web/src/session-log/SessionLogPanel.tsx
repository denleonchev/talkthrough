import { type SessionLogEntry, SessionLogKind } from '@talkthrough/shared';
import { useEffect, useRef } from 'react';
import './SessionLogPanel.css';

const FILE_NAME = 'talkthrough-session-log.json';

function describeEntry(entry: SessionLogEntry): string {
  switch (entry.kind) {
    case SessionLogKind.Heard:
      return entry.text;
    case SessionLogKind.Decided:
      return entry.tool;
    case SessionLogKind.Saw: {
      const duration = entry.durationMs === undefined ? '' : ` (${(entry.durationMs / 1000).toFixed(1)} s)`;
      return `${entry.tool}: ${String(entry.result.status)}${duration}`;
    }
    case SessionLogKind.Interrupted:
      return 'The user interrupted the agent';
    case SessionLogKind.Connection:
      return entry.status;
  }
}

function getDetails(entry: SessionLogEntry): Record<string, unknown> | null {
  if (entry.kind === SessionLogKind.Decided) return entry.args;
  if (entry.kind === SessionLogKind.Saw) return entry.result;
  return null;
}

function downloadJson(entries: SessionLogEntry[]) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = FILE_NAME;
  link.click();
  URL.revokeObjectURL(url);
}

function LogEntry({ entry }: { entry: SessionLogEntry }) {
  const details = getDetails(entry);

  return (
    <li>
      <time dateTime={entry.at}>{new Date(entry.at).toLocaleTimeString()}</time>
      <strong>{entry.kind}</strong>
      <div>
        {describeEntry(entry)}
        {details && Object.keys(details).length > 0 && (
          <details>
            <summary>Details</summary>
            <pre>{JSON.stringify(details, null, 2)}</pre>
          </details>
        )}
      </div>
    </li>
  );
}

interface SessionLogPanelProps {
  entries: SessionLogEntry[];
  isOpen: boolean;
  onClose: () => void;
}

export function SessionLogPanel({ entries, isOpen, onClose }: SessionLogPanelProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) closeButtonRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  return (
    <section className="session-log" data-open={isOpen} aria-labelledby="session-log-title" inert={!isOpen}>
      <div className="session-log-header">
        <h2 id="session-log-title">Session log ({entries.length})</h2>
        <button className="secondary" disabled={entries.length === 0} onClick={() => downloadJson(entries)}>
          Download JSON
        </button>
        <button className="secondary" ref={closeButtonRef} aria-label="Close the log" onClick={onClose}>
          ×
        </button>
      </div>
      {entries.length === 0 ? (
        <p>Nothing yet. Press Start and talk to the agent.</p>
      ) : (
        <ol tabIndex={0} aria-labelledby="session-log-title">
          {entries.map((entry, index) => (
            <LogEntry key={index} entry={entry} />
          ))}
        </ol>
      )}
    </section>
  );
}
