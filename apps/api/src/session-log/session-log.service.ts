import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { SESSION_LOG_MAX_ENTRIES, type SessionLogContent, type SessionLogEntry } from '@talkthrough/shared';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { SessionLogEntryAddedEvent } from './session-log-entry-added.event';
import { SessionLogRepository } from './session-log.repository';

@Injectable()
export class SessionLogService {
  constructor(
    private readonly sessionLogRepository: SessionLogRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @OnEvent(CrmLoggedInEvent.eventName)
  createLog({ sessionId }: CrmLoggedInEvent) {
    this.sessionLogRepository.create(sessionId);
  }

  @OnEvent(SessionEndedEvent.eventName)
  deleteLog({ sessionId }: SessionEndedEvent) {
    this.sessionLogRepository.remove(sessionId);
  }

  getEntries(sessionId: string): SessionLogEntry[] {
    return this.sessionLogRepository.get(sessionId) ?? [];
  }

  addEntry(sessionId: string, content: SessionLogContent) {
    const entries = this.sessionLogRepository.get(sessionId);
    if (!entries) return;

    const entry: SessionLogEntry = { at: new Date().toISOString(), ...content };
    entries.push(entry);
    if (entries.length > SESSION_LOG_MAX_ENTRIES) entries.shift();
    this.eventEmitter.emit(SessionLogEntryAddedEvent.eventName, new SessionLogEntryAddedEvent(sessionId, entry));
  }
}
