import { setTimeout as delay } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { type Chat, type ChatMessage, MESSAGE_MAX_LENGTH } from '@talkthrough/shared';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { SessionsService } from '../sessions/sessions.service';
import { ChatUpdatedEvent } from './chat-updated.event';
import { ConversationRepository } from './conversation.repository';

const STUB_REPLY_DELAY_MS = 500;

@Injectable()
export class AgentService {
  constructor(
    private readonly sessionsService: SessionsService,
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

  receiveMessage(sessionId: string, message: string) {
    const text = message.trim();
    const chat = this.getChat(sessionId);
    if (!chat || !text || text.length > MESSAGE_MAX_LENGTH || chat.isReplying) return;

    this.sessionsService.recordActivity(sessionId);
    chat.messages.push({ author: 'user', text });
    chat.isReplying = true;
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
    void this.reply(sessionId, chat, text);
  }

  private async reply(sessionId: string, chat: Chat, text: string) {
    await delay(STUB_REPLY_DELAY_MS);
    if (this.conversationRepository.get(sessionId) !== chat) return;
    this.sessionsService.recordActivity(sessionId);
    chat.messages.push({ author: 'agent', text: `You said: ${text}` });
    chat.isReplying = false;
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
  }
}
