import { Injectable, Logger } from '@nestjs/common';
import { Subject } from 'rxjs';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { CrmService } from '../crm/crm.service';
import { SessionsService } from '../sessions/sessions.service';

@Injectable()
export class ScenarioRunner {
  readonly sessionEnded = new Subject<string>();
  private readonly logger = new Logger(ScenarioRunner.name);

  constructor(
    private readonly sessionsService: SessionsService,
    private readonly browserContextManager: BrowserContextManager,
    private readonly crmService: CrmService,
  ) {}

  async start(sessionId: string): Promise<boolean> {
    if (!this.sessionsService.start(sessionId)) {
      const replacedId = this.sessionsService.replaceAbandoned(sessionId);
      if (!replacedId) return false;
      this.logger.log({ sessionId, replacedId }, 'Abandoned session replaced');
      await this.closeContext(replacedId);
    }
    try {
      await (this.browserContextManager.get(sessionId) ?? this.browserContextManager.create(sessionId));
      if (this.sessionsService.isActive(sessionId)) await this.crmService.open(sessionId);
    } catch (error) {
      await this.stop(sessionId);
      throw error;
    }
    if (this.sessionsService.isActive(sessionId)) return true;
    await this.closeContext(sessionId);
    return false;
  }

  async logIn(sessionId: string) {
    try {
      await this.crmService.logIn(sessionId);
    } catch {
      await this.stop(sessionId);
    }
  }

  leave(sessionId: string) {
    if (!this.browserContextManager.get(sessionId)) return;
    this.sessionsService.disconnect(sessionId);
    this.logger.log({ sessionId }, 'Session waits for the user to return');
  }

  rejoin(sessionId: string): boolean {
    if (!this.browserContextManager.get(sessionId)) return false;
    this.sessionsService.reconnect(sessionId);
    this.logger.log({ sessionId }, 'User returned to the session');
    return true;
  }

  async stop(sessionId: string) {
    await this.closeContext(sessionId);
    this.sessionsService.end(sessionId);
  }

  private async closeContext(sessionId: string) {
    const closing = this.browserContextManager.close(sessionId);
    this.sessionEnded.next(sessionId);
    try {
      await closing;
    } catch (error) {
      this.logger.error(`Session ${sessionId} did not close cleanly`, (error as Error).stack);
    }
  }
}
