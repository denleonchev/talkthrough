import { setTimeout as delay } from 'node:timers/promises';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type Chat, MESSAGE_MAX_LENGTH } from '@talkthrough/shared';
import { Subject } from 'rxjs';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { ConversationRepository } from './conversation.repository';

const STUB_REPLY_DELAY_MS = 500;

@Injectable()
export class AgentService implements OnModuleInit {
  readonly chatChanged = new Subject<{ sessionId: string; chat: Chat }>();

  constructor(
    private readonly scenarioRunner: ScenarioRunner,
    private readonly conversationRepository: ConversationRepository,
  ) {}

  onModuleInit() {
    this.scenarioRunner.sessionEnded.subscribe(({ sessionId }) => this.conversationRepository.remove(sessionId));
  }

  getChat(sessionId: string): Chat {
    return this.conversationRepository.get(sessionId) ?? { messages: [], isReplying: false };
  }

  receiveMessage(sessionId: string, message: string) {
    const text = message.trim();
    const chat = this.getChat(sessionId);
    if (!text || text.length > MESSAGE_MAX_LENGTH || chat.isReplying) return;

    chat.messages.push({ author: 'user', text });
    chat.isReplying = true;
    this.conversationRepository.add(sessionId, chat);
    this.chatChanged.next({ sessionId, chat });
    void this.reply(sessionId, chat, text);
  }

  private async reply(sessionId: string, chat: Chat, text: string) {
    await delay(STUB_REPLY_DELAY_MS);
    if (this.conversationRepository.get(sessionId) !== chat) return;
    chat.messages.push({ author: 'agent', text: `You said: ${text}` });
    chat.isReplying = false;
    this.chatChanged.next({ sessionId, chat });
  }
}
