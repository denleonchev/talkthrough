import type { Locator } from 'playwright';

const FORM_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type TimeLeft = () => { timeout: number };

export interface FieldStrategy {
  enter(control: Locator, value: string, timeLeft: TimeLeft): Promise<void>;
  /** Turns the text in the form into the value that the rest of our code uses. */
  parseFormText(text: string): string;
  /** Returns the value as the saved contact's page shows it. */
  formatForSavedPage(value: string): string;
}

export class TextInputStrategy implements FieldStrategy {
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

/** Values are YYYY-MM-DD. EspoCRM shows 14/05/1990 in the form and 14 May, 1990 on the saved contact's page. */
export class DateInputStrategy implements FieldStrategy {
  // EspoCRM clears a pasted date, so it is typed.
  async enter(control: Locator, value: string, timeLeft: TimeLeft) {
    await control.press('ControlOrMeta+a', timeLeft());
    await control.press('Backspace', timeLeft());
    await control.pressSequentially(value.replace(ISO_DATE, '$3/$2/$1'), timeLeft());
    await control.press('Tab', timeLeft());
  }

  parseFormText(text: string): string {
    return text.replace(FORM_DATE, '$3-$2-$1');
  }

  formatForSavedPage(value: string): string {
    return value.replace(ISO_DATE, (_, year, month, day) => `${day} ${MONTHS[Number(month) - 1]}, ${year}`);
  }
}

const TEXT_INPUT_STRATEGY = new TextInputStrategy();

// The keys are field ids. Other fields are text.
const FIELD_STRATEGIES: Partial<Record<string, FieldStrategy>> = {
  birthday: new DateInputStrategy(),
};

export function getFieldStrategy(fieldId: string): FieldStrategy {
  return FIELD_STRATEGIES[fieldId] ?? TEXT_INPUT_STRATEGY;
}
