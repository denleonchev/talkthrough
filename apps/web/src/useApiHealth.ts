import { useEffect, useState } from 'react';

export type ApiHealth = 'checking' | 'ok' | 'down';

const POLL_MS = 5000;

async function fetchHealth(signal: AbortSignal): Promise<ApiHealth> {
  try {
    const res = await fetch('/api/health', { signal });
    if (!res.ok) return 'down';
    // Without a backend the dev server answers with index.html, so check the body too.
    const body: unknown = await res.json();
    return (body as { status?: unknown })?.status === 'ok' ? 'ok' : 'down';
  } catch {
    return 'down';
  }
}

/** Polls the API health endpoint so the page recovers on its own once the API is back. */
export function useApiHealth(): ApiHealth {
  const [health, setHealth] = useState<ApiHealth>('checking');

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    const poll = async () => {
      const next = await fetchHealth(controller.signal);
      if (controller.signal.aborted) return;
      setHealth(next);
      timer = setTimeout(poll, POLL_MS);
    };
    void poll();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  return health;
}
