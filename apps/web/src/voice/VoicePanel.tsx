import { useAudioLevel } from './useAudioLevel';
import { type MicrophoneStatus, useMicrophone } from './useMicrophone';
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

  return (
    <section className="voice" aria-label="Voice">
      <button onClick={status === 'off' ? start : stop}>{status === 'off' ? 'Start' : 'Stop'}</button>
      <span role="status">{STATUS_TEXTS[status]}</span>
      {stream && <MicrophoneLevel stream={stream} />}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
