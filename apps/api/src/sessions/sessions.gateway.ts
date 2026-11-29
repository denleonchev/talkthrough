import { type OnGatewayConnection, type OnGatewayDisconnect, WebSocketGateway } from '@nestjs/websockets';
import {
  type ClientToServerEvents,
  FailureCode,
  type ServerToClientEvents,
  SOCKET_PATH,
  SocketEvent,
} from '@talkthrough/shared';
import type { Socket } from 'socket.io';
import { SessionManager } from './session-manager.service';

type SessionSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

@WebSocketGateway({ path: SOCKET_PATH, serveClient: false, maxHttpBufferSize: 10_000 })
export class SessionsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  constructor(private readonly sessionManager: SessionManager) {}

  handleConnection(socket: SessionSocket) {
    if (this.sessionManager.start(socket.id)) {
      socket.emit(SocketEvent.Ready);
      return;
    }
    socket.emit(SocketEvent.Failed, FailureCode.Busy);
    socket.disconnect(true);
  }

  handleDisconnect(socket: SessionSocket) {
    this.sessionManager.end(socket.id);
  }
}
