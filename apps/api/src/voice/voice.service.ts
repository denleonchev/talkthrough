import { setTimeout as delay } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { AudioChunk } from '@talkthrough/shared';
import { AgentService } from '../agent/agent.service';
import { AgentAudioGeneratedEvent } from './agent-audio-generated.event';

const STUB_DELAY_MS = 3_000;
const STUB_MAX_DELAYED_CHUNKS = 1_000;
const MIN_SAMPLE_RATE = 8_000;
const MAX_SAMPLE_RATE = 192_000;

@Injectable()
export class VoiceService {
  private delayedChunkCount = 0;

  constructor(
    private readonly agentService: AgentService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async receiveAudio(sessionId: string, chunk: AudioChunk) {
    const chat = this.agentService.getChat(sessionId);
    if (!chat || !this.isValid(chunk) || this.delayedChunkCount >= STUB_MAX_DELAYED_CHUNKS) return;

    this.delayedChunkCount++;
    await delay(STUB_DELAY_MS);
    this.delayedChunkCount--;
    if (this.agentService.getChat(sessionId) !== chat) return;
    this.eventEmitter.emit(AgentAudioGeneratedEvent.eventName, new AgentAudioGeneratedEvent(sessionId, chunk));
  }

  private isValid({ pcm, sampleRate }: AudioChunk): boolean {
    const hasWholeSamples = pcm.byteLength > 0 && pcm.byteLength % Int16Array.BYTES_PER_ELEMENT === 0;
    return hasWholeSamples && sampleRate >= MIN_SAMPLE_RATE && sampleRate <= MAX_SAMPLE_RATE;
  }
}
