import { useApiHealth } from './useApiHealth';

const MESSAGES = {
  checking: 'Checking the API…',
  ok: 'API OK',
  down: 'API is unreachable. Retrying every few seconds…',
} as const;

export function App() {
  const health = useApiHealth();

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem' }}>
      <h1>Talkthrough</h1>
      <p role="status" data-health={health} style={{ color: health === 'down' ? '#b00020' : undefined }}>
        {MESSAGES[health]}
      </p>
    </main>
  );
}
