import type { Locator } from 'playwright';

export const DEFAULT_DATE_FORMAT = 'DD/MM/YYYY';
const DATE_PARTS = /YYYY|MM|DD/g;
const SUPPORTED_DATE_FORMAT = /^(?:YYYY|MM|DD|[^A-Za-z])+$/;
const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\/]/g;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const PAUSE_ON_OPEN_LIST_MS = 600;

type TimeLeft = () => { timeout: number };

export interface FieldContext {
  /** EspoCRM's date format, such as MM/DD/YYYY. */
  dateFormat: string;
}

export type SelectizeElement = HTMLSelectElement & { selectize: { options: Record<string, unknown> } };

export interface FieldStrategy {
  /** Returns the element that the user sees, for scrolling and frames. */
  getVisibleElement(control: Locator): Locator;
  enter(control: Locator, value: string, timeLeft: TimeLeft, context: FieldContext): Promise<void>;
  /** Turns the text in the form into the value that the rest of our code uses. */
  parseFormText(text: string, context: FieldContext): string;
  /** Returns the value as the saved contact's page shows it. */
  formatForSavedPage(value: string): string;
}

export class TextInputStrategy implements FieldStrategy {
  getVisibleElement(control: Locator): Locator {
    return control;
  }

  async enter(control: Locator, value: string, timeLeft: TimeLeft) {
    await control.fill(value, timeLeft());
    await control.blur(timeLeft());
  }

  parseFormText(text: string): string {
    return text;
  }

  formatForSavedPage(value: string): string {
    return value;
  }
}

export function isSupportedDateFormat(format: string): boolean {
  return SUPPORTED_DATE_FORMAT.test(format) && ['YYYY', 'MM', 'DD'].every((part) => format.split(part).length === 2);
}

/** Values are YYYY-MM-DD. The form uses EspoCRM's date format, and the saved contact's page can show 14 May, 1990 or May 14, 1990. */
export class DateInputStrategy implements FieldStrategy {
  getVisibleElement(control: Locator): Locator {
    return control;
  }

  // EspoCRM clears a pasted date, so it is typed.
  async enter(control: Locator, value: string, timeLeft: TimeLeft, { dateFormat }: FieldContext) {
    await control.press('ControlOrMeta+a', timeLeft());
    await control.press('Backspace', timeLeft());
    await control.pressSequentially(this.toFormDate(value, dateFormat), timeLeft());
    await control.press('Tab', timeLeft());
  }

  parseFormText(text: string, { dateFormat }: FieldContext): string {
    const parts = dateFormat.match(DATE_PARTS) ?? [];
    const pattern = dateFormat
      .replace(REGEXP_SPECIAL, '\\$&')
      .replace(DATE_PARTS, (part) => (part === 'YYYY' ? '(\\d{4})' : '(\\d{2})'));
    const match = new RegExp(`^${pattern}$`).exec(text);
    if (!match) return text;
    const date = Object.fromEntries(parts.map((part, index) => [part, match[index + 1]]));
    return `${date.YYYY}-${date.MM}-${date.DD}`;
  }

  formatForSavedPage(value: string): string {
    return value.replace(ISO_DATE, (_, year, month, day) => `${day} ${MONTHS[Number(month) - 1]}, ${year}`);
  }

  private toFormDate(value: string, dateFormat: string): string {
    const match = ISO_DATE.exec(value);
    if (!match) return value;
    const [, YYYY, MM, DD] = match;
    const date: Record<string, string> = { YYYY: YYYY!, MM: MM!, DD: DD! };
    return dateFormat.replace(DATE_PARTS, (part) => date[part]!);
  }
}

/** EspoCRM hides the select and shows a Selectize list next to it. The select itself has only the chosen option. */
export class SelectStrategy implements FieldStrategy {
  getVisibleElement(control: Locator): Locator {
    return this.getList(control).locator('.selectize-input');
  }

  /** Changes nothing if the list doesn't have the value. */
  async enter(control: Locator, value: string, timeLeft: TimeLeft) {
    const isOption = await control.evaluate(
      (select: SelectizeElement, value) => Object.hasOwn(select.selectize.options, value),
      value,
      timeLeft(),
    );
    if (!isOption) return;

    await this.getVisibleElement(control).click(timeLeft());
    const option = this.getList(control).locator(`.option[data-value="${value}"]`);
    await option.waitFor(timeLeft());
    await control.page().waitForTimeout(PAUSE_ON_OPEN_LIST_MS);
    await option.click(timeLeft());
  }

  parseFormText(text: string): string {
    return text;
  }

  formatForSavedPage(value: string): string {
    return value;
  }

  private getList(control: Locator): Locator {
    return control.locator('xpath=following-sibling::*[1]');
  }
}

const TEXT_INPUT_STRATEGY = new TextInputStrategy();
const SELECT_STRATEGY = new SelectStrategy();

// The keys are field ids. Other fields are text.
const FIELD_STRATEGIES: Partial<Record<string, FieldStrategy>> = {
  birthday: new DateInputStrategy(),
  'name.salutationName': SELECT_STRATEGY,
  'phoneNumber.type': SELECT_STRATEGY,
};

export function getFieldStrategy(fieldId: string): FieldStrategy {
  return FIELD_STRATEGIES[fieldId] ?? TEXT_INPUT_STRATEGY;
}
