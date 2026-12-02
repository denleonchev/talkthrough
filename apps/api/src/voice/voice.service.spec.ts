import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Chat } from '@talkthrough/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Announce } from '../agent-tools/agent-tool';
import type { AgentToolsService } from '../agent-tools/agent-tools.service';
import { ContactSaveFinishedEvent } from '../agent-tools/contact-save-finished.event';
import type { AgentService } from '../agent/agent.service';
import { SaveOutcome } from '../crm/crm.service';
import {
  type GeminiLiveClient,
  type GeminiLiveToolResult,
  ResumptionRefusedError,
} from '../gemini-live/gemini-live.client';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import type { SessionLogService } from '../session-log/session-log.service';
import type { SessionsService } from '../sessions/sessions.service';
import { AgentAudioGeneratedEvent } from './agent-audio-generated.event';
import { VoiceConnectionUpdatedEvent } from './voice-connection-updated.event';
import { VoiceConnectionRepository } from './voice-connection.repository';
import { VoiceService } from './voice.service';

describe('VoiceService', () => {
  const chunk = { pcm: Buffer.from([1, 2]), sampleRate: 48_000 };
  const gemini = { sendAudio: vi.fn(), sendText: vi.fn(), sendToolResult: vi.fn(), close: vi.fn() };
  const definitions = [{ name: 'open_form', description: 'Opens the form' }];
  const runTool = vi.fn<AgentToolsService['runTool']>();
  const connect = vi.fn<GeminiLiveClient['connect']>();
  const getChat = vi.fn<(sessionId: string) => Chat | null>();
  const hasUserMessage = vi.fn<AgentService['hasUserMessage']>();
  const addMessage = vi.fn<AgentService['addMessage']>();
  const appendToLastMessage = vi.fn<AgentService['appendToLastMessage']>();
  const addEntry = vi.fn<SessionLogService['addEntry']>();
  const recordActivity = vi.fn<(sessionId: string) => void>();
  const onAgentAudio = vi.fn<(event: AgentAudioGeneratedEvent) => void>();
  let connectionStatuses: string[];
  let voice: VoiceService;

  const startVoice = async () => {
    voice.receiveAudio('a', chunk);
    await vi.waitFor(() => expect(gemini.sendText).toHaveBeenCalled());
    return connect.mock.calls.at(-1)![1];
  };

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    runTool.mockReset().mockResolvedValue({ status: 'opened' });
    const mocks = [addMessage, appendToLastMessage, addEntry, recordActivity, onAgentAudio];
    for (const mock of [...Object.values(gemini), ...mocks]) mock.mockReset();
    connect.mockReset().mockResolvedValue(gemini);
    getChat.mockReset().mockReturnValue({ messages: [], isReplying: false });
    hasUserMessage.mockReset().mockReturnValue(true);
    const eventEmitter = new EventEmitter2();
    eventEmitter.on(AgentAudioGeneratedEvent.eventName, onAgentAudio);
    const statuses: string[] = [];
    connectionStatuses = statuses;
    eventEmitter.on(VoiceConnectionUpdatedEvent.eventName, ({ sessionId, status }: VoiceConnectionUpdatedEvent) =>
      statuses.push(`${sessionId} ${status}`),
    );
    voice = new VoiceService(
      { getChat, hasUserMessage, addMessage, appendToLastMessage } as unknown as AgentService,
      { definitions, runTool } as unknown as AgentToolsService,
      { recordActivity } as unknown as SessionsService,
      { addEntry } as unknown as SessionLogService,
      { connect } as unknown as GeminiLiveClient,
      new VoiceConnectionRepository(),
      eventEmitter,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('connects once, asks for a greeting and then sends the audio', async () => {
    voice.receiveAudio('a', chunk);
    voice.receiveAudio('a', chunk);
    await vi.waitFor(() => expect(gemini.sendText).toHaveBeenCalledTimes(1));
    expect(gemini.sendAudio).not.toHaveBeenCalled();

    voice.receiveAudio('a', chunk);

    expect(gemini.sendAudio.mock.calls).toEqual([[chunk]]);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect.mock.calls[0]![0].tools).toBe(definitions);
  });

  it('opens a separate connection for each session', async () => {
    voice.receiveAudio('a', chunk);
    voice.receiveAudio('b', chunk);

    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('refuses audio before the CRM login', () => {
    getChat.mockReturnValue(null);

    voice.receiveAudio('a', chunk);

    expect(connect).not.toHaveBeenCalled();
  });

  it.each([
    { pcm: Buffer.alloc(0), sampleRate: 48_000 },
    { pcm: Buffer.alloc(3), sampleRate: 48_000 },
    { pcm: chunk.pcm, sampleRate: 0 },
    { pcm: chunk.pcm, sampleRate: Number.NaN },
    { pcm: chunk.pcm, sampleRate: 1_000_000 },
  ])('refuses broken audio (%#)', (broken) => {
    voice.receiveAudio('a', broken);

    expect(connect).not.toHaveBeenCalled();
  });

  it('passes on the agent audio and counts user speech as activity', async () => {
    const handlers = await startVoice();

    handlers.onAgentAudio(Buffer.from([3, 4]));
    handlers.onReplyGenerated();
    expect(onAgentAudio.mock.calls).toEqual([
      [{ sessionId: 'a', chunk: { pcm: Buffer.from([3, 4]), sampleRate: 24_000 } }],
    ]);
    expect(recordActivity).not.toHaveBeenCalled();

    handlers.onUserTranscript('Hello');
    expect(recordActivity.mock.calls).toEqual([['a']]);
  });

  it('turns transcript parts into messages and starts a new one when the author changes or the turn ends', async () => {
    const handlers = await startVoice();

    handlers.onUserTranscript('Hello');
    handlers.onUserTranscript(' there');
    handlers.onAgentTranscript('Hi');
    handlers.onAgentTranscript('!');
    handlers.onTurnCompleted();
    handlers.onAgentTranscript('The contact is saved.');
    handlers.onReplyGenerated();

    expect(addMessage.mock.calls).toEqual([
      ['a', { author: 'user', text: 'Hello' }],
      ['a', { author: 'agent', text: 'Hi!' }],
      ['a', { author: 'agent', text: 'The contact is saved.' }],
    ]);
    expect(appendToLastMessage.mock.calls).toEqual([['a', ' there']]);
  });

  describe('showing the text before the audio', () => {
    const getAudio = () => onAgentAudio.mock.calls.map(([{ chunk: { pcm } }]) => [...(pcm as Buffer)]);

    it('holds a reply until it is generated, then shows all its text before its audio', async () => {
      const handlers = await startVoice();
      const order: string[] = [];
      addMessage.mockImplementation((_, { text }) => void order.push(text));
      onAgentAudio.mockImplementation(() => void order.push('audio'));

      handlers.onAgentAudio(Buffer.from([1, 2]));
      handlers.onAgentTranscript('The form');
      handlers.onAgentAudio(Buffer.from([3, 4]));
      handlers.onAgentTranscript(' is open.');
      expect(order).toEqual([]);

      handlers.onReplyGenerated();
      expect(order).toEqual(['The form is open.', 'audio', 'audio']);
      expect(getAudio()).toEqual([
        [1, 2],
        [3, 4],
      ]);
    });

    it('passes on late text and audio at once, then holds the next reply', async () => {
      const handlers = await startVoice();
      handlers.onAgentTranscript('Hi');
      handlers.onReplyGenerated();

      handlers.onAgentTranscript('!');
      handlers.onAgentAudio(Buffer.from([1, 2]));
      expect(appendToLastMessage.mock.calls).toEqual([['a', '!']]);
      expect(getAudio()).toEqual([[1, 2]]);

      handlers.onTurnCompleted();
      handlers.onAgentTranscript('Next');
      handlers.onAgentAudio(Buffer.from([3, 4]));
      expect(addMessage).toHaveBeenCalledTimes(1);
      expect(getAudio()).toEqual([[1, 2]]);
    });

    it('drops a reply that is interrupted before it is shown', async () => {
      const handlers = await startVoice();
      handlers.onAgentTranscript('The form');
      handlers.onAgentAudio(Buffer.from([1, 2]));

      handlers.onInterrupted();
      handlers.onTurnCompleted();
      expect(addMessage).not.toHaveBeenCalled();
      expect(onAgentAudio).not.toHaveBeenCalled();

      handlers.onAgentTranscript('Yes?');
      handlers.onReplyGenerated();
      expect(addMessage.mock.calls).toEqual([['a', { author: 'agent', text: 'Yes?' }]]);
    });

    it('shows what the agent said before a tool call, then holds the rest', async () => {
      const handlers = await startVoice();
      handlers.onAgentTranscript('One moment.');
      handlers.onToolCalled({ id: '1', name: 'open_form', args: {} });
      expect(addMessage).toHaveBeenCalledTimes(1);

      handlers.onAgentTranscript(' Done.');
      expect(appendToLastMessage).not.toHaveBeenCalled();
      handlers.onTurnCompleted();
      expect(appendToLastMessage.mock.calls).toEqual([['a', ' Done.']]);
    });

    it('shows nothing after the session ends', async () => {
      const handlers = await startVoice();
      handlers.onAgentTranscript('Hi');
      handlers.onAgentAudio(Buffer.from([1, 2]));
      voice.closeConnection(new SessionEndedEvent('a'));
      handlers.onReplyGenerated();

      expect(addMessage).not.toHaveBeenCalled();
      expect(onAgentAudio).not.toHaveBeenCalled();
    });
  });

  describe('tool calls before the user speaks', () => {
    const callEarly = async () => {
      hasUserMessage.mockReturnValue(false);
      const handlers = await startVoice();
      handlers.onAgentTranscript('Welcome!');
      const call = { id: '1', name: 'open_form', args: {} };
      handlers.onToolCalled(call);
      // The user may speak while the call waits in the queue.
      hasUserMessage.mockReturnValue(true);
      await vi.waitFor(() =>
        expect(gemini.sendToolResult.mock.calls).toEqual([
          [call, { status: 'not_requested', nextStep: expect.stringContaining('Nothing was done') }],
        ]),
      );
      handlers.onAgentTranscript('The form is open.');
      handlers.onAgentAudio(Buffer.from([1, 2]));
      return handlers;
    };

    it('refuses the call, keeps the greeting and drops what the agent says next', async () => {
      const handlers = await callEarly();
      handlers.onReplyGenerated();
      handlers.onTurnCompleted();

      expect(runTool).not.toHaveBeenCalled();
      expect(addMessage.mock.calls).toEqual([['a', { author: 'agent', text: 'Welcome!' }]]);
      expect(onAgentAudio).not.toHaveBeenCalled();
    });

    it.each(['the turn ends', 'the user speaks'])('shows replies again after %s', async (reason) => {
      const handlers = await callEarly();
      if (reason === 'the turn ends') handlers.onTurnCompleted();
      else handlers.onUserTranscript('Create a contact.');

      handlers.onAgentTranscript('Sure.');
      handlers.onAgentAudio(Buffer.from([3, 4]));
      handlers.onReplyGenerated();
      expect(addMessage).toHaveBeenLastCalledWith('a', { author: 'agent', text: 'Sure.' });
      expect(onAgentAudio).toHaveBeenCalledTimes(1);
    });
  });

  it('drops late transcripts after the session ends', async () => {
    const handlers = await startVoice();
    voice.closeConnection(new SessionEndedEvent('a'));

    handlers.onUserTranscript('Hello');
    handlers.onAgentTranscript('Hi');

    expect(addMessage).not.toHaveBeenCalled();
  });

  it('closes the connection when the session ends and drops its late audio', async () => {
    const handlers = await startVoice();

    voice.closeConnection(new SessionEndedEvent('a'));
    handlers.onAgentAudio(Buffer.from([3, 4]));

    expect(gemini.close).toHaveBeenCalledTimes(1);
    expect(onAgentAudio).not.toHaveBeenCalled();
  });

  it('closes a connection that opens after the session has ended', async () => {
    let finishConnecting!: () => void;
    connect.mockReturnValueOnce(new Promise((resolve) => (finishConnecting = () => resolve(gemini))));
    voice.receiveAudio('a', chunk);

    voice.closeConnection(new SessionEndedEvent('a'));
    finishConnecting();

    await vi.waitFor(() => expect(gemini.close).toHaveBeenCalledTimes(1));
    expect(gemini.sendText).not.toHaveBeenCalled();
  });

  it.each([
    [SaveOutcome.Saved, '[CRM] The contact is saved.'],
    [SaveOutcome.NotSaved, '[CRM] The contact is not saved.'],
    [SaveOutcome.Unclear, '[CRM] It is unclear'],
  ])('tells the agent that the save outcome is %s, even after an interruption', async (outcome, message) => {
    const handlers = await startVoice();
    gemini.sendText.mockClear();
    handlers.onInterrupted();
    handlers.onToolCallsCancelled(['1']);

    voice.reportLateSave(new ContactSaveFinishedEvent('b', outcome));
    expect(gemini.sendText).not.toHaveBeenCalled();

    voice.reportLateSave(new ContactSaveFinishedEvent('a', outcome));
    expect(gemini.sendText.mock.calls).toEqual([[expect.stringContaining(message)]]);
  });

  describe('session log', () => {
    const getEntries = () => addEntry.mock.calls.map(([sessionId, content]) => ({ sessionId, ...content }));

    it('logs whole phrases, tool calls, results and interruptions, in order', async () => {
      const handlers = await startVoice();
      addEntry.mockClear();

      handlers.onUserTranscript('Create a');
      handlers.onUserTranscript(' contact');
      handlers.onToolCalled({ id: '1', name: 'open_form', args: { a: 1 } });
      await vi.waitFor(() => expect(gemini.sendToolResult).toHaveBeenCalled());
      handlers.onAgentTranscript('The form is open');
      handlers.onInterrupted();
      handlers.onTurnCompleted();
      handlers.onUserTranscript('Wait');
      handlers.onAgentTranscript('Yes?');

      expect(getEntries()).toEqual([
        { sessionId: 'a', kind: 'heard', text: 'Create a contact' },
        { sessionId: 'a', kind: 'decided', tool: 'open_form', args: { a: 1 } },
        {
          sessionId: 'a',
          kind: 'saw',
          tool: 'open_form',
          result: { status: 'opened' },
          durationMs: expect.any(Number),
        },
        { sessionId: 'a', kind: 'interrupted' },
        { sessionId: 'a', kind: 'heard', text: 'Wait' },
      ]);
    });

    it('logs the result of a cancelled call once, even though Gemini does not get it', async () => {
      let finishSave!: (result: GeminiLiveToolResult) => void;
      runTool.mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)));
      const handlers = await startVoice();
      handlers.onToolCalled({ id: '1', name: 'save', args: {} });
      await vi.waitFor(() => expect(runTool).toHaveBeenCalled());
      addEntry.mockClear();

      handlers.onToolCallsCancelled(['1']);
      finishSave({ status: SaveOutcome.Saved });

      await vi.waitFor(() =>
        expect(getEntries()).toMatchObject([{ kind: 'saw', tool: 'save', result: { status: 'saved' } }]),
      );
      expect(gemini.sendToolResult).not.toHaveBeenCalled();
    });

    it('logs a late save, and the connection without its error details', async () => {
      const handlers = await startVoice();
      voice.reportLateSave(new ContactSaveFinishedEvent('a', SaveOutcome.Unclear));
      handlers.onUserTranscript('Hello');
      handlers.onClosed('1011 secret details');

      expect(getEntries()).toEqual([
        { sessionId: 'a', kind: 'connection', status: 'connected' },
        { sessionId: 'a', kind: 'saw', tool: 'save', result: { status: 'unclear' } },
        { sessionId: 'a', kind: 'heard', text: 'Hello' },
        { sessionId: 'a', kind: 'connection', status: 'reconnecting' },
      ]);
    });
  });

  describe('tools', () => {
    const first = { id: '1', name: 'open_form', args: { a: 1 } };
    const second = { id: '2', name: 'open_form', args: {} };
    let finishFirst: (result: GeminiLiveToolResult) => void;

    beforeEach(() => {
      runTool.mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)));
    });

    it('runs tools one at a time, returns their results and counts them as activity', async () => {
      const handlers = await startVoice();

      handlers.onToolCalled(first);
      handlers.onToolCalled(second);
      await vi.waitFor(() => expect(runTool.mock.calls).toEqual([['a', 'open_form', { a: 1 }, expect.any(Function)]]));
      expect(recordActivity).toHaveBeenCalledTimes(1);
      finishFirst({ status: 'opened' });

      await vi.waitFor(() =>
        expect(gemini.sendToolResult.mock.calls).toEqual([
          [first, { status: 'opened' }],
          [second, { status: 'opened' }],
        ]),
      );
      expect(recordActivity).toHaveBeenCalledTimes(2);
    });

    it('finishes the current tool after an interruption, but starts no new one and sends no result', async () => {
      const handlers = await startVoice();
      handlers.onToolCalled(first);
      handlers.onToolCalled(second);
      await vi.waitFor(() => expect(runTool).toHaveBeenCalledTimes(1));

      handlers.onToolCallsCancelled(['1', '2']);
      finishFirst({ status: 'opened' });
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(runTool).toHaveBeenCalledTimes(1);
      expect(gemini.sendToolResult).not.toHaveBeenCalled();
    });

    it('starts no new tool and sends no result after the session ends', async () => {
      const handlers = await startVoice();
      handlers.onToolCalled(first);
      handlers.onToolCalled(second);
      await vi.waitFor(() => expect(runTool).toHaveBeenCalledTimes(1));

      voice.closeConnection(new SessionEndedEvent('a'));
      finishFirst({ status: 'opened' });
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(runTool).toHaveBeenCalledTimes(1);
      expect(gemini.sendToolResult).not.toHaveBeenCalled();
    });
  });

  describe('announcing actions', () => {
    const call = { id: '1', name: 'open_form', args: {} };
    let actions: string[];
    let canProceed: boolean[];
    let result: GeminiLiveToolResult;

    beforeEach(() => {
      actions = [];
      canProceed = [];
      result = { status: 'opened' };
      runTool.mockImplementation(async (_sessionId, _name, _args, announce: Announce) => {
        canProceed.push(await announce('Say the first step.'));
        actions.push('first');
        canProceed.push(await announce('Say the second step.'));
        actions.push('second');
        return result;
      });
    });

    const start = async () => {
      const handlers = await startVoice();
      gemini.sendText.mockClear();
      handlers.onToolCalled(call);
      await vi.waitFor(() => expect(gemini.sendToolResult).toHaveBeenCalledTimes(1));
      return handlers;
    };

    const say = (handlers: Awaited<ReturnType<typeof start>>) => {
      handlers.onAgentTranscript('I will do it.');
      handlers.onAgentAudio(Buffer.alloc(480));
      handlers.onReplyGenerated();
      handlers.onTurnCompleted();
    };

    const resultMessage = () => expect.stringContaining(`open_form has finished and returned ${JSON.stringify(result)}`);

    it('starts each action after its sentence, then sends the result in a message', async () => {
      const handlers = await start();
      expect(gemini.sendToolResult.mock.calls).toEqual([
        [call, { status: 'say_first', nextStep: expect.stringContaining('Say the first step.') }],
      ]);
      expect(actions).toEqual([]);

      say(handlers);
      expect(actions).toEqual([]);
      await vi.waitFor(() => expect(gemini.sendText.mock.calls).toEqual([['Say the second step.']]));
      expect(actions).toEqual(['first']);

      say(handlers);
      await vi.waitFor(() => expect(gemini.sendText).toHaveBeenLastCalledWith(resultMessage()));
      expect(actions).toEqual(['first', 'second']);
      expect(canProceed).toEqual([true, true]);
      expect(gemini.sendToolResult).toHaveBeenCalledTimes(1);
      expect(gemini.sendText).toHaveBeenLastCalledWith(expect.not.stringContaining('could not be stopped'));
    });

    it.each([
      ['interrupts', (handlers: Awaited<ReturnType<typeof start>>) => handlers.onInterrupted()],
      ['speaks', (handlers: Awaited<ReturnType<typeof start>>) => handlers.onUserTranscript('Wait.')],
    ])('finishes the tool without more sentences when the user %s, answers first and says it was not stopped', async (_, speak) => {
      result = { status: 'failed' };
      const handlers = await start();

      speak(handlers);
      handlers.onTurnCompleted();
      await vi.waitFor(() => expect(actions).toEqual(['first', 'second']));
      expect(canProceed).toEqual([false, false]);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(gemini.sendText).not.toHaveBeenCalled();

      say(handlers);
      await vi.waitFor(() => expect(gemini.sendText.mock.calls).toEqual([[resultMessage()]]));
      expect(gemini.sendText).toHaveBeenCalledWith(expect.stringContaining('could not be stopped'));
    });

    it('still says the next sentence after answering the user when the action cannot be stopped', async () => {
      let finishFirstAction!: () => void;
      runTool.mockImplementation(async (_sessionId, _name, _args, announce: Announce) => {
        canProceed.push(await announce('Say the first step.', { canBeStopped: false }));
        await new Promise<void>((resolve) => (finishFirstAction = resolve));
        actions.push('first');
        canProceed.push(await announce('Say the second step.', { canBeStopped: false }));
        actions.push('second');
        return result;
      });
      const handlers = await start();
      say(handlers);
      await vi.waitFor(() => expect(canProceed).toEqual([true]));

      handlers.onUserTranscript('Stop.');
      finishFirstAction();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(gemini.sendText).not.toHaveBeenCalled();
      expect(actions).toEqual(['first']);

      say(handlers);
      await vi.waitFor(() => expect(gemini.sendText.mock.calls).toEqual([['Say the second step.']]));
      expect(actions).toEqual(['first']);

      say(handlers);
      await vi.waitFor(() => expect(actions).toEqual(['first', 'second']));
      expect(canProceed).toEqual([true, false]);
      await vi.waitFor(() => expect(gemini.sendText).toHaveBeenLastCalledWith(expect.stringContaining('could not be stopped')));
    });

    it('does not say that an action was not stopped when it did not run', async () => {
      result = { status: 'interrupted' };
      runTool.mockImplementation(async (_sessionId, _name, _args, announce: Announce) => {
        canProceed.push(await announce('Say the first step.'));
        return result;
      });
      const handlers = await start();

      handlers.onInterrupted();
      handlers.onTurnCompleted();
      say(handlers);

      await vi.waitFor(() => expect(gemini.sendText.mock.calls).toEqual([[resultMessage()]]));
      expect(canProceed).toEqual([false]);
      expect(gemini.sendText).toHaveBeenCalledWith(expect.not.stringContaining('could not be stopped'));
    });

    it('leaves the result of a started save to its own message', async () => {
      runTool.mockImplementation(async (_sessionId, _name, _args, announce: Announce) => {
        await announce('Say the first step.');
        actions.push('first');
        return { status: 'started' };
      });
      const handlers = await start();
      say(handlers);
      await vi.waitFor(() => expect(actions).toEqual(['first']));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(gemini.sendText).not.toHaveBeenCalled();
    });

    it('runs the next tool while the result waits for the answer', async () => {
      const handlers = await start();
      handlers.onInterrupted();
      await vi.waitFor(() => expect(actions).toEqual(['first', 'second']));

      runTool.mockResolvedValueOnce({ status: 'read' });
      const readForm = { id: '2', name: 'read_form', args: {} };
      handlers.onToolCalled(readForm);

      await vi.waitFor(() => expect(gemini.sendToolResult).toHaveBeenLastCalledWith(readForm, { status: 'read' }));
      expect(gemini.sendText).not.toHaveBeenCalled();
    });

    it('drops a sentence that comes too late, but not the answer to the result', async () => {
      let finishAction!: () => void;
      runTool.mockImplementation(async (_sessionId, _name, _args, announce: Announce) => {
        canProceed.push(await announce('Say the first step.'));
        actions.push('first');
        await new Promise<void>((resolve) => (finishAction = resolve));
        return result;
      });
      const handlers = await startVoice();
      gemini.sendText.mockClear();
      vi.useFakeTimers();
      handlers.onToolCalled(call);
      await vi.advanceTimersByTimeAsync(6_100);
      expect(actions).toEqual(['first']);
      expect(canProceed).toEqual([true]);

      handlers.onAgentTranscript('I will do it.');
      handlers.onAgentAudio(Buffer.alloc(480));
      handlers.onReplyGenerated();
      expect(addMessage).not.toHaveBeenCalled();
      expect(onAgentAudio).not.toHaveBeenCalled();

      finishAction();
      await vi.advanceTimersByTimeAsync(100);
      expect(gemini.sendText.mock.calls).toEqual([[resultMessage()]]);
      handlers.onTurnCompleted();
      say(handlers);
      expect(addMessage).toHaveBeenCalledWith('a', { author: 'agent', text: 'I will do it.' });
    });

    it('finishes the tool and sends nothing when the connection closes', async () => {
      const handlers = await start();
      handlers.onClosed('1011');

      await vi.waitFor(() => expect(actions).toEqual(['first', 'second']));
      expect(canProceed).toEqual([false, false]);
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(gemini.sendText).not.toHaveBeenCalled();
    });
  });

  describe('resuming the conversation', () => {
    const getHandles = () => connect.mock.calls.map(([{ resumptionHandle }]) => resumptionHandle);

    const closeAndReconnect = async () => {
      vi.useFakeTimers();
      connect.mock.calls.at(-1)![1].onClosed('1011');
      await vi.advanceTimersByTimeAsync(5_000);
      gemini.sendText.mockClear();
      voice.receiveAudio('a', chunk);
      await vi.advanceTimersByTimeAsync(0);
    };

    it('uses the latest handle and does not greet the user again', async () => {
      const handlers = await startVoice();
      handlers.onResumptionHandleReceived('first');
      handlers.onResumptionHandleReceived('second');
      await closeAndReconnect();

      expect(getHandles()).toEqual([undefined, 'second']);
      expect(gemini.sendText).not.toHaveBeenCalled();
      expect(connectionStatuses).toEqual(['a connected', 'a reconnecting', 'a connected']);
    });

    it('starts a new conversation at once when Gemini refuses the handle and tells the user about it', async () => {
      (await startVoice()).onResumptionHandleReceived('old');
      connect.mockRejectedValueOnce(new ResumptionRefusedError('session not found'));
      await closeAndReconnect();

      expect(getHandles()).toEqual([undefined, 'old', undefined]);
      expect(gemini.sendText.mock.calls).toEqual([[expect.stringContaining('cannot remember')]]);
      expect(connectionStatuses).toEqual(['a connected', 'a reconnecting', 'a connected']);
    });

    it('keeps the handle when it cannot connect for another reason', async () => {
      (await startVoice()).onResumptionHandleReceived('old');
      connect.mockRejectedValueOnce(new Error('no network'));
      await closeAndReconnect();
      await vi.advanceTimersByTimeAsync(5_000);
      voice.receiveAudio('a', chunk);

      await vi.advanceTimersByTimeAsync(0);
      expect(getHandles()).toEqual([undefined, 'old', 'old']);
      expect(connectionStatuses).toEqual(['a connected', 'a reconnecting', 'a unavailable', 'a connected']);
    });

    it('reports nothing about a connection that closes after the session ends', async () => {
      const handlers = await startVoice();
      voice.closeConnection(new SessionEndedEvent('a'));
      handlers.onClosed('1000');

      expect(connectionStatuses).toEqual(['a connected']);
    });

    it('forgets the handle when the session ends and ignores late ones', async () => {
      const handlers = await startVoice();
      handlers.onResumptionHandleReceived('old');
      voice.closeConnection(new SessionEndedEvent('a'));
      handlers.onResumptionHandleReceived('late');
      voice.receiveAudio('a', chunk);

      expect(getHandles()).toEqual([undefined, undefined]);
    });
  });

  it.each(['fails to open', 'is closed by Gemini'])('connects again only after 5 seconds if it %s', async (reason) => {
    vi.useFakeTimers();
    if (reason === 'fails to open') {
      connect.mockRejectedValueOnce(new Error('no Gemini'));
      voice.receiveAudio('a', chunk);
      await vi.advanceTimersByTimeAsync(0);
    } else {
      (await startVoice()).onClosed('1011');
    }

    await vi.advanceTimersByTimeAsync(4_999);
    voice.receiveAudio('a', chunk);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(gemini.sendAudio).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    voice.receiveAudio('a', chunk);
    expect(connect).toHaveBeenCalledTimes(2);
  });
});
