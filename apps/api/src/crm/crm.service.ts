import { Injectable, Logger } from '@nestjs/common';
import type { Locator, Page } from 'playwright';
import { BrowserContextManager } from '../browser-context/browser-context.manager';

const DEFAULT_URL = 'https://demo.us.espocrm.com/';
const STEP_TIMEOUT_MS = 20_000;
const CONTACT_FORM_HASH = '#Contact/create';
const FORM_CELL = '.cell[data-name]:not([data-name="birthday"])'; // The birthday field clears typed text.
// "Select" fields link to other records.
const CONTROL =
  ':is(input[type="text"], input[type="email"], textarea):not(.selectize-input input, [placeholder="Select"]):visible';
// EspoCRM marks the whole Name group as required, but Save requires only the last name.
const REQUIRED_IN_GROUP = 'lastName';

export interface FormField {
  /** The EspoCRM name of the cell and, in a group, of the control: `emailAddress`, `name.lastName`. */
  id: string;
  label: string;
  value: string;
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
      const wasOpen = await this.isContactFormOpen(page);
      if (!wasOpen) {
        await page.locator('li[data-name="Contact"] a').click(timeLeft());
        await page.getByRole('link', { name: 'Create Contact' }).click(timeLeft());
        await this.getLastName(page).waitFor(timeLeft());
      }
      return { wasOpen, fields: await this.readFields(page) };
    });
  }

  async readContactForm(sessionId: string): Promise<FormField[] | null> {
    return this.run(sessionId, 'Reading the contact form', async (page) =>
      (await this.isContactFormOpen(page)) ? this.readFields(page) : null,
    );
  }

  async fillField(sessionId: string, fieldId: string, value: string): Promise<string> {
    return this.run(sessionId, 'Filling a field', async (page, timeLeft) => {
      const control = this.getControl(page, fieldId);
      await control.scrollIntoViewIfNeeded(timeLeft());
      await control.fill(value, timeLeft());
      await control.blur(timeLeft());
      return control.inputValue(timeLeft());
    });
  }

  private getControl(page: Page, fieldId: string): Locator {
    const [cellName, controlName] = fieldId.split('.');
    const cell = page.locator(`.cell[data-name="${cellName}"]`);
    return cell.locator(controlName ? `[data-name="${controlName}"]` : CONTROL);
  }

  private getLastName(page: Page): Locator {
    return page.getByRole('textbox', { name: 'Last Name' });
  }

  private async isContactFormOpen(page: Page): Promise<boolean> {
    return new URL(page.url()).hash === CONTACT_FORM_HASH && (await this.getLastName(page).isVisible());
  }

  private readFields(page: Page): Promise<FormField[]> {
    return page.locator(`${FORM_CELL} ${CONTROL}`).evaluateAll((elements, requiredInGroup) => {
      const controls = elements as (HTMLInputElement | HTMLTextAreaElement)[];
      return controls.map((control) => {
        const cell = control.closest<HTMLElement>('.cell')!;
        const controlName = control.dataset.name;
        const isOnlyControl = controls.filter((other) => cell.contains(other)).length === 1;
        const cellLabel = cell.querySelector('.control-label')?.textContent?.replace('*', '').trim() ?? '';
        return {
          id: isOnlyControl || !controlName ? cell.dataset.name! : `${cell.dataset.name}.${controlName}`,
          label: control.placeholder || cellLabel,
          value: control.value,
          isRequired: !!cell.querySelector('.required-sign') && (isOnlyControl || controlName === requiredInGroup),
        };
      });
    }, REQUIRED_IN_GROUP);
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
