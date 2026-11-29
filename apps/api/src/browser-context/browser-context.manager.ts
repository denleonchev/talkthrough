import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { SCREEN_SIZE } from '@talkthrough/shared';
import { type Browser, type BrowserContext, chromium } from 'playwright';

interface SessionContext {
  context: Promise<BrowserContext>;
  closing?: Promise<void>;
}

@Injectable()
export class BrowserContextManager implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(BrowserContextManager.name);
  private browser?: Browser;
  private closing = false;
  private readonly sessionContexts = new Map<string, SessionContext>();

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

  async create(sessionId: string): Promise<BrowserContext> {
    if (this.sessionContexts.has(sessionId)) {
      throw new Error(`Session ${sessionId} already has a browser context`);
    }
    const context = this.newContext();
    this.sessionContexts.set(sessionId, { context });
    context.catch(() => this.sessionContexts.delete(sessionId));
    return context;
  }

  async get(sessionId: string): Promise<BrowserContext> {
    const sessionContext = this.sessionContexts.get(sessionId);
    if (!sessionContext || sessionContext.closing) {
      throw new Error(`Session ${sessionId} has no browser context`);
    }
    return sessionContext.context;
  }

  async close(sessionId: string) {
    const sessionContext = this.sessionContexts.get(sessionId);
    if (!sessionContext) return;
    sessionContext.closing ??= this.closeContext(sessionId, sessionContext);
    await sessionContext.closing;
  }

  isRunning() {
    return this.browser?.isConnected() ?? false;
  }

  private async newContext() {
    if (!this.browser) throw new Error('Chromium is not running');
    return this.browser.newContext({ viewport: SCREEN_SIZE });
  }

  private async closeContext(sessionId: string, { context }: SessionContext) {
    try {
      const created = await context.catch(() => undefined);
      await created?.close();
    } finally {
      this.sessionContexts.delete(sessionId);
    }
  }
}
