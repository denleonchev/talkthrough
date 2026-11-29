import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { FailureCode } from '@talkthrough/shared';
import { Subject } from 'rxjs';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { BrowserPageLostEvent } from '../browser-context/browser-page-lost.event';
import { CrmService } from '../crm/crm.service';
import { SessionsService } from '../sessions/sessions.service';
import { CrmLoggedInEvent } from './crm-logged-in.event';

@Injectable()
export class ScenarioRunner {
  readonly sessionEnded = new Subject<{ sessionId: string; failure?: FailureCode }>();
  private readonly logger = new Logger(ScenarioRunner.name);

  constructor(
    private readonly sessionsService: SessionsService,
    private readonly browserContextManager: BrowserContextManager,
    private readonly crmService: CrmService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  @OnEvent(BrowserPageLostEvent.eventName)
  async stopWithBrowserFailure({ sessionId }: BrowserPageLostEvent) {
    await this.stop(sessionId, FailureCode.BrowserFailed);
  }

  async start(sessionId: string): Promise<boolean> {
    if (!this.sessionsService.start(sessionId)) {
      const replacedId = this.sessionsService.replaceAbandoned(sessionId);
      if (!replacedId) return false;
      this.logger.log({ sessionId, replacedId }, 'Abandoned session replaced');
      await this.closeContext(replacedId);
    }
    let failure: FailureCode = FailureCode.BrowserFailed;
    try {
      await (this.browserContextManager.get(sessionId) ?? this.browserContextManager.create(sessionId));
      failure = FailureCode.CrmUnavailable;
      if (this.sessionsService.isActive(sessionId)) await this.crmService.open(sessionId);
    } catch (error) {
      await this.stop(sessionId, failure);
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
      await this.stop(sessionId, FailureCode.LoginFailed);
      return;
    }
    if (!this.browserContextManager.get(sessionId)) return;
    this.eventEmitter.emit(CrmLoggedInEvent.eventName, new CrmLoggedInEvent(sessionId));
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

  async stop(sessionId: string, failure?: FailureCode) {
    await this.closeContext(sessionId, failure);
    this.sessionsService.end(sessionId);
  }

  private async closeContext(sessionId: string, failure?: FailureCode) {
    const closing = this.browserContextManager.close(sessionId);
    this.sessionEnded.next({ sessionId, failure });
    try {
      await closing;
    } catch (error) {
      this.logger.error(`Session ${sessionId} did not close cleanly`, (error as Error).stack);
    }
  }
}
