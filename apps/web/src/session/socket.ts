import { type ClientToServerEvents, type ServerToClientEvents, SOCKET_PATH } from '@talkthrough/shared';
import { io, type Socket } from 'socket.io-client';

const SESSION_ID_KEY = 'sessionId';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  path: SOCKET_PATH,
  autoConnect: false,
  auth: (send) => send({ sessionId: sessionStorage.getItem(SESSION_ID_KEY) }),
});

export const getSocket = () => socket;

export const saveSessionId = (sessionId: string) => sessionStorage.setItem(SESSION_ID_KEY, sessionId);
