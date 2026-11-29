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
    expect(manager.get('first')).toBeNull();
    expect(await manager.get('second')).toBe(second);
    await expect(second.newPage()).resolves.toBeDefined();
  });

  it('returns a context that is still being created', async () => {
    const creating = manager.create('same');

    expect(await manager.get('same')).toBe(await creating);
  });

  it('creates a new context only after the old one has closed', async () => {
    const old = await manager.create('returning');
    const closeOld = old.close.bind(old);
    let allowClose!: () => void;
    const closeAllowed = new Promise<void>((resolve) => (allowClose = resolve));
    vi.spyOn(old, 'close').mockImplementation(() => closeAllowed.then(() => closeOld()));
    const created = vi.fn();

    const closing = manager.close('returning');
    expect(manager.get('returning')).toBeNull();
    const next = manager.create('returning');
    void next.then(created);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(created).not.toHaveBeenCalled();

    allowClose();
    await closing;
    expect(await next).not.toBe(old);
    expect(await manager.get('returning')).toBe(await next);
  });

  it('closes a context that was still being created', async () => {
    const creating = manager.create('leaving');

    await manager.close('leaving');

    await expect((await creating).newPage()).rejects.toThrow('closed');
    expect(manager.get('leaving')).toBeNull();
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
    expect(stopped.get('failed')).toBeNull();
  });
});
