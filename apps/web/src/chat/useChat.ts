import { type Chat, type ChatMessage, SocketEvent } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { getSocket } from '../session/socket';

export function useChat(): ChatMessage[] {
  const [chat, setChat] = useState<Chat | null>(null);

  useEffect(() => {
    const socket = getSocket();
    socket.on(SocketEvent.ChatUpdated, setChat);
    return () => {
      socket.off(SocketEvent.ChatUpdated, setChat);
    };
  }, []);

  return chat?.messages ?? [];
}
