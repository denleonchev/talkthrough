export const SOCKET_PATH = '/api/socket.io';

export const SCREEN_SIZE = { width: 960, height: 600 };

export const SocketEvent = {
  Frame: 'frame',
  Failed: 'failed',
} as const;

export const FailureCode = {
  Busy: 'busy',
} as const;

export type FailureCode = (typeof FailureCode)[keyof typeof FailureCode];

export type Jpeg = ArrayBuffer | Uint8Array<ArrayBuffer>;

export interface ServerToClientEvents {
  [SocketEvent.Frame]: (jpeg: Jpeg) => void;
  [SocketEvent.Failed]: (code: FailureCode) => void;
}

export type ClientToServerEvents = Record<never, never>;
