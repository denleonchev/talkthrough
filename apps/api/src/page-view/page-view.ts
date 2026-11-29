import { SCREEN_SIZE } from '@talkthrough/shared';
import type { Page } from 'playwright';

export type FrameHandler = (jpeg: Buffer<ArrayBuffer>) => Promise<unknown>;

export class PageView {
  private closing?: Promise<void>;

  constructor(private readonly page: Page) {}

  async stream(onFrame: FrameHandler) {
    const cdp = await this.page.context().newCDPSession(this.page);
    cdp.on('Page.screencastFrame', async ({ data, sessionId }) => {
      await onFrame(Buffer.from(data, 'base64')).catch(() => undefined);
      await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 70,
      maxWidth: SCREEN_SIZE.width,
      maxHeight: SCREEN_SIZE.height,
    });
  }

  close() {
    this.closing ??= this.page.context().close();
    return this.closing;
  }
}
