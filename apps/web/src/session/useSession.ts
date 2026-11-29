import { type FailureCode, type Jpeg, SocketEvent } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { getSocket, saveSessionId } from './socket';

export type SessionStatus = 'connecting' | 'live' | 'ended' | FailureCode;

export function useSession() {
  const [status, setStatus] = useState<SessionStatus>('connecting');
  const [label, setLabel] = useState('');
  const [frame, setFrame] = useState<Blob | null>(null);

  useEffect(() => {
    const socket = getSocket();

    const handleSession = (sessionId: string) => {
      saveSessionId(sessionId);
      setLabel(sessionId.slice(0, 4));
    };
    const handleFrame = (jpeg: Jpeg) => {
      setFrame(new Blob([jpeg], { type: 'image/jpeg' }));
      setStatus('live');
    };
    const handleFailed = (code: FailureCode) => setStatus(code);
    const handleDisconnect = () => {
      const next = socket.active ? 'connecting' : 'ended';
      setStatus((current) => (current === 'connecting' || current === 'live' ? next : current));
    };

    socket.on(SocketEvent.Session, handleSession);
    socket.on(SocketEvent.Frame, handleFrame);
    socket.on(SocketEvent.Failed, handleFailed);
    socket.on('disconnect', handleDisconnect);
    socket.connect();

    return () => {
      socket.off(SocketEvent.Session, handleSession);
      socket.off(SocketEvent.Frame, handleFrame);
      socket.off(SocketEvent.Failed, handleFailed);
      socket.off('disconnect', handleDisconnect);
      socket.disconnect();
    };
  }, []);

  return { status, label, frame };
}
