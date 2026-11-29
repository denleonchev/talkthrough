import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { SessionsService } from '../sessions/sessions.service';
import { ScenarioRunner } from './scenario.runner';

const EXPIRY_TIMEOUT_MS = 10 * 60_000;
const EXPIRY_CHECK_MS = 30_000;

@Injectable()
export class SessionExpiryWatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionExpiryWatcher.name);
  private expiryCheck?: NodeJS.Timeout;

  constructor(
    private readonly sessionsService: SessionsService,
    private readonly scenarioRunner: ScenarioRunner,
  ) {}

  onModuleInit() {
    this.expiryCheck = setInterval(() => this.stopExpired(), EXPIRY_CHECK_MS);
  }

  onModuleDestroy() {
    clearInterval(this.expiryCheck);
  }

  private stopExpired() {
    for (const sessionId of this.getExpiredSessionIds()) {
      this.logger.log({ sessionId }, 'Session expired');
      void this.scenarioRunner.stop(sessionId);
    }
  }

  private getExpiredSessionIds(): string[] {
    const expiredBefore = Date.now() - EXPIRY_TIMEOUT_MS;
    return this.sessionsService
      .getAll()
      .filter(({ lastActivityAt }) => lastActivityAt <= expiredBefore)
      .map(({ id }) => id);
  }
}
