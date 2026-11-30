import { Injectable } from '@nestjs/common';
import { CrmService } from '../crm/crm.service';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';

const NEXT_STEP = `If the user has already given any details, call ${ToolName.FillFields} with them now, before you reply.`;

@Injectable()
export class OpenContactFormTool implements AgentTool {
  readonly definition = {
    name: ToolName.OpenContactForm,
    description:
      'Opens the form for a new contact in the CRM, checks that it is on the screen and returns its fields. Keeps the form if it is already open.',
  };

  constructor(private readonly crmService: CrmService) {}

  async run(sessionId: string) {
    const { wasOpen, fields } = await this.crmService.openContactForm(sessionId);
    return {
      status: wasOpen ? ToolStatus.AlreadyOpen : ToolStatus.Opened,
      fields: fields.map(({ label, isRequired }) => ({ label, isRequired })),
      nextStep: NEXT_STEP,
    };
  }
}
