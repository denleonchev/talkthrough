import { beforeEach, expect, it, vi } from 'vitest';
import type { CrmService } from '../crm/crm.service';
import { ReadBackTool } from './read-back.tool';

const readContactForm = vi.fn<CrmService['readContactForm']>();
const tool = new ReadBackTool({ readContactForm } as unknown as CrmService);

const showForm = (lastName: string) =>
  readContactForm.mockResolvedValueOnce([
    { id: 'name.firstName', label: 'First Name', value: 'John', isRequired: false },
    { id: 'name.lastName', label: 'Last Name', value: lastName, isRequired: true },
    { id: 'emailAddress', label: 'Email', value: '', isRequired: false },
  ]);

beforeEach(() => readContactForm.mockReset());

it('returns the filled values from the screen for the user to confirm', async () => {
  showForm('Carter');

  expect(await tool.run('a')).toEqual({
    status: 'needs_confirmation',
    values: [
      { label: 'First Name', value: 'John' },
      { label: 'Last Name', value: 'Carter' },
    ],
  });
});

it.each([
  ['', []],
  ['230815', ['Phone Type', 'Phone']],
])('returns the phone type only with a phone number (%j)', async (phone, expectedLabels) => {
  readContactForm.mockResolvedValueOnce([
    { id: 'phoneNumber.type', label: 'Phone Type', value: 'Office', isRequired: false },
    { id: 'phoneNumber', label: 'Phone', value: phone, isRequired: false },
  ]);

  const { values } = (await tool.run('a')) as { values: { label: string }[] };

  expect(values.map(({ label }) => label)).toEqual(expectedLabels);
});

it.each(['', ' '])('does not ask for a confirmation when a required field is %j', async (lastName) => {
  showForm(lastName);

  expect(await tool.run('a')).toEqual({ status: 'missing_required', labels: ['Last Name'] });
});

it('says that the form is closed', async () => {
  readContactForm.mockResolvedValueOnce(null);

  expect(await tool.run('a')).toEqual({ status: 'form_closed' });
});
