import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CrmService, SaveOutcome } from '../crm/crm.service';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';
import { ContactSaveFinishedEvent } from './contact-save-finished.event';
import { SaveState, SaveStatesRepository } from './save-states.repository';

// EspoCRM usually saves faster, so the agent gets the result at once. A later message can cut off its speech.
const RESULT_WAIT_MS = 5_000;

@Injectable()
export class SaveTool implements AgentTool {
  readonly definition = {
    name: ToolName.Save,
    description: `Saves the contact and returns the result. If it takes longer, returns "started", and the result comes in a [CRM] message. Call only after the user has clearly confirmed the values from the latest ${ToolName.ReadBack}.`,
  };

  constructor(
    private readonly crmService: CrmService,
    private readonly saveStatesRepository: SaveStatesRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async run(sessionId: string) {
    this.saveStatesRepository.set(sessionId, SaveState.Saving);
    const saving = this.saveContact(sessionId);
    const outcome = await Promise.race([saving, this.waitForResult()]);
    if (outcome) return { status: outcome };

    void saving.then((lateOutcome) =>
      this.eventEmitter.emit(ContactSaveFinishedEvent.eventName, new ContactSaveFinishedEvent(sessionId, lateOutcome)),
    );
    return { status: ToolStatus.Started };
  }

  private waitForResult(): Promise<null> {
    return new Promise((resolve) => setTimeout(() => resolve(null), RESULT_WAIT_MS).unref());
  }

  private async saveContact(sessionId: string): Promise<SaveOutcome> {
    // It fails only before Save is clicked.
    const outcome = await this.crmService.saveContact(sessionId).catch(() => SaveOutcome.NotSaved);
    const hasSessionEnded = this.saveStatesRepository.get(sessionId) !== SaveState.Saving;
    if (hasSessionEnded) return outcome;

    if (outcome === SaveOutcome.Unclear) this.saveStatesRepository.set(sessionId, SaveState.Unclear);
    else this.saveStatesRepository.remove(sessionId);
    return outcome;
  }
}
