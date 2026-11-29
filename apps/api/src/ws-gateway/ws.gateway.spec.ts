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
import { afterEach, beforeEach, expect, it, type MockInstance, vi } from 'vitest';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { CrmService } from '../crm/crm.service';
import { ScenarioRunner } from '../scenario/scenario.runner';
import { ScreencastService } from '../screencast/screencast.service';
import { WsGatewayModule } from './ws-gateway.module';

const isJpeg = (frame: unknown) => Buffer.isBuffer(frame) && frame.readUInt16BE(0) === 0xffd8;

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: INestApplication;
let clients: ClientSocket[];
let logIn: MockInstance<CrmService['logIn']>;

const connect = (previousId?: string, { autoConfirm = true } = {}) => {
  const { port } = app.getHttpServer().address() as AddressInfo;
  const socket: ClientSocket = io(`http://127.0.0.1:${port}`, {
    path: SOCKET_PATH,
    forceNew: true,
    reconnection: false,
    auth: { sessionId: previousId },
  });
  clients.push(socket);
  const frames: Jpeg[] = [];
  const confirms: (() => void)[] = [];
  const result = new Promise<Jpeg | FailureCode>((resolve) => {
    socket.on(SocketEvent.Frame, (jpeg, confirm) => {
      frames.push(jpeg);
      if (autoConfirm) confirm();
      else confirms.push(confirm);
      resolve(jpeg);
    });
    socket.on(SocketEvent.Failed, resolve);
  });
  const sessionId = new Promise<string>((resolve) => socket.on(SocketEvent.Session, resolve));
  return { socket, result, sessionId, frames, confirms };
};

beforeEach(async () => {
  clients = [];
  const moduleRef = await Test.createTestingModule({ imports: [WsGatewayModule] }).compile();
  vi.spyOn(moduleRef.get(CrmService), 'open').mockImplementation(async (sessionId) => {
    const page = await moduleRef.get(BrowserContextManager).getPage(sessionId);
    await page!.setContent(`<h1>${sessionId}</h1>`);
  });
  logIn = vi.spyOn(moduleRef.get(CrmService), 'logIn').mockResolvedValue();
  app = moduleRef.createNestApplication({ logger: false });
  await app.listen(0, '127.0.0.1');
});

afterEach(async () => {
  for (const client of clients) client.disconnect();
  await app.close();
});

it('sends a picture to two sessions and turns the third away until a slot is free', async () => {
  const first = connect();
  expect(await first.result).toSatisfy(isJpeg);
  expect(await connect().result).toSatisfy(isJpeg);
  expect(await connect().result).toBe(FailureCode.Busy);

  await app.get(ScenarioRunner).stop(await first.sessionId);
  expect(await connect().result).toSatisfy(isJpeg);
});

it('logs in only after the screencast has started', async () => {
  let finishStart!: () => void;
  const start = vi
    .spyOn(app.get(ScreencastService), 'start')
    .mockReturnValueOnce(new Promise((resolve) => (finishStart = () => resolve(async () => undefined))));
  const { sessionId } = connect();
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  expect(logIn).not.toHaveBeenCalled();

  finishStart();
  await vi.waitFor(async () => expect(logIn).toHaveBeenCalledWith(await sessionId));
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
  expect(await returned.result).toSatisfy(isJpeg);
  expect(await manager.get(sessionId)).toBe(context);
  expect(logIn.mock.calls.filter(([id]) => id === sessionId)).toHaveLength(1);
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

it('tells the page why its session could not start', async () => {
  vi.mocked(app.get(CrmService).open).mockRejectedValueOnce(new Error('no CRM'));
  const { socket, result } = connect();
  const disconnected = new Promise((resolve) => socket.on('disconnect', resolve));

  expect(await result).toBe(FailureCode.CrmUnavailable);
  expect(await disconnected).toBe('io server disconnect');
});

it('tells only the page of the session that its login failed', async () => {
  const other = connect();
  await other.result;
  const otherFailed = vi.fn();
  other.socket.on(SocketEvent.Failed, otherFailed);
  logIn.mockRejectedValueOnce(new Error('no login'));
  const { socket } = connect();
  const failed = new Promise((resolve) => socket.on(SocketEvent.Failed, resolve));
  const disconnected = new Promise((resolve) => socket.on('disconnect', resolve));

  expect(await failed).toBe(FailureCode.LoginFailed);
  expect(await disconnected).toBe('io server disconnect');
  expect(otherFailed).not.toHaveBeenCalled();
  expect(other.socket.connected).toBe(true);
});

it('sends each session a picture of its own page', async () => {
  const first = connect();
  const second = connect();

  expect(await first.result).not.toEqual(await second.result);
});

it('shows what changed on the page while the user was away', async () => {
  const first = connect();
  const before = await first.result;
  const sessionId = await first.sessionId;
  const manager = app.get(BrowserContextManager);
  const context = await manager.get(sessionId);
  const page = context!.pages()[0]!;
  const leave = vi.spyOn(app.get(ScenarioRunner), 'leave');

  first.socket.disconnect();
  await vi.waitFor(() => expect(leave).toHaveBeenCalledWith(sessionId));
  await page.evaluate(() => (document.body.textContent = 'Changed while away'));
  const after = await connect(sessionId).result;

  expect(after).toSatisfy(isJpeg);
  expect(after).not.toEqual(before);
  expect(await manager.get(sessionId)).toBe(context);
  expect(context!.pages()).toEqual([page]);
  expect(await page.locator('body').innerText()).toBe('Changed while away');
});

it('keeps the session when its picture could not be taken', async () => {
  vi.spyOn(app.get(ScreencastService), 'start').mockRejectedValueOnce(new Error('no picture'));
  const failed = connect();
  const disconnected = new Promise((resolve) => failed.socket.on('disconnect', resolve));
  const sessionId = await failed.sessionId;
  await disconnected;
  expect(logIn).toHaveBeenCalledWith(sessionId);

  const returned = connect(sessionId);
  expect(await returned.sessionId).toBe(sessionId);
  expect(await returned.result).toSatisfy(isJpeg);
});

const repaint = async (sessionId: string) => {
  const page = (await app.get(BrowserContextManager).getPage(sessionId))!;
  for (const color of ['blue', 'green', 'black', 'white']) {
    await page.evaluate((value) => (document.body.style.background = value), color);
    await page.waitForTimeout(100);
  }
};

it('pauses the stream until the page confirms the frames it was sent', async () => {
  const { result, sessionId, frames, confirms, socket } = connect(undefined, { autoConfirm: false });
  await result;
  await repaint(await sessionId);
  const held = frames.length;
  await repaint(await sessionId);
  expect(frames.length).toBe(held);

  socket.on(SocketEvent.Frame, (_, confirm) => confirm());
  for (const confirm of confirms) confirm();
  await repaint(await sessionId);
  expect(frames.length).toBeGreaterThan(held);
});

it('keeps sending frames when one could not be delivered', async () => {
  const client = connect();
  await client.result;
  const onFrame = vi.fn().mockRejectedValue(new Error('not confirmed'));

  const stop = await app.get(ScreencastService).start(await client.sessionId, onFrame);
  await repaint(await client.sessionId);
  expect(onFrame.mock.calls.length).toBeGreaterThan(3);

  await stop();
  onFrame.mockClear();
  await repaint(await client.sessionId);
  expect(onFrame).not.toHaveBeenCalled();
});

it('stops the screencast when the user disconnects', async () => {
  const stop = vi.fn(async () => undefined);
  const start = vi.spyOn(app.get(ScreencastService), 'start').mockResolvedValueOnce(stop);
  const { socket } = connect();
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));

  socket.disconnect();
  await vi.waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
});

it('stops the screencast if the user leaves while it is starting', async () => {
  let finishStart!: () => void;
  const stop = vi.fn(async () => undefined);
  const start = vi
    .spyOn(app.get(ScreencastService), 'start')
    .mockReturnValueOnce(new Promise((resolve) => (finishStart = () => resolve(stop))));
  const leave = vi.spyOn(app.get(ScenarioRunner), 'leave');
  const { socket } = connect();
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));

  socket.disconnect();
  await vi.waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
  finishStart();
  await vi.waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
});
