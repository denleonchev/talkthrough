export const SOCKET_PATH = '/api/socket.io';

export const SCREEN_SIZE = { width: 960, height: 600 };

export const SocketEvent = {
  Session: 'session',
  Frame: 'frame',
  Failed: 'failed',
} as const;

export const FailureCode = {
  Busy: 'busy',
  Replaced: 'replaced',
  BrowserFailed: 'browser-failed',
  CrmUnavailable: 'crm-unavailable',
  LoginFailed: 'login-failed',
} as const;

export type FailureCode = (typeof FailureCode)[keyof typeof FailureCode];

export type Jpeg = ArrayBuffer | Uint8Array<ArrayBuffer>;

export interface ServerToClientEvents {
  [SocketEvent.Session]: (sessionId: string) => void;
  [SocketEvent.Frame]: (jpeg: Jpeg, confirm: () => void) => void;
  [SocketEvent.Failed]: (code: FailureCode) => void;
}

export type ClientToServerEvents = Record<never, never>;
