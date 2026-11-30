import type { VoiceConnectionStatus } from '@talkthrough/shared';
import { createContext, type ReactNode, use, useState } from 'react';
import { useAudioPlayer } from './useAudioPlayer';
import { type MicrophoneStatus, useMicrophone } from './useMicrophone';
import { useMicrophoneAudio } from './useMicrophoneAudio';
import { useVoiceSocket } from './useVoiceSocket';

interface Voice {
  microphoneStatus: MicrophoneStatus;
  stream: MediaStream | null;
  error: string | null;
  isLoggedIn: boolean;
  connectionStatus: VoiceConnectionStatus | null;
  isAgentSpeaking: boolean;
  /** Stays true after Stop. */
  hasStarted: boolean;
  start: () => void;
  stop: () => void;
}

const VoiceContext = createContext<Voice | null>(null);

export function VoiceProvider({ children }: { children: ReactNode }) {
  const microphone = useMicrophone();
  const player = useAudioPlayer();
  const { isLoggedIn, connectionStatus, sendAudio } = useVoiceSocket({
    onAgentAudio: player.play,
    onAgentInterrupted: player.stop,
    onDisconnect: () => {
      microphone.stop();
      player.stop();
    },
  });
  const [hasStarted, setHasStarted] = useState(false);
  useMicrophoneAudio(microphone.stream, sendAudio);

  if (microphone.status === 'on' && !hasStarted) setHasStarted(true);

  const start = () => {
    player.stop();
    void microphone.start();
  };

  return (
    <VoiceContext
      value={{
        microphoneStatus: microphone.status,
        stream: microphone.stream,
        error: microphone.error,
        isLoggedIn,
        connectionStatus,
        isAgentSpeaking: player.isPlaying,
        hasStarted,
        start,
        stop: microphone.stop,
      }}
    >
      {children}
    </VoiceContext>
  );
}

export function useVoice(): Voice {
  const voice = use(VoiceContext);
  if (!voice) throw new Error('useVoice must be used inside VoiceProvider');
  return voice;
}
