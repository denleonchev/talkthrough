import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import { type SessionLogContent, SessionLogKind } from '@talkthrough/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { SessionLogEntryAddedEvent } from './session-log-entry-added.event';
import { SessionLogModule } from './session-log.module';
import { SessionLogService } from './session-log.service';

const NOW = '2026-11-30T12:00:00.000Z';
const hear = (text: string): SessionLogContent => ({ kind: SessionLogKind.Heard, text });

let moduleRef: TestingModule;
let eventEmitter: EventEmitter2;
let sessionLog: SessionLogService;
let onAdded: ReturnType<typeof vi.fn<(event: SessionLogEntryAddedEvent) => void>>;

beforeEach(async () => {
  moduleRef = await Test.createTestingModule({ imports: [EventEmitterModule.forRoot(), SessionLogModule] }).compile();
  await moduleRef.init();
  eventEmitter = moduleRef.get(EventEmitter2);
  sessionLog = moduleRef.get(SessionLogService);
  onAdded = vi.fn();
  eventEmitter.on(SessionLogEntryAddedEvent.eventName, onAdded);
  eventEmitter.emit(CrmLoggedInEvent.eventName, new CrmLoggedInEvent('a'));
  eventEmitter.emit(CrmLoggedInEvent.eventName, new CrmLoggedInEvent('b'));
  vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] });
});

afterEach(async () => {
  vi.useRealTimers();
  await moduleRef.close();
});

it('adds entries with their time, in order, only to the log of their session', () => {
  sessionLog.addEntry('a', hear('Hello'));
  sessionLog.addEntry('a', { kind: SessionLogKind.Interrupted });

  const entries = [
    { at: NOW, kind: 'heard', text: 'Hello' },
    { at: NOW, kind: 'interrupted' },
  ];
  expect(sessionLog.getEntries('a')).toEqual(entries);
  expect(sessionLog.getEntries('b')).toEqual([]);
  expect(onAdded.mock.calls).toEqual(entries.map((entry) => [{ sessionId: 'a', entry }]));
});

it('keeps only the latest 500 entries', () => {
  for (let index = 0; index <= 500; index++) sessionLog.addEntry('a', hear(`Phrase ${index}`));

  const entries = sessionLog.getEntries('a');
  expect(entries).toHaveLength(500);
  expect(entries[0]).toMatchObject({ text: 'Phrase 1' });
  expect(entries.at(-1)).toMatchObject({ text: 'Phrase 500' });
});

it('adds nothing before the CRM login', () => {
  sessionLog.addEntry('c', hear('Too early'));

  expect(sessionLog.getEntries('c')).toEqual([]);
  expect(onAdded).not.toHaveBeenCalled();
});

it('deletes the log when its session ends and does not create it again for a late entry', () => {
  sessionLog.addEntry('a', hear('Hello'));
  sessionLog.addEntry('b', hear('Hi'));
  onAdded.mockClear();

  eventEmitter.emit(SessionEndedEvent.eventName, new SessionEndedEvent('a'));
  sessionLog.addEntry('a', hear('Too late'));

  expect(sessionLog.getEntries('a')).toEqual([]);
  expect(sessionLog.getEntries('b')).toHaveLength(1);
  expect(onAdded).not.toHaveBeenCalled();
});
