import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { FailureCode } from '@talkthrough/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { BrowserPageLostEvent } from '../browser-context/browser-page-lost.event';
import { CrmService } from '../crm/crm.service';
import { CrmLoggedInEvent } from './crm-logged-in.event';
import { ScenarioModule } from './scenario.module';
import { ScenarioRunner } from './scenario.runner';
import { SessionEndedEvent } from './session-ended.event';

describe('ScenarioRunner', () => {
  const get = vi.fn<(sessionId: string) => Promise<void> | null>();
  const create = vi.fn<(sessionId: string) => Promise<void>>();
  const close = vi.fn<(sessionId: string) => Promise<void>>();
  const openCrm = vi.fn<(sessionId: string) => Promise<void>>();
  const logIn = vi.fn<(sessionId: string) => Promise<void>>();
  const onLoggedIn = vi.fn<(event: CrmLoggedInEvent) => void>();
  const onEnded = vi.fn<(event: SessionEndedEvent) => void>();
  let moduleRef: TestingModule;
  let eventEmitter: EventEmitter2;
  let runner: ScenarioRunner;

  beforeEach(async () => {
    get.mockReset().mockReturnValue(null);
    create.mockReset().mockResolvedValue();
    close.mockReset().mockResolvedValue();
    openCrm.mockReset().mockResolvedValue();
    logIn.mockReset().mockResolvedValue();
    moduleRef = await Test.createTestingModule({ imports: [EventEmitterModule.forRoot(), ScenarioModule] })
      .overrideProvider(BrowserContextManager)
      .useValue({ get, create, close })
      .overrideProvider(CrmService)
      .useValue({ open: openCrm, logIn })
      .compile();
    moduleRef.useLogger(false);
    runner = moduleRef.get(ScenarioRunner);
    eventEmitter = moduleRef.get(EventEmitter2);
    await moduleRef.init();
    onEnded.mockReset();
    eventEmitter.on(SessionEndedEvent.eventName, onEnded);
    onLoggedIn.mockReset();
    eventEmitter.on(CrmLoggedInEvent.eventName, onLoggedIn);
  });

  afterEach(() => moduleRef.close());

  it('takes the slot before the context is created', async () => {
    const started = await Promise.all(['a', 'b', 'c'].map((id) => runner.start(id)));

    expect(started).toEqual([true, true, false]);
    expect(create.mock.calls).toEqual([['a'], ['b']]);
  });

  it('uses the context the session already has', async () => {
    get.mockReturnValueOnce(Promise.resolve());

    expect(await runner.start('a')).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });

  it('frees the slot only after the context has closed', async () => {
    let finishClosing!: () => void;
    close.mockReturnValueOnce(new Promise((resolve) => (finishClosing = resolve)));
    await runner.start('a');
    await runner.start('b');

    const stopped = runner.stop('a');
    expect(await runner.start('c')).toBe(false);

    finishClosing();
    await stopped;
    expect(await runner.start('c')).toBe(true);
  });

  it('frees the slot when the context could not be created', async () => {
    await runner.start('a');
    create.mockRejectedValueOnce(new Error('no browser'));

    await expect(runner.start('b')).rejects.toThrow('no browser');
    expect(onEnded.mock.calls).toEqual([[{ sessionId: 'b', failure: FailureCode.BrowserFailed }]]);
    expect(await runner.start('c')).toBe(true);
  });

  it('closes the context and frees the slot when the CRM could not be opened', async () => {
    await runner.start('a');
    openCrm.mockRejectedValueOnce(new Error('no CRM'));

    await expect(runner.start('b')).rejects.toThrow('no CRM');
    expect(onEnded.mock.calls).toEqual([[{ sessionId: 'b', failure: FailureCode.CrmUnavailable }]]);
    expect(close).toHaveBeenCalledWith('b');
    expect(await runner.start('c')).toBe(true);
  });

  it('keeps the session after a login and stops it when the login fails', async () => {
    await runner.start('a');
    await runner.start('b');
    await runner.logIn('a');
    expect(close).not.toHaveBeenCalled();

    logIn.mockRejectedValueOnce(new Error('no login'));
    await runner.logIn('b');
    expect(close.mock.calls).toEqual([['b']]);
    expect(onEnded.mock.calls).toEqual([[{ sessionId: 'b', failure: FailureCode.LoginFailed }]]);
    expect(await runner.start('c')).toBe(true);
  });

  it('reports the CRM login only after it finishes', async () => {
    get.mockReturnValue(Promise.resolve());
    let finishLogin!: () => void;
    logIn.mockReturnValueOnce(new Promise((resolve) => (finishLogin = resolve)));
    await runner.start('a');

    const loggedIn = runner.logIn('a');
    expect(onLoggedIn).not.toHaveBeenCalled();
    finishLogin();
    await loggedIn;
    expect(onLoggedIn.mock.calls).toEqual([[{ sessionId: 'a' }]]);

    logIn.mockRejectedValueOnce(new Error('no login'));
    await runner.logIn('b');
    expect(onLoggedIn).toHaveBeenCalledTimes(1);
  });

  it('does not report the CRM login if the session closed during it', async () => {
    get.mockReturnValue(null);

    await runner.logIn('a');

    expect(onLoggedIn).not.toHaveBeenCalled();
  });

  it('ends only the session that lost its page and frees its slot', async () => {
    await runner.start('a');
    await runner.start('b');

    eventEmitter.emit(BrowserPageLostEvent.eventName, new BrowserPageLostEvent('b'));

    expect(onEnded.mock.calls).toEqual([[{ sessionId: 'b', failure: FailureCode.BrowserFailed }]]);
    await vi.waitFor(async () => expect(await runner.start('c')).toBe(true));
    expect(close.mock.calls).toEqual([['b']]);
  });

  it('frees the slot even when the context fails to close', async () => {
    await runner.start('a');
    await runner.start('b');
    close.mockRejectedValueOnce(new Error('close failed'));

    await runner.stop('a');
    expect(await runner.start('c')).toBe(true);
  });

  describe('abandoned sessions', () => {
    const open = new Set<string>();

    beforeEach(async () => {
      vi.useFakeTimers();
      open.clear();
      get.mockImplementation((id) => (open.has(id) ? Promise.resolve() : null));
      create.mockImplementation(async (id) => void open.add(id));
      close.mockImplementation(async (id) => void open.delete(id));
      await runner.start('a');
      await runner.start('b');
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the session until a new user needs its slot', async () => {
      runner.leave('a');
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect(close).not.toHaveBeenCalled();

      expect(runner.rejoin('a')).toBe(true);
      expect(openCrm.mock.calls).toEqual([['a'], ['b']]);
    });

    it('gives the slot to one new user and creates their context after the old one closes', async () => {
      runner.leave('a');
      await vi.advanceTimersByTimeAsync(31_000);
      let finishClosing!: () => void;
      close.mockImplementationOnce((id) => {
        open.delete(id);
        return new Promise((resolve) => (finishClosing = resolve));
      });

      const started = runner.start('c');
      expect(runner.rejoin('a')).toBe(false);
      expect(await runner.start('d')).toBe(false);
      expect(open).toEqual(new Set(['b']));

      finishClosing();
      expect(await started).toBe(true);
      expect(open).toEqual(new Set(['b', 'c']));
    });

    it('leaves no context behind when the new user leaves while waiting', async () => {
      runner.leave('a');
      await vi.advanceTimersByTimeAsync(31_000);
      let finishClosing!: () => void;
      close.mockImplementationOnce((id) => {
        open.delete(id);
        return new Promise((resolve) => (finishClosing = resolve));
      });

      const started = runner.start('c');
      await runner.stop('c');
      finishClosing();

      expect(await started).toBe(false);
      expect(openCrm).not.toHaveBeenCalledWith('c');
      expect(open).toEqual(new Set(['b']));
    });
  });

  it('does not return to a session that is missing or closing', () => {
    get.mockReturnValue(null);

    expect(runner.rejoin('a')).toBe(false);
  });
});
