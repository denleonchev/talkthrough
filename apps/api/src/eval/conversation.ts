import { setTimeout as delay } from 'node:timers/promises';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import type { ChatMessage } from '@talkthrough/shared';
import { vi } from 'vitest';
import { ToolName } from '../agent-tools/agent-tool';
import { AgentToolsService } from '../agent-tools/agent-tools.service';
import { AgentService } from '../agent/agent.service';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { CrmService, type FormField, SaveOutcome } from '../crm/crm.service';
import { GeminiLiveClient } from '../gemini-live/gemini-live.client';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { AgentAudioGeneratedEvent } from '../voice/agent-audio-generated.event';
import { VoiceModule } from '../voice/voice.module';
import { VoiceService } from '../voice/voice.service';
import { getSpeech } from './speech';

const SESSION_ID = 'eval';
const SAMPLE_RATE = 24_000;
const BYTES_PER_MS = 48;
const CHUNK_MS = 40;
const REPLY_TIMEOUT_MS = 20_000;
const SILENCE_AFTER_REPLY_MS = 2_000;
const SAVE_MS = 1_000;
/** Imitates how long Playwright takes in the real CRM, from "Filling a field finished" in the server logs. */
export const CRM_DELAY_MS = Number(process.env.EVAL_CRM_DELAY_MS ?? 0);
const DEFAULT_PHONE_TYPE = 'Mobile';
// The keys are labels. An empty option clears the field.
const LIST_OPTIONS: Partial<Record<string, string[]>> = {
  Salutation: ['', 'Mr.', 'Ms.', 'Mrs.', 'Dr.'],
  'Phone Type': [DEFAULT_PHONE_TYPE, 'Office', 'Home', 'Fax', 'Other'],
};
const LABELS: Record<string, string> = {
  'name.salutationName': 'Salutation',
  'name.firstName': 'First Name',
  'name.lastName': 'Last Name',
  emailAddress: 'Email',
  'phoneNumber.type': 'Phone Type',
  phoneNumber: 'Phone',
  'address.addressCity': 'City',
  birthday: 'Birthday',
  description: 'Description',
};

export interface ToolCall {
  phrase: string;
  name: string;
  args: Record<string, unknown>;
}

export interface FilledValue {
  phrase: string;
  label: string;
  value: string;
}

/** Times from the moment the user stopped speaking. Null if the agent didn't reply. */
export interface Latency {
  phrase: string;
  /** The first agent audio from Gemini. */
  t1Ms: number | null;
  /** The first agent audio sent to the page, which the user starts to hear. */
  t2Ms: number | null;
  usedTools: boolean;
  filledFields: boolean;
}

interface PhraseTimes {
  phrase: string;
  stoppedSpeakingAt: number | null;
  firstAudioAt: number | null;
  firstAudioSentAt: number | null;
}

export interface ConversationResult {
  toolCalls: ToolCall[];
  latencies: Latency[];
  filledValues: FilledValue[];
  form: Record<string, string>;
  savedContacts: Record<string, string>[];
  replies: Record<string, string>;
  heard: string;
  /** Why the conversation stopped early. The other fields show what happened before that. */
  error: string | null;
}

class FakeCrm {
  readonly form: Record<string, string> = {
    ...Object.fromEntries(Object.values(LABELS).map((label) => [label, ''])),
    'Phone Type': DEFAULT_PHONE_TYPE,
  };
  readonly filledValues: FilledValue[] = [];
  readonly savedContacts: Record<string, string>[] = [];
  private isOpen = false;

  constructor(private readonly getCurrentPhrase: () => string) {}

  async openContacts() {}

  async openContactForm() {
    await delay(CRM_DELAY_MS);
    this.isOpen = true;
    return this.getFields();
  }

  async readContactForm() {
    return this.isOpen ? this.getFields() : null;
  }

  async fillField(_: string, fieldId: string, value: string) {
    await delay(CRM_DELAY_MS);
    const label = LABELS[fieldId]!;
    const canFill = LIST_OPTIONS[label]?.includes(value) ?? true;
    if (canFill) {
      this.form[label] = value;
      this.filledValues.push({ phrase: this.getCurrentPhrase(), label, value });
    }
    return this.form[label]!;
  }

  async saveContact() {
    this.savedContacts.push({ ...this.form });
    await delay(SAVE_MS);
    this.isOpen = false;
    return SaveOutcome.Saved;
  }

  private getFields(): FormField[] {
    return Object.entries(LABELS).map(([id, label]) => ({
      id,
      label,
      value: this.form[label]!,
      isRequired: label === 'Last Name',
      options: LIST_OPTIONS[label]?.filter(Boolean),
    }));
  }
}

export async function runConversation(phrases: string[]): Promise<ConversationResult> {
  const speeches = await Promise.all(phrases.map(getSpeech));
  let currentPhrase = '';
  const crm = new FakeCrm(() => currentPhrase);
  let hasUserSpoken = false;
  const moduleRef = await Test.createTestingModule({ imports: [EventEmitterModule.forRoot(), VoiceModule] })
    .overrideProvider(CrmService)
    .useValue(crm)
    .overrideProvider(AgentService)
    .useValue({
      getChat: () => SESSION_ID,
      hasUserMessage: () => hasUserSpoken,
      addMessage: (_: string, { author }: ChatMessage) => {
        if (author === 'user') hasUserSpoken = true;
      },
      appendToLastMessage: () => undefined,
    })
    .overrideProvider(BrowserContextManager)
    .useValue({})
    .compile();
  moduleRef.useLogger(['error', 'warn']);
  await moduleRef.init();

  const toolCalls: ToolCall[] = [];
  const replies: Record<string, string> = {};
  let heard = '';
  let conversationError: string | null = null;
  let closeReason: string | null = null;
  let runningTools = 0;
  let replyEndsAt = 0;
  let replyExpectedSince = 0;
  const phraseTimes: PhraseTimes[] = [];
  const recordAudio = (key: 'firstAudioAt' | 'firstAudioSentAt') => {
    const times = phraseTimes.at(-1);
    if (times && times.stoppedSpeakingAt !== null && times[key] === null) times[key] = Date.now();
  };
  const toolsService = moduleRef.get(AgentToolsService);
  const runTool = toolsService.runTool.bind(toolsService);
  vi.spyOn(toolsService, 'runTool').mockImplementation(async (sessionId, name, args, announce) => {
    toolCalls.push({ phrase: currentPhrase, name, args });
    runningTools++;
    return runTool(sessionId, name, args, announce).finally(() => {
      runningTools--;
      replyExpectedSince = Date.now();
    });
  });
  const geminiClient = moduleRef.get(GeminiLiveClient);
  const connect = geminiClient.connect.bind(geminiClient);
  vi.spyOn(geminiClient, 'connect').mockImplementation((options, handlers) =>
    connect(options, {
      ...handlers,
      onUserTranscript: (text) => {
        heard += text;
        handlers.onUserTranscript(text);
      },
      onAgentAudio: (pcm) => {
        recordAudio('firstAudioAt');
        handlers.onAgentAudio(pcm);
      },
      onAgentTranscript: (text) => {
        replies[currentPhrase] = (replies[currentPhrase] ?? '') + text;
        handlers.onAgentTranscript(text);
      },
      onClosed: (reason) => {
        closeReason = reason;
        handlers.onClosed(reason);
      },
    }),
  );
  moduleRef.get(EventEmitter2).on(AgentAudioGeneratedEvent.eventName, ({ chunk }: AgentAudioGeneratedEvent) => {
    recordAudio('firstAudioSentAt');
    replyEndsAt = Math.max(replyEndsAt, Date.now()) + chunk.pcm.byteLength / BYTES_PER_MS;
  });

  const voiceService = moduleRef.get(VoiceService);
  let speech = Buffer.alloc(0);
  const microphone = setInterval(() => {
    const pcm = Buffer.alloc(CHUNK_MS * BYTES_PER_MS);
    const isSpeaking = speech.length > 0;
    speech.copy(pcm);
    speech = speech.subarray(pcm.length);
    voiceService.receiveAudio(SESSION_ID, { pcm, sampleRate: SAMPLE_RATE });
    const times = phraseTimes.at(-1);
    if (isSpeaking && !speech.length && times) times.stoppedSpeakingAt = Date.now();
  }, CHUNK_MS);

  const waitForReply = async () => {
    while (speech.length) await delay(CHUNK_MS);
    replyExpectedSince = Date.now();
    while (replyEndsAt < replyExpectedSince || runningTools || Date.now() < replyEndsAt + SILENCE_AFTER_REPLY_MS) {
      if (closeReason !== null) throw new Error(`Gemini closed the connection: ${closeReason}`);
      const isLate = !runningTools && Date.now() > replyExpectedSince + REPLY_TIMEOUT_MS;
      if (replyEndsAt < replyExpectedSince && isLate) throw new Error('The agent did not reply');
      await delay(CHUNK_MS);
    }
  };

  try {
    await waitForReply();
    for (const [index, nextSpeech] of speeches.entries()) {
      currentPhrase = phrases[index]!;
      phraseTimes.push({ phrase: currentPhrase, stoppedSpeakingAt: null, firstAudioAt: null, firstAudioSentAt: null });
      heard += ' | ';
      speech = Buffer.from(nextSpeech);
      await waitForReply();
    }
  } catch (error) {
    conversationError = (error as Error).message;
  } finally {
    clearInterval(microphone);
    voiceService.closeConnection(new SessionEndedEvent(SESSION_ID));
    await moduleRef.close();
  }
  const { filledValues, form, savedContacts } = crm;
  const latencies = phraseTimes.map(({ phrase, stoppedSpeakingAt, firstAudioAt, firstAudioSentAt }) => {
    const getMs = (at: number | null) => (at === null || stoppedSpeakingAt === null ? null : at - stoppedSpeakingAt);
    const phraseCalls = toolCalls.filter((call) => call.phrase === phrase);
    return {
      phrase,
      t1Ms: getMs(firstAudioAt),
      t2Ms: getMs(firstAudioSentAt),
      usedTools: phraseCalls.length > 0,
      filledFields: phraseCalls.some(({ name }) => name === ToolName.FillFields),
    };
  });
  return { toolCalls, latencies, filledValues, form, savedContacts, replies, heard, error: conversationError };
}
