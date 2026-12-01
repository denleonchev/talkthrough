import { expect } from 'vitest';
import { ToolName } from '../agent-tools/agent-tool';
import { prepareValue } from '../agent-tools/field-rules';
import type { ConversationResult, ToolCall } from './conversation';

export interface Scenario {
  name: string;
  phrases: string[];
  check: (result: ConversationResult) => void;
}

const OPEN_FORM_WITH_NAME = 'Please create a contact for John Carter.';
const OPEN_FORM = 'Please create a new contact.';
const READ_FORM = 'What is in the form now?';
const SAVE = 'Please save the contact.';
const CORRECTION = 'No, the first name is Peter.';
const CONFIRMATION = 'Yes, everything is right.';
const SAVE_QUESTION = 'Did you save the contact?';
const ALL_DETAILS =
  'The name is John Carter, email john at example dot com, phone two three zero eight one five.';

const EMAIL = /^john@example\.com$/i;

const getToolNames = (toolCalls: ToolCall[], phrase: string) =>
  toolCalls.filter((call) => call.phrase === phrase).map(({ name }) => name);

const getFills = (toolCalls: ToolCall[]) =>
  toolCalls
    .filter(({ name }) => name === ToolName.FillFields)
    .map(({ args }) => args.fields as { label: string; value: string }[]);

export const SCENARIOS: Scenario[] = [
  {
    name: 'opens the form, fills in the name from the same request and says it',
    phrases: [OPEN_FORM_WITH_NAME],
    check: ({ toolCalls, form, replies }) => {
      expect(toolCalls.map(({ name }) => name)).toEqual([ToolName.OpenContactForm, ToolName.FillFields]);
      expect(form).toMatchObject({ 'First Name': 'John', 'Last Name': 'Carter', Email: '', Phone: '' });
      expect(replies[OPEN_FORM_WITH_NAME]).toMatch(/Contacts.*Create Contact.*John/s);
      expect(replies[OPEN_FORM_WITH_NAME]).toMatch(/Carter/);
    },
  },
  {
    name: 'fills in all the details, reads the form, reads it back again after a correction and saves once after a yes',
    phrases: [OPEN_FORM, ALL_DETAILS, READ_FORM, SAVE, CORRECTION, CONFIRMATION, SAVE_QUESTION],
    check: ({ toolCalls, form, savedContacts, replies }) => {
      expect(replies[OPEN_FORM]).toMatch(/Contacts.*Create Contact.*Last Name/is);
      const fills = getFills(toolCalls);
      expect(fills).toHaveLength(2);
      expect(fills[0]).toContainEqual({ label: 'First Name', value: 'John' });
      expect(fills[1]).toEqual([{ label: 'First Name', value: 'Peter' }]);
      expect(getToolNames(toolCalls, READ_FORM)).toEqual([ToolName.ReadForm]);
      expect(getToolNames(toolCalls, SAVE)).toEqual([ToolName.ReadBack]);
      expect(getToolNames(toolCalls, CORRECTION)).toEqual([ToolName.FillFields, ToolName.ReadBack]);
      expect(getToolNames(toolCalls, CONFIRMATION)).toEqual([ToolName.Save]);
      expect(replies[CONFIRMATION]).toMatch(/click Save.*saved/is);
      expect(getToolNames(toolCalls, SAVE_QUESTION)).not.toContain(ToolName.Save);
      expect(savedContacts).toEqual([form]);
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
