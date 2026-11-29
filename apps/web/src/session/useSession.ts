import { FailureCode, type Jpeg, SocketEvent } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { getSocket } from './socket';

export type SessionStatus = 'connecting' | 'live' | 'ended' | FailureCode;

export function useSession() {
  const [status, setStatus] = useState<SessionStatus>('connecting');
  const [label, setLabel] = useState('');
  const [frame, setFrame] = useState<Blob | null>(null);

  useEffect(() => {
    const socket = getSocket();

    const handleFrame = (jpeg: Jpeg) => {
      setFrame(new Blob([jpeg], { type: 'image/jpeg' }));
      setLabel(socket.id?.slice(0, 4) ?? '');
      setStatus('live');
    };
    const handleFailed = (code: FailureCode) => setStatus(code);
    const handleDisconnect = () => {
      const next = socket.active ? 'connecting' : 'ended';
      setStatus((current) => (current === FailureCode.Busy ? current : next));
    };

    socket.on(SocketEvent.Frame, handleFrame);
    socket.on(SocketEvent.Failed, handleFailed);
    socket.on('disconnect', handleDisconnect);
    socket.connect();

    return () => {
      socket.off(SocketEvent.Frame, handleFrame);
      socket.off(SocketEvent.Failed, handleFailed);
      socket.off('disconnect', handleDisconnect);
      socket.disconnect();
    };
  }, []);

  return { status, label, frame };
}
