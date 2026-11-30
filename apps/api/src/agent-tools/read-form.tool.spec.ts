import { expect, it, vi } from 'vitest';
import type { CrmService } from '../crm/crm.service';
import { ReadFormTool } from './read-form.tool';

const readContactForm = vi.fn<CrmService['readContactForm']>();
const tool = new ReadFormTool({ readContactForm } as unknown as CrmService);

it('returns the labels and the values on the screen, but not the field ids', async () => {
  readContactForm.mockResolvedValueOnce([
    { id: 'name.lastName', label: 'Last Name', value: 'Carter', isRequired: true },
    { id: 'emailAddress', label: 'Email', value: '', isRequired: false },
  ]);

  expect(await tool.run('a')).toEqual({
    status: 'read',
    fields: [
      { label: 'Last Name', value: 'Carter', isRequired: true },
      { label: 'Email', value: '', isRequired: false },
    ],
  });
});

it('says that the form is closed', async () => {
  readContactForm.mockResolvedValueOnce(null);

  expect(await tool.run('a')).toEqual({ status: 'form_closed' });
});
