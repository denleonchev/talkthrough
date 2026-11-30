import type { SessionLogEntry } from '@talkthrough/shared';
import { useAgentState } from './useAgentState';
import './AgentStateLabel.css';

export function AgentStateLabel({ entries }: { entries: SessionLogEntry[] }) {
  const state = useAgentState(entries);

  return (
    <span className="agent-state" role="status" data-state={state}>
      {state}
    </span>
  );
}
