import { EventEmitter2 } from '@nestjs/event-emitter';
import { MESSAGE_MAX_LENGTH } from '@talkthrough/shared';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import type { SessionsService } from '../sessions/sessions.service';
import { AgentService } from './agent.service';
import { ChatUpdatedEvent } from './chat-updated.event';
import { ConversationRepository } from './conversation.repository';

describe('AgentService', () => {
  let recordActivity: Mock<(sessionId: string) => void>;
  let eventEmitter: EventEmitter2;
  let agent: AgentService;

  beforeEach(() => {
    recordActivity = vi.fn();
    eventEmitter = new EventEmitter2();
    agent = new AgentService(
      { recordActivity } as unknown as SessionsService,
      new ConversationRepository(),
      eventEmitter,
    );
    agent.createChat(new CrmLoggedInEvent('a'));
    agent.createChat(new CrmLoggedInEvent('b'));
  });

  it('creates an empty chat after the CRM login and refuses messages before that', () => {
    const onUpdated = vi.fn();
    eventEmitter.on(ChatUpdatedEvent.eventName, onUpdated);

    agent.receiveMessage('c', 'Too early');
    expect(agent.getChat('c')).toBeNull();
    expect(onUpdated).not.toHaveBeenCalled();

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

  it('ignores messages when there is no chat', () => {
    agent.addMessage('c', { author: 'user', text: 'Hello' });
    agent.appendToLastMessage('c', ' again');
    agent.appendToLastMessage('b', 'Nothing to append to');

    expect(agent.getChat('c')).toBeNull();
    expect(agent.getChat('b')?.messages).toEqual([]);
  });

  it('replies to each message and keeps the chat of each session', async () => {
    agent.receiveMessage('a', '  Hello ');
    expect(agent.getChat('a')).toEqual({ messages: [{ author: 'user', text: 'Hello' }], isReplying: true });

    await vi.waitFor(() => expect(agent.getChat('a')?.isReplying).toBe(false), { timeout: 2_000 });
    agent.receiveMessage('a', 'Again');
    expect(agent.getChat('a')?.messages).toEqual([
      { author: 'user', text: 'Hello' },
      { author: 'agent', text: 'You said: Hello' },
      { author: 'user', text: 'Again' },
    ]);
    expect(agent.getChat('b')).toEqual({ messages: [], isReplying: false });
  });

  it.each(['', ' \n ', 'x'.repeat(MESSAGE_MAX_LENGTH + 1)])('refuses an empty or too long message (%#)', (text) => {
    agent.receiveMessage('a', text);

    expect(agent.getChat('a')?.messages).toEqual([]);
  });

  it('accepts a message of the maximum length', () => {
    agent.receiveMessage('a', 'x'.repeat(MESSAGE_MAX_LENGTH));

    expect(agent.getChat('a')?.messages).toHaveLength(1);
  });

  it('refuses a new message in the same session while replying', () => {
    agent.receiveMessage('a', 'First');
    agent.receiveMessage('a', 'Second');
    agent.receiveMessage('b', 'Other session');

    expect(agent.getChat('a')?.messages).toEqual([{ author: 'user', text: 'First' }]);
    expect(agent.getChat('b')?.messages).toHaveLength(1);
  });

  it('records activity for each accepted message and each reply', async () => {
    agent.receiveMessage('a', 'Hello');
    expect(recordActivity.mock.calls).toEqual([['a']]);

    await vi.waitFor(() => expect(agent.getChat('a')?.isReplying).toBe(false), { timeout: 2_000 });
    expect(recordActivity.mock.calls).toEqual([['a'], ['a']]);
  });

  it('does not record activity for refused messages', () => {
    agent.receiveMessage('c', 'Too early');
    agent.receiveMessage('a', ' ');
    agent.receiveMessage('a', 'x'.repeat(MESSAGE_MAX_LENGTH + 1));
    expect(recordActivity).not.toHaveBeenCalled();

    agent.receiveMessage('a', 'First');
    agent.receiveMessage('a', 'Second');
    expect(recordActivity).toHaveBeenCalledTimes(1);
  });

  it('deletes the chat when its session ends and drops the late reply', async () => {
    const onUpdated = vi.fn();
    agent.receiveMessage('a', 'Hello');
    eventEmitter.on(ChatUpdatedEvent.eventName, onUpdated);

    agent.deleteChat(new SessionEndedEvent('a'));
    await new Promise((resolve) => setTimeout(resolve, 700));

    expect(agent.getChat('a')).toBeNull();
    expect(onUpdated).not.toHaveBeenCalled();
  });
});
