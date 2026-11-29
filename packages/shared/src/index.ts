export const SOCKET_PATH = '/api/socket.io';

export const SocketEvent = {
  Ready: 'ready',
  Failed: 'failed',
} as const;

export const FailureCode = {
  Busy: 'busy',
} as const;

export type FailureCode = (typeof FailureCode)[keyof typeof FailureCode];

export interface ServerToClientEvents {
  [SocketEvent.Ready]: () => void;
  [SocketEvent.Failed]: (code: FailureCode) => void;
}

export type ClientToServerEvents = Record<never, never>;
