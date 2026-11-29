import { Injectable } from '@nestjs/common';
import type { Chat } from '@talkthrough/shared';

@Injectable()
export class ConversationRepository {
  private readonly chats = new Map<string, Chat>();

  get(sessionId: string): Chat | undefined {
    return this.chats.get(sessionId);
  }

  add(sessionId: string, chat: Chat) {
    this.chats.set(sessionId, chat);
  }

  remove(sessionId: string) {
    this.chats.delete(sessionId);
  }
}
