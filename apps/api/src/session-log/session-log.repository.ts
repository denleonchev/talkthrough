import { Injectable } from '@nestjs/common';
import type { SessionLogEntry } from '@talkthrough/shared';

@Injectable()
export class SessionLogRepository {
  private readonly logs = new Map<string, SessionLogEntry[]>();

  create(sessionId: string) {
    this.logs.set(sessionId, []);
  }

  get(sessionId: string): SessionLogEntry[] | undefined {
    return this.logs.get(sessionId);
  }

  remove(sessionId: string) {
    this.logs.delete(sessionId);
  }
}
