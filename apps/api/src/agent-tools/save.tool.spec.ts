import { EventEmitter2 } from '@nestjs/event-emitter';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type CrmService, SaveOutcome } from '../crm/crm.service';
import type { Announce } from './agent-tool';
import { ContactSaveFinishedEvent } from './contact-save-finished.event';
import { SaveState, SaveStatesRepository } from './save-states.repository';
import { SaveTool } from './save.tool';

let finishSave: (outcome: SaveOutcome) => void;
let failSave: (error: Error) => void;
let saveStates: SaveStatesRepository;
let onFinished: ReturnType<typeof vi.fn<(event: ContactSaveFinishedEvent) => void>>;
let tool: SaveTool;
const saveContact = vi.fn<CrmService['saveContact']>();
const announce = vi.fn<Announce>();

const startSave = async () => {
  const running = tool.run('a', {}, announce);
  await vi.advanceTimersByTimeAsync(0);
  return { running };
};

beforeEach(() => {
  vi.useFakeTimers();
  saveContact.mockReset().mockImplementation(
    () =>
      new Promise<SaveOutcome>((resolve, reject) => {
        finishSave = resolve;
        failSave = reject;
      }),
  );
  announce.mockReset().mockResolvedValue(true);
  saveStates = new SaveStatesRepository();
  onFinished = vi.fn();
  const eventEmitter = new EventEmitter2();
  eventEmitter.on(ContactSaveFinishedEvent.eventName, onFinished);
  tool = new SaveTool({ saveContact } as unknown as CrmService, saveStates, eventEmitter);
});

afterEach(() => {
  vi.useRealTimers();
});

it.each([
  [SaveOutcome.Saved, undefined],
  [SaveOutcome.NotSaved, undefined],
  [SaveOutcome.Unclear, SaveState.Unclear],
])('returns %s and changes the state to %s', async (outcome, state) => {
  const { running } = await startSave();
  expect(saveStates.get('a')).toBe(SaveState.Saving);
  finishSave(outcome);

  expect(await running).toEqual({ status: outcome });
  expect(saveStates.get('a')).toBe(state);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(onFinished).not.toHaveBeenCalled();
});

it('clicks Save only after the sentence', async () => {
  let finishSentence!: (canSave: boolean) => void;
  announce.mockReturnValue(new Promise((resolve) => (finishSentence = resolve)));
  await startSave();
  expect(announce).toHaveBeenCalledTimes(1);
  expect(saveContact).not.toHaveBeenCalled();

  finishSentence(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(saveContact).toHaveBeenCalledTimes(1);
});

it('does not click Save and needs a new read-back when the user speaks before the sentence ends', async () => {
  saveStates.set('a', SaveState.ReadBack);
  announce.mockResolvedValue(false);

  const { running } = await startSave();
  expect(await running).toMatchObject({
    status: 'interrupted',
    nextStep: expect.stringContaining('nothing was saved'),
  });
  expect(saveContact).not.toHaveBeenCalled();
  expect(saveStates.get('a')).toBeUndefined();
});

it('returns that the contact is not saved when Save could not be clicked', async () => {
  const { running } = await startSave();
  failSave(new Error('The contact form is closed'));

  expect(await running).toEqual({ status: 'not_saved' });
  expect(saveStates.get('a')).toBeUndefined();
});

it('reports the result later when the save takes more than 5 seconds', async () => {
  const { running } = await startSave();
  await vi.advanceTimersByTimeAsync(5_000);

  expect(await running).toEqual({ status: 'started' });
  expect(saveStates.get('a')).toBe(SaveState.Saving);
  expect(onFinished).not.toHaveBeenCalled();

  finishSave(SaveOutcome.Unclear);
  await vi.advanceTimersByTimeAsync(0);
  expect(onFinished.mock.calls).toEqual([[{ sessionId: 'a', outcome: SaveOutcome.Unclear }]]);
  expect(saveStates.get('a')).toBe(SaveState.Unclear);
});

it('keeps no state when the session ends during the save', async () => {
  const { running } = await startSave();
  saveStates.remove('a');
  finishSave(SaveOutcome.Unclear);
  await running;

  expect(saveStates.get('a')).toBeUndefined();
});
