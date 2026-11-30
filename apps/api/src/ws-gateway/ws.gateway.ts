import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  type AudioChunk,
  type ClientToServerEvents,
  FailureCode,
  type ServerToClientEvents,
  SOCKET_PATH,
  SocketEvent,
} from '@talkthrough/shared';
import type { DefaultEventsMap, Server, Socket } from 'socket.io';
import { AgentService } from '../agent/agent.service';
import { ChatUpdatedEvent } from '../agent/chat-updated.event';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { SessionEndedEvent } from '../scenario/session-ended.event';
import { ScreencastService } from '../screencast/screencast.service';
import { SessionLogEntryAddedEvent } from '../session-log/session-log-entry-added.event';
import { SessionLogService } from '../session-log/session-log.service';
import { AgentAudioGeneratedEvent } from '../voice/agent-audio-generated.event';
import { AgentInterruptedEvent } from '../voice/agent-interrupted.event';
import { VoiceConnectionUpdatedEvent } from '../voice/voice-connection-updated.event';
import { VoiceService } from '../voice/voice.service';

const FRAME_CONFIRM_TIMEOUT_MS = 5_000;

type SessionSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  { sessionId: string; online: boolean }
>;

const isAudioChunk = (value: unknown): value is AudioChunk => {
  const { pcm, sampleRate } = (value ?? {}) as Partial<Record<keyof AudioChunk, unknown>>;
  return Buffer.isBuffer(pcm) && typeof sampleRate === 'number';
};

@WebSocketGateway({ path: SOCKET_PATH, serveClient: false, maxHttpBufferSize: 10_000 })
export class WsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  private readonly server!: Server<ClientToServerEvents, ServerToClientEvents>;
  private readonly logger = new Logger(WsGateway.name);

  constructor(
    private readonly scenarioRunner: ScenarioRunner,
    private readonly screencastService: ScreencastService,
    private readonly agentService: AgentService,
    private readonly voiceService: VoiceService,
    private readonly sessionLogService: SessionLogService,
  ) {}

  @OnEvent(SessionEndedEvent.eventName)
  sendFailureAndDisconnect({ sessionId, failure }: SessionEndedEvent) {
    if (failure) this.server.to(sessionId).emit(SocketEvent.Failed, failure);
    this.server.in(sessionId).disconnectSockets(true);
  }

  @OnEvent(ChatUpdatedEvent.eventName)
  sendChat({ sessionId, chat }: ChatUpdatedEvent) {
    this.server.to(sessionId).emit(SocketEvent.ChatUpdated, chat);
  }

  @OnEvent(AgentAudioGeneratedEvent.eventName)
  sendAgentAudio({ sessionId, chunk }: AgentAudioGeneratedEvent) {
    this.server.to(sessionId).emit(SocketEvent.AgentAudioGenerated, chunk);
  }

  @OnEvent(AgentInterruptedEvent.eventName)
  sendAgentInterrupted({ sessionId }: AgentInterruptedEvent) {
    this.server.to(sessionId).emit(SocketEvent.AgentInterrupted);
  }

  @OnEvent(VoiceConnectionUpdatedEvent.eventName)
  sendVoiceConnection({ sessionId, status }: VoiceConnectionUpdatedEvent) {
    this.server.to(sessionId).emit(SocketEvent.VoiceConnectionUpdated, status);
  }

  @OnEvent(SessionLogEntryAddedEvent.eventName)
  sendSessionLogEntry({ sessionId, entry }: SessionLogEntryAddedEvent) {
    this.server.to(sessionId).emit(SocketEvent.SessionLogEntryAdded, entry);
  }

  async handleConnection(socket: SessionSocket) {
    const previousId: unknown = socket.handshake.auth.sessionId;
    const rejoinedId = typeof previousId === 'string' && this.scenarioRunner.rejoin(previousId) ? previousId : null;
    const sessionId = rejoinedId ?? randomUUID();
    socket.data.sessionId = sessionId;
    void socket.join(sessionId);
    if (rejoinedId) {
      const otherTabs = socket.to(sessionId);
      otherTabs.emit(SocketEvent.Failed, FailureCode.Replaced);
      otherTabs.disconnectSockets(true);
    }
    try {
      if (rejoinedId || (await this.scenarioRunner.start(sessionId))) {
        socket.data.online = true;
        socket.emit(SocketEvent.Session, sessionId);
        socket.emit(SocketEvent.ChatUpdated, this.agentService.getChat(sessionId));
        socket.emit(SocketEvent.SessionLogLoaded, this.sessionLogService.getEntries(sessionId));
        try {
          await this.startScreencast(socket);
        } finally {
          if (!rejoinedId) void this.scenarioRunner.logIn(sessionId);
        }
        return;
      }
      socket.emit(SocketEvent.Failed, FailureCode.Busy);
    } catch (error) {
      if (!socket.connected) return;
      this.logger.error({ sessionId, err: error }, 'Session failed to start');
    }
    socket.disconnect(true);
  }

  @SubscribeMessage(SocketEvent.UserAudioRecorded)
  handleAudio(@ConnectedSocket() socket: SessionSocket, @MessageBody() chunk: unknown) {
    const { sessionId, online } = socket.data;
    if (online && isAudioChunk(chunk)) this.voiceService.receiveAudio(sessionId, chunk);
  }

  async handleDisconnect(socket: SessionSocket) {
    const { sessionId, online } = socket.data;
    if (!online) {
      await this.scenarioRunner.stop(sessionId);
    } else if (!socket.nsp.adapter.rooms.has(sessionId)) {
      this.scenarioRunner.leave(sessionId);
    }
  }

  private async startScreencast(socket: SessionSocket) {
    const stopScreencast = await this.screencastService.start(socket.data.sessionId, (jpeg) =>
      socket.timeout(FRAME_CONFIRM_TIMEOUT_MS).emitWithAck(SocketEvent.Frame, jpeg),
    );
    if (socket.connected) socket.once('disconnect', stopScreencast);
    else await stopScreencast();
  }
}
