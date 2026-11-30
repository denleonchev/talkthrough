const EMAIL = /^[a-z0-9._%+-]+@([a-z0-9-]+\.)+[a-z]{2,}$/i;
const PHONE = /^\+?\d{3,}$/;
const PHONE_SEPARATORS = /[\s().-]/g;

type PreparedValue = { value: string } | { problem: string };

interface FieldRules {
  prepare: (value: string) => PreparedValue;
  getQuestion?: (previousValue: string, value: string) => string | null;
}

const countDigits = (phone: string) => phone.replace(/\D/g, '').length;

const checkEmail = (email: string): PreparedValue =>
  EMAIL.test(email) ? { value: email } : { problem: 'The email is incomplete or invalid. Ask the user to say the whole email.' };

const cleanPhone = (phone: string): PreparedValue => {
  const value = phone.replace(PHONE_SEPARATORS, '');
  return PHONE.test(value) ? { value } : { problem: 'A phone number needs at least 3 digits and may start with +.' };
};

const askAboutDigitCount = (previousPhone: string, phone: string) =>
  previousPhone && phone && countDigits(previousPhone) !== countDigits(phone)
    ? 'The number of digits has changed. Say the new number digit by digit and ask if it is right.'
    : null;

// The keys are field ids. Other fields have no rules.
const FIELD_RULES: Partial<Record<string, FieldRules>> = {
  emailAddress: { prepare: checkEmail },
  phoneNumber: { prepare: cleanPhone, getQuestion: askAboutDigitCount },
};

export function prepareValue(fieldId: string, value: string): PreparedValue {
  const trimmedValue = value.trim();
  const rules = FIELD_RULES[fieldId];
  return trimmedValue && rules ? rules.prepare(trimmedValue) : { value: trimmedValue };
}

export function getQuestion(fieldId: string, previousValue: string, value: string): string | null {
  return FIELD_RULES[fieldId]?.getQuestion?.(previousValue, value) ?? null;
}
