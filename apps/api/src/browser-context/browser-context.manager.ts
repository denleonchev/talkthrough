import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SCREEN_SIZE } from '@talkthrough/shared';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';
import { BrowserPageLostEvent } from './browser-page-lost.event';

interface SessionContext {
  context: Promise<BrowserContext>;
  page: Promise<Page>;
  closing?: Promise<void>;
}

@Injectable()
export class BrowserContextManager implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(BrowserContextManager.name);
  private browser?: Promise<Browser>;
  private closing = false;
  private readonly sessionContexts = new Map<string, SessionContext>();

  constructor(private readonly eventEmitter: EventEmitter2) {}

  async onModuleInit() {
    await this.getBrowser();
  }

  async onApplicationShutdown() {
    this.closing = true;
    const browser = await this.browser?.catch(() => undefined);
    await browser?.close();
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
    sessionContext.context.catch((error: unknown) => {
      this.logger.error({ sessionId, err: error }, 'Browser context failed to open');
      this.forget(sessionId, sessionContext);
    });
    sessionContext.page.then(
      (page) => this.watchPage(page, sessionId, sessionContext),
      () => undefined,
    );
    return sessionContext.context;
  }

  async close(sessionId: string) {
    const sessionContext = this.sessionContexts.get(sessionId);
    if (!sessionContext) return;
    sessionContext.closing ??= this.closeContext(sessionId, sessionContext);
    await sessionContext.closing;
  }

  private getBrowser(): Promise<Browser> {
    this.browser ??= this.launch();
    return this.browser;
  }

  private async launch(): Promise<Browser> {
    try {
      const browser = await chromium.launch({
        chromiumSandbox: process.env.CHROMIUM_SANDBOX_ENABLED !== 'false',
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
      });
      browser.on('disconnected', () => {
        if (this.closing) return;
        this.logger.error('Chromium stopped unexpectedly');
        this.browser = undefined;
      });
      this.logger.log(`Chromium ${browser.version()} started`);
      return browser;
    } catch (error) {
      this.browser = undefined;
      throw error;
    }
  }

  private watchPage(page: Page, sessionId: string, sessionContext: SessionContext) {
    const handleLost = () => {
      const isCurrent = this.sessionContexts.get(sessionId) === sessionContext;
      if (this.closing || sessionContext.closing || !isCurrent) return;
      this.logger.error({ sessionId }, 'Page closed or crashed unexpectedly');
      this.eventEmitter.emit(BrowserPageLostEvent.eventName, new BrowserPageLostEvent(sessionId));
    };
    page.on('close', handleLost);
    page.on('crash', handleLost);
  }

  private async newContext(sessionId: string, previousClosing?: Promise<void>) {
    await previousClosing?.catch(() => undefined);
    if (this.closing) throw new Error('Chromium is shutting down');
    const startedAt = Date.now();
    const browser = await this.getBrowser();
    const context = await browser.newContext({ viewport: SCREEN_SIZE });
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
