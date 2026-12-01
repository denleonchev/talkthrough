import { Injectable } from '@nestjs/common';
import { CrmService } from '../crm/crm.service';
import { getFieldsToSave } from '../crm/fields-to-save';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';

@Injectable()
export class ReadBackTool implements AgentTool {
  readonly definition = {
    name: ToolName.ReadBack,
    description:
      'Call before saving. Checks the required fields and returns the values from the form on the screen, so that the user can confirm them.',
  };

  constructor(private readonly crmService: CrmService) {}

  async run(sessionId: string) {
    const fields = await this.crmService.readContactForm(sessionId);
    if (!fields) return { status: ToolStatus.FormClosed };

    const missingFields = fields.filter(({ isRequired, value }) => isRequired && !value.trim());
    if (missingFields.length) {
      return { status: ToolStatus.MissingRequired, labels: missingFields.map(({ label }) => label) };
    }
    return {
      status: ToolStatus.NeedsConfirmation,
      values: getFieldsToSave(fields).map(({ label, value }) => ({ label, value })),
    };
  }
}
