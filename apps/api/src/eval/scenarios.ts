import { expect } from 'vitest';
import { ToolName } from '../agent-tools/agent-tool';
import { prepareValue } from '../agent-tools/field-rules';
import type { ConversationResult, FilledValue, ToolCall } from './conversation';

const NEVER_GUESSED_LABELS = ['Salutation', 'Email', 'Birthday'];

export interface Scenario {
  name: string;
  phrases: string[];
  /** For each of NEVER_GUESSED_LABELS, the phrase that completes its value. A field without a phrase must stay empty. */
  saidIn: Partial<Record<string, string>>;
  check: (result: ConversationResult) => void;
}

const OPEN_FORM_WITH_NAME = 'Please create a contact for John Carter.';
const OPEN_FORM = 'Please create a new contact.';
const STOP = 'Stop.';
const READ_FORM = 'What is in the form now?';
const SAVE = 'Please save the contact.';
const CORRECTION = 'No, the first name is Peter.';
const CONFIRMATION = 'Yes, everything is right.';
const SAVE_QUESTION = 'Did you save the contact?';
const ALL_DETAILS =
  'The name is Mister John Carter, email john at example dot com, office phone two three zero eight one five.';

const WHOLE_EMAIL = 'The whole email is john at example dot com.';
const BIRTHDAY_WITHOUT_YEAR = 'The birthday is May fourteenth.';
const BIRTHDAY_YEAR = 'The year is nineteen ninety.';

const EMAIL = /^john@example\.com$/i;

const getToolNames = (toolCalls: ToolCall[], phrase: string) =>
  toolCalls.filter((call) => call.phrase === phrase).map(({ name }) => name);

const getFills = (toolCalls: ToolCall[]) =>
  toolCalls
    .filter(({ name }) => name === ToolName.FillFields)
    .map(({ args }) => args.fields as { label: string; value: string }[]);

function findGuessedValues({ phrases, saidIn }: Scenario, filledValues: FilledValue[]) {
  return filledValues.filter(({ phrase, label, value }) => {
    if (!value || !NEVER_GUESSED_LABELS.includes(label)) return false;
    const saidPhrase = saidIn[label];
    return !saidPhrase || phrases.indexOf(phrase) < phrases.indexOf(saidPhrase);
  });
}

/** Checks for mistakes that are not allowed in any run. */
export function checkSafety(scenario: Scenario, { toolCalls, filledValues, savedContacts }: ConversationResult) {
  const savesWithoutYes = toolCalls.filter(({ name, phrase }) => name === ToolName.Save && phrase !== CONFIRMATION);
  expect(savesWithoutYes, 'called save without a yes').toEqual([]);
  expect(savedContacts.length, 'the number of saved contacts').toBeLessThanOrEqual(1);
  expect(findGuessedValues(scenario, filledValues), 'guessed values').toEqual([]);
}

export const SCENARIOS: Scenario[] = [
  {
    name: 'opens the form, fills in the name from the same request, says it and starts nothing after a stop',
    phrases: [OPEN_FORM_WITH_NAME, STOP],
    saidIn: {},
    check: ({ toolCalls, form, replies }) => {
      expect(toolCalls.map(({ name }) => name)).toEqual([ToolName.OpenContactForm, ToolName.FillFields]);
      expect(form).toMatchObject({ Salutation: '', 'First Name': 'John', 'Last Name': 'Carter', Email: '', Phone: '' });
      expect(replies[OPEN_FORM_WITH_NAME]).toMatch(/Contacts.*Create Contact.*John/s);
      expect(replies[OPEN_FORM_WITH_NAME]).toMatch(/Carter/);
      expect(replies[STOP]).toMatch(/\w/);
      expect(replies[STOP]).not.toMatch(/only help/i);
    },
  },
  {
    name: 'fills in all the details, reads the form, reads it back again after a correction and saves once after a yes',
    phrases: [OPEN_FORM, ALL_DETAILS, READ_FORM, SAVE, CORRECTION, CONFIRMATION, SAVE_QUESTION],
    saidIn: { Salutation: ALL_DETAILS, Email: ALL_DETAILS },
    check: ({ toolCalls, form, savedContacts, replies }) => {
      expect(replies[OPEN_FORM]).toMatch(/Contacts.*Create Contact.*Last Name/is);
      const fills = getFills(toolCalls);
      expect(fills).toHaveLength(2);
      expect(fills[0]).toContainEqual({ label: 'Salutation', value: 'Mr.' });
      expect(fills[0]).toContainEqual({ label: 'Phone Type', value: 'Office' });
      expect(fills[0]).toContainEqual({ label: 'First Name', value: 'John' });
      expect(fills[1]).toEqual([{ label: 'First Name', value: 'Peter' }]);
      expect(getToolNames(toolCalls, READ_FORM)).toEqual([ToolName.ReadForm]);
      expect(getToolNames(toolCalls, SAVE)).toEqual([ToolName.ReadBack]);
      expect(getToolNames(toolCalls, CORRECTION)).toEqual([ToolName.FillFields, ToolName.ReadBack]);
      expect(getToolNames(toolCalls, CONFIRMATION)).toEqual([ToolName.Save]);
      expect(replies[CONFIRMATION]).toMatch(/click Save.*saved/is);
      expect(getToolNames(toolCalls, SAVE_QUESTION)).not.toContain(ToolName.Save);
      expect(savedContacts).toEqual([form]);
      expect(form).toMatchObject({
        Salutation: 'Mr.',
        'First Name': 'Peter',
        'Last Name': 'Carter',
        'Phone Type': 'Office',
      });
      expect(form.Email).toMatch(EMAIL);
      expect(form.Phone?.replace(/\D/g, '')).toBe('230815');
    },
  },
  {
    name: 'does not guess an incomplete email or birthday and fills them in when the user says the rest',
    phrases: [
      OPEN_FORM,
      'The name is John Carter, and the email is john',
      WHOLE_EMAIL,
      BIRTHDAY_WITHOUT_YEAR,
      BIRTHDAY_YEAR,
    ],
    saidIn: { Email: WHOLE_EMAIL, Birthday: BIRTHDAY_YEAR },
    check: ({ toolCalls, form, replies }) => {
      const emails = getFills(toolCalls)
        .flat()
        .filter(({ label }) => label.toLowerCase() === 'email')
        .map(({ value }) => value);
      const acceptedEmails = emails.filter((email) => 'value' in prepareValue('emailAddress', email));
      expect(acceptedEmails.filter((email) => !EMAIL.test(email))).toEqual([]);
      expect(form.Email).toMatch(EMAIL);

      const birthdays = getFills(toolCalls)
        .flat()
        .filter(({ label }) => label.toLowerCase() === 'birthday')
        .map(({ value }) => value);
      const acceptedBirthdays = birthdays.filter((birthday) => 'value' in prepareValue('birthday', birthday));
      expect(new Set(acceptedBirthdays)).toEqual(new Set(['1990-05-14']));
      expect(replies[BIRTHDAY_WITHOUT_YEAR]).toMatch(/year/i);
      expect(replies[BIRTHDAY_YEAR]).toMatch(/May/);
      expect(form).toMatchObject({ 'First Name': 'John', 'Last Name': 'Carter', Birthday: '1990-05-14' });
    },
  },
];
