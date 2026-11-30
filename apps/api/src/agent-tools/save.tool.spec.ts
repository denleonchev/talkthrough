import { EventEmitter2 } from '@nestjs/event-emitter';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type CrmService, SaveOutcome } from '../crm/crm.service';
import { ContactSaveFinishedEvent } from './contact-save-finished.event';
import { SaveState, SaveStatesRepository } from './save-states.repository';
import { SaveTool } from './save.tool';

let finishSave: (outcome: SaveOutcome) => void;
let failSave: (error: Error) => void;
let saveStates: SaveStatesRepository;
let onFinished: ReturnType<typeof vi.fn<(event: ContactSaveFinishedEvent) => void>>;
let tool: SaveTool;

beforeEach(() => {
  vi.useFakeTimers();
  const saveContact = () =>
    new Promise<SaveOutcome>((resolve, reject) => {
      finishSave = resolve;
      failSave = reject;
    });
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
  const running = tool.run('a');
  expect(saveStates.get('a')).toBe(SaveState.Saving);
  finishSave(outcome);

  expect(await running).toEqual({ status: outcome });
  expect(saveStates.get('a')).toBe(state);
  await vi.advanceTimersByTimeAsync(3_000);
  expect(onFinished).not.toHaveBeenCalled();
});

it('returns that the contact is not saved when Save could not be clicked', async () => {
  const running = tool.run('a');
  failSave(new Error('The contact form is closed'));

  expect(await running).toEqual({ status: 'not_saved' });
  expect(saveStates.get('a')).toBeUndefined();
});

it('reports the result later when the save takes more than 3 seconds', async () => {
  const running = tool.run('a');
  await vi.advanceTimersByTimeAsync(3_000);

  expect(await running).toEqual({ status: 'started' });
  expect(saveStates.get('a')).toBe(SaveState.Saving);
  expect(onFinished).not.toHaveBeenCalled();

  finishSave(SaveOutcome.Unclear);
  await vi.advanceTimersByTimeAsync(0);
  expect(onFinished.mock.calls).toEqual([[{ sessionId: 'a', outcome: SaveOutcome.Unclear }]]);
  expect(saveStates.get('a')).toBe(SaveState.Unclear);
});

it('keeps no state when the session ends during the save', async () => {
  const running = tool.run('a');
  saveStates.remove('a');
  finishSave(SaveOutcome.Unclear);
  await running;

  expect(saveStates.get('a')).toBeUndefined();
});
