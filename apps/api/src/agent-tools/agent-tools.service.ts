import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { GeminiLiveTool, GeminiLiveToolResult } from '../gemini-live/gemini-live.client';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { type AgentTool, type Announce, ToolName, ToolStatus } from './agent-tool';
import { FillFieldsTool } from './fill-fields.tool';
import { OpenContactFormTool } from './open-contact-form.tool';
import { ReadBackTool } from './read-back.tool';
import { ReadFormTool } from './read-form.tool';
import { SaveState, SaveStatesRepository } from './save-states.repository';
import { SaveTool } from './save.tool';

const TOOLS_THAT_CANCEL_READ_BACK: ToolName[] = [ToolName.OpenContactForm, ToolName.FillFields, ToolName.ReadBack];
const READ_BACK_REQUIRED = {
  status: ToolStatus.ReadBackRequired,
  nextStep: `Call ${ToolName.ReadBack}, say the values and ask the user to confirm them.`,
};
const SAVE_IN_PROGRESS = {
  status: ToolStatus.SaveInProgress,
  nextStep: 'Say that the contact is still being saved. The result will come in a separate message.',
};
const SAVE_UNCLEAR = {
  status: ToolStatus.SaveUnclear,
  nextStep: 'Say that it is unclear whether the contact was saved, so you will not save it again.',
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
    private readonly saveStatesRepository: SaveStatesRepository,
  ) {
    this.tools = [openContactFormTool, readFormTool, fillFieldsTool, readBackTool, saveTool];
    this.definitions = this.tools.map(({ definition }) => definition);
  }

  async runTool(
    sessionId: string,
    name: string,
    args: Record<string, unknown>,
    announce: Announce,
  ): Promise<GeminiLiveToolResult> {
    const tool = this.tools.find(({ definition }) => definition.name === name);
    if (!tool) return { status: ToolStatus.UnknownTool };

    const toolName = tool.definition.name;
    const state = this.saveStatesRepository.get(sessionId);
    if (state === SaveState.Saving) return SAVE_IN_PROGRESS;
    if (toolName === ToolName.Save && state === SaveState.Unclear) return SAVE_UNCLEAR;
    if (toolName === ToolName.Save && state !== SaveState.ReadBack) return READ_BACK_REQUIRED;
    if (state === SaveState.ReadBack && TOOLS_THAT_CANCEL_READ_BACK.includes(toolName)) {
      this.saveStatesRepository.remove(sessionId);
    }
    try {
      const result = await tool.run(sessionId, args, announce);
      if (result.status === ToolStatus.Opened) this.saveStatesRepository.remove(sessionId);
      if (result.status === ToolStatus.NeedsConfirmation && state !== SaveState.Unclear) {
        this.saveStatesRepository.set(sessionId, SaveState.ReadBack);
      }
      return result;
    } catch {
      return { status: ToolStatus.Failed };
    }
  }

  @OnEvent(SessionEndedEvent.eventName)
  forgetSaveState({ sessionId }: SessionEndedEvent) {
    this.saveStatesRepository.remove(sessionId);
  }
}
