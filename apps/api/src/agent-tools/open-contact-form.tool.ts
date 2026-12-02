import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { CrmService, type FormField } from '../crm/crm.service';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { type AgentTool, type Announce, ToolName, ToolStatus } from './agent-tool';
import { ExplainedSessionsRepository } from './explained-sessions.repository';

const ANNOUNCE_CONTACTS =
  'Say in one short sentence that you are going to open Contacts in the menu on the left, then stop. If the user asks you to stop before the result comes, never say that you will stop: say that opening the form cannot be stopped and will finish.';
const ANNOUNCE_CREATE_CONTACT =
  'The contacts page is open now. Say in one short sentence that you are going to click Create Contact at the top right, then stop.';
const FILL_FIRST = `If the user has given any details that are not in the form yet, call ${ToolName.FillFields} with them now, before you reply.`;
const OPTIONAL_EXAMPLES = ['Email', 'Phone'];
const UNSTOPPABLE = { canBeStopped: false };

@Injectable()
export class OpenContactFormTool implements AgentTool {
  readonly definition = {
    name: ToolName.OpenContactForm,
    description:
      'Opens the form for a new contact in the CRM, checks that it is on the screen and returns its fields. Keeps the form if it is already open. It may first return "say_first". Then nothing has been done yet, and the result comes later in a message.',
  };

  constructor(
    private readonly crmService: CrmService,
    private readonly explainedSessionsRepository: ExplainedSessionsRepository,
  ) {}

  async run(sessionId: string, _args: Record<string, unknown>, announce: Announce) {
    const openFormFields = await this.crmService.readContactForm(sessionId);
    if (openFormFields) return this.createResult(ToolStatus.AlreadyOpen, openFormFields, FILL_FIRST);

    const isExplained = this.explainedSessionsRepository.has(sessionId);
    if (!isExplained) await announce(ANNOUNCE_CONTACTS, UNSTOPPABLE);
    await this.crmService.openContacts(sessionId);
    if (!isExplained) await announce(ANNOUNCE_CREATE_CONTACT, UNSTOPPABLE);
    const fields = await this.crmService.openContactForm(sessionId);
    this.explainedSessionsRepository.add(sessionId);
    return this.createResult(ToolStatus.Opened, fields, `${FILL_FIRST} Otherwise, ${this.describeForm(fields)}`);
  }

  @OnEvent(SessionEndedEvent.eventName)
  forgetExplanation({ sessionId }: SessionEndedEvent) {
    this.explainedSessionsRepository.remove(sessionId);
  }

  private createResult(status: string, fields: FormField[], nextStep: string) {
    return { status, fields: fields.map(({ label, isRequired, options }) => ({ label, isRequired, options })), nextStep };
  }

  private describeForm(fields: FormField[]): string {
    const required = fields.filter(({ isRequired }) => isRequired).map(({ label }) => label);
    const optional = fields
      .filter(({ label, isRequired }) => !isRequired && OPTIONAL_EXAMPLES.includes(label))
      .map(({ label }) => label);
    return `say that the form is open. Required: ${required.join(', ') || 'none'}. Examples of optional fields: ${optional.join(', ') || 'none'}. Say which are required and which are optional, then ask for the details.`;
  }
}
