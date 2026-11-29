import { type FailureCode, SocketEvent } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { getSocket, saveSessionId } from './socket';

export type SessionStatus = 'connecting' | 'opening' | 'live' | 'ended' | FailureCode;

export function useSession() {
  const [status, setStatus] = useState<SessionStatus>('connecting');
  const [label, setLabel] = useState('');

  useEffect(() => {
    const socket = getSocket();

    const handleConnect = () => setStatus('opening');
    const handleSession = (sessionId: string) => {
      saveSessionId(sessionId);
      setLabel(sessionId.slice(0, 4));
    };
    const handleFrame = () => setStatus('live');
    const handleFailed = (code: FailureCode) => setStatus(code);
    const handleDisconnect = () => {
      const next = socket.active ? 'connecting' : 'ended';
      setStatus((current) => (current === 'opening' || current === 'live' ? next : current));
    };

    socket.on('connect', handleConnect);
    socket.on(SocketEvent.Session, handleSession);
    socket.on(SocketEvent.Frame, handleFrame);
    socket.on(SocketEvent.Failed, handleFailed);
    socket.on('disconnect', handleDisconnect);
    socket.connect();

    return () => {
      socket.off('connect', handleConnect);
      socket.off(SocketEvent.Session, handleSession);
      socket.off(SocketEvent.Frame, handleFrame);
      socket.off(SocketEvent.Failed, handleFailed);
      socket.off('disconnect', handleDisconnect);
      socket.disconnect();
    };
  }, []);

  return { status, label };
}
