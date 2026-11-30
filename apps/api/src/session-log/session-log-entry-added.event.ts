import type { SessionLogEntry } from '@talkthrough/shared';

export class SessionLogEntryAddedEvent {
  static readonly eventName = 'session-log-entry.added';

  constructor(
    readonly sessionId: string,
    readonly entry: SessionLogEntry,
  ) {}
}
