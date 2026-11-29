import { type ClientToServerEvents, type ServerToClientEvents, SOCKET_PATH } from '@talkthrough/shared';
import { io, type Socket } from 'socket.io-client';

const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  path: SOCKET_PATH,
  autoConnect: false,
});

export const getSocket = () => socket;
