import type { AudioChunk } from '@talkthrough/shared';

export class AgentAudioGeneratedEvent {
  static readonly eventName = 'agent-audio.generated';

  constructor(
    readonly sessionId: string,
    readonly chunk: AudioChunk,
  ) {}
}
