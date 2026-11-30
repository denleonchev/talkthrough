import type { VoiceConnectionStatus } from '@talkthrough/shared';

export class VoiceConnectionUpdatedEvent {
  static readonly eventName = 'voice-connection.updated';

  constructor(
    readonly sessionId: string,
    readonly status: VoiceConnectionStatus,
  ) {}
}
