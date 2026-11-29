import { Test } from '@nestjs/testing';
import { chromium } from 'playwright';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserService } from './browser.service';

const createApp = async () => {
  const moduleRef = await Test.createTestingModule({ providers: [BrowserService] }).compile();
  return moduleRef.createNestApplication({ logger: false });
};

describe('BrowserService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('starts Chromium with the app and closes it on shutdown', async () => {
    const app = await createApp();
    const browser = app.get(BrowserService);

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
    ['', true],
    ['true', true],
    ['False', true],
    ['0', true],
    ['false', false],
  ])('with CHROMIUM_SANDBOX_ENABLED=%j sets the sandbox to %j', async (value, expected) => {
    vi.stubEnv('CHROMIUM_SANDBOX_ENABLED', value);
    const launch = vi.spyOn(chromium, 'launch').mockRejectedValue(new Error('no browser'));
    const app = await createApp();

    await expect(app.init()).rejects.toThrow('no browser');
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({ chromiumSandbox: expected }));
  });
});
