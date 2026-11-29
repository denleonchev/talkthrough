import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionsRepository } from './sessions.repository';
import { SessionsService } from './sessions.service';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

describe('SessionsService', () => {
  let service: SessionsService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new SessionsService(new SessionsRepository());
    service.start('first');
    vi.advanceTimersByTime(SECOND);
    service.start('second');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('replaces a disconnected session only after 30 seconds', () => {
    service.disconnect('second');
    vi.advanceTimersByTime(30 * SECOND);
    expect(service.replaceAbandoned('new')).toBeNull();

    vi.advanceTimersByTime(1);
    expect(service.replaceAbandoned('new')).toBe('second');
    expect(service.isActive('second')).toBe(false);
    expect(service.isActive('new')).toBe(true);
    expect(service.start('extra')).toBe(false);
  });

  it('replaces the session disconnected longest first', () => {
    service.disconnect('second');
    vi.advanceTimersByTime(SECOND);
    service.disconnect('first');
    vi.advanceTimersByTime(MINUTE);

    expect(service.replaceAbandoned('new')).toBe('second');
  });

  it('prefers a disconnected session to one that has been idle longer', () => {
    vi.advanceTimersByTime(5 * MINUTE);
    service.disconnect('second');
    vi.advanceTimersByTime(31 * SECOND);

    expect(service.replaceAbandoned('new')).toBe('second');
  });

  it('replaces the connected session idle longest, only after 2 minutes', () => {
    vi.advanceTimersByTime(2 * MINUTE - SECOND);
    expect(service.replaceAbandoned('new')).toBeNull();

    vi.advanceTimersByTime(5 * SECOND);
    expect(service.replaceAbandoned('new')).toBe('first');
  });

  it('does not replace a session whose user has just returned', () => {
    vi.advanceTimersByTime(3 * MINUTE);
    service.disconnect('first');
    service.reconnect('second');
    vi.advanceTimersByTime(20 * SECOND);
    service.reconnect('first');
    vi.advanceTimersByTime(31 * SECOND);

    expect(service.replaceAbandoned('new')).toBeNull();
  });
});
