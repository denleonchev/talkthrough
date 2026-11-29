import type { FailureCode } from '@talkthrough/shared';

export class SessionEndedEvent {
  static readonly eventName = 'session.ended';

  constructor(
    readonly sessionId: string,
    readonly failure?: FailureCode,
  ) {}
}
