import { Behavior, GoogleGenAI, type LiveConnectConfig, type LiveServerMessage, Modality, type Session } from '@google/genai';
import { Injectable, Logger } from '@nestjs/common';
import type { AudioChunk } from '@talkthrough/shared';

// The SDK's default version, v1, answers Live connections with a 404.
const API_VERSION = 'v1beta';
const DEFAULT_MODEL = 'gemini-3.8-live';
const CONNECT_TIMEOUT_MS = 10_000;
const SILENCE_BEFORE_REPLY_MS = 500;
// How the SDK reports that Gemini doesn't know the resumption handle.
const HANDLE_REFUSED = '(code 1008)';

const ConnectionStatus = {
  Connecting: 'connecting',
  Open: 'open',
  Closed: 'closed',
} as const;

type ConnectionStatus = (typeof ConnectionStatus)[keyof typeof ConnectionStatus];

export interface GeminiLiveTool {
  name: string;
  description: string;
  parametersJsonSchema?: object;
}

export interface GeminiLiveToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type GeminiLiveToolResult = Record<string, unknown>;

export class ResumptionRefusedError extends Error {}

export interface GeminiLiveOptions {
  instructions: string;
  languageCode: string;
  tools: GeminiLiveTool[];
  /** Continues the conversation that the handle came from. */
  resumptionHandle?: string;
}

export interface GeminiLiveHandlers {
  onAgentAudio: (pcm: Buffer<ArrayBuffer>) => void;
  onUserTranscript: (text: string) => void;
  onAgentTranscript: (text: string) => void;
  onInterrupted: () => void;
  onReplyGenerated: () => void;
  onTurnCompleted: () => void;
  onToolCalled: (call: GeminiLiveToolCall) => void;
  onToolCallsCancelled: (callIds: string[]) => void;
  onResumptionHandleReceived: (handle: string) => void;
  onClosed: (reason: string) => void;
}

export interface GeminiLiveConnection {
  sendAudio: (chunk: AudioChunk) => void;
  sendText: (text: string) => void;
  sendToolResult: (call: GeminiLiveToolCall, result: GeminiLiveToolResult) => void;
  close: () => void;
}

@Injectable()
export class GeminiLiveClient {
  private readonly logger = new Logger(GeminiLiveClient.name);

  async connect(options: GeminiLiveOptions, handlers: GeminiLiveHandlers): Promise<GeminiLiveConnection> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new Error('GEMINI_API_KEY is not set');
    // The SDK puts the key in the WebSocket URL, so an error message may contain it.
    const hideKey = (text: string) => text.replaceAll(apiKey, '***');

    const model = process.env.GEMINI_LIVE_MODEL || DEFAULT_MODEL;
    const startedAt = Date.now();
    let status: ConnectionStatus = ConnectionStatus.Connecting;
    const isClosed = () => status === ConnectionStatus.Closed;
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: API_VERSION } });

    try {
      const session = await this.waitForSession(
        ai.live.connect({
          model,
          config: this.buildConfig(options),
          callbacks: {
            onmessage: (message) => {
              if (!isClosed()) this.callSafely(() => this.handleMessage(message, handlers));
            },
            onerror: ({ message }) => this.logger.error(`Gemini Live connection error: ${hideKey(message)}`),
            onclose: ({ code, reason }) => {
              const wasOpen = status === ConnectionStatus.Open;
              status = ConnectionStatus.Closed;
              if (wasOpen) this.callSafely(() => handlers.onClosed(hideKey(`${code} ${reason}`.trim())));
            },
          },
        }),
      );
      if (isClosed()) throw new Error('Gemini closed the connection');

      status = ConnectionStatus.Open;
      this.logger.log({ model, ms: Date.now() - startedAt }, 'Connected to Gemini Live');
      return {
        sendAudio: ({ pcm, sampleRate }) => {
          if (isClosed()) return;
          const data = Buffer.from(new Uint8Array(pcm)).toString('base64');
          session.sendRealtimeInput({ audio: { data, mimeType: `audio/pcm;rate=${sampleRate}` } });
        },
        sendText: (text) => {
          if (!isClosed()) session.sendRealtimeInput({ text });
        },
        sendToolResult: ({ id, name }, result) => {
          if (!isClosed()) session.sendToolResponse({ functionResponses: [{ id, name, response: result }] });
        },
        close: () => {
          if (isClosed()) return;
          status = ConnectionStatus.Closed;
          session.close();
        },
      };
    } catch (error) {
      status = ConnectionStatus.Closed;
      const message = hideKey((error as Error).message);
      if (options.resumptionHandle && message.includes(HANDLE_REFUSED)) throw new ResumptionRefusedError(message);
      throw new Error(`Could not connect to Gemini Live: ${message}`);
    }
  }

  private buildConfig({ instructions, languageCode, tools, resumptionHandle }: GeminiLiveOptions): LiveConnectConfig {
    return {
      responseModalities: [Modality.AUDIO],
      systemInstruction: instructions,
      tools: [{ functionDeclarations: tools.map((tool) => ({ ...tool, behavior: Behavior.BLOCKING })) }],
      inputAudioTranscription: { languageCodes: [languageCode] },
      outputAudioTranscription: {},
      sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
      realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: SILENCE_BEFORE_REPLY_MS } },
    };
  }

  private async waitForSession(connecting: Promise<Session>): Promise<Session> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Gemini did not answer in time')), CONNECT_TIMEOUT_MS);
    });
    try {
      return await Promise.race([connecting, timeout]);
    } catch (error) {
      connecting.then(
        (session) => session.close(),
        () => undefined,
      );
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private handleMessage(
    { serverContent, toolCall, toolCallCancellation, sessionResumptionUpdate }: LiveServerMessage,
    handlers: GeminiLiveHandlers,
  ) {
    if (sessionResumptionUpdate?.resumable && sessionResumptionUpdate.newHandle) {
      handlers.onResumptionHandleReceived(sessionResumptionUpdate.newHandle);
    }
    if (toolCallCancellation?.ids) handlers.onToolCallsCancelled(toolCallCancellation.ids);
    if (serverContent?.interrupted) handlers.onInterrupted();
    if (serverContent?.inputTranscription?.text) handlers.onUserTranscript(serverContent.inputTranscription.text);
    if (serverContent?.outputTranscription?.text) handlers.onAgentTranscript(serverContent.outputTranscription.text);
    for (const { inlineData } of serverContent?.modelTurn?.parts ?? []) {
      if (inlineData?.data) handlers.onAgentAudio(Buffer.from(inlineData.data, 'base64'));
    }
    for (const { id, name, args = {} } of toolCall?.functionCalls ?? []) {
      if (id && name) handlers.onToolCalled({ id, name, args });
    }
    if (serverContent?.generationComplete) handlers.onReplyGenerated();
    if (serverContent?.turnComplete) handlers.onTurnCompleted();
  }

  // The SDK doesn't catch handler errors, so one could stop the server and end every session.
  private callSafely(callback: () => void) {
    try {
      callback();
    } catch (error) {
      this.logger.error('Gemini Live handler failed', (error as Error).stack);
    }
  }
}
