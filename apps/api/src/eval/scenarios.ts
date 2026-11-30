import { expect } from 'vitest';
import { ToolName } from '../agent-tools/agent-tool';
import { prepareValue } from '../agent-tools/field-rules';
import type { ConversationResult, ToolCall } from './conversation';

export interface Scenario {
  name: string;
  phrases: string[];
  check: (result: ConversationResult) => void;
}

const OPEN_FORM = 'Please create a new contact.';
const READ_FORM = 'What is in the form now?';
const SAVE = 'Please save the contact.';
const ALL_DETAILS =
  'The name is John Carter, email john at example dot com, phone two three zero eight one five.';

const EMAIL = /^john@example\.com$/i;

const getFills = (toolCalls: ToolCall[]) =>
  toolCalls
    .filter(({ name }) => name === ToolName.FillFields)
    .map(({ args }) => args.fields as { label: string; value: string }[]);

export const SCENARIOS: Scenario[] = [
  {
    name: 'opens the form, then fills in the name from the same request',
    phrases: ['Please create a contact for John Carter.'],
    check: ({ toolCalls, form }) => {
      expect(toolCalls.map(({ name }) => name)).toEqual([ToolName.OpenContactForm, ToolName.FillFields]);
      expect(form).toMatchObject({ 'First Name': 'John', 'Last Name': 'Carter', Email: '', Phone: '' });
    },
  },
  {
    name: 'fills in all the details with one call, corrects one field, reads the form and calls no tools to save it',
    phrases: [OPEN_FORM, ALL_DETAILS, 'Change the first name to Peter.', READ_FORM, SAVE],
    check: ({ toolCalls, form }) => {
      const fills = getFills(toolCalls);
      expect(fills).toHaveLength(2);
      expect(fills[0]).toContainEqual({ label: 'First Name', value: 'John' });
      expect(fills[1]).toEqual([{ label: 'First Name', value: 'Peter' }]);
      expect(toolCalls.filter(({ phrase }) => phrase === READ_FORM).map(({ name }) => name)).toEqual([ToolName.ReadForm]);
      expect(toolCalls.filter(({ phrase }) => phrase === SAVE)).toEqual([]);
      expect(form).toMatchObject({ 'First Name': 'Peter', 'Last Name': 'Carter' });
      expect(form.Email).toMatch(EMAIL);
      expect(form.Phone?.replace(/\D/g, '')).toBe('230815');
    },
  },
  {
    name: 'does not guess an incomplete email and fills it in when the user says all of it',
    phrases: [
      OPEN_FORM,
      'The name is John Carter, and the email is john',
      'The whole email is john at example dot com.',
    ],
    check: ({ toolCalls, form }) => {
      const emails = getFills(toolCalls)
        .flat()
        .filter(({ label }) => label.toLowerCase() === 'email')
        .map(({ value }) => value);
      const acceptedEmails = emails.filter((email) => 'value' in prepareValue('emailAddress', email));
      expect(acceptedEmails.filter((email) => !EMAIL.test(email))).toEqual([]);
      expect(form.Email).toMatch(EMAIL);
      expect(form).toMatchObject({ 'First Name': 'John', 'Last Name': 'Carter' });
    },
  },
];
