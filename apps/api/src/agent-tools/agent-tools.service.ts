import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { GeminiLiveTool, GeminiLiveToolResult } from '../gemini-live/gemini-live.client';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { type AgentTool, ToolName, ToolStatus } from './agent-tool';
import { FillFieldsTool } from './fill-fields.tool';
import { OpenContactFormTool } from './open-contact-form.tool';
import { ReadBackTool } from './read-back.tool';
import { ReadBacksRepository } from './read-backs.repository';
import { ReadFormTool } from './read-form.tool';
import { SaveTool } from './save.tool';

const TOOLS_THAT_CANCEL_READ_BACK: ToolName[] = [ToolName.OpenContactForm, ToolName.FillFields, ToolName.ReadBack];
const READ_BACK_REQUIRED = {
  status: ToolStatus.ReadBackRequired,
  nextStep: `Call ${ToolName.ReadBack}, say the values and ask the user to confirm them.`,
};

@Injectable()
export class AgentToolsService {
  readonly definitions: GeminiLiveTool[];
  private readonly tools: AgentTool[];

  constructor(
    openContactFormTool: OpenContactFormTool,
    readFormTool: ReadFormTool,
    fillFieldsTool: FillFieldsTool,
    readBackTool: ReadBackTool,
    saveTool: SaveTool,
    private readonly readBacksRepository: ReadBacksRepository,
  ) {
    this.tools = [openContactFormTool, readFormTool, fillFieldsTool, readBackTool, saveTool];
    this.definitions = this.tools.map(({ definition }) => definition);
  }

  async runTool(sessionId: string, name: string, args: Record<string, unknown>): Promise<GeminiLiveToolResult> {
    const tool = this.tools.find(({ definition }) => definition.name === name);
    if (!tool) return { status: ToolStatus.UnknownTool };

    const toolName = tool.definition.name;
    if (toolName === ToolName.Save && !this.readBacksRepository.has(sessionId)) return READ_BACK_REQUIRED;
    if (TOOLS_THAT_CANCEL_READ_BACK.includes(toolName)) this.readBacksRepository.remove(sessionId);
    try {
      const result = await tool.run(sessionId, args);
      if (result.status === ToolStatus.NeedsConfirmation) this.readBacksRepository.add(sessionId);
      return result;
    } catch {
      return { status: ToolStatus.Failed };
    }
  }

  @OnEvent(SessionEndedEvent.eventName)
  forgetReadBack({ sessionId }: SessionEndedEvent) {
    this.readBacksRepository.remove(sessionId);
  }
}
