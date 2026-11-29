import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { SCREEN_SIZE } from '@talkthrough/shared';
import { type Browser, chromium } from 'playwright';

@Injectable()
export class BrowserContextManager implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(BrowserContextManager.name);
  private browser?: Browser;
  private closing = false;

  async onModuleInit() {
    this.browser = await chromium.launch({
      chromiumSandbox: process.env.CHROMIUM_SANDBOX_ENABLED !== 'false',
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    });
    this.browser.on('disconnected', () => {
      if (!this.closing) this.logger.error('Chromium stopped unexpectedly');
    });
    this.logger.log(`Chromium ${this.browser.version()} started`);
  }

  async onApplicationShutdown() {
    this.closing = true;
    await this.browser?.close();
  }

  newContext() {
    if (!this.browser) throw new Error('Chromium is not running');
    return this.browser.newContext({ viewport: SCREEN_SIZE });
  }

  isRunning() {
    return this.browser?.isConnected() ?? false;
  }
}
