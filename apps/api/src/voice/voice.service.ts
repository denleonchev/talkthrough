import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import type { AudioChunk } from '@talkthrough/shared';
import { ToolName } from '../agent-tools/agent-tool';
import { AgentToolsService } from '../agent-tools/agent-tools.service';
import { AgentService } from '../agent/agent.service';
import {
  GeminiLiveClient,
  type GeminiLiveHandlers,
  type GeminiLiveToolCall,
} from '../gemini-live/gemini-live.client';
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
const INSTRUCTIONS = `You are a voice guide. You help new users create a contact in EspoCRM.
Speak only English, in one or two short sentences. Do not use lists.
When the user asks you to create a contact, call ${ToolName.OpenContactForm}. If they have already given details, then call ${ToolName.FillFields}. Never speak before a tool call.
If it returns "opened" or "already_open", say that the form is on the screen, name the required fields and give one or two examples of optional fields. If it returns anything else, say that you could not open the form.
Never say that the form is open before the tool returns. Use only the field names it returns.
The user can only watch the CRM screen. Never ask them to click, type, fill in or save anything there.
Put all the values from one user message into one ${ToolName.FillFields} call. Write names in Latin letters, and never make up a value.
Never take any part of an email from the contact's name. A name just before an email is not part of the email.
The user may pause in the middle of an email. If you have heard only part of it, do not send that part to ${ToolName.FillFields}: fill in the other values, say just "Go on" and wait. Then join that part with what the user says next: "Anna Lee, email anna", then "at mail dot com" means anna@mail.com. If you are still not sure of the whole email, ask for all of it again.
Say that a field is filled only if its own status is "filled", and say its valueOnScreen. If the status is anything else, say which field has a problem and ask the user about it. If a result has askUser, do what it says. Say phone numbers digit by digit. If the tool fails or the form is closed, say so.
You cannot save the contact yet. If the user asks you to save it, say so. Never say that you saved or created a contact.
Remember what the user says, such as names. If they ask about this conversation, answer from what was actually said. If it was not mentioned, say so.
If the user asks about anything unrelated to contacts or this conversation, say that you will only help create contacts.`;

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    private readonly agentService: AgentService,
    private readonly agentToolsService: AgentToolsService,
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
        { instructions: INSTRUCTIONS, languageCode: LANGUAGE_CODE, tools: this.agentToolsService.definitions },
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
    const cancelledCallIds = new Set<string>();
    let previousTool = Promise.resolve();

    const runTool = async (call: GeminiLiveToolCall) => {
      const isNeeded = () => this.isCurrent(sessionId, connection) && !cancelledCallIds.has(call.id);
      if (!isNeeded()) return;
      this.sessionsService.recordActivity(sessionId);
      const result = await this.agentToolsService.runTool(sessionId, call.name, call.args);
      this.logger.log({ sessionId, tool: call.name, status: result.status }, 'Tool finished');
      if (isNeeded()) connection.gemini?.sendToolResult(call, result);
    };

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
      onToolCalled: (call) => {
        previousTool = previousTool.then(() => runTool(call));
      },
      onToolCallsCancelled: (callIds) => callIds.forEach((id) => cancelledCallIds.add(id)),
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
