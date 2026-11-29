import { Injectable } from '@nestjs/common';
import { SCREEN_SIZE } from '@talkthrough/shared';
import type { Page } from 'playwright';
import { BrowserContextManager } from '../browser-context/browser-context.manager';

type FrameHandler = (jpeg: Buffer<ArrayBuffer>) => Promise<unknown>;

@Injectable()
export class ScreencastService {
  constructor(private readonly browserContextManager: BrowserContextManager) {}

  async start(sessionId: string, onFrame: FrameHandler): Promise<() => Promise<void>> {
    const page = await this.browserContextManager.getPage(sessionId);
    if (!page) throw new Error(`Session ${sessionId} has no page`);
    await this.showClock(page, sessionId);

    const cdp = await page.context().newCDPSession(page);
    const stop = () => cdp.detach().catch(() => undefined);
    cdp.on('Page.screencastFrame', async ({ data, sessionId: frameId }) => {
      await onFrame(Buffer.from(data, 'base64')).catch(() => undefined);
      await cdp.send('Page.screencastFrameAck', { sessionId: frameId }).catch(() => undefined);
    });
    try {
      await cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 70,
        maxWidth: SCREEN_SIZE.width,
        maxHeight: SCREEN_SIZE.height,
      });
    } catch (error) {
      await stop();
      throw error;
    }
    return stop;
  }

  private async showClock(page: Page, sessionId: string) {
    const isBlank = (await page.locator('body').innerText()) === '';
    if (!isBlank) return;
    await page.setContent(`
      <body style="font: 48px sans-serif; text-align: center; padding-top: 150px">
        <p>Session ${sessionId.slice(0, 4)}</p>
        <p id="clock"></p>
        <script>
          const clock = document.getElementById('clock');
          const tick = () => (clock.textContent = new Date().toISOString().slice(11, 19) + ' UTC');
          tick();
          setInterval(tick, 1000);
        </script>
      </body>`);
  }
}
