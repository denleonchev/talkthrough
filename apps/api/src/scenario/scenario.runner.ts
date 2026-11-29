import { Injectable, Logger } from '@nestjs/common';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { SessionsService } from '../sessions/sessions.service';

const REJOIN_MS = 30_000;

@Injectable()
export class ScenarioRunner {
  private readonly logger = new Logger(ScenarioRunner.name);
  private readonly leaveTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly sessionsService: SessionsService,
    private readonly browserContextManager: BrowserContextManager,
  ) {}

  async start(sessionId: string): Promise<boolean> {
    if (!this.sessionsService.start(sessionId)) return false;
    try {
      await (this.browserContextManager.get(sessionId) ?? this.browserContextManager.create(sessionId));
      return true;
    } catch (error) {
      await this.stop(sessionId);
      throw error;
    }
  }

  leave(sessionId: string) {
    this.cancelLeave(sessionId);
    const timer = setTimeout(() => void this.stop(sessionId), REJOIN_MS);
    timer.unref();
    this.leaveTimers.set(sessionId, timer);
    this.logger.log({ sessionId }, 'Session waits for the user to return');
  }

  rejoin(sessionId: string): boolean {
    if (!this.browserContextManager.get(sessionId)) return false;
    this.cancelLeave(sessionId);
    this.logger.log({ sessionId }, 'User returned to the session');
    return true;
  }

  async stop(sessionId: string) {
    this.cancelLeave(sessionId);
    try {
      await this.browserContextManager.close(sessionId);
    } catch (error) {
      this.logger.error(`Session ${sessionId} did not close cleanly`, (error as Error).stack);
    } finally {
      this.sessionsService.end(sessionId);
    }
  }

  private cancelLeave(sessionId: string) {
    clearTimeout(this.leaveTimers.get(sessionId));
    this.leaveTimers.delete(sessionId);
  }
}
