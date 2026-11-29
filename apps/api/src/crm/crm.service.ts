import { Injectable, Logger } from '@nestjs/common';
import type { Page } from 'playwright';
import { BrowserContextManager } from '../browser-context/browser-context.manager';

const DEFAULT_URL = 'https://demo.us.espocrm.com/';
const STEP_TIMEOUT_MS = 20_000;

@Injectable()
export class CrmService {
  private readonly logger = new Logger(CrmService.name);

  constructor(private readonly browserContextManager: BrowserContextManager) {}

  async open(sessionId: string) {
    await this.run(sessionId, 'Opening EspoCRM', async (page, timeLeft) => {
      const url = process.env.ESPO_URL || DEFAULT_URL;
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', ...timeLeft() });
      if (response && !response.ok()) throw new Error(`EspoCRM answered ${response.status()}`);
      await page.locator('#btn-login').waitFor(timeLeft());
    });
  }

  async logIn(sessionId: string) {
    await this.run(sessionId, 'Logging in to EspoCRM', async (page, timeLeft) => {
      await page.locator('#btn-login').click(timeLeft());
      await page.locator('li[data-name="Contact"] a').waitFor(timeLeft());
    });
  }

  private async run(
    sessionId: string,
    action: string,
    step: (page: Page, timeLeft: () => { timeout: number }) => Promise<void>,
  ) {
    const page = await this.browserContextManager.getPage(sessionId);
    if (!page) throw new Error(`Session ${sessionId} has no page`);

    const startedAt = Date.now();
    const timeLeft = () => ({ timeout: Math.max(1, startedAt + STEP_TIMEOUT_MS - Date.now()) });
    try {
      await step(page, timeLeft);
    } catch (error) {
      const isSessionOpen = this.browserContextManager.getPage(sessionId) !== null;
      if (isSessionOpen) this.logger.error({ sessionId, err: error }, `${action} failed`);
      throw error;
    }
    this.logger.log({ sessionId, ms: Date.now() - startedAt }, `${action} finished`);
  }
}
