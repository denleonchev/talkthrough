import { EventEmitter2 } from '@nestjs/event-emitter';
import { MESSAGE_MAX_LENGTH } from '@talkthrough/shared';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrmLoggedInEvent } from '../scenario/crm-logged-in.event';
import type { ScenarioRunner } from '../scenario/scenario.runner';
import { AgentService } from './agent.service';
import { ChatUpdatedEvent } from './chat-updated.event';
import { ConversationRepository } from './conversation.repository';

describe('AgentService', () => {
  let eventEmitter: EventEmitter2;
  let sessionEnded: Subject<{ sessionId: string }>;
  let agent: AgentService;

  beforeEach(() => {
    eventEmitter = new EventEmitter2();
    sessionEnded = new Subject();
    agent = new AgentService(
      { sessionEnded } as unknown as ScenarioRunner,
      new ConversationRepository(),
      eventEmitter,
    );
    agent.onModuleInit();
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

  it('deletes the chat when its session ends and drops the late reply', async () => {
    const onUpdated = vi.fn();
    agent.receiveMessage('a', 'Hello');
    eventEmitter.on(ChatUpdatedEvent.eventName, onUpdated);

    sessionEnded.next({ sessionId: 'a' });
    await new Promise((resolve) => setTimeout(resolve, 700));

    expect(agent.getChat('a')).toBeNull();
    expect(onUpdated).not.toHaveBeenCalled();
  });
});
