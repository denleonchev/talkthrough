import { FailureCode } from '@talkthrough/shared';
import { type SessionStatus, useSession } from './useSession';
import './SessionScreen.css';

const MESSAGES: Record<Exclude<SessionStatus, 'live'>, string> = {
  connecting: 'Connecting…',
  [FailureCode.Busy]: 'Busy, please try again later',
  ended: 'The session has ended. Please reload the page.',
};

export function SessionScreen() {
  const { status, label } = useSession();

  return (
    <div className="screen" data-status={status}>
      <p role="status">{status === 'live' ? `Connected, session ${label}` : MESSAGES[status]}</p>
    </div>
  );
}
