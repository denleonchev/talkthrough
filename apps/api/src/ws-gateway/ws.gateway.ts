import { type OnGatewayConnection, type OnGatewayDisconnect, WebSocketGateway } from '@nestjs/websockets';
import {
  type ClientToServerEvents,
  FailureCode,
  type ServerToClientEvents,
  SOCKET_PATH,
  SocketEvent,
} from '@talkthrough/shared';
import type { Socket } from 'socket.io';
import { SessionsService } from '../sessions/sessions.service';
import { PLACEHOLDER_FRAME } from './placeholder-frame';

type SessionSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

@WebSocketGateway({ path: SOCKET_PATH, serveClient: false, maxHttpBufferSize: 10_000 })
export class WsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  constructor(private readonly sessionsService: SessionsService) {}

  handleConnection(socket: SessionSocket) {
    if (this.sessionsService.start(socket.id)) {
      socket.emit(SocketEvent.Frame, PLACEHOLDER_FRAME);
      return;
    }
    socket.emit(SocketEvent.Failed, FailureCode.Busy);
    socket.disconnect(true);
  }

  handleDisconnect(socket: SessionSocket) {
    this.sessionsService.end(socket.id);
  }
}
