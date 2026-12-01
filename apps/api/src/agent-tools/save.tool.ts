import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CrmService, SaveOutcome } from '../crm/crm.service';
import { type AgentTool, type Announce, ToolName, ToolStatus } from './agent-tool';
import { ContactSaveFinishedEvent } from './contact-save-finished.event';
import { SaveState, SaveStatesRepository } from './save-states.repository';

// EspoCRM usually saves faster, so the agent gets the result at once. A later message can cut off its speech.
const RESULT_WAIT_MS = 5_000;
const ANNOUNCE_SAVE = 'Say in one short sentence that you are going to click Save, then stop.';
const INTERRUPTED = {
  status: ToolStatus.Interrupted,
  nextStep: `Save was not clicked, so nothing was saved. If the user has given a new value that is not in the form yet, first call ${ToolName.FillFields} with it. Then call ${ToolName.ReadBack}, unless you have already called it since the interruption and nothing has changed after that. Tell the user in a few words that nothing was saved, and ask them to confirm the values.`,
};

@Injectable()
export class SaveTool implements AgentTool {
  readonly definition = {
    name: ToolName.Save,
    description: `Saves the contact. It first returns "say_first". Then nothing has been saved yet, and the result comes later in a message. Call only after the user has clearly confirmed the values from the latest ${ToolName.ReadBack}.`,
  };

  constructor(
    private readonly crmService: CrmService,
    private readonly saveStatesRepository: SaveStatesRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async run(sessionId: string, _args: Record<string, unknown>, announce: Announce) {
    if (!(await announce(ANNOUNCE_SAVE))) {
      this.saveStatesRepository.remove(sessionId);
      return INTERRUPTED;
    }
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
