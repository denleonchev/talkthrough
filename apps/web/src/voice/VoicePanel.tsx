import { VoiceConnectionStatus } from '@talkthrough/shared';
import { useAudioLevel } from './useAudioLevel';
import { useAudioPlayer } from './useAudioPlayer';
import { type MicrophoneStatus, useMicrophone } from './useMicrophone';
import { useMicrophoneAudio } from './useMicrophoneAudio';
import { useVoiceSocket } from './useVoiceSocket';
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
  const { status, stream, error, start, stop } = useMicrophone();
  const player = useAudioPlayer();
  const { isLoggedIn, connectionStatus, sendAudio } = useVoiceSocket({
    onAgentAudio: player.play,
    onAgentInterrupted: player.stop,
    onDisconnect: () => {
      stop();
      player.stop();
    },
  });
  useMicrophoneAudio(stream, sendAudio);

  // The server reconnects only while it receives audio from the microphone.
  const connectionProblem = status === 'on' && connectionStatus && CONNECTION_PROBLEM_TEXTS[connectionStatus];
  const statusText = connectionProblem || STATUS_TEXTS[status];

  const handleStart = () => {
    player.stop();
    void start();
  };

  return (
    <section className="voice" aria-label="Voice">
      {status === 'off' ? (
        <button disabled={!isLoggedIn} onClick={handleStart}>
          Start
        </button>
      ) : (
        <button onClick={stop}>Stop</button>
      )}
      <span role="status">{isLoggedIn ? statusText : 'Available after the CRM login'}</span>
      {stream && <MicrophoneLevel stream={stream} />}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
