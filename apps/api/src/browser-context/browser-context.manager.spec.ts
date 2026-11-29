import { Test } from '@nestjs/testing';
import { chromium } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BrowserContextManager } from './browser-context.manager';

const createApp = async () => {
  const moduleRef = await Test.createTestingModule({ providers: [BrowserContextManager] }).compile();
  return moduleRef.createNestApplication({ logger: false });
};

describe('BrowserContextManager', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('starts Chromium with the app and closes it on shutdown', async () => {
    const app = await createApp();
    const browser = app.get(BrowserContextManager);

    await app.init();
    expect(browser.isRunning()).toBe(true);

    await app.close();
    expect(browser.isRunning()).toBe(false);
  });

  it('does not let the app start without Chromium', async () => {
    vi.spyOn(chromium, 'launch').mockRejectedValue(new Error('no browser'));
    const app = await createApp();

    await expect(app.init()).rejects.toThrow('no browser');
  });

  it.each([
    [undefined, true],
    ['false', false],
  ])('with CHROMIUM_SANDBOX_ENABLED=%j sets the sandbox to %j', async (value, expected) => {
    vi.stubEnv('CHROMIUM_SANDBOX_ENABLED', value);
    const launch = vi.spyOn(chromium, 'launch').mockRejectedValue(new Error('no browser'));
    const app = await createApp();

    await expect(app.init()).rejects.toThrow('no browser');
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({ chromiumSandbox: expected }));
  });
});

describe('session contexts', () => {
  const manager = new BrowserContextManager();

  beforeAll(() => manager.onModuleInit());
  afterAll(() => manager.onApplicationShutdown());

  it('gives each session its own context and closes only that one', async () => {
    const first = await manager.create('first');
    const second = await manager.create('second');

    expect(first).not.toBe(second);
    expect(await manager.get('first')).toBe(first);
    expect(await manager.get('second')).toBe(second);
    await expect(manager.create('first')).rejects.toThrow('already has');

    await manager.close('first');
    await expect(manager.get('first')).rejects.toThrow('has no browser context');
    expect(await manager.get('second')).toBe(second);
    await expect(second.newPage()).resolves.toBeDefined();
  });

  it('closes a context that was still being created', async () => {
    const creating = manager.create('leaving');

    await manager.close('leaving');

    await expect((await creating).newPage()).rejects.toThrow('closed');
    await expect(manager.get('leaving')).rejects.toThrow('has no browser context');
  });

  it('makes every close call wait until the context has closed', async () => {
    const context = await manager.create('twice');
    const closed = vi.fn();
    context.on('close', closed);

    const first = manager.close('twice');
    await manager.close('twice');
    expect(closed).toHaveBeenCalledTimes(1);
    await first;
  });

  it('forgets a context that could not be created', async () => {
    const stopped = new BrowserContextManager();

    await expect(stopped.create('failed')).rejects.toThrow('Chromium is not running');
    await expect(stopped.create('failed')).rejects.toThrow('Chromium is not running');
  });
});
