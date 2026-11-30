import { type AudioChunk, type Chat, SocketEvent, type VoiceConnectionStatus } from '@talkthrough/shared';
import { useEffect, useEffectEvent, useState } from 'react';
import { getSocket } from '../session/socket';

interface VoiceSocketOptions {
  onAgentAudio: (chunk: AudioChunk) => void;
  onAgentInterrupted: () => void;
  onDisconnect: () => void;
}

const sendAudio = (chunk: AudioChunk) => {
  const socket = getSocket();
  // While disconnected, socket.io would keep the audio and send it later.
  if (socket.connected) socket.emit(SocketEvent.UserAudioRecorded, chunk);
};

export function useVoiceSocket({ onAgentAudio, onAgentInterrupted, onDisconnect }: VoiceSocketOptions) {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<VoiceConnectionStatus | null>(null);
  const playAgentAudio = useEffectEvent(onAgentAudio);
  const stopAgentAudio = useEffectEvent(onAgentInterrupted);
  const stopVoice = useEffectEvent(onDisconnect);

  useEffect(() => {
    const socket = getSocket();
    const handleChat = (chat: Chat | null) => setIsLoggedIn(chat !== null);
    const handleAudio = (chunk: AudioChunk) => playAgentAudio(chunk);
    const handleInterrupted = () => stopAgentAudio();
    const handleDisconnect = () => {
      setIsLoggedIn(false);
      setConnectionStatus(null);
      stopVoice();
    };

    socket.on(SocketEvent.ChatUpdated, handleChat);
    socket.on(SocketEvent.AgentAudioGenerated, handleAudio);
    socket.on(SocketEvent.AgentInterrupted, handleInterrupted);
    socket.on(SocketEvent.VoiceConnectionUpdated, setConnectionStatus);
    socket.on('disconnect', handleDisconnect);
    return () => {
      socket.off(SocketEvent.ChatUpdated, handleChat);
      socket.off(SocketEvent.AgentAudioGenerated, handleAudio);
      socket.off(SocketEvent.AgentInterrupted, handleInterrupted);
      socket.off(SocketEvent.VoiceConnectionUpdated, setConnectionStatus);
      socket.off('disconnect', handleDisconnect);
    };
  }, []);

  return { isLoggedIn, connectionStatus, sendAudio };
}
