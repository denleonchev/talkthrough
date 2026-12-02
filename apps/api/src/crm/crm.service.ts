import { Injectable, Logger } from '@nestjs/common';
import type { Locator, Page, Request, Response } from 'playwright';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { showFrame } from './action-frame';
import {
  DEFAULT_DATE_FORMAT,
  type FieldContext,
  getFieldStrategy,
  isSupportedDateFormat,
  type SelectizeElement,
} from './field-strategies';
import { getFieldsToSave } from './fields-to-save';

const DEFAULT_URL = 'https://demo.us.espocrm.com/';
const STEP_TIMEOUT_MS = 20_000;
// Shorter than the 30 s after which a disconnected session can be replaced.
const SAVE_TIMEOUT_MS = 15_000;
const FRAME_BEFORE_CLICK_MS = 600;
const PAUSE_ON_CONTACTS_MS = 1_000;
const FRAME_BEFORE_CREATE_CLICK_MS = 1_000;
const FRAME_BEFORE_SAVE_CLICK_MS = 1_000;
const FRAME_BEFORE_CANCEL_CLICK_MS = 1_000;
const DUPLICATE_WARNING_TIMEOUT_MS = 2_000;
const FRAME_AFTER_FILL_MS = 2_500;
const CONTACT_FORM_HASH = '#Contact/create';
const SAVED_CONTACT_HASH = '#Contact/view/';
const CREATE_CONTACT_PATH = '/api/v1/Contact';
const APP_USER_PATH = '/api/v1/App/user';
const APP_USER_TIMEOUT_MS = 5_000;
const ERROR_NOTIFICATION = '#notification.alert-danger';
const CANCEL_DUPLICATE = '[id^="duplicate-modal-container"] button[data-name="cancel"]';
const HTTP_CONFLICT = 409;
const FORM_CELL = '.cell[data-name]';
// "Select" fields link to other records.
const CONTROL =
  ':is(input[type="text"], input[type="email"], textarea):not(.selectize-input input, [placeholder="Select"]):visible';
const SELECT = 'select.selectized:is([data-name], [data-property-type="type"])';
// These fields have no label of their own on the form. The keys are field ids.
const MISSING_LABELS: Partial<Record<string, string>> = {
  'name.salutationName': 'Salutation',
  'phoneNumber.type': 'Phone Type',
};
// EspoCRM marks the whole Name group as required, but Save requires only the last name.
const REQUIRED_IN_GROUP = 'lastName';

export const SaveOutcome = {
  Saved: 'saved',
  NotSaved: 'not_saved',
  Unclear: 'unclear',
} as const;

export type SaveOutcome = (typeof SaveOutcome)[keyof typeof SaveOutcome];

const PageAfterSave = {
  SavedContact: 'saved-contact',
  Error: 'error',
} as const;

type PageAfterSave = (typeof PageAfterSave)[keyof typeof PageAfterSave];

/** Part of EspoCRM's answer about the logged-in user. */
interface AppUser {
  settings?: { dateFormat?: string };
  preferences?: { dateFormat?: string };
}

export interface FormField {
  /** The EspoCRM name of the cell and, in a group, of the control: `emailAddress`, `name.lastName`. */
  id: string;
  label: string;
  value: string;
  isRequired: boolean;
  /** Only for lists. An empty value clears the field and is not an option. */
  options?: string[];
}

@Injectable()
export class CrmService {
  private readonly logger = new Logger(CrmService.name);
  private readonly dateFormats = new WeakMap<Page, string>();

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
      const isAppUser = (response: Response) =>
        response.ok() && new URL(response.url()).pathname.endsWith(APP_USER_PATH);
      const appUser = page.waitForResponse(isAppUser, { timeout: APP_USER_TIMEOUT_MS }).catch(() => null);
      await page.locator('#btn-login').click(timeLeft());
      await page.locator('li[data-name="Contact"] a').waitFor(timeLeft());
      await this.rememberDateFormat(sessionId, page, await appUser);
    });
  }

  async openContacts(sessionId: string) {
    await this.run(sessionId, 'Opening the contacts page', async (page, timeLeft) => {
      await this.showAndClick(page.locator('li[data-name="Contact"] a'), timeLeft);
      await this.getCreateLink(page).waitFor(timeLeft());
      await page.waitForTimeout(PAUSE_ON_CONTACTS_MS);
    });
  }

  /** The contacts page must be open. */
  async openContactForm(sessionId: string): Promise<FormField[]> {
    return this.run(sessionId, 'Opening the contact form', async (page, timeLeft) => {
      await this.showAndClick(this.getCreateLink(page), timeLeft, FRAME_BEFORE_CREATE_CLICK_MS);
      await this.getLastName(page).waitFor(timeLeft());
      return this.readFields(page);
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
      const strategy = getFieldStrategy(fieldId);
      const visibleElement = strategy.getVisibleElement(control);
      await visibleElement.scrollIntoViewIfNeeded(timeLeft());
      const context = this.getFieldContext(page);
      await strategy.enter(control, value, timeLeft, context);
      await this.tryToShowFrame(visibleElement, FRAME_AFTER_FILL_MS);
      return strategy.parseFormText(await control.inputValue(timeLeft()), context);
    });
  }

  /** Throws only before Save is clicked, so an error means that nothing was saved. */
  async saveContact(sessionId: string, timeoutMs = SAVE_TIMEOUT_MS): Promise<SaveOutcome> {
    return this.run(
      sessionId,
      'Saving the contact',
      async (page, timeLeft) => {
        if (!(await this.isContactFormOpen(page))) throw new Error('The contact form is closed');
        const fields = await this.readFields(page);
        const saveButton = page.getByRole('button', { name: 'Save', exact: true });
        await saveButton.click({ trial: true, ...timeLeft() });
        await this.showBeforeClick(saveButton, FRAME_BEFORE_SAVE_CLICK_MS);
        // An old error can stay on the screen and must not be taken for the result of this save.
        await page.locator(ERROR_NOTIFICATION).evaluateAll((errors) => {
          for (const error of errors) error.setAttribute('data-old', '');
        });

        const outcome = await this.clickSave(page, saveButton, fields, timeLeft).catch((error: unknown) => {
          this.logger.warn({ sessionId, err: error }, 'The result of Save is unclear');
          return SaveOutcome.Unclear;
        });
        this.logger.log({ sessionId, outcome }, 'Save finished');
        return outcome;
      },
      timeoutMs,
    );
  }

  private async showAndClick(
    target: Locator,
    timeLeft: () => { timeout: number },
    frameMs = FRAME_BEFORE_CLICK_MS,
  ) {
    await target.waitFor(timeLeft());
    await this.showBeforeClick(target, frameMs);
    await target.click(timeLeft());
  }

  private async showBeforeClick(target: Locator, frameMs: number) {
    await this.tryToShowFrame(target, frameMs);
    await target.page().waitForTimeout(frameMs);
  }

  private async tryToShowFrame(target: Locator, durationMs: number) {
    await showFrame(target, durationMs).catch((error: unknown) => {
      this.logger.warn({ err: error }, 'Could not show a frame');
    });
  }

  private async clickSave(
    page: Page,
    saveButton: Locator,
    fields: FormField[],
    timeLeft: () => { timeout: number },
  ): Promise<SaveOutcome> {
    const isCreateRequest = (request: Request) =>
      request.method() === 'POST' && new URL(request.url()).pathname.endsWith(CREATE_CONTACT_PATH);
    let isRequestSent = false;
    let isConflict = false;
    let reportRefused!: (outcome: SaveOutcome) => void;
    const refused = new Promise<SaveOutcome>((resolve) => (reportRefused = resolve));
    const handleRequest = (request: Request) => {
      if (isCreateRequest(request)) isRequestSent = true;
    };
    const handleResponse = (response: Response) => {
      const isRefused = response.status() >= 400 && response.status() < 500;
      if (!isRefused || !isCreateRequest(response.request())) return;
      isConflict = response.status() === HTTP_CONFLICT;
      reportRefused(SaveOutcome.NotSaved);
    };

    page.on('request', handleRequest);
    page.on('response', handleResponse);
    try {
      await saveButton.click(timeLeft());
      const checkPage = async () => {
        const pageAfterSave = await this.waitForPageAfterSave(page, fields, timeLeft);
        if (pageAfterSave === PageAfterSave.SavedContact) return SaveOutcome.Saved;
        return isRequestSent ? SaveOutcome.Unclear : SaveOutcome.NotSaved;
      };
      const outcome = await Promise.race([refused, checkPage()]);
      if (isConflict) await this.tryToCloseDuplicateWarning(page);
      return outcome;
    } finally {
      page.off('request', handleRequest);
      page.off('response', handleResponse);
    }
  }

  // The warning covers Save, so the next save would fail. Its other button creates the duplicate.
  private async tryToCloseDuplicateWarning(page: Page) {
    const cancelButton = page.locator(CANCEL_DUPLICATE);
    const timeout = { timeout: DUPLICATE_WARNING_TIMEOUT_MS };
    try {
      await cancelButton.waitFor(timeout);
      await this.showBeforeClick(cancelButton, FRAME_BEFORE_CANCEL_CLICK_MS);
      await cancelButton.click(timeout);
      await cancelButton.waitFor({ state: 'hidden', ...timeout });
    } catch (error) {
      this.logger.warn({ err: error }, 'Could not close the duplicate warning');
    }
  }

  // The address changes before the contact's page is ready, so wait for the values too. The page can show
  // more than the form has, such as the phone type, so each word of a value must be in its cell.
  private async waitForPageAfterSave(
    page: Page,
    fields: FormField[],
    timeLeft: () => { timeout: number },
  ): Promise<PageAfterSave> {
    const expectedValues = getFieldsToSave(fields).map(({ id, value }) => ({
      cellName: id.split('.')[0]!,
      value: getFieldStrategy(id).formatForSavedPage(value),
    }));
    const result = await page.waitForFunction(
      ({ expectedValues, savedContactHash, newError, PageAfterSave }) => {
        // The page can show a date as Jan 04, 1960 or 4 Jan, 1960, so the order of words and leading zeros don't matter.
        const getWords = (text: string) =>
          text
            .split(/[\s,]+/)
            .filter(Boolean)
            .map((word) => word.replace(/^0+(?=\d)/, ''));
        const isShown = ({ cellName, value }: { cellName: string; value: string }) => {
          const savedFields = [...document.querySelectorAll<HTMLElement>(`.cell[data-name="${cellName}"] .field`)];
          const savedField = savedFields.find((field) => field.getClientRects().length > 0);
          const savedWords = getWords(savedField?.innerText ?? '');
          return getWords(value).every((word) => savedWords.includes(word));
        };
        if (location.hash.startsWith(savedContactHash)) {
          return expectedValues.every(isShown) ? PageAfterSave.SavedContact : null;
        }
        return document.querySelector(newError) ? PageAfterSave.Error : null;
      },
      {
        expectedValues,
        savedContactHash: SAVED_CONTACT_HASH,
        newError: `${ERROR_NOTIFICATION}:not([data-old])`,
        PageAfterSave,
      },
      timeLeft(),
    );
    return (await result.jsonValue())!;
  }

  private getControl(page: Page, fieldId: string): Locator {
    const [cellName, controlName] = fieldId.split('.');
    const cell = page.locator(`.cell[data-name="${cellName}"]`);
    return cell.locator(
      controlName ? `:is([data-name="${controlName}"], [data-property-type="${controlName}"])` : CONTROL,
    );
  }

  private getCreateLink(page: Page): Locator {
    return page.getByRole('link', { name: 'Create Contact' });
  }

  private getLastName(page: Page): Locator {
    return page.getByRole('textbox', { name: 'Last Name' });
  }

  private async isContactFormOpen(page: Page): Promise<boolean> {
    return new URL(page.url()).hash === CONTACT_FORM_HASH && (await this.getLastName(page).isVisible());
  }

  private async readFields(page: Page): Promise<FormField[]> {
    const controls = page.locator(`${FORM_CELL} ${CONTROL}, ${FORM_CELL} ${SELECT}`);
    const fields = await controls.evaluateAll((elements, requiredInGroup) => {
      const controls = elements as (HTMLInputElement | HTMLTextAreaElement | SelectizeElement)[];
      return controls.map((control) => {
        const cell = control.closest<HTMLElement>('.cell')!;
        const controlName = control.dataset.name ?? control.dataset.propertyType;
        const textControls = controls.filter((other) => cell.contains(other) && !('selectize' in other));
        const isOnlyTextControl = textControls.length === 1 && textControls[0] === control;
        const cellLabel = cell.querySelector('.control-label')?.textContent?.replace('*', '').trim() ?? '';
        return {
          id: isOnlyTextControl || !controlName ? cell.dataset.name! : `${cell.dataset.name}.${controlName}`,
          label: ('placeholder' in control && control.placeholder) || cellLabel,
          value: control.value,
          isRequired: !!cell.querySelector('.required-sign') && (isOnlyTextControl || controlName === requiredInGroup),
          ...('selectize' in control && { options: Object.keys(control.selectize.options).filter(Boolean) }),
        };
      });
    }, REQUIRED_IN_GROUP);
    const context = this.getFieldContext(page);
    return fields.map((field) => ({
      ...field,
      label: MISSING_LABELS[field.id] ?? field.label,
      value: getFieldStrategy(field.id).parseFormText(field.value, context),
    }));
  }

  // EspoCRM sends its settings, including the date format, when the user logs in. Any demo user can change the format.
  private async rememberDateFormat(sessionId: string, page: Page, appUser: Response | null) {
    const { settings, preferences } = ((await appUser?.json().catch(() => null)) ?? {}) as AppUser;
    const dateFormat = preferences?.dateFormat || settings?.dateFormat;
    if (dateFormat && isSupportedDateFormat(dateFormat)) {
      this.dateFormats.set(page, dateFormat);
      this.logger.log({ sessionId, dateFormat }, 'EspoCRM date format read');
      return;
    }
    this.logger.warn({ sessionId, dateFormat }, `Unknown EspoCRM date format, using ${DEFAULT_DATE_FORMAT}`);
  }

  private getFieldContext(page: Page): FieldContext {
    return { dateFormat: this.dateFormats.get(page) ?? DEFAULT_DATE_FORMAT };
  }

  private async run<Result>(
    sessionId: string,
    action: string,
    step: (page: Page, timeLeft: () => { timeout: number }) => Promise<Result>,
    timeoutMs = STEP_TIMEOUT_MS,
  ): Promise<Result> {
    const page = await this.browserContextManager.getPage(sessionId);
    if (!page) throw new Error(`Session ${sessionId} has no page`);

    const startedAt = Date.now();
    const timeLeft = () => ({ timeout: Math.max(1, startedAt + timeoutMs - Date.now()) });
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
