import type { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { type Browser, chromium } from 'playwright';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserContextManager } from './browser-context.manager';
import { BrowserPageLostEvent } from './browser-page-lost.event';

const createApp = async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [EventEmitterModule.forRoot()],
    providers: [BrowserContextManager],
  }).compile();
  return moduleRef.createNestApplication({ logger: false });
};

describe('BrowserContextManager', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('starts Chromium with the app and closes it on shutdown', async () => {
    const launch = vi.spyOn(chromium, 'launch');
    const app = await createApp();

    await app.init();
    const browser = await launch.mock.results[0]!.value;
    expect(browser.isConnected()).toBe(true);

    await app.close();
    expect(browser.isConnected()).toBe(false);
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
  const manager = new BrowserContextManager(new EventEmitter2());

  beforeAll(() => manager.onModuleInit());
  afterAll(() => manager.onApplicationShutdown());

  it('gives each session its own context and closes only that one', async () => {
    const first = await manager.create('first');
    const second = await manager.create('second');

    expect(first).not.toBe(second);
    expect(first.pages()).toEqual([await manager.getPage('first')]);
    expect(await manager.get('first')).toBe(first);
    expect(await manager.get('second')).toBe(second);
    await expect(manager.create('first')).rejects.toThrow('already has');

    await manager.close('first');
    expect(manager.get('first')).toBeNull();
    expect(manager.getPage('first')).toBeNull();
    expect(await manager.get('second')).toBe(second);
    await expect(second.newPage()).resolves.toBeDefined();
  });

  it('returns a context and its page that are still being created', async () => {
    const creating = manager.create('same');
    const page = manager.getPage('same');

    expect(await manager.get('same')).toBe(await creating);
    expect((await creating).pages()).toEqual([await page]);
  });

  it('never returns another page as the page of the session', async () => {
    const context = await manager.create('popup');
    const page = await manager.getPage('popup');
    const popup = await context.newPage();
    expect(await manager.getPage('popup')).toBe(page);

    await page!.close();
    expect(context.pages()).toEqual([popup]);
    expect(await manager.getPage('popup')).toBe(page);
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
    expect(manager.getPage('returning')).toBeNull();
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

  it('closes the context when its page could not be opened', async () => {
    const close = vi.fn(async () => undefined);
    const newPage = vi.fn().mockRejectedValue(new Error('no page'));
    const browser = { on: vi.fn(), version: () => '', newContext: async () => ({ newPage, close }) };
    vi.spyOn(chromium, 'launch').mockResolvedValueOnce(browser as unknown as Browser);
    const failing = new BrowserContextManager(new EventEmitter2());
    await failing.onModuleInit();

    await expect(failing.create('failed')).rejects.toThrow('no page');
    expect(close).toHaveBeenCalledTimes(1);
    expect(failing.get('failed')).toBeNull();
  });

  it('logs a context that could not be created and starts Chromium for the next one', async () => {
    const logError = vi.spyOn(Logger.prototype, 'error');
    vi.spyOn(chromium, 'launch').mockRejectedValueOnce(new Error('no browser'));
    const failing = new BrowserContextManager(new EventEmitter2());

    await expect(failing.create('failed')).rejects.toThrow('no browser');
    expect(failing.get('failed')).toBeNull();
    expect(failing.getPage('failed')).toBeNull();
    expect(logError).toHaveBeenCalledTimes(1);

    await expect(failing.create('next')).resolves.toBeDefined();
    await failing.onApplicationShutdown();
  });
});

describe('lost pages', () => {
  let manager: BrowserContextManager;
  let eventEmitter: EventEmitter2;
  let browser: Browser;
  const onLost = vi.fn<(event: BrowserPageLostEvent) => void>();

  beforeEach(async () => {
    const launch = vi.spyOn(chromium, 'launch');
    eventEmitter = new EventEmitter2();
    manager = new BrowserContextManager(eventEmitter);
    await manager.onModuleInit();
    browser = await launch.mock.results.at(-1)!.value;
    onLost.mockReset();
    eventEmitter.on(BrowserPageLostEvent.eventName, onLost);
    await manager.create('a');
    await manager.create('b');
  });

  afterEach(async () => {
    await manager.onApplicationShutdown();
    vi.restoreAllMocks();
  });

  it('reports every session and starts Chromium again after it stops', async () => {
    eventEmitter.on(BrowserPageLostEvent.eventName, ({ sessionId }: BrowserPageLostEvent) => {
      void manager.close(sessionId).catch(() => undefined);
    });

    await browser.close();

    await vi.waitFor(() => expect(onLost.mock.calls.map(([{ sessionId }]) => sessionId).sort()).toEqual(['a', 'b']));
    const next = await manager.create('next');
    expect(next.browser()).not.toBe(browser);
    expect(next.pages()).toEqual([await manager.getPage('next')]);
  });

  it('reports only the session whose page closed', async () => {
    await (await manager.getPage('a'))!.close();

    expect(onLost.mock.calls).toEqual([[{ sessionId: 'a' }]]);
    expect(browser.isConnected()).toBe(true);
  });

  it('reports only the session whose page crashed', async () => {
    const page: unknown = await manager.getPage('a');

    (page as EventEmitter).emit('crash');

    expect(onLost.mock.calls).toEqual([[{ sessionId: 'a' }]]);
  });

  it('reports nothing when a session or the app closes normally', async () => {
    await manager.close('a');
    await manager.onApplicationShutdown();

    expect(onLost).not.toHaveBeenCalled();
  });
});
