import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { ScenarioModule } from './scenario.module';
import { ScenarioRunner } from './scenario.runner';

describe('ScenarioRunner', () => {
  const get = vi.fn<(sessionId: string) => Promise<void> | null>();
  const create = vi.fn<(sessionId: string) => Promise<void>>();
  const close = vi.fn<(sessionId: string) => Promise<void>>();
  let runner: ScenarioRunner;

  beforeEach(async () => {
    get.mockReset().mockReturnValue(null);
    create.mockReset().mockResolvedValue();
    close.mockReset().mockResolvedValue();
    const moduleRef = await Test.createTestingModule({ imports: [ScenarioModule] })
      .overrideProvider(BrowserContextManager)
      .useValue({ get, create, close })
      .compile();
    moduleRef.useLogger(false);
    runner = moduleRef.get(ScenarioRunner);
  });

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
    expect(await runner.start('c')).toBe(true);
  });

  it('frees the slot even when the context fails to close', async () => {
    await runner.start('a');
    await runner.start('b');
    close.mockRejectedValueOnce(new Error('close failed'));

    await runner.stop('a');
    expect(await runner.start('c')).toBe(true);
  });

  describe('when the user leaves', () => {
    beforeEach(async () => {
      vi.useFakeTimers();
      await runner.start('a');
      get.mockReturnValue(Promise.resolve());
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the session for 30 seconds, then ends it', async () => {
      runner.leave('a');
      await vi.advanceTimersByTimeAsync(29_999);
      expect(close).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(close.mock.calls).toEqual([['a']]);
    });

    it('keeps the session if the user returns', async () => {
      runner.leave('a');
      await vi.advanceTimersByTimeAsync(20_000);

      expect(runner.rejoin('a')).toBe(true);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(close).not.toHaveBeenCalled();
    });

    it('waits the full 30 seconds again after another leave', async () => {
      runner.leave('a');
      await vi.advanceTimersByTimeAsync(20_000);
      runner.leave('a');
      await vi.advanceTimersByTimeAsync(29_999);
      expect(close).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(close).toHaveBeenCalledTimes(1);
    });
  });

  it('does not return to a session that is missing or closing', () => {
    get.mockReturnValue(null);

    expect(runner.rejoin('a')).toBe(false);
  });
});
