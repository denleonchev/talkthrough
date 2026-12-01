import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import type { Chat, ChatMessage } from '@talkthrough/shared';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { ChatUpdatedEvent } from './chat-updated.event';
import { ConversationRepository } from './conversation.repository';

@Injectable()
export class AgentService {
  constructor(
    private readonly conversationRepository: ConversationRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @OnEvent(CrmLoggedInEvent.eventName)
  createChat({ sessionId }: CrmLoggedInEvent) {
    const chat: Chat = { messages: [], isReplying: false };
    this.conversationRepository.add(sessionId, chat);
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
  }

  @OnEvent(SessionEndedEvent.eventName)
  deleteChat({ sessionId }: SessionEndedEvent) {
    this.conversationRepository.remove(sessionId);
  }

  getChat(sessionId: string): Chat | null {
    return this.conversationRepository.get(sessionId) ?? null;
  }

  hasUserMessage(sessionId: string): boolean {
    return this.getChat(sessionId)?.messages.some(({ author }) => author === 'user') ?? false;
  }

  addMessage(sessionId: string, message: ChatMessage) {
    const chat = this.getChat(sessionId);
    if (!chat) return;
    chat.messages.push({ ...message, text: message.text.trimStart() });
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
  }

  appendToLastMessage(sessionId: string, text: string) {
    const chat = this.getChat(sessionId);
    const lastMessage = chat?.messages.at(-1);
    if (!chat || !lastMessage) return;
    lastMessage.text += text;
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
  }
}
