import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AgentStateLabel } from '../agent-state/AgentStateLabel';
import { ChatPanel } from '../chat/ChatPanel';
import { SessionLogPanel } from '../session-log/SessionLogPanel';
import { useSessionLog } from '../session-log/useSessionLog';
import './SidePanel.css';

export function SidePanel() {
  const entries = useSessionLog();
  const [isLogOpen, setIsLogOpen] = useState(false);
  const logButtonRef = useRef<HTMLButtonElement>(null);

  const closeLog = () => {
    setIsLogOpen(false);
    logButtonRef.current?.focus();
  };

  const handleKeyDown = useEffectEvent(({ key }: KeyboardEvent) => {
    if (key === 'Escape') closeLog();
  });

  useEffect(() => {
    if (!isLogOpen) return;

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isLogOpen]);

  return (
    <div className="side-panel">
      <div className="side-panel-header">
        <div className="side-panel-switch" role="group" aria-label="Panel">
          <button aria-pressed={!isLogOpen} onClick={() => setIsLogOpen(false)}>
            Conversation
          </button>
          <button ref={logButtonRef} aria-pressed={isLogOpen} onClick={() => setIsLogOpen(true)}>
            Log ({entries.length})
          </button>
        </div>
        <AgentStateLabel entries={entries} />
      </div>
      <div className="side-panel-content">
        <ChatPanel isCovered={isLogOpen} />
        <SessionLogPanel entries={entries} isOpen={isLogOpen} onClose={closeLog} />
      </div>
    </div>
  );
}
