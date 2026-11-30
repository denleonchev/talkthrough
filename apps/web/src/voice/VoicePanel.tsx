import { VoiceConnectionStatus } from '@talkthrough/shared';
import { useAudioLevel } from './useAudioLevel';
import type { MicrophoneStatus } from './useMicrophone';
import { useVoice } from './VoiceProvider';
import './VoicePanel.css';

const STATUS_TEXTS: Record<MicrophoneStatus, string> = {
  off: 'Microphone is off',
  starting: 'Allow the microphone in your browser…',
  on: 'Microphone is on',
};

const CONNECTION_PROBLEM_TEXTS: Partial<Record<VoiceConnectionStatus, string>> = {
  [VoiceConnectionStatus.Reconnecting]: 'Reconnecting…',
  [VoiceConnectionStatus.Unavailable]: 'Voice is unavailable. Trying again…',
};

function MicrophoneLevel({ stream }: { stream: MediaStream }) {
  const level = useAudioLevel(stream);

  return <meter aria-label="Microphone level" value={level} />;
}

export function VoicePanel() {
  const { microphoneStatus, stream, error, isLoggedIn, connectionStatus, hasStarted, start, stop } = useVoice();
  const isOff = microphoneStatus === 'off';

  // The server reconnects only while it receives audio from the microphone.
  const connectionProblem =
    microphoneStatus === 'on' && connectionStatus && CONNECTION_PROBLEM_TEXTS[connectionStatus];
  const statusText = connectionProblem || STATUS_TEXTS[microphoneStatus];

  return (
    <section className="voice" aria-label="Voice">
      {hasStarted && (
        // Takes the focus from the start button, which disappears.
        <button autoFocus disabled={isOff && !isLoggedIn} onClick={isOff ? start : stop}>
          {isOff ? 'Continue' : 'Stop'}
        </button>
      )}
      <span role="status">{isLoggedIn ? statusText : 'Available after the CRM login'}</span>
      {stream && <MicrophoneLevel stream={stream} />}
      {hasStarted && error && <p role="alert">{error}</p>}
    </section>
  );
}
