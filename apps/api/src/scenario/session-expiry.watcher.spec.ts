import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionsRepository } from '../sessions/sessions.repository';
import { SessionsService } from '../sessions/sessions.service';
import type { ScenarioRunner } from './scenario.runner';
import { SessionExpiryWatcher } from './session-expiry.watcher';

const MINUTE = 60_000;

describe('SessionExpiryWatcher', () => {
  const stop = vi.fn<(sessionId: string) => Promise<void>>();
  let sessionsService: SessionsService;
  let watcher: SessionExpiryWatcher;

  beforeEach(() => {
    vi.useFakeTimers();
    sessionsService = new SessionsService(new SessionsRepository());
    stop.mockReset().mockImplementation(async (id) => sessionsService.end(id));
    watcher = new SessionExpiryWatcher(sessionsService, { stop } as unknown as ScenarioRunner);
    watcher.onModuleInit();
    sessionsService.start('connected');
    sessionsService.start('disconnected');
    sessionsService.disconnect('disconnected');
  });

  afterEach(() => {
    watcher.onModuleDestroy();
    vi.useRealTimers();
  });

  it('stops connected and disconnected sessions after 10 minutes without activity', () => {
    vi.advanceTimersByTime(10 * MINUTE - 1);
    expect(stop).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(stop.mock.calls).toEqual([['connected'], ['disconnected']]);
  });

  it('counts the 10 minutes from the last activity', () => {
    vi.advanceTimersByTime(5 * MINUTE);
    sessionsService.reconnect('disconnected');

    vi.advanceTimersByTime(10 * MINUTE - 1);
    expect(stop.mock.calls).toEqual([['connected']]);

    vi.advanceTimersByTime(1);
    expect(stop.mock.calls).toEqual([['connected'], ['disconnected']]);
  });

  it('stops checking when the app shuts down', () => {
    watcher.onModuleDestroy();

    vi.advanceTimersByTime(20 * MINUTE);
    expect(stop).not.toHaveBeenCalled();
  });
});
