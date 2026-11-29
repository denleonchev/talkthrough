import { FailureCode } from '@talkthrough/shared';
import { LiveScreen } from './LiveScreen';
import { type SessionStatus, useSession } from './useSession';
import './SessionScreen.css';

const MESSAGES: Record<Exclude<SessionStatus, 'live'>, string> = {
  connecting: 'Opening EspoCRM…',
  [FailureCode.Busy]: 'Busy, please try again later',
  [FailureCode.Replaced]: 'This session is open in another tab.',
  ended: 'The session has ended. Please reload the page.',
};

export function SessionScreen() {
  const { status, label } = useSession();

  return (
    <div className="screen" data-status={status}>
      <LiveScreen hidden={status !== 'live'} />
      <p role="status">{status === 'live' ? `Session ${label}` : MESSAGES[status]}</p>
    </div>
  );
}
