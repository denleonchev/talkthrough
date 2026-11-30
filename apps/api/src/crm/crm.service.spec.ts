import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Page } from 'playwright';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const contactPage = `<body>
  <ul><li data-name="Contact"><a href="#Contact">Contacts</a></li></ul>
  <main></main>
</body><script>
  let formsOpened = 0;
  const label = (text, required) =>
    '<label class="control-label">' + text + (required ? ' <span class="required-sign">*</span>' : '') + '</label>';
  const cell = (name, content) => '<div class="cell" data-name="' + name + '">' + content + '</div>';
  const form = () =>
    cell('name', label('Name', true) +
      '<div class="selectize-input"><input type="text"></div>' +
      '<input type="text" data-name="firstName" placeholder="First Name">' +
      '<input type="text" data-name="lastName" placeholder="Last Name">') +
    cell('accounts', label('Accounts') + '<input type="text" placeholder="Select">') +
    cell('emailAddress', label('Email') + '<input type="email">') +
    cell('birthday', label('Birthday') + '<input type="text">') +
    cell('hiddenField', label('Hidden') + '<input type="text" style="display: none">') +
    cell('description', label('Description') + '<textarea onblur="this.value = this.value.slice(0, 12)"></textarea>');
  onhashchange = () => setTimeout(() => {
    const isForm = location.hash === '#Contact/create';
    if (isForm) formsOpened++;
    document.querySelector('main').innerHTML = isForm ? form() : '<a href="#Contact/create">Create Contact</a>';
  }, 200);
</script>`;

it('opens the contact form and reads its visible fields, but not the ones that link to other records', async () => {
  respond = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(contactPage);
  const page = (await manager.getPage('a'))!;
  await page.goto(process.env.ESPO_URL!);

  expect(await moduleRef.get(CrmService).openContactForm('a')).toEqual({
    wasOpen: false,
    fields: [
      { id: 'name.firstName', label: 'First Name', value: '', isRequired: false },
      { id: 'name.lastName', label: 'Last Name', value: '', isRequired: true },
      { id: 'emailAddress', label: 'Email', value: '', isRequired: false },
      { id: 'description', label: 'Description', value: '', isRequired: false },
    ],
  });
});

it('keeps an open contact form and the values in it', async () => {
  respond = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(contactPage);
  const page = (await manager.getPage('a'))!;
  await page.goto(process.env.ESPO_URL!);
  const crmService = moduleRef.get(CrmService);
  const { fields } = await crmService.openContactForm('a');
  const lastName = page.getByRole('textbox', { name: 'Last Name' });
  await lastName.fill('Petrenko');

  expect(await crmService.openContactForm('a')).toEqual({
    wasOpen: true,
    fields: fields.map((field) => (field.label === 'Last Name' ? { ...field, value: 'Petrenko' } : field)),
  });
  expect(await lastName.inputValue()).toBe('Petrenko');
  expect(await page.evaluate('formsOpened')).toBe(1);
});

it('fails to open the contact form when the session is closed', async () => {
  await manager.close('a');

  await expect(moduleRef.get(CrmService).openContactForm('a')).rejects.toThrow('Session a has no page');
});

describe('filling in the contact form', () => {
  let page: Page;
  let crmService: CrmService;

  beforeEach(async () => {
    respond = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(contactPage);
    page = (await manager.getPage('a'))!;
    await page.goto(process.env.ESPO_URL!);
    crmService = moduleRef.get(CrmService);
  });

  const getValues = () =>
    page.locator('.cell').evaluateAll((cells) =>
      Object.fromEntries(
        cells.map((cell) => [
          (cell as HTMLElement).dataset.name,
          [...cell.querySelectorAll<HTMLInputElement>('input, textarea')].map(({ value }) => value),
        ]),
      ),
    );

  it('fills fields by their ids and returns the values on the screen', async () => {
    await crmService.openContactForm('a');

    expect(await crmService.fillField('a', 'name.firstName', 'Ivan')).toBe('Ivan');
    expect(await crmService.fillField('a', 'name.lastName', 'Petrenko')).toBe('Petrenko');
    expect(await crmService.fillField('a', 'emailAddress', 'ivan@ukr.net')).toBe('ivan@ukr.net');
    expect(await crmService.fillField('a', 'name.firstName', 'Peter')).toBe('Peter');
    expect(await crmService.fillField('a', 'description', 'Longer than allowed')).toBe('Longer than ');
    expect(await getValues()).toEqual({
      name: ['', 'Peter', 'Petrenko'],
      accounts: [''],
      emailAddress: ['ivan@ukr.net'],
      birthday: [''],
      hiddenField: [''],
      description: ['Longer than '],
    });
  });

  it('fills the right field when the form has changed since it was read', async () => {
    const { fields } = await crmService.openContactForm('a');
    await page.evaluate(() => {
      const name = document.querySelector('.cell[data-name="name"]')!;
      name.parentElement!.append(name);
    });

    await crmService.fillField('a', fields.find(({ label }) => label === 'Email')!.id, 'ivan@ukr.net');

    expect(await getValues()).toMatchObject({ name: ['', '', ''], emailAddress: ['ivan@ukr.net'] });
  });

  it('reads nothing when the form is closed', async () => {
    expect(await crmService.readContactForm('a')).toBeNull();

    const { fields } = await crmService.openContactForm('a');
    expect(await crmService.readContactForm('a')).toEqual(fields);
  });
});
