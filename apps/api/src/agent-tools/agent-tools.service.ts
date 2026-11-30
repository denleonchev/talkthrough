import { Injectable } from '@nestjs/common';
import { CrmService } from '../crm/crm.service';
import type { GeminiLiveTool, GeminiLiveToolResult } from '../gemini-live/gemini-live.client';

const ToolName = {
  OpenContactForm: 'open_contact_form',
} as const;

const ToolStatus = {
  Opened: 'opened',
  AlreadyOpen: 'already_open',
  Failed: 'failed',
  UnknownTool: 'unknown_tool',
} as const;

@Injectable()
export class AgentToolsService {
  readonly tools: GeminiLiveTool[] = [
    {
      name: ToolName.OpenContactForm,
      description:
        'Opens the form for a new contact in the CRM, checks that it is on the screen and returns its fields. Keeps the form if it is already open.',
    },
  ];

  constructor(private readonly crmService: CrmService) {}

  async runTool(sessionId: string, name: string): Promise<GeminiLiveToolResult> {
    if (name !== ToolName.OpenContactForm) return { status: ToolStatus.UnknownTool };
    try {
      const { wasOpen, fields } = await this.crmService.openContactForm(sessionId);
      return { status: wasOpen ? ToolStatus.AlreadyOpen : ToolStatus.Opened, fields };
    } catch {
      return { status: ToolStatus.Failed };
    }
  }
}
