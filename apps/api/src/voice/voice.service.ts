import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import type { AudioChunk } from '@talkthrough/shared';
import { AgentService } from '../agent/agent.service';
import { GeminiLiveClient, type GeminiLiveHandlers } from '../gemini-live/gemini-live.client';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { SessionsService } from '../sessions/sessions.service';
import { AgentAudioGeneratedEvent } from './agent-audio-generated.event';
import { AgentInterruptedEvent } from './agent-interrupted.event';
import { type VoiceConnection, VoiceConnectionRepository } from './voice-connection.repository';

const MIN_SAMPLE_RATE = 8_000;
const MAX_SAMPLE_RATE = 192_000;
const AGENT_SAMPLE_RATE = 24_000;
const RECONNECT_DELAY_MS = 5_000;
const LANGUAGE_CODE = 'en';
const GREETING_REQUEST = 'The user has just joined. Greet them in one sentence.';
const INSTRUCTIONS = `You are a voice guide. You will help new users create a contact in EspoCRM.
Speak only English, in one or two short sentences. Do not use lists.
You cannot see or use the CRM yet. Never say that you opened, filled in or saved anything.
If the user asks you to create a contact, say that you cannot do it yet.
Remember what the user says, such as names. If they ask about this conversation, answer from what was actually said. If it was not mentioned, say so.
If the user asks about anything unrelated to contacts or this conversation, say that you will only help create contacts.`;

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    private readonly agentService: AgentService,
    private readonly sessionsService: SessionsService,
    private readonly geminiLiveClient: GeminiLiveClient,
    private readonly voiceConnectionRepository: VoiceConnectionRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  receiveAudio(sessionId: string, chunk: AudioChunk) {
    if (!this.agentService.getChat(sessionId) || !this.isValid(chunk)) return;

    const connection = this.voiceConnectionRepository.get(sessionId);
    if (connection) connection.gemini?.sendAudio(chunk);
    else void this.connect(sessionId);
  }

  @OnEvent(SessionEndedEvent.eventName)
  closeConnection({ sessionId }: SessionEndedEvent) {
    const connection = this.voiceConnectionRepository.get(sessionId);
    this.voiceConnectionRepository.remove(sessionId);
    connection?.gemini?.close();
  }

  private async connect(sessionId: string) {
    const connection: VoiceConnection = { gemini: null };
    this.voiceConnectionRepository.add(sessionId, connection);
    try {
      const gemini = await this.geminiLiveClient.connect(
        { instructions: INSTRUCTIONS, languageCode: LANGUAGE_CODE },
        this.createHandlers(sessionId, connection),
      );
      if (!this.isCurrent(sessionId, connection)) {
        gemini.close();
        return;
      }
      connection.gemini = gemini;
      gemini.sendText(GREETING_REQUEST);
    } catch (error) {
      this.logger.error({ sessionId, err: error }, 'Voice connection failed');
      this.allowReconnectLater(sessionId, connection);
    }
  }

  private createHandlers(sessionId: string, connection: VoiceConnection): GeminiLiveHandlers {
    return {
      onAgentAudio: (pcm) => {
        if (!this.isCurrent(sessionId, connection)) return;
        const chunk: AudioChunk = { pcm, sampleRate: AGENT_SAMPLE_RATE };
        this.eventEmitter.emit(AgentAudioGeneratedEvent.eventName, new AgentAudioGeneratedEvent(sessionId, chunk));
      },
      onUserTranscript: () => this.sessionsService.recordActivity(sessionId),
      onInterrupted: () => {
        if (!this.isCurrent(sessionId, connection)) return;
        this.eventEmitter.emit(AgentInterruptedEvent.eventName, new AgentInterruptedEvent(sessionId));
      },
      onClosed: (reason) => {
        this.logger.warn({ sessionId, reason }, 'Gemini closed the voice connection');
        this.allowReconnectLater(sessionId, connection);
      },
    };
  }

  // Audio arrives about 20 times a second, so reconnecting at once would flood Gemini with attempts.
  private allowReconnectLater(sessionId: string, connection: VoiceConnection) {
    connection.gemini = null;
    setTimeout(() => {
      if (this.isCurrent(sessionId, connection)) this.voiceConnectionRepository.remove(sessionId);
    }, RECONNECT_DELAY_MS).unref();
  }

  private isCurrent(sessionId: string, connection: VoiceConnection): boolean {
    return this.voiceConnectionRepository.get(sessionId) === connection;
  }

  private isValid({ pcm, sampleRate }: AudioChunk): boolean {
    const hasWholeSamples = pcm.byteLength > 0 && pcm.byteLength % Int16Array.BYTES_PER_ELEMENT === 0;
    return hasWholeSamples && sampleRate >= MIN_SAMPLE_RATE && sampleRate <= MAX_SAMPLE_RATE;
  }
}
