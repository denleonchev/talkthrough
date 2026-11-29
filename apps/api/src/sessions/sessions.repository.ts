import { Injectable } from '@nestjs/common';

export interface Session {
  id: string;
  lastActivityAt: number;
  disconnectedAt: number | null;
}

@Injectable()
export class SessionsRepository {
  private readonly sessions = new Map<string, Session>();

  add(session: Session) {
    this.sessions.set(session.id, session);
  }

  get(id: string): Session | undefined {
    return this.sessions.get(id);
  }

  getAll(): Session[] {
    return [...this.sessions.values()];
  }

  remove(id: string): boolean {
    return this.sessions.delete(id);
  }

  count(): number {
    return this.sessions.size;
  }
}
