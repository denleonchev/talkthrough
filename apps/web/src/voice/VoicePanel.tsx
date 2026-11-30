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

function MicrophoneLevel({ stream }: { stream: MediaStream }) {
  const level = useAudioLevel(stream);

  return <meter aria-label="Microphone level" value={level} />;
}

export function VoicePanel() {
  const { status, stream, error, start, stop } = useMicrophone();
  const player = useAudioPlayer();
  const { isLoggedIn, sendAudio } = useVoiceSocket({
    onAgentAudio: player.play,
    onAgentInterrupted: player.stop,
    onDisconnect: () => {
      stop();
      player.stop();
    },
  });
  useMicrophoneAudio(stream, sendAudio);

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
      <span role="status">{isLoggedIn ? STATUS_TEXTS[status] : 'Available after the CRM login'}</span>
      {stream && <MicrophoneLevel stream={stream} />}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
