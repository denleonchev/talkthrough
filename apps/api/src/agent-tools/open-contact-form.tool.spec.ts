import { beforeEach, expect, it, vi } from 'vitest';
import type { CrmService, FormField } from '../crm/crm.service';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import type { Announce } from './agent-tool';
import { ExplainedSessionsRepository } from './explained-sessions.repository';
import { OpenContactFormTool } from './open-contact-form.tool';

const createField = (label: string, isRequired = false): FormField => ({ id: label, label, value: '', isRequired });
const fields = [createField('First Name'), createField('Last Name', true), createField('Email'), createField('Phone')];
const steps: string[] = [];
const readContactForm = vi.fn<CrmService['readContactForm']>();
const openContacts = vi.fn<CrmService['openContacts']>();
const openContactForm = vi.fn<CrmService['openContactForm']>();
const announce = vi.fn<Announce>();
let tool: OpenContactFormTool;

const run = (sessionId = 'a') => tool.run(sessionId, {}, announce);

beforeEach(() => {
  steps.length = 0;
  readContactForm.mockReset().mockResolvedValue(null);
  openContacts.mockReset().mockImplementation(async () => void steps.push('open contacts'));
  openContactForm.mockReset().mockImplementation(async () => {
    steps.push('open form');
    return fields;
  });
  announce.mockReset().mockImplementation(async (request) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    steps.push(request.includes('click Create Contact') ? 'say create' : 'say contacts');
    return true;
  });
  const crmService = { readContactForm, openContacts, openContactForm } as unknown as CrmService;
  tool = new OpenContactFormTool(crmService, new ExplainedSessionsRepository());
});

it('announces each step before it and describes the fields of the form', async () => {
  const result = await run();

  expect(steps).toEqual(['say contacts', 'open contacts', 'say create', 'open form']);
  expect(announce.mock.calls.map(([, options]) => options)).toEqual([{ canBeStopped: false }, { canBeStopped: false }]);
  expect(result).toMatchObject({ status: 'opened', fields: fields.map(({ label, isRequired }) => ({ label, isRequired })) });
  expect(result.nextStep).toContain('Required: Last Name. Examples of optional fields: Email, Phone.');
});

it('opens later forms without announcements, until the session ends', async () => {
  await run();
  steps.length = 0;
  await run();
  expect(steps).toEqual(['open contacts', 'open form']);

  steps.length = 0;
  await run('b');
  expect(steps).toHaveLength(4);

  tool.forgetExplanation(new SessionEndedEvent('a'));
  steps.length = 0;
  await run();
  expect(steps).toHaveLength(4);
});

it('does not leave a form that is already open', async () => {
  readContactForm.mockResolvedValue(fields);

  expect(await run()).toMatchObject({ status: 'already_open' });
  expect(steps).toEqual([]);
});

it('does not open the form when the contacts page fails to open, and announces the steps again', async () => {
  openContacts.mockRejectedValueOnce(new Error('Timeout'));

  await expect(run()).rejects.toThrow('Timeout');
  expect(steps).toEqual(['say contacts']);

  await run();
  expect(steps).toEqual(['say contacts', 'say contacts', 'open contacts', 'say create', 'open form']);
});
