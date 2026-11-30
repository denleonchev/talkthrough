import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Chat } from '@talkthrough/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentService } from '../agent/agent.service';
import type { GeminiLiveClient } from '../gemini-live/gemini-live.client';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import type { SessionsService } from '../sessions/sessions.service';
import { AgentAudioGeneratedEvent } from './agent-audio-generated.event';
import { VoiceConnectionRepository } from './voice-connection.repository';
import { VoiceService } from './voice.service';

describe('VoiceService', () => {
  const chunk = { pcm: Buffer.from([1, 2]), sampleRate: 48_000 };
  const gemini = { sendAudio: vi.fn(), sendText: vi.fn(), close: vi.fn() };
  const connect = vi.fn<GeminiLiveClient['connect']>();
  const getChat = vi.fn<(sessionId: string) => Chat | null>();
  const recordActivity = vi.fn<(sessionId: string) => void>();
  const onAgentAudio = vi.fn<(event: AgentAudioGeneratedEvent) => void>();
  let voice: VoiceService;

  const startVoice = async () => {
    voice.receiveAudio('a', chunk);
    await vi.waitFor(() => expect(gemini.sendText).toHaveBeenCalled());
    return connect.mock.calls.at(-1)![1];
  };

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    for (const mock of [...Object.values(gemini), recordActivity, onAgentAudio]) mock.mockReset();
    connect.mockReset().mockResolvedValue(gemini);
    getChat.mockReset().mockReturnValue({ messages: [], isReplying: false });
    const eventEmitter = new EventEmitter2();
    eventEmitter.on(AgentAudioGeneratedEvent.eventName, onAgentAudio);
    voice = new VoiceService(
      { getChat } as unknown as AgentService,
      { recordActivity } as unknown as SessionsService,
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
    expect(onAgentAudio.mock.calls).toEqual([
      [{ sessionId: 'a', chunk: { pcm: Buffer.from([3, 4]), sampleRate: 24_000 } }],
    ]);
    expect(recordActivity).not.toHaveBeenCalled();

    handlers.onUserTranscript('Hello');
    expect(recordActivity.mock.calls).toEqual([['a']]);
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
