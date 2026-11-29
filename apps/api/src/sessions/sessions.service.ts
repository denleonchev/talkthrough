import { Injectable, Logger } from '@nestjs/common';
import { SessionsRepository } from './sessions.repository';

const MAX_SESSIONS = 2;

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(private readonly sessionsRepository: SessionsRepository) {}

  start(id: string): boolean {
    if (this.sessionsRepository.count() >= MAX_SESSIONS) return false;
    this.sessionsRepository.add(id);
    this.logger.log(`Session ${id} started, ${this.sessionsRepository.count()}/${MAX_SESSIONS} in use`);
    return true;
  }

  end(id: string) {
    if (!this.sessionsRepository.remove(id)) return;
    this.logger.log(`Session ${id} ended, ${this.sessionsRepository.count()}/${MAX_SESSIONS} in use`);
  }
}
