import { Logger } from '@nestjs/common';
import { type OnGatewayConnection, type OnGatewayDisconnect, WebSocketGateway } from '@nestjs/websockets';
import {
  type ClientToServerEvents,
  FailureCode,
  type ServerToClientEvents,
  SOCKET_PATH,
  SocketEvent,
} from '@talkthrough/shared';
import type { Socket } from 'socket.io';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { PLACEHOLDER_FRAME } from './placeholder-frame';

type SessionSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

@WebSocketGateway({ path: SOCKET_PATH, serveClient: false, maxHttpBufferSize: 10_000 })
export class WsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(WsGateway.name);

  constructor(private readonly scenarioRunner: ScenarioRunner) {}

  async handleConnection(socket: SessionSocket) {
    try {
      if (await this.scenarioRunner.start(socket.id)) {
        socket.emit(SocketEvent.Frame, PLACEHOLDER_FRAME);
        return;
      }
      socket.emit(SocketEvent.Failed, FailureCode.Busy);
    } catch (error) {
      this.logger.error({ sessionId: socket.id, err: error }, 'Session failed to start');
    }
    socket.disconnect(true);
  }

  async handleDisconnect(socket: SessionSocket) {
    await this.scenarioRunner.stop(socket.id);
  }
}
