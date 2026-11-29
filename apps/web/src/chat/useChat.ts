import { type Chat, SocketEvent } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { getSocket } from '../session/socket';

export function useChat() {
  const [chat, setChat] = useState<Chat | null>(null);
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    const socket = getSocket();
    const handleSession = () => setIsOnline(true);
    const handleDisconnect = () => setIsOnline(false);

    socket.on(SocketEvent.Session, handleSession);
    socket.on(SocketEvent.ChatUpdated, setChat);
    socket.on('disconnect', handleDisconnect);
    return () => {
      socket.off(SocketEvent.Session, handleSession);
      socket.off(SocketEvent.ChatUpdated, setChat);
      socket.off('disconnect', handleDisconnect);
    };
  }, []);

  const sendMessage = (text: string) => {
    setChat((current) => current && { ...current, messages: [...current.messages, { author: 'user', text }] });
    getSocket().emit(SocketEvent.Message, text);
  };

  return { messages: chat?.messages ?? [], canSend: isOnline && chat !== null && !chat.isReplying, sendMessage };
}
