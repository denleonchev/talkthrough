import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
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
  moduleRef = await Test.createTestingModule({ imports: [EventEmitterModule.forRoot(), CrmModule] }).compile();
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

const crmPage = `<body></body><script>
  const menu = '<ul><li data-name="Contact"><a href="#Contact">Contacts</a></li></ul>';
  const show = () => {
    document.body.innerHTML = localStorage.loggedIn ? menu : '<button id="btn-login">Log in</button>';
    const button = document.getElementById('btn-login');
    if (button) button.onclick = async () => {
      await fetch('/login', { method: 'POST' });
      localStorage.loggedIn = true;
      setTimeout(show, 300);
    };
  };
  setTimeout(show, 300);
</script>`;

it('opens the login page, then logs in to each session separately', async () => {
  let logins = 0;
  respond = (request, response) => {
    if (request.url === '/login') logins++;
    response.writeHead(200, { 'content-type': 'text/html' }).end(crmPage);
  };
  await manager.create('b');

  for (const sessionId of ['a', 'b']) {
    const loginsBefore = logins;
    await moduleRef.get(CrmService).open(sessionId);
    const page = await manager.getPage(sessionId);
    expect(page!.url()).toBe(process.env.ESPO_URL);
    expect(await page!.locator('#btn-login').isVisible()).toBe(true);
    expect(logins).toBe(loginsBefore);

    await moduleRef.get(CrmService).logIn(sessionId);
    expect(await page!.getByText('Contacts').isVisible()).toBe(true);
  }
  expect(logins).toBe(2);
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
