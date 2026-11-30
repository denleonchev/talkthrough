import { useVoice } from '../voice/VoiceProvider';
import './StartScreen.css';

function MicrophoneIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
    </svg>
  );
}

export function StartScreen({ waitingText }: { waitingText: string | null }) {
  const { microphoneStatus, error, isLoggedIn, start } = useVoice();
  const isStarting = microphoneStatus === 'starting';

  const getNote = () => {
    if (waitingText) return waitingText;
    if (!isLoggedIn) return 'Logging in to EspoCRM…';
    if (isStarting) return 'Allow the microphone in your browser…';
    return 'Works best with headphones';
  };

  return (
    <div className="start-screen">
      <div className="start-screen-content">
        <h2>Talk to the agent — it will create a contact in EspoCRM for you</h2>
        <div className="start-screen-hint">Try: “Help me add a new contact”</div>
        <button disabled={waitingText !== null || !isLoggedIn || isStarting} onClick={start}>
          <MicrophoneIcon />
          Start conversation
        </button>
        {error ? <small role="alert">{error}</small> : <small role="status">{getNote()}</small>}
      </div>
    </div>
  );
}
