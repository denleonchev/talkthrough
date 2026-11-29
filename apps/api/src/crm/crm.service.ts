import { Injectable, Logger } from '@nestjs/common';
import type { Page } from 'playwright';
import { BrowserContextManager } from '../browser-context/browser-context.manager';

const DEFAULT_URL = 'https://demo.us.espocrm.com/';
const LOAD_TIMEOUT_MS = 20_000;

@Injectable()
export class CrmService {
  private readonly logger = new Logger(CrmService.name);

  constructor(private readonly browserContextManager: BrowserContextManager) {}

  async open(sessionId: string) {
    const page = await this.browserContextManager.getPage(sessionId);
    if (!page) throw new Error(`Session ${sessionId} has no page`);

    const startedAt = Date.now();
    try {
      await this.load(page);
    } catch (error) {
      const isSessionOpen = this.browserContextManager.getPage(sessionId) !== null;
      if (isSessionOpen) this.logger.error({ sessionId, err: error }, 'EspoCRM failed to open');
      throw error;
    }
    this.logger.log({ sessionId, ms: Date.now() - startedAt }, 'EspoCRM opened');
  }

  private async load(page: Page) {
    const url = process.env.ESPO_URL || DEFAULT_URL;
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: LOAD_TIMEOUT_MS });
    if (response && !response.ok()) throw new Error(`EspoCRM answered ${response.status()}`);
    await page.locator('#btn-login').waitFor({ timeout: LOAD_TIMEOUT_MS });
  }
}
