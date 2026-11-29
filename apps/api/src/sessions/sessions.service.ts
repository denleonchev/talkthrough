import { Injectable, Logger } from '@nestjs/common';
import { type Session, SessionsRepository } from './sessions.repository';

const DEFAULT_MAX_SESSIONS = 2;
const REPLACE_DISCONNECTED_TIMEOUT_MS = 30_000;
const REPLACE_IDLE_TIMEOUT_MS = 2 * 60_000;

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);
  private readonly maxSessions = this.readMaxSessions();

  constructor(private readonly sessionsRepository: SessionsRepository) {}

  start(id: string): boolean {
    if (this.sessionsRepository.count() >= this.maxSessions) return false;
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

  recordActivity(id: string) {
    const session = this.sessionsRepository.get(id);
    if (session) session.lastActivityAt = Date.now();
  }

  end(id: string) {
    if (!this.sessionsRepository.remove(id)) return;
    this.logger.log(`Session ${id} ended, ${this.sessionsRepository.count()}/${this.maxSessions} in use`);
  }

  private readMaxSessions(): number {
    const value = process.env.MAX_SESSIONS;
    if (!value) return DEFAULT_MAX_SESSIONS;
    if (!/^[1-9]\d*$/.test(value)) throw new Error(`MAX_SESSIONS must be a whole number above 0, got "${value}"`);
    return Number(value);
  }

  private add(id: string) {
    this.sessionsRepository.add({ id, lastActivityAt: Date.now(), disconnectedAt: null });
    this.logger.log(`Session ${id} started, ${this.sessionsRepository.count()}/${this.maxSessions} in use`);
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
