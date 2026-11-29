import { Injectable, Logger } from '@nestjs/common';

const MAX_SESSIONS = 2;

@Injectable()
export class SessionManager {
  private readonly logger = new Logger(SessionManager.name);
  private readonly sessionIds = new Set<string>();

  start(id: string): boolean {
    if (this.sessionIds.size >= MAX_SESSIONS) return false;
    this.sessionIds.add(id);
    this.logger.log(`Session ${id} started, ${this.sessionIds.size}/${MAX_SESSIONS} in use`);
    return true;
  }

  end(id: string) {
    if (!this.sessionIds.delete(id)) return;
    this.logger.log(`Session ${id} ended, ${this.sessionIds.size}/${MAX_SESSIONS} in use`);
  }
}
