import { setTimeout as delay } from 'node:timers/promises';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { type Chat, MESSAGE_MAX_LENGTH } from '@talkthrough/shared';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { ChatUpdatedEvent } from './chat-updated.event';
import { ConversationRepository } from './conversation.repository';

const STUB_REPLY_DELAY_MS = 500;

@Injectable()
export class AgentService implements OnModuleInit {
  constructor(
    private readonly scenarioRunner: ScenarioRunner,
    private readonly conversationRepository: ConversationRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  onModuleInit() {
    this.scenarioRunner.sessionEnded.subscribe(({ sessionId }) => this.conversationRepository.remove(sessionId));
  }

  @OnEvent(CrmLoggedInEvent.eventName)
  createChat({ sessionId }: CrmLoggedInEvent) {
    const chat: Chat = { messages: [], isReplying: false };
    this.conversationRepository.add(sessionId, chat);
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
  }

  getChat(sessionId: string): Chat | null {
    return this.conversationRepository.get(sessionId) ?? null;
  }

  receiveMessage(sessionId: string, message: string) {
    const text = message.trim();
    const chat = this.getChat(sessionId);
    if (!chat || !text || text.length > MESSAGE_MAX_LENGTH || chat.isReplying) return;

    chat.messages.push({ author: 'user', text });
    chat.isReplying = true;
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
    void this.reply(sessionId, chat, text);
  }

  private async reply(sessionId: string, chat: Chat, text: string) {
    await delay(STUB_REPLY_DELAY_MS);
    if (this.conversationRepository.get(sessionId) !== chat) return;
    chat.messages.push({ author: 'agent', text: `You said: ${text}` });
    chat.isReplying = false;
    this.eventEmitter.emit(ChatUpdatedEvent.eventName, new ChatUpdatedEvent(sessionId, chat));
  }
}
