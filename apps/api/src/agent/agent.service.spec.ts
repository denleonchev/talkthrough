import { EventEmitter2 } from '@nestjs/event-emitter';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { AgentService } from './agent.service';
import { ChatUpdatedEvent } from './chat-updated.event';
import { ConversationRepository } from './conversation.repository';

describe('AgentService', () => {
  let eventEmitter: EventEmitter2;
  let agent: AgentService;

  beforeEach(() => {
    eventEmitter = new EventEmitter2();
    agent = new AgentService(new ConversationRepository(), eventEmitter);
    agent.createChat(new CrmLoggedInEvent('a'));
    agent.createChat(new CrmLoggedInEvent('b'));
  });

  it('creates an empty chat only after the CRM login', () => {
    const onUpdated = vi.fn();
    eventEmitter.on(ChatUpdatedEvent.eventName, onUpdated);

    expect(agent.getChat('c')).toBeNull();

    agent.createChat(new CrmLoggedInEvent('c'));
    expect(agent.getChat('c')).toEqual({ messages: [], isReplying: false });
    expect(onUpdated.mock.calls).toEqual([[{ sessionId: 'c', chat: agent.getChat('c') }]]);
  });

  it('adds messages and appends text to the last one, only in their own session', () => {
    const onUpdated = vi.fn();
    eventEmitter.on(ChatUpdatedEvent.eventName, onUpdated);

    agent.addMessage('a', { author: 'user', text: ' Hello' });
    agent.addMessage('a', { author: 'agent', text: 'Hi, how' });
    agent.appendToLastMessage('a', ' can I help?');

    expect(agent.getChat('a')?.messages).toEqual([
      { author: 'user', text: 'Hello' },
      { author: 'agent', text: 'Hi, how can I help?' },
    ]);
    expect(onUpdated).toHaveBeenCalledTimes(3);
    expect(agent.getChat('b')?.messages).toEqual([]);
  });

  it('has a user message only after the user speaks in that session', () => {
    agent.addMessage('a', { author: 'agent', text: 'Welcome!' });
    expect(agent.hasUserMessage('a')).toBe(false);

    agent.addMessage('a', { author: 'user', text: 'Hello' });
    expect(agent.hasUserMessage('a')).toBe(true);
    expect(agent.hasUserMessage('b')).toBe(false);
    expect(agent.hasUserMessage('c')).toBe(false);
  });

  it('ignores messages when there is no chat', () => {
    agent.addMessage('c', { author: 'user', text: 'Hello' });
    agent.appendToLastMessage('c', ' again');
    agent.appendToLastMessage('b', 'Nothing to append to');

    expect(agent.getChat('c')).toBeNull();
    expect(agent.getChat('b')?.messages).toEqual([]);
  });

  it('deletes the chat when its session ends and ignores late text', () => {
    const onUpdated = vi.fn();
    agent.addMessage('a', { author: 'agent', text: 'Hello' });
    eventEmitter.on(ChatUpdatedEvent.eventName, onUpdated);

    agent.deleteChat(new SessionEndedEvent('a'));
    agent.appendToLastMessage('a', ' again');

    expect(agent.getChat('a')).toBeNull();
    expect(onUpdated).not.toHaveBeenCalled();
  });
});
