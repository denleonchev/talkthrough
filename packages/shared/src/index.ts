export const SOCKET_PATH = '/api/socket.io';

export const SCREEN_SIZE = { width: 960, height: 600 };

export const MESSAGE_MAX_LENGTH = 1_000;

export const SocketEvent = {
  Session: 'session',
  Frame: 'frame',
  Failed: 'failed',
  ChatUpdated: 'chat-updated',
  Message: 'message',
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

export interface AudioChunk {
  /** Mono, 16-bit, little-endian. */
  pcm: ArrayBuffer;
  sampleRate: number;
}

export interface ChatMessage {
  author: 'user' | 'agent';
  text: string;
}

export interface Chat {
  messages: ChatMessage[];
  isReplying: boolean;
}

export interface ServerToClientEvents {
  [SocketEvent.Session]: (sessionId: string) => void;
  [SocketEvent.Frame]: (jpeg: Jpeg, confirm: () => void) => void;
  [SocketEvent.Failed]: (code: FailureCode) => void;
  [SocketEvent.ChatUpdated]: (chat: Chat | null) => void;
}

export interface ClientToServerEvents {
  [SocketEvent.Message]: (text: string) => void;
}
