import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { type OnGatewayConnection, type OnGatewayDisconnect, WebSocketGateway } from '@nestjs/websockets';
import {
  type ClientToServerEvents,
  FailureCode,
  type ServerToClientEvents,
  SOCKET_PATH,
  SocketEvent,
} from '@talkthrough/shared';
import type { DefaultEventsMap, Socket } from 'socket.io';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { PLACEHOLDER_FRAME } from './placeholder-frame';

type SessionSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  { sessionId: string }
>;

@WebSocketGateway({ path: SOCKET_PATH, serveClient: false, maxHttpBufferSize: 10_000 })
export class WsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(WsGateway.name);

  constructor(private readonly scenarioRunner: ScenarioRunner) {}

  async handleConnection(socket: SessionSocket) {
    const sessionId = randomUUID();
    socket.data.sessionId = sessionId;
    try {
      if (await this.scenarioRunner.start(sessionId)) {
        socket.emit(SocketEvent.Session, sessionId);
        socket.emit(SocketEvent.Frame, PLACEHOLDER_FRAME);
        return;
      }
      socket.emit(SocketEvent.Failed, FailureCode.Busy);
    } catch (error) {
      this.logger.error({ sessionId, err: error }, 'Session failed to start');
    }
    socket.disconnect(true);
  }

  async handleDisconnect(socket: SessionSocket) {
    await this.scenarioRunner.stop(socket.data.sessionId);
  }
}
