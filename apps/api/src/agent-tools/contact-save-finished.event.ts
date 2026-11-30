import type { SaveOutcome } from '../crm/crm.service';

export class ContactSaveFinishedEvent {
  static readonly eventName = 'contact-save.finished';

  constructor(
    readonly sessionId: string,
    readonly outcome: SaveOutcome,
  ) {}
}
