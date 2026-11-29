import { Injectable, Logger } from '@nestjs/common';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { SessionsService } from '../sessions/sessions.service';

@Injectable()
export class ScenarioRunner {
  private readonly logger = new Logger(ScenarioRunner.name);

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

  async stop(sessionId: string) {
    try {
      await this.browserContextManager.close(sessionId);
    } catch (error) {
      this.logger.error(`Session ${sessionId} did not close cleanly`, (error as Error).stack);
    } finally {
      this.sessionsService.end(sessionId);
    }
  }
}
