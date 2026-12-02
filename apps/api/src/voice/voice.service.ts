import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { type AudioChunk, type ChatMessage, SessionLogKind, VoiceConnectionStatus } from '@talkthrough/shared';
import { type Announce, ToolName, ToolStatus } from '../agent-tools/agent-tool';
import { AgentToolsService } from '../agent-tools/agent-tools.service';
import { ContactSaveFinishedEvent } from '../agent-tools/contact-save-finished.event';
import { AgentService } from '../agent/agent.service';
import { SaveOutcome } from '../crm/crm.service';
import {
  GeminiLiveClient,
  type GeminiLiveHandlers,
  type GeminiLiveToolCall,
  type GeminiLiveToolResult,
  ResumptionRefusedError,
} from '../gemini-live/gemini-live.client';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { SessionLogService } from '../session-log/session-log.service';
import { SessionsService } from '../sessions/sessions.service';
import { AgentAudioGeneratedEvent } from './agent-audio-generated.event';
import { AgentInterruptedEvent } from './agent-interrupted.event';
import { AgentSpeech, SentenceOutcome } from './agent-speech';
import { VoiceConnectionUpdatedEvent } from './voice-connection-updated.event';
import { type VoiceConnection, VoiceConnectionRepository } from './voice-connection.repository';
import { VOICE_INSTRUCTIONS } from './voice.instructions';

const MIN_SAMPLE_RATE = 8_000;
const MAX_SAMPLE_RATE = 192_000;
const AGENT_SAMPLE_RATE = 24_000;
const AGENT_BYTES_PER_MS = (AGENT_SAMPLE_RATE * Int16Array.BYTES_PER_ELEMENT) / 1_000;
const RECONNECT_DELAY_MS = 5_000;
const LANGUAGE_CODE = 'en';
const GREETING_REQUEST =
  'The user has just joined and has not asked for anything yet. Greet them in one sentence, do not call any tools, then wait for them to speak.';
const NOT_REQUESTED = {
  status: ToolStatus.NotRequested,
  nextStep:
    'Nothing was done. The user has not asked for anything yet. Do not call any tools, do not say that anything was done, and wait for the user to speak.',
};
const NOT_STOPPED =
  'The user spoke while it was running, but it could not be stopped. First, say in one sentence what was done. If you said that you would stop, say that you could not. If they asked to stop, do only what they had asked for before that, then wait until they say to continue.';
const NEW_CONVERSATION_REQUEST =
  'The connection was lost, and you cannot remember the earlier conversation. Tell the user this in one sentence and ask how to continue.';
const SAVE_MESSAGES: Record<SaveOutcome, string> = {
  [SaveOutcome.Saved]:
    '[CRM] The contact is saved. Its page is open and shows the values from the form. Tell the user.',
  [SaveOutcome.NotSaved]: '[CRM] The contact is not saved. Tell the user and ask whether to change something.',
  [SaveOutcome.Unclear]:
    '[CRM] It is unclear whether the contact was saved. Tell the user and say that you will not save it again.',
};

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    private readonly agentService: AgentService,
    private readonly agentToolsService: AgentToolsService,
    private readonly sessionsService: SessionsService,
    private readonly sessionLogService: SessionLogService,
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
    this.voiceConnectionRepository.removeResumptionHandle(sessionId);
    connection?.gemini?.close();
  }

  @OnEvent(ContactSaveFinishedEvent.eventName)
  reportLateSave({ sessionId, outcome }: ContactSaveFinishedEvent) {
    this.sessionLogService.addEntry(sessionId, {
      kind: SessionLogKind.Saw,
      tool: ToolName.Save,
      result: { status: outcome },
    });
    this.voiceConnectionRepository.get(sessionId)?.gemini?.sendText(SAVE_MESSAGES[outcome]);
  }

  private async connect(sessionId: string, firstRequest = GREETING_REQUEST) {
    const connection: VoiceConnection = { gemini: null };
    this.voiceConnectionRepository.add(sessionId, connection);
    const resumptionHandle = this.voiceConnectionRepository.getResumptionHandle(sessionId);
    try {
      const gemini = await this.geminiLiveClient.connect(
        {
          instructions: VOICE_INSTRUCTIONS,
          languageCode: LANGUAGE_CODE,
          tools: this.agentToolsService.definitions,
          resumptionHandle,
        },
        this.createHandlers(sessionId, connection),
      );
      if (!this.isCurrent(sessionId, connection)) {
        gemini.close();
        return;
      }
      connection.gemini = gemini;
      this.logger.log({ sessionId, isResumed: !!resumptionHandle }, 'Voice connection opened');
      this.reportConnection(sessionId, connection, VoiceConnectionStatus.Connected);
      if (!resumptionHandle) gemini.sendText(firstRequest);
    } catch (error) {
      if (error instanceof ResumptionRefusedError && this.isCurrent(sessionId, connection)) {
        this.logger.warn({ sessionId }, 'Gemini could not resume the conversation, starting a new one');
        this.voiceConnectionRepository.removeResumptionHandle(sessionId);
        await this.connect(sessionId, NEW_CONVERSATION_REQUEST);
        return;
      }
      this.logger.error({ sessionId, err: error }, 'Voice connection failed');
      this.reportConnection(sessionId, connection, VoiceConnectionStatus.Unavailable);
      this.allowReconnectLater(sessionId, connection);
    }
  }

  private createHandlers(sessionId: string, connection: VoiceConnection): GeminiLiveHandlers {
    const cancelledCallIds = new Set<string>();
    let previousTool = Promise.resolve();
    let currentAuthor: ChatMessage['author'] | null = null;
    let heardText = '';
    let heldText = '';
    let heldAudio: Buffer<ArrayBuffer>[] = [];
    let isReplyShown = false;
    let isReplyDropped = false;
    const speech = new AgentSpeech(() => this.isCurrent(sessionId, connection) && connection.gemini !== null);

    const logHeardText = () => {
      const text = heardText.trim();
      heardText = '';
      if (text) this.sessionLogService.addEntry(sessionId, { kind: SessionLogKind.Heard, text });
    };

    // A transcript comes in parts. A new message starts when the author changes or the turn ends.
    const addTranscript = (author: ChatMessage['author'], text: string) => {
      if (!this.isCurrent(sessionId, connection)) return;
      if (author === currentAuthor) this.agentService.appendToLastMessage(sessionId, text);
      else this.agentService.addMessage(sessionId, { author, text });
      currentAuthor = author;
    };

    const sendAudio = (pcm: Buffer<ArrayBuffer>) => {
      if (!this.isCurrent(sessionId, connection)) return;
      speech.addAudio(pcm.byteLength / AGENT_BYTES_PER_MS);
      const chunk: AudioChunk = { pcm, sampleRate: AGENT_SAMPLE_RATE };
      this.eventEmitter.emit(AgentAudioGeneratedEvent.eventName, new AgentAudioGeneratedEvent(sessionId, chunk));
    };

    const dropHeldReply = () => {
      heldText = '';
      heldAudio = [];
    };

    const showHeldReply = () => {
      const text = heldText;
      const audio = heldAudio;
      dropHeldReply();
      if (text) addTranscript('agent', text);
      audio.forEach(sendAudio);
    };

    const stopAudio = () => {
      speech.stopAudio();
      this.eventEmitter.emit(AgentInterruptedEvent.eventName, new AgentInterruptedEvent(sessionId));
    };

    const sendResultWhenFree = async (name: string, result: GeminiLiveToolResult, hasUserSpoken: boolean) => {
      await speech.waitUntilFree();
      if (!this.isCurrent(sessionId, connection)) return;
      isReplyDropped = false;
      const notStopped = hasUserSpoken ? ` ${NOT_STOPPED}` : '';
      connection.gemini?.sendText(
        `This message is not from the user. ${name} has finished and returned ${JSON.stringify(result)}.${notStopped} If it has a nextStep, do what it says. Otherwise, tell the user the result.`,
      );
    };

    // Gemini speaks only after it gets the tool result, so the first result asks for the first sentence.
    const createAnnouncer = (call: GeminiLiveToolCall, isNeeded: () => boolean) => {
      let hasAnnounced = false;
      let isInterrupted = false;
      let isSentenceMissed = false;
      let userSpeechCount = 0;

      const announce: Announce = async (request, { canBeStopped = true } = {}) => {
        if (!hasAnnounced) userSpeechCount = speech.userSpeechCount;
        isInterrupted ||= !isNeeded() || speech.userSpeechCount !== userSpeechCount;
        const canStillSay = !canBeStopped && hasAnnounced && this.isCurrent(sessionId, connection);
        if (isSentenceMissed || (isInterrupted && !canStillSay)) return !isInterrupted;
        if (isInterrupted) {
          await speech.waitUntilFree();
          if (!this.isCurrent(sessionId, connection)) return false;
        }

        speech.expectSentence();
        if (hasAnnounced) {
          connection.gemini?.sendText(request);
        } else {
          hasAnnounced = true;
          const nextStep = `Nothing has been done yet. ${request} Do not call any tools.`;
          connection.gemini?.sendToolResult(call, { status: ToolStatus.SayFirst, nextStep });
        }
        const outcome = await speech.waitForSentence();
        isInterrupted ||= outcome === SentenceOutcome.Interrupted;
        isSentenceMissed = outcome === SentenceOutcome.NotStarted || outcome === SentenceOutcome.TooLong;
        if (isSentenceMissed) {
          this.logger.warn({ sessionId, tool: call.name, outcome }, 'The sentence before an action was not played');
          dropHeldReply();
          isReplyDropped = true;
          stopAudio();
        }
        return !isInterrupted;
      };

      return {
        announce,
        hasAnnounced: () => hasAnnounced,
        hasUserSpoken: () => hasAnnounced && speech.userSpeechCount !== userSpeechCount,
      };
    };

    const runTool = async (call: GeminiLiveToolCall, isRequested: boolean) => {
      const isNeeded = () => this.isCurrent(sessionId, connection) && !cancelledCallIds.has(call.id);
      if (!isNeeded()) return;
      this.sessionsService.recordActivity(sessionId);
      const startedAt = Date.now();
      const { announce, hasAnnounced, hasUserSpoken } = createAnnouncer(call, isNeeded);
      const result = isRequested
        ? await this.agentToolsService.runTool(sessionId, call.name, call.args, announce)
        : NOT_REQUESTED;
      const durationMs = Date.now() - startedAt;
      this.logger.log({ sessionId, tool: call.name, status: result.status }, 'Tool finished');
      this.sessionLogService.addEntry(sessionId, { kind: SessionLogKind.Saw, tool: call.name, result, durationMs });
      if (hasAnnounced()) {
        // Not awaited: the agent's answer may need the next tool. The result of a started save comes in its own message,
        // which could arrive before this one.
        if (result.status === ToolStatus.Started) return;
        const hasRun = result.status !== ToolStatus.Interrupted;
        void sendResultWhenFree(call.name, result, hasRun && hasUserSpoken());
        return;
      }
      if (isNeeded()) connection.gemini?.sendToolResult(call, result);
    };

    return {
      onAgentAudio: (pcm) => {
        if (isReplyDropped) return;
        speech.startReply();
        if (isReplyShown) sendAudio(pcm);
        else heldAudio.push(pcm);
      },
      onUserTranscript: (text) => {
        isReplyDropped = false;
        speech.recordUserSpeech();
        this.sessionsService.recordActivity(sessionId);
        addTranscript('user', text);
        if (this.isCurrent(sessionId, connection)) heardText += text;
      },
      onAgentTranscript: (text) => {
        logHeardText();
        if (isReplyDropped) return;
        speech.startReply();
        if (isReplyShown) addTranscript('agent', text);
        else heldText += text;
      },
      onInterrupted: () => {
        dropHeldReply();
        isReplyShown = false;
        speech.recordUserSpeech();
        if (!this.isCurrent(sessionId, connection)) return;
        this.sessionLogService.addEntry(sessionId, { kind: SessionLogKind.Interrupted });
        stopAudio();
      },
      onReplyGenerated: () => {
        showHeldReply();
        isReplyShown = true;
      },
      onTurnCompleted: () => {
        logHeardText();
        showHeldReply();
        isReplyShown = false;
        isReplyDropped = false;
        speech.endTurn();
        currentAuthor = null;
      },
      onToolCalled: (call) => {
        if (!this.isCurrent(sessionId, connection)) return;
        logHeardText();
        showHeldReply();
        isReplyShown = false;
        this.sessionLogService.addEntry(sessionId, {
          kind: SessionLogKind.Decided,
          tool: call.name,
          args: call.args,
        });
        const isRequested = this.agentService.hasUserMessage(sessionId);
        isReplyDropped = !isRequested;
        previousTool = previousTool.then(() => runTool(call, isRequested));
      },
      onToolCallsCancelled: (callIds) => callIds.forEach((id) => cancelledCallIds.add(id)),
      onResumptionHandleReceived: (handle) => {
        if (this.isCurrent(sessionId, connection)) {
          this.voiceConnectionRepository.setResumptionHandle(sessionId, handle);
        }
      },
      onClosed: (reason) => {
        this.logger.warn({ sessionId, reason }, 'Gemini closed the voice connection');
        logHeardText();
        this.reportConnection(sessionId, connection, VoiceConnectionStatus.Reconnecting);
        this.allowReconnectLater(sessionId, connection);
      },
    };
  }

  private reportConnection(sessionId: string, connection: VoiceConnection, status: VoiceConnectionStatus) {
    if (!this.isCurrent(sessionId, connection)) return;
    this.sessionLogService.addEntry(sessionId, { kind: SessionLogKind.Connection, status });
    this.eventEmitter.emit(
      VoiceConnectionUpdatedEvent.eventName,
      new VoiceConnectionUpdatedEvent(sessionId, status),
    );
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
