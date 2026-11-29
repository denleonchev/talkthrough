import { Injectable } from '@nestjs/common';
import { BrowserContextManager } from '../browser-context/browser-context.manager';

@Injectable()
export class ScreenshotService {
  constructor(private readonly browserContextManager: BrowserContextManager) {}

  async take(sessionId: string): Promise<Buffer<ArrayBuffer>> {
    const context = await this.browserContextManager.get(sessionId);
    const page = context?.pages()[0];
    if (!page) throw new Error(`Session ${sessionId} has no page`);

    const isBlank = (await page.locator('body').innerText()) === '';
    if (isBlank) {
      await page.setContent(
        `<body style="font: 48px sans-serif; text-align: center; padding-top: 200px">Session ${sessionId.slice(0, 4)}</body>`,
      );
    }
    return Buffer.from(await page.screenshot({ type: 'jpeg', quality: 70 }));
  }
}
