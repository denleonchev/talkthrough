import { Injectable } from '@nestjs/common';

/** The sessions where the agent has already explained how to open the contact form. */
@Injectable()
export class ExplainedSessionsRepository {
  private readonly sessionIds = new Set<string>();

  has(sessionId: string): boolean {
    return this.sessionIds.has(sessionId);
  }

  add(sessionId: string) {
    this.sessionIds.add(sessionId);
  }

  remove(sessionId: string) {
    this.sessionIds.delete(sessionId);
  }
}
