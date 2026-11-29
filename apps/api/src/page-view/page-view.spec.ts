import type { Page } from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserService } from '../browser/browser.service';
import { PageView } from './page-view';

describe('PageView', () => {
  const browserService = new BrowserService();
  let page: Page;
  let view: PageView;

  const repaint = async () => {
    for (const color of ['blue', 'green', 'black', 'white']) {
      await page.evaluate((value) => (document.body.style.background = value), color);
      await page.waitForTimeout(100);
    }
  };

  beforeAll(() => browserService.onModuleInit());
  afterAll(() => browserService.onApplicationShutdown());

  beforeEach(async () => {
    const context = await browserService.newContext();
    page = await context.newPage();
    view = new PageView(page);
  });

  it('streams JPEG frames, the next one only after the previous is handled', async () => {
    const frames: Buffer[] = [];
    const release: (() => void)[] = [];
    let hold = true;
    await view.stream((jpeg) => {
      frames.push(jpeg);
      return hold ? new Promise<void>((resolve) => release.push(resolve)) : Promise.resolve();
    });
    await vi.waitFor(() => expect(frames.length).toBeGreaterThan(0));
    expect([...frames[0]!.subarray(0, 2)]).toEqual([0xff, 0xd8]);

    await repaint();
    const held = frames.length;
    await repaint();
    expect(frames.length).toBe(held);

    hold = false;
    for (const resolve of release) resolve();
    await repaint();
    expect(frames.length).toBeGreaterThan(held);
  });

  it('makes every close call wait for the same close', async () => {
    const first = view.close();

    expect(view.close()).toBe(first);
    await first;
    expect(page.isClosed()).toBe(true);
  });
});
