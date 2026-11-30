import { type SessionLogEntry, SessionLogKind, VoiceConnectionStatus } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { useChat } from '../chat/useChat';
import { useVoice } from '../voice/VoiceProvider';

export const AgentState = {
  Listening: 'Listening',
  Thinking: 'Thinking',
  Speaking: 'Speaking',
  Working: 'Working on the CRM',
} as const;

export type AgentState = (typeof AgentState)[keyof typeof AgentState];

// The agent doesn't always reply, for example after "Stop".
const MAX_THINKING_MS = 10_000;
const SAVE_STARTED = 'started';

function isToolRunning(entries: SessionLogEntry[]): boolean {
  let tools: string[] = [];
  for (const entry of entries) {
    if (entry.kind === SessionLogKind.Decided) tools.push(entry.tool);
    if (entry.kind === SessionLogKind.Saw && entry.result.status !== SAVE_STARTED) {
      const index = tools.indexOf(entry.tool);
      if (index !== -1) tools.splice(index, 1);
    }
    // Tools run one at a time. The first one finishes, and Gemini cancels the rest, so they get no result.
    if (entry.kind === SessionLogKind.Interrupted) tools = tools.slice(0, 1);
    if (entry.kind === SessionLogKind.Connection) tools = [];
  }
  return tools.length > 0;
}

/** Null when the agent can't hear the user. */
export function useAgentState(entries: SessionLogEntry[]): AgentState | null {
  const { microphoneStatus, connectionStatus, isAgentSpeaking } = useVoice();
  const messages = useChat();
  const [expiredActivity, setExpiredActivity] = useState<string | null>(null);

  const lastMessage = messages.at(-1);
  const isWaitingForReply = lastMessage?.author === 'user';
  const lastActivity = `${messages.length} ${lastMessage?.text} ${entries.at(-1)?.at}`;

  useEffect(() => {
    if (!isWaitingForReply) return;

    const timer = setTimeout(() => setExpiredActivity(lastActivity), MAX_THINKING_MS);
    return () => clearTimeout(timer);
  }, [isWaitingForReply, lastActivity]);

  // The status is null until the connection changes, for example after a page reload.
  const isConnected = connectionStatus === null || connectionStatus === VoiceConnectionStatus.Connected;
  if (microphoneStatus !== 'on' || !isConnected) return null;
  if (isAgentSpeaking) return AgentState.Speaking;
  if (isToolRunning(entries)) return AgentState.Working;
  if (isWaitingForReply && lastActivity !== expiredActivity) return AgentState.Thinking;
  return AgentState.Listening;
}
