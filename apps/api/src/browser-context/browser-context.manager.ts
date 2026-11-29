import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { SCREEN_SIZE } from '@talkthrough/shared';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';

interface SessionContext {
  context: Promise<BrowserContext>;
  page: Promise<Page>;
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

  get(sessionId: string): Promise<BrowserContext> | null {
    const sessionContext = this.sessionContexts.get(sessionId);
    return sessionContext && !sessionContext.closing ? sessionContext.context : null;
  }

  getPage(sessionId: string): Promise<Page> | null {
    const sessionContext = this.sessionContexts.get(sessionId);
    return sessionContext && !sessionContext.closing ? sessionContext.page : null;
  }

  async create(sessionId: string): Promise<BrowserContext> {
    if (this.get(sessionId)) throw new Error(`Session ${sessionId} already has a browser context`);

    const previousClosing = this.sessionContexts.get(sessionId)?.closing;
    const created = this.newContext(sessionId, previousClosing);
    const sessionContext: SessionContext = {
      context: created.then(({ context }) => context),
      page: created.then(({ page }) => page),
    };
    this.sessionContexts.set(sessionId, sessionContext);
    sessionContext.context.catch(() => this.forget(sessionId, sessionContext));
    sessionContext.page.catch(() => undefined);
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

  private async newContext(sessionId: string, previousClosing?: Promise<void>) {
    await previousClosing?.catch(() => undefined);
    if (!this.browser) throw new Error('Chromium is not running');
    const startedAt = Date.now();
    const context = await this.browser.newContext({ viewport: SCREEN_SIZE });
    try {
      const page = await context.newPage();
      this.logContext('Browser context created', sessionId, startedAt);
      return { context, page };
    } catch (error) {
      await context.close();
      throw error;
    }
  }

  private async closeContext(sessionId: string, sessionContext: SessionContext) {
    const startedAt = Date.now();
    try {
      const created = await sessionContext.context.catch(() => undefined);
      if (!created) return;
      await created.close();
    } finally {
      this.forget(sessionId, sessionContext);
    }
    this.logContext('Browser context closed', sessionId, startedAt);
  }

  private forget(sessionId: string, sessionContext: SessionContext) {
    if (this.sessionContexts.get(sessionId) === sessionContext) this.sessionContexts.delete(sessionId);
  }

  private logContext(message: string, sessionId: string, startedAt: number) {
    this.logger.log({ sessionId, openContexts: this.sessionContexts.size, ms: Date.now() - startedAt }, message);
  }
}
