import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmService } from '../crm/crm.service';
import { FillFieldsTool } from './fill-fields.tool';

describe('FillFieldsTool', () => {
  const readContactForm = vi.fn<CrmService['readContactForm']>();
  const fillField = vi.fn<CrmService['fillField']>();
  const tool = new FillFieldsTool({ readContactForm, fillField } as unknown as CrmService);

  beforeEach(() => {
    readContactForm.mockReset().mockResolvedValue([
      { id: 'name.lastName', label: 'Last Name', isRequired: true },
      { id: 'emailAddress', label: 'Email', isRequired: false },
    ]);
    fillField.mockReset().mockImplementation(async (_, __, value) => value);
  });

  it('finds fields by their labels, fills them by their ids and returns the values on the screen', async () => {
    const fields = [
      { label: ' last name', value: ' Petrenko ' },
      { label: 'Email', value: 'ivan@ukr.net' },
    ];

    expect(await tool.run('a', { fields })).toEqual({
      status: 'done',
      results: [
        { label: 'Last Name', status: 'filled', valueOnScreen: 'Petrenko' },
        { label: 'Email', status: 'filled', valueOnScreen: 'ivan@ukr.net' },
      ],
    });
    expect(fillField.mock.calls).toEqual([
      ['a', 'name.lastName', 'Petrenko'],
      ['a', 'emailAddress', 'ivan@ukr.net'],
    ]);
  });

  it('returns a separate status for each field and fills the rest', async () => {
    fillField.mockRejectedValueOnce(new Error('CRM error')).mockResolvedValueOnce('changed');
    const fields = ['Name', 'Last Name', 'Email', 'Last Name'].map((label) => ({ label, value: 'Petrenko' }));

    expect(await tool.run('a', { fields })).toEqual({
      status: 'done',
      results: [
        { label: 'Name', status: 'not_found' },
        { label: 'Last Name', status: 'failed' },
        { label: 'Email', status: 'changed_by_crm', valueOnScreen: 'changed' },
        { label: 'Last Name', status: 'filled', valueOnScreen: 'Petrenko' },
      ],
    });
  });

  it('fills nothing when the form is closed', async () => {
    readContactForm.mockResolvedValueOnce(null);

    const fields = [{ label: 'Last Name', value: 'Petrenko' }];
    expect(await tool.run('a', { fields })).toEqual({ status: 'form_closed' });
    expect(fillField).not.toHaveBeenCalled();
  });

  it.each([undefined, [], 'Petrenko', [null], [{ label: 'Last Name' }], [{ label: 'Last Name', value: 1 }]])(
    'refuses invalid arguments (%#)',
    async (fields) => {
      expect(await tool.run('a', { fields })).toEqual({ status: 'invalid_arguments' });
      expect(fillField).not.toHaveBeenCalled();
    },
  );
});
