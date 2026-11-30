import { SESSION_LOG_MAX_ENTRIES, type SessionLogEntry, SocketEvent } from '@talkthrough/shared';
import { useEffect, useState } from 'react';
import { getSocket } from '../session/socket';

export function useSessionLog(): SessionLogEntry[] {
  const [entries, setEntries] = useState<SessionLogEntry[]>([]);

  useEffect(() => {
    const socket = getSocket();
    const handleEntry = (entry: SessionLogEntry) =>
      setEntries((current) => [...current, entry].slice(-SESSION_LOG_MAX_ENTRIES));

    socket.on(SocketEvent.SessionLogLoaded, setEntries);
    socket.on(SocketEvent.SessionLogEntryAdded, handleEntry);
    return () => {
      socket.off(SocketEvent.SessionLogLoaded, setEntries);
      socket.off(SocketEvent.SessionLogEntryAdded, handleEntry);
    };
  }, []);

  return entries;
}
