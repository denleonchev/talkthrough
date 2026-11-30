import { type FailureCode, SocketEvent } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { getSocket, saveSessionId } from './socket';

export type SessionStatus = 'connecting' | 'opening' | 'live' | 'ended' | FailureCode;

export function useSession(): SessionStatus {
  const [status, setStatus] = useState<SessionStatus>('connecting');

  useEffect(() => {
    const socket = getSocket();

    const handleConnect = () => setStatus('opening');
    const handleFrame = () => setStatus('live');
    const handleFailed = (code: FailureCode) => setStatus(code);
    const handleDisconnect = () => {
      const next = socket.active ? 'connecting' : 'ended';
      setStatus((current) => (current === 'opening' || current === 'live' ? next : current));
    };

    socket.on('connect', handleConnect);
    socket.on(SocketEvent.Session, saveSessionId);
    socket.on(SocketEvent.Frame, handleFrame);
    socket.on(SocketEvent.Failed, handleFailed);
    socket.on('disconnect', handleDisconnect);
    socket.connect();

    return () => {
      socket.off('connect', handleConnect);
      socket.off(SocketEvent.Session, saveSessionId);
      socket.off(SocketEvent.Frame, handleFrame);
      socket.off(SocketEvent.Failed, handleFailed);
      socket.off('disconnect', handleDisconnect);
      socket.disconnect();
    };
  }, []);

  return status;
}
