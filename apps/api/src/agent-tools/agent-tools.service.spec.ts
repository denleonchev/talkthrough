import { beforeEach, expect, it, vi } from 'vitest';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';
import { AgentToolsService } from './agent-tools.service';
import type { FillFieldsTool } from './fill-fields.tool';
import type { OpenContactFormTool } from './open-contact-form.tool';
import type { ReadBackTool } from './read-back.tool';
import type { ReadFormTool } from './read-form.tool';
import { SaveState, SaveStatesRepository } from './save-states.repository';
import type { SaveTool } from './save.tool';

const createTool = (name: ToolName, status: string) => ({
  definition: { name, description: '' },
  run: vi.fn<AgentTool['run']>().mockResolvedValue({ status }),
});

let openContactForm: ReturnType<typeof createTool>;
let readForm: ReturnType<typeof createTool>;
let fillFields: ReturnType<typeof createTool>;
let readBack: ReturnType<typeof createTool>;
let save: ReturnType<typeof createTool>;
let saveStates: SaveStatesRepository;
let service: AgentToolsService;

const runTool = (name: ToolName, sessionId = 'a') => service.runTool(sessionId, name, {});

beforeEach(() => {
  openContactForm = createTool(ToolName.OpenContactForm, ToolStatus.Opened);
  readForm = createTool(ToolName.ReadForm, ToolStatus.Read);
  fillFields = createTool(ToolName.FillFields, ToolStatus.Done);
  readBack = createTool(ToolName.ReadBack, ToolStatus.NeedsConfirmation);
  save = createTool(ToolName.Save, ToolStatus.NotAvailable);
  saveStates = new SaveStatesRepository();
  service = new AgentToolsService(
    openContactForm as unknown as OpenContactFormTool,
    readForm as unknown as ReadFormTool,
    fillFields as unknown as FillFieldsTool,
    readBack as unknown as ReadBackTool,
    save as unknown as SaveTool,
    saveStates,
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
  service.forgetSaveState(new SessionEndedEvent('a'));

  await expectSaveRefused();
  expect(await runTool(ToolName.Save, 'b')).toEqual({ status: 'not_available' });
});

it('runs no tools while the contact is being saved', async () => {
  saveStates.set('a', SaveState.Saving);

  for (const name of Object.values(ToolName)) {
    expect(await runTool(name)).toMatchObject({ status: 'save_in_progress' });
  }
  for (const tool of [openContactForm, readForm, fillFields, readBack, save]) expect(tool.run).not.toHaveBeenCalled();
  expect(saveStates.get('a')).toBe(SaveState.Saving);
});

it('refuses to save again after an unclear save until a new form opens', async () => {
  saveStates.set('a', SaveState.Unclear);
  openContactForm.run.mockResolvedValueOnce({ status: ToolStatus.AlreadyOpen });

  for (const name of [ToolName.OpenContactForm, ToolName.FillFields, ToolName.ReadBack]) await runTool(name);
  expect(await runTool(ToolName.Save)).toMatchObject({ status: 'save_unclear' });
  expect(save.run).not.toHaveBeenCalled();

  for (const name of [ToolName.OpenContactForm, ToolName.ReadBack]) await runTool(name);
  expect(await runTool(ToolName.Save)).toEqual({ status: 'not_available' });
});
