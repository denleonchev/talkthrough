import { FailureCode } from '@talkthrough/shared';
import { LiveScreen } from './LiveScreen';
import { type SessionStatus, useSession } from './useSession';
import './SessionScreen.css';

const MESSAGES: Record<Exclude<SessionStatus, 'live'>, string> = {
  connecting: 'Connecting…',
  opening: 'Opening EspoCRM…',
  [FailureCode.Busy]: 'Busy, please try again later',
  [FailureCode.Replaced]: 'This session is open in another tab.',
  [FailureCode.BrowserFailed]: 'The browser on our server is not working. Please try again later.',
  [FailureCode.CrmUnavailable]: 'EspoCRM is not available. Please try again later.',
  [FailureCode.LoginFailed]: 'Could not log in to EspoCRM. Please try again later.',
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
