import { Injectable } from '@nestjs/common';
import type { GeminiLiveConnection } from '../gemini-live/gemini-live.client';

export interface VoiceConnection {
  gemini: GeminiLiveConnection | null;
}

@Injectable()
export class VoiceConnectionRepository {
  private readonly connections = new Map<string, VoiceConnection>();

  get(sessionId: string): VoiceConnection | undefined {
    return this.connections.get(sessionId);
  }

  add(sessionId: string, connection: VoiceConnection) {
    this.connections.set(sessionId, connection);
  }

  remove(sessionId: string) {
    this.connections.delete(sessionId);
  }
}
