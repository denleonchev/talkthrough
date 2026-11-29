import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type ClientToServerEvents,
  FailureCode,
  type Jpeg,
  SocketEvent,
  type ServerToClientEvents,
  SOCKET_PATH,
} from '@talkthrough/shared';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PLACEHOLDER_FRAME } from './placeholder-frame';
import { WsGatewayModule } from './ws-gateway.module';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: INestApplication;
let clients: ClientSocket[];

const connect = () => {
  const { port } = app.getHttpServer().address() as AddressInfo;
  const socket: ClientSocket = io(`http://127.0.0.1:${port}`, { path: SOCKET_PATH, forceNew: true, reconnection: false });
  clients.push(socket);
  const result = new Promise<Jpeg | FailureCode>((resolve) => {
    socket.on(SocketEvent.Frame, resolve);
    socket.on(SocketEvent.Failed, resolve);
  });
  return { socket, result };
};

beforeEach(async () => {
  clients = [];
  const moduleRef = await Test.createTestingModule({ imports: [WsGatewayModule] }).compile();
  app = moduleRef.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
});

afterEach(async () => {
  for (const client of clients) client.disconnect();
  await app.close();
});

it('sends a picture to two sessions and turns the third away until a slot is free', async () => {
  const first = connect();
  expect(await first.result).toEqual(PLACEHOLDER_FRAME);
  expect(await connect().result).toEqual(PLACEHOLDER_FRAME);
  expect(await connect().result).toBe(FailureCode.Busy);

  first.socket.disconnect();
  await expect.poll(() => connect().result).toEqual(PLACEHOLDER_FRAME);
});
