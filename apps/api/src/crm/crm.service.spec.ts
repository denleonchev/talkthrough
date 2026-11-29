import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { CrmModule } from './crm.module';
import { CrmService } from './crm.service';

let moduleRef: TestingModule;
let manager: BrowserContextManager;
let server: Server;
let respond: RequestListener;
const logError = vi.spyOn(Logger.prototype, 'error');

beforeEach(async () => {
  server = createServer((request, response) => respond(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  vi.stubEnv('ESPO_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  moduleRef = await Test.createTestingModule({ imports: [CrmModule] }).compile();
  moduleRef.useLogger(false);
  await moduleRef.init();
  manager = moduleRef.get(BrowserContextManager);
  await manager.create('a');
  logError.mockClear();
});

afterEach(async () => {
  await moduleRef.close();
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

it("waits for the login page in the session's page", async () => {
  respond = (_, response) =>
    response.writeHead(200, { 'content-type': 'text/html' }).end(`<script>
      setTimeout(() => (document.body.innerHTML = '<button id="btn-login">Log in</button>'), 300);
    </script>`);

  await moduleRef.get(CrmService).open('a');

  const page = await manager.getPage('a');
  expect(page!.url()).toBe(process.env.ESPO_URL);
  expect(await page!.locator('#btn-login').isVisible()).toBe(true);
});

it('fails and logs the error when EspoCRM is unavailable', async () => {
  respond = (_, response) => response.writeHead(503).end('<button id="btn-login">Log in</button>');

  await expect(moduleRef.get(CrmService).open('a')).rejects.toThrow('EspoCRM answered 503');
  expect(logError).toHaveBeenCalledTimes(1);
});

it('logs no error when the session closes while EspoCRM is loading', async () => {
  const requested = new Promise<void>((resolve) => (respond = () => resolve()));
  const failed = expect(moduleRef.get(CrmService).open('a')).rejects.toThrow();
  await requested;

  await manager.close('a');

  await failed;
  expect(logError).not.toHaveBeenCalled();
});
