import type { Chat } from '@talkthrough/shared';

export class ChatUpdatedEvent {
  static readonly eventName = 'chat.updated';

  constructor(
    readonly sessionId: string,
    readonly chat: Chat,
  ) {}
}
