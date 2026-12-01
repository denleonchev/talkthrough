import type { FormField } from './crm.service';

const PHONE_ID = 'phoneNumber';
const PHONE_TYPE_ID = 'phoneNumber.type';

/** Phone Type always has a value, but EspoCRM saves it only with a phone number. */
export function getFieldsToSave(fields: FormField[]): FormField[] {
  const filledFields = fields.filter(({ value }) => value.trim());
  const hasPhone = filledFields.some(({ id }) => id === PHONE_ID);
  return filledFields.filter(({ id }) => id !== PHONE_TYPE_ID || hasPhone);
}
