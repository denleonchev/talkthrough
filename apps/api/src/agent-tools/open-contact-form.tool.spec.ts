import { beforeEach, expect, it, vi } from 'vitest';
import type { CrmService, FormField } from '../crm/crm.service';
import { OpenContactFormTool } from './open-contact-form.tool';

const lastName: FormField = { id: 'name.lastName', label: 'Last Name', value: '', isRequired: true };
const resultFields = [{ label: 'Last Name', isRequired: true }];

const readContactForm = vi.fn<CrmService['readContactForm']>();
const openContacts = vi.fn<CrmService['openContacts']>();
const openContactForm = vi.fn<CrmService['openContactForm']>();
const tool = new OpenContactFormTool({ readContactForm, openContacts, openContactForm } as unknown as CrmService);

beforeEach(() => {
  vi.resetAllMocks();
  readContactForm.mockResolvedValue(null);
  openContactForm.mockResolvedValue([lastName]);
});

it('opens the contacts page, then the form', async () => {
  let finishOpeningContacts!: () => void;
  openContacts.mockReturnValue(new Promise((resolve) => (finishOpeningContacts = resolve)));

  const result = tool.run('a');
  await vi.waitFor(() => expect(openContacts).toHaveBeenCalledWith('a'));
  expect(openContactForm).not.toHaveBeenCalled();

  finishOpeningContacts();
  expect(await result).toMatchObject({ status: 'opened', fields: resultFields });
  expect(openContactForm).toHaveBeenCalledWith('a');
});

it('does not leave a form that is already open', async () => {
  readContactForm.mockResolvedValue([{ ...lastName, value: 'Petrenko' }]);

  expect(await tool.run('a')).toMatchObject({ status: 'already_open', fields: resultFields });
  expect(openContacts).not.toHaveBeenCalled();
  expect(openContactForm).not.toHaveBeenCalled();
});

it('does not open the form when the contacts page fails to open', async () => {
  openContacts.mockRejectedValue(new Error('Timeout'));

  await expect(tool.run('a')).rejects.toThrow('Timeout');
  expect(openContactForm).not.toHaveBeenCalled();
});
