import { Injectable } from '@nestjs/common';
import type { GeminiLiveTool, GeminiLiveToolResult } from '../gemini-live/gemini-live.client';
import { type AgentTool, ToolStatus } from './agent-tool';
import { FillFieldsTool } from './fill-fields.tool';
import { OpenContactFormTool } from './open-contact-form.tool';
import { ReadBackTool } from './read-back.tool';
import { ReadFormTool } from './read-form.tool';
import { SaveTool } from './save.tool';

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
  ) {
    this.tools = [openContactFormTool, readFormTool, fillFieldsTool, readBackTool, saveTool];
    this.definitions = this.tools.map(({ definition }) => definition);
  }

  async runTool(sessionId: string, name: string, args: Record<string, unknown>): Promise<GeminiLiveToolResult> {
    const tool = this.tools.find(({ definition }) => definition.name === name);
    if (!tool) return { status: ToolStatus.UnknownTool };
    try {
      return await tool.run(sessionId, args);
    } catch {
      return { status: ToolStatus.Failed };
    }
  }
}
