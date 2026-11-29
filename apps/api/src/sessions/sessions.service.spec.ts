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

  it('does not count a session as idle until 2 minutes after its last activity', () => {
    vi.advanceTimersByTime(MINUTE);
    service.recordActivity('first');
    vi.advanceTimersByTime(MINUTE + SECOND);
    expect(service.replaceAbandoned('new')).toBe('second');

    vi.advanceTimersByTime(MINUTE - SECOND);
    expect(service.replaceAbandoned('newer')).toBeNull();

    vi.advanceTimersByTime(1);
    expect(service.replaceAbandoned('newer')).toBe('first');
  });

  it('does not bring back an ended session when its activity is recorded', () => {
    service.end('first');

    service.recordActivity('first');

    expect(service.isActive('first')).toBe(false);
  });
});

describe('MAX_SESSIONS', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [undefined, 2],
    ['', 2],
    ['1', 1],
    ['3', 3],
  ])('%j allows %i sessions', (value, limit) => {
    vi.stubEnv('MAX_SESSIONS', value);
    const service = new SessionsService(new SessionsRepository());

    const started = Array.from({ length: limit + 1 }, (_, index) => service.start(String(index)));

    expect(started).toEqual([...Array(limit).fill(true), false]);
  });

  it.each(['0', '-1', '1.5', 'abc', '2 sessions'])('refuses %j', (value) => {
    vi.stubEnv('MAX_SESSIONS', value);

    expect(() => new SessionsService(new SessionsRepository())).toThrow('MAX_SESSIONS must be a whole number above 0');
  });
});
