import { Injectable } from '@nestjs/common';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';

@Injectable()
export class SaveTool implements AgentTool {
  readonly definition = {
    name: ToolName.Save,
    description: `Saves the contact. Call only after the user has clearly confirmed the values from the latest ${ToolName.ReadBack}.`,
  };

  // Temporary: doesn't click Save in the CRM yet.
  async run() {
    return { status: ToolStatus.NotAvailable };
  }
}
