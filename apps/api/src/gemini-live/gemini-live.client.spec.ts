import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type WebSocket, WebSocketServer } from 'ws';
import { GeminiLiveClient, type GeminiLiveHandlers, ResumptionRefusedError } from './gemini-live.client';

const API_KEY = 'secret-key';
const options = {
  instructions: 'Help the user',
  languageCode: 'en',
  tools: [{ name: 'open_form', description: 'Opens the form' }],
};

describe('GeminiLiveClient', () => {
  let httpServer: Server;
  let gemini: WebSocketServer;
  let geminiSocket: WebSocket;
  let request: IncomingMessage;
  let received: Record<string, unknown>[];
  let answerSetup: () => void;
  let calls: unknown[][];
  let handlers: GeminiLiveHandlers;
  const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

  const send = (message: object) => geminiSocket.send(JSON.stringify(message));
  const connect = () => new GeminiLiveClient().connect(options, handlers);

  beforeEach(async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    logError.mockClear();
    received = [];
    const testCalls: unknown[][] = [];
    calls = testCalls;
    answerSetup = () => send({ setupComplete: {} });
    const record =
      (name: string) =>
      (...args: unknown[]) =>
        void testCalls.push([name, ...args]);
    handlers = {
      onAgentAudio: record('agentAudio'),
      onUserTranscript: record('userTranscript'),
      onAgentTranscript: record('agentTranscript'),
      onInterrupted: record('interrupted'),
      onReplyGenerated: record('replyGenerated'),
      onTurnCompleted: record('turnCompleted'),
      onToolCalled: record('toolCalled'),
      onToolCallsCancelled: record('toolCallsCancelled'),
      onResumptionHandleReceived: record('resumptionHandleReceived'),
      onClosed: record('closed'),
    };
    httpServer = createServer();
    gemini = new WebSocketServer({ server: httpServer });
    gemini.on('connection', (socket, upgradeRequest) => {
      geminiSocket = socket;
      request = upgradeRequest;
      socket.on('message', (data) => {
        const message = JSON.parse(data.toString()) as Record<string, unknown>;
        received.push(message);
        if (message.setup) answerSetup();
      });
    });
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('GOOGLE_GEMINI_BASE_URL', `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`);
    vi.stubEnv('GEMINI_API_KEY', API_KEY);
    vi.stubEnv('GEMINI_LIVE_MODEL', '');
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    for (const socket of gemini.clients) socket.terminate();
    await new Promise((resolve) => httpServer.close(resolve));
  });

  it('connects with the key, the API version, the model and the settings', async () => {
    vi.stubEnv('GEMINI_LIVE_MODEL', 'other-live-model');

    await connect();

    expect(request.url).toContain('.v1beta.');
    expect(request.url).toContain(`key=${API_KEY}`);
    expect(received).toMatchObject([
      {
        setup: {
          model: 'models/other-live-model',
          generationConfig: { responseModalities: ['AUDIO'] },
          systemInstruction: { parts: [{ text: 'Help the user' }] },
          tools: [
            {
              functionDeclarations: [
                { name: 'open_form', description: 'Opens the form', behavior: 'BLOCKING' },
              ],
            },
          ],
          inputAudioTranscription: { languageCodes: ['en'] },
          outputAudioTranscription: {},
          sessionResumption: {},
          realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 500 } },
        },
      },
    ]);
  });

  it('resumes a conversation and passes on only the handles that can be used', async () => {
    await new GeminiLiveClient().connect({ ...options, resumptionHandle: 'old' }, handlers);
    expect(received).toMatchObject([{ setup: { sessionResumption: { handle: 'old' } } }]);

    send({ sessionResumptionUpdate: { resumable: false } });
    send({ sessionResumptionUpdate: { newHandle: 'new', resumable: true } });

    await vi.waitFor(() => expect(calls).toEqual([['resumptionHandleReceived', 'new']]));
  });

  it.each([
    ['refuses the handle', 1008, 'old', true],
    ['refuses a connection without a handle', 1008, undefined, false],
    ['fails for another reason', 1011, 'old', false],
  ])('recognizes a refused handle when Gemini %s', async (_, code, resumptionHandle, isRefused) => {
    answerSetup = () => geminiSocket.close(code, 'session not found');

    const error = await new GeminiLiveClient().connect({ ...options, resumptionHandle }, handlers).catch((e) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error instanceof ResumptionRefusedError).toBe(isRefused);
  });

  it('uses the default model when none is set', async () => {
    await connect();

    expect(received).toMatchObject([{ setup: { model: 'models/gemini-3.8-live' } }]);
  });

  it('passes on transcripts, agent audio, interruptions and ends of replies and turns, in order', async () => {
    const pcm = Buffer.from([1, 2, 3, 4]);
    await connect();

    send({ serverContent: { inputTranscription: { text: 'Hello' } } });
    send({
      serverContent: {
        outputTranscription: { text: 'Hi' },
        modelTurn: { parts: [{ inlineData: { data: pcm.toString('base64'), mimeType: 'audio/pcm;rate=24000' } }] },
      },
    });

    send({ serverContent: { interrupted: true } });
    send({ serverContent: { outputTranscription: { text: 'Bye' }, generationComplete: true, turnComplete: true } });

    await vi.waitFor(() =>
      expect(calls).toEqual([
        ['userTranscript', 'Hello'],
        ['agentTranscript', 'Hi'],
        ['agentAudio', pcm],
        ['interrupted'],
        ['agentTranscript', 'Bye'],
        ['replyGenerated'],
        ['turnCompleted'],
      ]),
    );
  });

  it('passes on tool calls and cancellations, and sends back the result', async () => {
    const connection = await connect();

    send({ toolCall: { functionCalls: [{ id: '1', name: 'open_form', args: { a: 1 } }, { id: '2', name: 'other' }] } });
    send({ toolCallCancellation: { ids: ['2'] } });

    await vi.waitFor(() =>
      expect(calls).toEqual([
        ['toolCalled', { id: '1', name: 'open_form', args: { a: 1 } }],
        ['toolCalled', { id: '2', name: 'other', args: {} }],
        ['toolCallsCancelled', ['2']],
      ]),
    );
    connection.sendToolResult({ id: '1', name: 'open_form', args: {} }, { status: 'opened' });
    await vi.waitFor(() =>
      expect(received.slice(1)).toEqual([
        { toolResponse: { functionResponses: [{ id: '1', name: 'open_form', response: { status: 'opened' } }] } },
      ]),
    );
  });

  it('sends audio with its sample rate, and text', async () => {
    const connection = await connect();

    connection.sendAudio({ pcm: Buffer.from([1, 2]), sampleRate: 48_000 });
    connection.sendText('Greet the user');

    await vi.waitFor(() =>
      expect(received.slice(1)).toEqual([
        { realtimeInput: { audio: { data: 'AQI=', mimeType: 'audio/pcm;rate=48000' } } },
        { realtimeInput: { text: 'Greet the user' } },
      ]),
    );
  });

  it('reports once that Gemini closed the connection, hides the key and sends nothing more', async () => {
    const connection = await connect();

    geminiSocket.close(1011, `Failed for ${API_KEY}`);

    await vi.waitFor(() => expect(calls).toEqual([['closed', '1011 Failed for ***']]));
    connection.sendAudio({ pcm: Buffer.from([1, 2]), sampleRate: 48_000 });
    connection.sendText('Hello');
    connection.close();
    expect(received).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it('reports nothing after the connection is closed on our side', async () => {
    const connection = await connect();
    const closed = new Promise((resolve) => geminiSocket.on('close', resolve));

    connection.close();
    send({ serverContent: { inputTranscription: { text: 'Too late' } } });
    await closed;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(calls).toEqual([]);
  });

  it('logs a handler error and keeps the connection', async () => {
    const recordTranscript = handlers.onUserTranscript;
    handlers.onUserTranscript = (text) => {
      if (text === 'Fail') throw new Error('handler failed');
      recordTranscript(text);
    };
    await connect();

    send({ serverContent: { inputTranscription: { text: 'Fail' } } });
    send({ serverContent: { inputTranscription: { text: 'Hello' } } });

    await vi.waitFor(() => expect(calls).toEqual([['userTranscript', 'Hello']]));
    expect(logError).toHaveBeenCalledWith('Gemini Live handler failed', expect.stringContaining('handler failed'));
  });

  it('fails without a key', async () => {
    vi.stubEnv('GEMINI_API_KEY', ' ');

    await expect(connect()).rejects.toThrow('GEMINI_API_KEY is not set');
    expect(received).toEqual([]);
  });

  it('fails and hides the key when Gemini refuses the settings', async () => {
    answerSetup = () => geminiSocket.close(1008, `Bad key ${API_KEY}`);

    const error = await connect().catch((reason: Error) => reason);

    expect((error as Error).message).toMatch(/^Could not connect to Gemini Live: .*1008.*Bad key \*\*\*/);
    expect(calls).toEqual([]);
  });

  it('fails when Gemini refuses the connection', async () => {
    httpServer.removeAllListeners('upgrade');
    httpServer.on('upgrade', (_, socket) => socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'));

    await expect(connect()).rejects.toThrow('404');
    expect(JSON.stringify(logError.mock.calls)).not.toContain(API_KEY);
    expect(calls).toEqual([]);
  });

  it('fails when Gemini does not answer in time, and closes the connection if it answers later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const setupSent = new Promise<void>((resolve) => (answerSetup = resolve));
    const failed = expect(connect()).rejects.toThrow('did not answer in time');
    await setupSent;

    await vi.advanceTimersByTimeAsync(10_000);
    await failed;

    const closed = new Promise((resolve) => geminiSocket.on('close', resolve));
    send({ setupComplete: {} });
    await closed;
    expect(calls).toEqual([]);
  });
});
