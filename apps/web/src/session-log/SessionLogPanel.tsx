import { type SessionLogEntry, SessionLogKind } from '@talkthrough/shared';
import { useSessionLog } from './useSessionLog';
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

export function SessionLogPanel() {
  const entries = useSessionLog();

  return (
    <details className="session-log">
      <summary>Session log ({entries.length})</summary>
      <button disabled={entries.length === 0} onClick={() => downloadJson(entries)}>
        Download JSON
      </button>
      {entries.length === 0 ? (
        <p>Nothing yet. Press Start and talk to the agent.</p>
      ) : (
        <ol>
          {entries.map((entry, index) => (
            <LogEntry key={index} entry={entry} />
          ))}
        </ol>
      )}
    </details>
  );
}
