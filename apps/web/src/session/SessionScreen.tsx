import { FailureCode } from '@talkthrough/shared';
import { LiveScreen } from './LiveScreen';
import { type SessionStatus, useSession } from './useSession';
import './SessionScreen.css';

const MESSAGES: Record<Exclude<SessionStatus, 'live'>, string> = {
  connecting: 'Connecting…',
  [FailureCode.Busy]: 'Busy, please try again later',
  [FailureCode.Replaced]: 'This session is open in another tab.',
  ended: 'The session has ended. Please reload the page.',
};

export function SessionScreen() {
  const { status, label, frame } = useSession();

  return (
    <div className="screen" data-status={status}>
      {status === 'live' && frame && <LiveScreen frame={frame} />}
      <p role="status">{status === 'live' ? `Session ${label}` : MESSAGES[status]}</p>
    </div>
  );
}
