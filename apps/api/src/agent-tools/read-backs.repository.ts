import { Injectable } from '@nestjs/common';

@Injectable()
export class ReadBacksRepository {
  private readonly sessionIds = new Set<string>();

  add(sessionId: string) {
    this.sessionIds.add(sessionId);
  }

  has(sessionId: string): boolean {
    return this.sessionIds.has(sessionId);
  }

  remove(sessionId: string) {
    this.sessionIds.delete(sessionId);
  }
}
