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
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { PLACEHOLDER_FRAME } from './placeholder-frame';
import { WsGatewayModule } from './ws-gateway.module';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: INestApplication;
let clients: ClientSocket[];

const connect = (previousId?: string) => {
  const { port } = app.getHttpServer().address() as AddressInfo;
  const socket: ClientSocket = io(`http://127.0.0.1:${port}`, {
    path: SOCKET_PATH,
    forceNew: true,
    reconnection: false,
    auth: { sessionId: previousId },
  });
  clients.push(socket);
  const result = new Promise<Jpeg | FailureCode>((resolve) => {
    socket.on(SocketEvent.Frame, resolve);
    socket.on(SocketEvent.Failed, resolve);
  });
  const sessionId = new Promise<string>((resolve) => socket.on(SocketEvent.Session, resolve));
  return { socket, result, sessionId };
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

  await app.get(ScenarioRunner).stop(await first.sessionId);
  expect(await connect().result).toEqual(PLACEHOLDER_FRAME);
});

it('gives each session its own id, separate from the socket id', async () => {
  const first = connect();
  const second = connect();
  const [firstId, secondId] = await Promise.all([first.sessionId, second.sessionId]);

  expect(firstId).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  expect(firstId).not.toBe(secondId);
  expect(firstId).not.toBe(first.socket.id);
});

it('stops the session of a user who leaves while it is starting', async () => {
  const runner = app.get(ScenarioRunner);
  const start = vi.spyOn(runner, 'start').mockReturnValueOnce(new Promise(() => undefined));
  const stop = vi.spyOn(runner, 'stop');
  const { socket } = connect();
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));

  socket.disconnect();

  await vi.waitFor(() => expect(stop).toHaveBeenCalledWith(start.mock.calls[0]![0]));
});

it('returns to the same session and context after a disconnect, even with no free slots', async () => {
  const first = connect();
  const sessionId = await first.sessionId;
  await connect().result;
  const manager = app.get(BrowserContextManager);
  const context = await manager.get(sessionId);
  const leave = vi.spyOn(app.get(ScenarioRunner), 'leave');

  first.socket.disconnect();
  await vi.waitFor(() => expect(leave).toHaveBeenCalledWith(sessionId));
  const returned = connect(sessionId);

  expect(await returned.sessionId).toBe(sessionId);
  expect(await returned.result).toEqual(PLACEHOLDER_FRAME);
  expect(await manager.get(sessionId)).toBe(context);
});

it('moves the session to the newest tab and keeps it when the old one disconnects', async () => {
  const leave = vi.spyOn(app.get(ScenarioRunner), 'leave');
  const oldTab = connect();
  const sessionId = await oldTab.sessionId;
  const failed = new Promise((resolve) => oldTab.socket.on(SocketEvent.Failed, resolve));
  const disconnected = new Promise((resolve) => oldTab.socket.on('disconnect', resolve));

  const newTab = connect(sessionId);

  expect(await newTab.sessionId).toBe(sessionId);
  expect(await failed).toBe(FailureCode.Replaced);
  expect(await disconnected).toBe('io server disconnect');
  expect(newTab.socket.connected).toBe(true);
  expect(leave).not.toHaveBeenCalled();
});

it('gives a new id when the requested session does not exist', async () => {
  expect(await connect('unknown').sessionId).not.toBe('unknown');
});

it('disconnects the page when the server ends its session', async () => {
  const { socket, sessionId } = connect();
  const disconnected = new Promise((resolve) => socket.on('disconnect', resolve));

  await app.get(ScenarioRunner).stop(await sessionId);

  expect(await disconnected).toBe('io server disconnect');
});
