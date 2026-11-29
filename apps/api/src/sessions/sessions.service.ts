import { Injectable, Logger } from '@nestjs/common';
import { type Session, SessionsRepository } from './sessions.repository';

const MAX_SESSIONS = 2;
const REPLACE_DISCONNECTED_TIMEOUT_MS = 30_000;
const REPLACE_IDLE_TIMEOUT_MS = 2 * 60_000;

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(private readonly sessionsRepository: SessionsRepository) {}

  start(id: string): boolean {
    if (this.sessionsRepository.count() >= MAX_SESSIONS) return false;
    this.add(id);
    return true;
  }

  replaceAbandoned(id: string): string | null {
    const abandoned = this.findAbandoned();
    if (!abandoned) return null;
    this.end(abandoned.id);
    this.add(id);
    return abandoned.id;
  }

  getAll(): Session[] {
    return this.sessionsRepository.getAll();
  }

  isActive(id: string): boolean {
    return this.sessionsRepository.get(id) !== undefined;
  }

  disconnect(id: string) {
    const session = this.sessionsRepository.get(id);
    if (session) session.disconnectedAt = Date.now();
  }

  reconnect(id: string) {
    const session = this.sessionsRepository.get(id);
    if (!session) return;
    session.disconnectedAt = null;
    session.lastActivityAt = Date.now();
  }

  end(id: string) {
    if (!this.sessionsRepository.remove(id)) return;
    this.logger.log(`Session ${id} ended, ${this.sessionsRepository.count()}/${MAX_SESSIONS} in use`);
  }

  private add(id: string) {
    this.sessionsRepository.add({ id, lastActivityAt: Date.now(), disconnectedAt: null });
    this.logger.log(`Session ${id} started, ${this.sessionsRepository.count()}/${MAX_SESSIONS} in use`);
  }

  private findAbandoned(): Session | undefined {
    const now = Date.now();
    const sessions = this.sessionsRepository.getAll();
    const [longestDisconnected] = sessions
      .filter(({ disconnectedAt }) => disconnectedAt !== null && now - disconnectedAt > REPLACE_DISCONNECTED_TIMEOUT_MS)
      .sort((a, b) => a.disconnectedAt! - b.disconnectedAt!);
    const [longestIdle] = sessions
      .filter(({ disconnectedAt, lastActivityAt }) => disconnectedAt === null && now - lastActivityAt > REPLACE_IDLE_TIMEOUT_MS)
      .sort((a, b) => a.lastActivityAt - b.lastActivityAt);
    return longestDisconnected ?? longestIdle;
  }
}
