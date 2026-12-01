import type { GeminiLiveTool, GeminiLiveToolResult } from '../gemini-live/gemini-live.client';

export const ToolName = {
  OpenContactForm: 'open_contact_form',
  ReadForm: 'read_form',
  FillFields: 'fill_fields',
  ReadBack: 'read_back',
  Save: 'save',
} as const;

export type ToolName = (typeof ToolName)[keyof typeof ToolName];

export const ToolStatus = {
  Opened: 'opened',
  AlreadyOpen: 'already_open',
  Read: 'read',
  Done: 'done',
  FormClosed: 'form_closed',
  MissingRequired: 'missing_required',
  NeedsConfirmation: 'needs_confirmation',
  ReadBackRequired: 'read_back_required',
  SaveInProgress: 'save_in_progress',
  SaveUnclear: 'save_unclear',
  Started: 'started',
  SayFirst: 'say_first',
  NotRequested: 'not_requested',
  InvalidArguments: 'invalid_arguments',
  Failed: 'failed',
  UnknownTool: 'unknown_tool',
} as const;

/** Asks the agent to say one sentence and resolves when the next action can start, even after an interruption. */
export type Announce = (request: string) => Promise<void>;

export interface AgentTool {
  readonly definition: GeminiLiveTool & { name: ToolName };
  run(sessionId: string, args: Record<string, unknown>, announce: Announce): Promise<GeminiLiveToolResult>;
}
