import { FailureCode, SCREEN_SIZE } from '@talkthrough/shared';
import type { CSSProperties } from 'react';
import { StartScreen } from '../start-screen/StartScreen';
import { useVoice } from '../voice/VoiceProvider';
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

const SCREEN_STYLE = { '--screen-ratio': SCREEN_SIZE.width / SCREEN_SIZE.height } as CSSProperties;

export function SessionScreen() {
  const { status, label } = useSession();
  const { hasStarted } = useVoice();
  const isLive = status === 'live';
  const isLoading = status === 'connecting' || status === 'opening';
  const isStartScreenShown = !hasStarted && (isLive || isLoading);

  return (
    <section className="live-view" aria-label="Live view" style={SCREEN_STYLE}>
      <div className="live-view-space">
        <div className="live-view-screen">
          <LiveScreen hidden={!isLive} />
          <p role="status">{isLive || isStartScreenShown ? '' : MESSAGES[status]}</p>
          {isStartScreenShown && <StartScreen waitingText={isLive ? null : MESSAGES[status]} />}
        </div>
      </div>
      <p className="live-view-caption">{isLive && `Session ${label}`}</p>
    </section>
  );
}
