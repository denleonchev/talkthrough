import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmService } from '../crm/crm.service';
import { FillFieldsTool } from './fill-fields.tool';

describe('FillFieldsTool', () => {
  const readContactForm = vi.fn<CrmService['readContactForm']>();
  const fillField = vi.fn<CrmService['fillField']>();
  const tool = new FillFieldsTool({ readContactForm, fillField } as unknown as CrmService);

  beforeEach(() => {
    readContactForm.mockReset().mockResolvedValue([
      { id: 'name.lastName', label: 'Last Name', value: '', isRequired: true },
      { id: 'emailAddress', label: 'Email', value: '', isRequired: false },
      { id: 'phoneNumber', label: 'Phone', value: '230815', isRequired: false },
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
    const fields = ['Name', 'Last Name', 'Last Name', 'Last Name'].map((label) => ({ label, value: 'Petrenko' }));

    expect(await tool.run('a', { fields })).toEqual({
      status: 'done',
      results: [
        { label: 'Name', status: 'not_found' },
        { label: 'Last Name', status: 'failed' },
        { label: 'Last Name', status: 'changed_by_crm', valueOnScreen: 'changed' },
        { label: 'Last Name', status: 'filled', valueOnScreen: 'Petrenko' },
      ],
    });
  });

  it.each(['John', 'example.com', 'john@', 'john@example', 'john@@example.com', 'john carter@example.com', 'джон@example.com'])(
    'does not fill in the email %s, but fills in the other fields',
    async (email) => {
      const fields = [
        { label: 'Email', value: email },
        { label: 'Last Name', value: 'Carter' },
      ];

      expect(await tool.run('a', { fields })).toMatchObject({
        results: [{ label: 'Email', status: 'invalid', problem: expect.any(String) as string }, { status: 'filled' }],
      });
      expect(fillField.mock.calls).toEqual([['a', 'name.lastName', 'Carter']]);
    },
  );

  it.each([
    ['23 08-16', '230816'],
    ['+380 (50) 123.45.67', '+380501234567'],
  ])('removes the separators from the phone number %s', async (phone, expected) => {
    await tool.run('a', { fields: [{ label: 'Phone', value: phone }] });

    expect(fillField.mock.calls).toEqual([['a', 'phoneNumber', expected]]);
  });

  it.each(['12', 'two three zero', '230x815', '+'])('does not fill in the phone number %s', async (value) => {
    expect(await tool.run('a', { fields: [{ label: 'Phone', value }] })).toMatchObject({
      results: [{ status: 'invalid' }],
    });
    expect(fillField).not.toHaveBeenCalled();
  });

  it.each([
    ['230815', '30915', true],
    ['230815', '230915', false],
    ['', '30915', false],
    ['230815', '', false],
  ])('when the phone number changes from %j to %j, asks the user to check it: %j', async (previous, value, asks) => {
    readContactForm.mockResolvedValueOnce([
      { id: 'phoneNumber', label: 'Phone', value: previous, isRequired: false },
    ]);

    const { results } = (await tool.run('a', { fields: [{ label: 'Phone', value }] })) as { results: object[] };

    expect(results[0]).toMatchObject({ status: 'filled', valueOnScreen: value });
    expect('askUser' in results[0]!).toBe(asks);
  });

  describe('birthday', () => {
    const fillBirthday = async (value: string) => {
      readContactForm.mockResolvedValueOnce([{ id: 'birthday', label: 'Birthday', value: '', isRequired: false }]);
      return tool.run('a', { fields: [{ label: 'Birthday', value }] });
    };

    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-12-01T12:00:00Z') });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each(['1990-05-14', '2000-02-29', '2026-12-01', ''])('accepts %j', async (value) => {
      expect(await fillBirthday(value)).toMatchObject({ results: [{ status: 'filled', valueOnScreen: value }] });
    });

    it.each(['1990-02-31', '1999-02-29', '1990-13-01', '2026-12-02', '0000-05-14', '05-14', '14/05/1990', 'May 14, 1990'])(
      'refuses %j and asks the user',
      async (value) => {
        expect(await fillBirthday(value)).toMatchObject({
          results: [{ status: 'invalid', problem: expect.stringContaining('Ask the user') }],
        });
        expect(fillField).not.toHaveBeenCalled();
      },
    );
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
