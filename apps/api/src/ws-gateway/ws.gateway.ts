import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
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
import { ScreencastService } from '../screencast/screencast.service';

const FRAME_CONFIRM_TIMEOUT_MS = 5_000;

type SessionSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  { sessionId: string; online: boolean }
>;

@WebSocketGateway({ path: SOCKET_PATH, serveClient: false, maxHttpBufferSize: 10_000 })
export class WsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  private readonly server!: Server<ClientToServerEvents, ServerToClientEvents>;
  private readonly logger = new Logger(WsGateway.name);

  constructor(
    private readonly scenarioRunner: ScenarioRunner,
    private readonly screencastService: ScreencastService,
    private readonly agentService: AgentService,
  ) {}

  afterInit(server: Server<ClientToServerEvents, ServerToClientEvents>) {
    this.scenarioRunner.sessionEnded.subscribe(({ sessionId, failure }) => {
      if (failure) server.to(sessionId).emit(SocketEvent.Failed, failure);
      server.in(sessionId).disconnectSockets(true);
    });
  }

  @OnEvent(ChatUpdatedEvent.eventName)
  sendChat({ sessionId, chat }: ChatUpdatedEvent) {
    this.server.to(sessionId).emit(SocketEvent.ChatUpdated, chat);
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

  @SubscribeMessage(SocketEvent.Message)
  handleMessage(@ConnectedSocket() socket: SessionSocket, @MessageBody() text: unknown) {
    const { sessionId, online } = socket.data;
    if (online && typeof text === 'string') this.agentService.receiveMessage(sessionId, text);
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
