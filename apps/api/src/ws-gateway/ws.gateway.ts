import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
  WebSocketGateway,
} from '@nestjs/websockets';
import {
  type ClientToServerEvents,
  FailureCode,
  type ServerToClientEvents,
  SOCKET_PATH,
  SocketEvent,
} from '@talkthrough/shared';
import type { DefaultEventsMap, Server, Socket } from 'socket.io';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { ScreenshotService } from '../screenshot/screenshot.service';

type SessionSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  { sessionId: string; online: boolean }
>;

@WebSocketGateway({ path: SOCKET_PATH, serveClient: false, maxHttpBufferSize: 10_000 })
export class WsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(WsGateway.name);

  constructor(
    private readonly scenarioRunner: ScenarioRunner,
    private readonly screenshotService: ScreenshotService,
  ) {}

  afterInit(server: Server) {
    this.scenarioRunner.sessionEnded.subscribe((sessionId) => {
      server.in(sessionId).disconnectSockets(true);
    });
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
        socket.emit(SocketEvent.Frame, await this.screenshotService.take(sessionId));
        return;
      }
      socket.emit(SocketEvent.Failed, FailureCode.Busy);
    } catch (error) {
      if (!socket.connected) return;
      this.logger.error({ sessionId, err: error }, 'Session failed to start');
    }
    socket.disconnect(true);
  }

  async handleDisconnect(socket: SessionSocket) {
    const { sessionId, online } = socket.data;
    if (!online) {
      await this.scenarioRunner.stop(sessionId);
    } else if (!socket.nsp.adapter.rooms.has(sessionId)) {
      this.scenarioRunner.leave(sessionId);
    }
  }
}
