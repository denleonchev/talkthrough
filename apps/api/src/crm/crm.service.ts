import { Injectable, Logger } from '@nestjs/common';
import type { Page } from 'playwright';
import { BrowserContextManager } from '../browser-context/browser-context.manager';

const DEFAULT_URL = 'https://demo.us.espocrm.com/';
const STEP_TIMEOUT_MS = 20_000;
const CONTACT_FORM_HASH = '#Contact/create';
const FORM_CELL = '.cell[data-name]';
const FORM_CONTROL = 'input[type="text"], input[type="email"], textarea';
const SELECT_INPUT = '.selectize-input input';
const LINK_FIELD_PLACEHOLDER = 'Select';
// EspoCRM marks the whole Name group as required, but Save requires only the last name.
const REQUIRED_IN_GROUP = 'lastName';

export interface FormField {
  label: string;
  isRequired: boolean;
}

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

  async openContactForm(sessionId: string): Promise<{ wasOpen: boolean; fields: FormField[] }> {
    return this.run(sessionId, 'Opening the contact form', async (page, timeLeft) => {
      const lastName = page.getByRole('textbox', { name: 'Last Name' });
      const wasOpen = new URL(page.url()).hash === CONTACT_FORM_HASH && (await lastName.isVisible());
      if (!wasOpen) {
        await page.locator('li[data-name="Contact"] a').click(timeLeft());
        await page.getByRole('link', { name: 'Create Contact' }).click(timeLeft());
        await lastName.waitFor(timeLeft());
      }
      return { wasOpen, fields: await this.readFields(page) };
    });
  }

  private readFields(page: Page): Promise<FormField[]> {
    return page.locator(FORM_CELL).evaluateAll(
      (cells, { control, selectInput, linkPlaceholder, requiredInGroup }) =>
        cells.flatMap((cell) => {
          const cellLabel = cell.querySelector('.control-label')?.textContent?.replace('*', '').trim() ?? '';
          const isCellRequired = cell.querySelector('.required-sign') !== null;
          const controls = [...cell.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(control)].filter(
            (element) =>
              element.offsetParent && !element.matches(selectInput) && element.placeholder !== linkPlaceholder,
          );
          return controls.map(({ placeholder, dataset }) => ({
            label: placeholder || cellLabel,
            isRequired: isCellRequired && (controls.length === 1 || dataset.name === requiredInGroup),
          }));
        }),
      {
        control: FORM_CONTROL,
        selectInput: SELECT_INPUT,
        linkPlaceholder: LINK_FIELD_PLACEHOLDER,
        requiredInGroup: REQUIRED_IN_GROUP,
      },
    );
  }

  private async run<Result>(
    sessionId: string,
    action: string,
    step: (page: Page, timeLeft: () => { timeout: number }) => Promise<Result>,
  ): Promise<Result> {
    const page = await this.browserContextManager.getPage(sessionId);
    if (!page) throw new Error(`Session ${sessionId} has no page`);

    const startedAt = Date.now();
    const timeLeft = () => ({ timeout: Math.max(1, startedAt + STEP_TIMEOUT_MS - Date.now()) });
    try {
      const result = await step(page, timeLeft);
      this.logger.log({ sessionId, ms: Date.now() - startedAt }, `${action} finished`);
      return result;
    } catch (error) {
      const isSessionOpen = this.browserContextManager.getPage(sessionId) !== null;
      if (isSessionOpen) this.logger.error({ sessionId, err: error }, `${action} failed`);
      throw error;
    }
  }
}
