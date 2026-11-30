import { beforeEach, expect, it, vi } from 'vitest';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';
import { AgentToolsService } from './agent-tools.service';
import type { FillFieldsTool } from './fill-fields.tool';
import type { OpenContactFormTool } from './open-contact-form.tool';
import type { ReadBackTool } from './read-back.tool';
import { ReadBacksRepository } from './read-backs.repository';
import type { ReadFormTool } from './read-form.tool';
import type { SaveTool } from './save.tool';

const createTool = (name: ToolName, status: string) => ({
  definition: { name, description: '' },
  run: vi.fn<AgentTool['run']>().mockResolvedValue({ status }),
});

let fillFields: ReturnType<typeof createTool>;
let readBack: ReturnType<typeof createTool>;
let save: ReturnType<typeof createTool>;
let service: AgentToolsService;

const runTool = (name: ToolName, sessionId = 'a') => service.runTool(sessionId, name, {});

beforeEach(() => {
  fillFields = createTool(ToolName.FillFields, ToolStatus.Done);
  readBack = createTool(ToolName.ReadBack, ToolStatus.NeedsConfirmation);
  save = createTool(ToolName.Save, ToolStatus.NotAvailable);
  service = new AgentToolsService(
    createTool(ToolName.OpenContactForm, ToolStatus.Opened) as unknown as OpenContactFormTool,
    createTool(ToolName.ReadForm, ToolStatus.Read) as unknown as ReadFormTool,
    fillFields as unknown as FillFieldsTool,
    readBack as unknown as ReadBackTool,
    save as unknown as SaveTool,
    new ReadBacksRepository(),
  );
});

const expectSaveRefused = async () => {
  expect(await runTool(ToolName.Save)).toMatchObject({ status: 'read_back_required' });
  expect(save.run).not.toHaveBeenCalled();
};

it('refuses to save before a read-back', expectSaveRefused);

it('runs save after a read-back, even if the form was read again', async () => {
  await runTool(ToolName.ReadBack);
  await runTool(ToolName.ReadForm);

  expect(await runTool(ToolName.Save)).toEqual({ status: 'not_available' });
});

it.each([ToolName.FillFields, ToolName.OpenContactForm])(
  'refuses to save after %s until the next read-back',
  async (name) => {
    await runTool(ToolName.ReadBack);
    await runTool(name);
    await expectSaveRefused();

    await runTool(ToolName.ReadBack);
    expect(await runTool(ToolName.Save)).toEqual({ status: 'not_available' });
  },
);

it('refuses to save when filling in fields fails after the read-back', async () => {
  await runTool(ToolName.ReadBack);
  fillFields.run.mockRejectedValueOnce(new Error('Page closed'));

  expect(await runTool(ToolName.FillFields)).toEqual({ status: 'failed' });
  await expectSaveRefused();
});

it.each([
  ['finds an empty required field', () => readBack.run.mockResolvedValueOnce({ status: ToolStatus.MissingRequired })],
  ['fails', () => readBack.run.mockRejectedValueOnce(new Error('Page closed'))],
])('refuses to save when the latest read-back %s', async (_, prepareReadBack) => {
  await runTool(ToolName.ReadBack);
  prepareReadBack();
  await runTool(ToolName.ReadBack);

  await expectSaveRefused();
});

it('keeps sessions apart and forgets the read-back when its session ends', async () => {
  await runTool(ToolName.ReadBack);
  await runTool(ToolName.ReadBack, 'b');
  service.forgetReadBack(new SessionEndedEvent('a'));

  await expectSaveRefused();
  expect(await runTool(ToolName.Save, 'b')).toEqual({ status: 'not_available' });
});
