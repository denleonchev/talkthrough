export const SOCKET_PATH = '/api/socket.io';

export const SCREEN_SIZE = { width: 960, height: 600 };

export const SocketEvent = {
  Session: 'session',
  Frame: 'frame',
  Failed: 'failed',
  ChatUpdated: 'chat-updated',
  UserAudioRecorded: 'user-audio-recorded',
  AgentAudioGenerated: 'agent-audio-generated',
  AgentInterrupted: 'agent-interrupted',
  VoiceConnectionUpdated: 'voice-connection-updated',
  SessionLogLoaded: 'session-log-loaded',
  SessionLogEntryAdded: 'session-log-entry-added',
} as const;

export const VoiceConnectionStatus = {
  Connected: 'connected',
  Reconnecting: 'reconnecting',
  Unavailable: 'unavailable',
} as const;

export type VoiceConnectionStatus = (typeof VoiceConnectionStatus)[keyof typeof VoiceConnectionStatus];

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
  pcm: ArrayBuffer | Uint8Array<ArrayBuffer>;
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

export const SESSION_LOG_MAX_ENTRIES = 500;

export const SessionLogKind = {
  Heard: 'heard',
  Decided: 'decided',
  Saw: 'saw',
  Interrupted: 'interrupted',
  Connection: 'connection',
} as const;

export type SessionLogContent =
  | { kind: typeof SessionLogKind.Heard; text: string }
  | { kind: typeof SessionLogKind.Decided; tool: string; args: Record<string, unknown> }
  | { kind: typeof SessionLogKind.Saw; tool: string; result: Record<string, unknown>; durationMs?: number }
  | { kind: typeof SessionLogKind.Interrupted }
  | { kind: typeof SessionLogKind.Connection; status: VoiceConnectionStatus };

/** `at` is an ISO 8601 time. */
export type SessionLogEntry = SessionLogContent & { at: string };

export interface ServerToClientEvents {
  [SocketEvent.Session]: (sessionId: string) => void;
  [SocketEvent.Frame]: (jpeg: Jpeg, confirm: () => void) => void;
  [SocketEvent.Failed]: (code: FailureCode) => void;
  [SocketEvent.ChatUpdated]: (chat: Chat | null) => void;
  [SocketEvent.AgentAudioGenerated]: (chunk: AudioChunk) => void;
  [SocketEvent.AgentInterrupted]: () => void;
  [SocketEvent.VoiceConnectionUpdated]: (status: VoiceConnectionStatus) => void;
  [SocketEvent.SessionLogLoaded]: (entries: SessionLogEntry[]) => void;
  [SocketEvent.SessionLogEntryAdded]: (entry: SessionLogEntry) => void;
}

export interface ClientToServerEvents {
  [SocketEvent.UserAudioRecorded]: (chunk: AudioChunk) => void;
}
