import { Injectable } from '@nestjs/common';
import { CrmService } from '../crm/crm.service';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';

@Injectable()
export class ReadFormTool implements AgentTool {
  readonly definition = {
    name: ToolName.ReadForm,
    description: 'Reads the fields and their current values from the open contact form on the screen.',
  };

  constructor(private readonly crmService: CrmService) {}

  async run(sessionId: string) {
    const fields = await this.crmService.readContactForm(sessionId);
    if (!fields) return { status: ToolStatus.FormClosed };
    return {
      status: ToolStatus.Read,
      fields: fields.map(({ label, value, isRequired }) => ({ label, value, isRequired })),
    };
  }
}
