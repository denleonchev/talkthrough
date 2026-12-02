import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test, type TestingModule } from '@nestjs/testing';
import type { Page } from 'playwright';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserContextManager } from '../browser-context/browser-context.manager';
import { CrmModule } from './crm.module';
import { CrmService, SaveOutcome } from './crm.service';

// Opening the form includes pauses for the user.
vi.setConfig({ testTimeout: 10_000 });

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
      await fetch('/api/v1/App/user');
      localStorage.loggedIn = true;
      setTimeout(show, 300);
    };
  };
  setTimeout(show, 300);
</script>`;

const openContactForm = async () => {
  await moduleRef.get(CrmService).openContacts('a');
  return moduleRef.get(CrmService).openContactForm('a');
};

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
  const label = (text, required) =>
    '<label class="control-label">' + text + (required ? ' <span class="required-sign">*</span>' : '') + '</label>';
  const cell = (name, content) => '<div class="cell" data-name="' + name + '">' + content + '</div>';
  const lists = { name: ['', 'Mr.', 'Ms.'], phoneNumber: ['Mobile', 'Office'] };
  const getCell = (element) => element.closest('.cell');
  const openList = (input) => {
    const options = lists[getCell(input).dataset.name];
    input.insertAdjacentHTML('afterend', '<div class="selectize-dropdown">' + options.map((value) =>
      '<div class="option" data-value="' + value + '" onclick="choose(this)">' + (value || '&nbsp;') + '</div>').join('') + '</div>');
  };
  const choose = (option) => {
    const { value } = option.dataset;
    getCell(option).querySelector('select').innerHTML = '<option value="' + value + '" selected>' + value + '</option>';
    option.parentElement.remove();
  };
  const form = () =>
    cell('name', label('Name', true) +
      '<select class="selectized" data-name="salutationName" style="display: none"><option value=""></option></select>' +
      '<div><div class="selectize-input" onclick="openList(this)"><input type="text"></div></div>' +
      '<input type="text" data-name="firstName" placeholder="First Name">' +
      '<input type="text" data-name="lastName" placeholder="Last Name">') +
    cell('accounts', label('Accounts') + '<input type="text" placeholder="Select">') +
    cell('emailAddress', label('Email') + '<input type="email">') +
    cell('phoneNumber', label('Phone', true) +
      '<select class="selectized" data-property-type="type" style="display: none"><option>Mobile</option></select>' +
      '<div><div class="selectize-input" onclick="openList(this)"><input type="text"></div></div>' +
      '<input type="text"><button data-property-type="optOut"></button>') +
    cell('birthday', label('Birthday') +
      '<input type="text" onkeyup="this.typed = this.value" onblur="this.value = this.typed || \\'\\'">') +
    cell('hiddenField', label('Hidden') + '<input type="text" style="display: none">') +
    cell('description', label('Description') + '<textarea onblur="this.value = this.value.slice(0, 12)"></textarea>');
  onhashchange = () => setTimeout(() => {
    const isForm = location.hash === '#Contact/create';
    document.querySelector('main').innerHTML = isForm ? form() : '<a href="#Contact/create">Create Contact</a>';
    for (const select of document.querySelectorAll('select')) {
      const options = lists[getCell(select).dataset.name];
      select.selectize = { options: Object.fromEntries(options.map((value) => [value, {}])) };
    }
  }, 200);
</script>`;

it('opens the contact form and reads its visible fields, but not the ones that link to other records', async () => {
  respond = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(contactPage);
  const page = (await manager.getPage('a'))!;
  await page.goto(process.env.ESPO_URL!);

  expect(await openContactForm()).toEqual([
    { id: 'name.salutationName', label: 'Salutation', value: '', isRequired: false, options: ['Mr.', 'Ms.'] },
    { id: 'name.firstName', label: 'First Name', value: '', isRequired: false },
    { id: 'name.lastName', label: 'Last Name', value: '', isRequired: true },
    { id: 'emailAddress', label: 'Email', value: '', isRequired: false },
    { id: 'phoneNumber.type', label: 'Phone Type', value: 'Mobile', isRequired: false, options: ['Mobile', 'Office'] },
    { id: 'phoneNumber', label: 'Phone', value: '', isRequired: true },
    { id: 'birthday', label: 'Birthday', value: '', isRequired: false },
    { id: 'description', label: 'Description', value: '', isRequired: false },
  ]);
});

it('fails to open the contacts page when the session is closed', async () => {
  await manager.close('a');

  await expect(moduleRef.get(CrmService).openContacts('a')).rejects.toThrow('Session a has no page');
});

describe('frames', () => {
  let page: Page;
  let crmService: CrmService;

  const openPage = async () => {
    respond = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(contactPage);
    page = (await manager.getPage('a'))!;
    await page.goto(process.env.ESPO_URL!);
    await page.evaluate(`
      var clicks = [];
      addEventListener('click', ({ target }) => clicks.push(target.textContent), true);
    `);
    crmService = moduleRef.get(CrmService);
  };

  it('shows a frame around each link before clicking it', async () => {
    await openPage();
    await page.evaluate(`
      var framed = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        framed.push([this.textContent, clicks.length]);
        return animate.apply(this, args);
      };
    `);

    await crmService.openContacts('a');
    expect(await page.evaluate('framed')).toEqual([['Contacts', 0]]);
    expect(await page.evaluate('clicks')).toEqual(['Contacts']);

    await crmService.openContactForm('a');
    expect(await page.evaluate('framed')).toEqual([
      ['Contacts', 0],
      ['Create Contact', 1],
    ]);
    expect(await page.evaluate('clicks')).toEqual(['Contacts', 'Create Contact']);
  });

  it('shows frames around the filled fields together, then removes them', async () => {
    await openPage();
    await openContactForm();
    const getFramed = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('input')]
          .filter((input) => getComputedStyle(input).outlineColor === 'rgb(245, 158, 11)')
          .map(({ placeholder }) => placeholder),
      );

    await crmService.fillField('a', 'name.firstName', 'Ivan');
    await crmService.fillField('a', 'name.lastName', 'Petrenko');
    expect(await getFramed()).toEqual(['First Name', 'Last Name']);

    await page.evaluate(() => Promise.all(document.getAnimations().map(({ finished }) => finished)).then(() => null));
    expect(await getFramed()).toEqual([]);
    expect(await page.locator('[style*="outline"]').count()).toBe(0);
  });

  it('still clicks and fills when a frame cannot be shown', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await openPage();
    await page.evaluate("Element.prototype.animate = () => { throw new Error('No frames'); }");

    await openContactForm();

    expect(await crmService.fillField('a', 'name.lastName', 'Petrenko')).toBe('Petrenko');
  });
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
    await openContactForm();

    expect(await crmService.fillField('a', 'name.firstName', 'Ivan')).toBe('Ivan');
    expect(await crmService.fillField('a', 'name.lastName', 'Petrenko')).toBe('Petrenko');
    expect(await crmService.fillField('a', 'emailAddress', 'ivan@ukr.net')).toBe('ivan@ukr.net');
    expect(await crmService.fillField('a', 'name.firstName', 'Peter')).toBe('Peter');
    expect(await crmService.fillField('a', 'description', 'Longer than allowed')).toBe('Longer than ');
    expect(await getValues()).toEqual({
      name: ['', 'Peter', 'Petrenko'],
      accounts: [''],
      emailAddress: ['ivan@ukr.net'],
      phoneNumber: ['', ''],
      birthday: [''],
      hiddenField: [''],
      description: ['Longer than '],
    });
  });

  it('types, changes and clears a date that the form would clear if it were pasted', async () => {
    await openContactForm();
    const birthday = page.locator('.cell[data-name="birthday"] input');
    await birthday.fill('14/05/1990');
    await birthday.blur();
    expect(await birthday.inputValue()).toBe('');

    expect(await crmService.fillField('a', 'birthday', '1990-05-14')).toBe('1990-05-14');
    expect(await birthday.inputValue()).toBe('14/05/1990');
    expect(await crmService.readContactForm('a')).toContainEqual(
      expect.objectContaining({ id: 'birthday', value: '1990-05-14' }),
    );
    expect(await crmService.fillField('a', 'birthday', '1991-04-05')).toBe('1991-04-05');
    expect(await birthday.inputValue()).toBe('05/04/1991');
    expect(await crmService.fillField('a', 'birthday', '')).toBe('');
  });

  it('chooses, changes and clears an option and ignores a value that is not in the list', async () => {
    await openContactForm();

    for (const salutation of ['Mr.', 'Ms.']) {
      expect(await crmService.fillField('a', 'name.salutationName', salutation)).toBe(salutation);
      expect(await crmService.readContactForm('a')).toContainEqual(
        expect.objectContaining({ id: 'name.salutationName', value: salutation }),
      );
    }
    expect(await crmService.fillField('a', 'name.salutationName', 'Prof."]')).toBe('Ms.');
    expect(await page.locator('.selectize-dropdown').count()).toBe(0);
    expect(await page.locator('.selectize-input').first().evaluate((input) => getComputedStyle(input).outlineColor)).toBe(
      'rgb(245, 158, 11)',
    );
    expect(await crmService.fillField('a', 'name.salutationName', '')).toBe('');
  });

  it('fills the phone and its type separately', async () => {
    await openContactForm();

    expect(await crmService.fillField('a', 'phoneNumber.type', 'Office')).toBe('Office');
    expect(await crmService.fillField('a', 'phoneNumber', '230815')).toBe('230815');
    expect(await crmService.fillField('a', 'phoneNumber.type', '')).toBe('Office');
    expect(await crmService.readContactForm('a')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'name.salutationName', value: '' }),
        expect.objectContaining({ id: 'phoneNumber.type', value: 'Office' }),
        expect.objectContaining({ id: 'phoneNumber', value: '230815' }),
      ]),
    );
  });

  it('reads the date format when logging in and types dates in it', async () => {
    respond = (request, response) => {
      if (request.url === '/api/v1/App/user') {
        const appUser = { settings: { dateFormat: 'MM/DD/YYYY' }, preferences: { dateFormat: '' } };
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(appUser));
        return;
      }
      response.writeHead(200, { 'content-type': 'text/html' }).end(request.url === '/form' ? contactPage : crmPage);
    };
    await crmService.open('a');
    await crmService.logIn('a');
    await page.goto(`${process.env.ESPO_URL}form`);
    await openContactForm();

    expect(await crmService.fillField('a', 'birthday', '1960-04-01')).toBe('1960-04-01');
    expect(await page.locator('.cell[data-name="birthday"] input').inputValue()).toBe('04/01/1960');
    expect(await crmService.readContactForm('a')).toContainEqual(
      expect.objectContaining({ id: 'birthday', value: '1960-04-01' }),
    );
  });

  it('fills the right field when the form has changed since it was read', async () => {
    const fields = await openContactForm();
    await page.evaluate(() => {
      const name = document.querySelector('.cell[data-name="name"]')!;
      name.parentElement!.append(name);
    });

    await crmService.fillField('a', fields.find(({ label }) => label === 'Email')!.id, 'ivan@ukr.net');

    expect(await getValues()).toMatchObject({ name: ['', '', ''], emailAddress: ['ivan@ukr.net'] });
  });

  it('reads nothing when the form is closed', async () => {
    expect(await crmService.readContactForm('a')).toBeNull();

    const fields = await openContactForm();
    expect(await crmService.readContactForm('a')).toEqual(fields);
  });
});

const savePage = `<body><main></main></body><script>
  const main = document.querySelector('main');
  let createdDuplicates = 0;
  let notify = (text, type) => {
    document.getElementById('notification')?.remove();
    document.body.insertAdjacentHTML('beforeend', '<div id="notification" class="alert-' + type + '">' + text + '</div>');
  };
  const cell = (name, content) =>
    '<div class="cell" data-name="' + name + '"><div class="field">' + content + '</div></div>';
  const save = async () => {
    const values = Object.fromEntries([...document.querySelectorAll('input')].map((i) => [i.name, i.value]));
    if (!values.lastName) return notify('Not valid', 'danger');
    notify('Saving...', 'warning');
    const response = await fetch('/api/v1/Contact', { method: 'POST', body: JSON.stringify(values) }).catch(() => null);
    if (response?.status === 409) return setTimeout(() => {
      document.body.insertAdjacentHTML('beforeend',
        '<div id="duplicate-modal-container-1" style="position: fixed; inset: 0; background: white">' +
        '<button data-name="save" onclick="createdDuplicates++">Create</button>' +
        '<button data-name="cancel" onclick="setTimeout(() => this.parentElement.remove(), 200)">Cancel</button></div>');
    }, 300);
    if (!response?.ok) return notify('Error', 'danger');
    const saved = await response.json();
    location.hash = '#Contact/view/1';
    setTimeout(() => {
      main.innerHTML = cell('name', saved.firstName + ' ' + saved.lastName) + cell('phoneNumber', saved.phone ? saved.phone + ' Mobile' : 'None') +
        cell('birthday', saved.birthday === '14/05/1990' ? (window.savedBirthday ?? '14 May, 1990') : 'None');
    }, 300);
  };
  main.innerHTML =
    cell('name', '<input name="firstName" data-name="firstName" type="text" placeholder="First Name">' +
      '<input name="lastName" data-name="lastName" type="text" placeholder="Last Name">') +
    cell('phoneNumber', '<select class="selectized" data-property-type="type" style="display: none">' +
      '<option>Mobile</option></select><input name="phone" type="text">') +
    cell('birthday', '<input name="birthday" type="text">') +
    '<button onclick="save()">Save</button>';
  document.querySelector('select').selectize = { options: { Mobile: {}, Office: {} } };
</script>`;

describe('saving the contact', () => {
  const SHORT_TIMEOUT_MS = 2_000;
  let page: Page;
  let crmService: CrmService;
  let saveRequests: number;
  let answerSave: (body: string, response: Parameters<RequestListener>[1]) => void;

  beforeEach(async () => {
    saveRequests = 0;
    answerSave = (body, response) => void setTimeout(() => response.end(body), 200);
    respond = (request, response) => {
      if (request.url !== '/api/v1/Contact') {
        response.writeHead(200, { 'content-type': 'text/html' }).end(savePage);
        return;
      }
      saveRequests++;
      let body = '';
      request.on('data', (chunk) => (body += chunk)).on('end', () => answerSave(body, response));
    };
    page = (await manager.getPage('a'))!;
    await page.goto(`${process.env.ESPO_URL}#Contact/create`);
    crmService = moduleRef.get(CrmService);
    await crmService.fillField('a', 'name.firstName', 'Ivan');
    await crmService.fillField('a', 'name.lastName', 'Petrenko');
    await crmService.fillField('a', 'phoneNumber', '230815');
    await crmService.fillField('a', 'birthday', '1990-05-14');
  });

  it('is saved when the contact page shows the values from the form', async () => {
    expect(await crmService.saveContact('a')).toBe(SaveOutcome.Saved);
    expect(await page.locator('.cell[data-name="name"]').innerText()).toBe('Ivan Petrenko');
    expect(saveRequests).toBe(1);
  });

  it('is saved without a phone number, although the phone type has a value', async () => {
    await crmService.fillField('a', 'phoneNumber', '');

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.Saved);
  });

  it('is unclear when the contact page shows another phone type', async () => {
    await page.evaluate("document.querySelector('select').innerHTML = '<option>Office</option>'");

    expect(await crmService.saveContact('a', 2 * SHORT_TIMEOUT_MS)).toBe(SaveOutcome.Unclear);
    expect(saveRequests).toBe(1);
  });

  it('is saved when the contact page shows the date in another order', async () => {
    await page.evaluate("window.savedBirthday = 'May 14, 1990'");

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.Saved);
  });

  it('is unclear when the contact page shows another date', async () => {
    await page.evaluate("window.savedBirthday = 'Jan 05, 1990'");

    expect(await crmService.saveContact('a', 2 * SHORT_TIMEOUT_MS)).toBe(SaveOutcome.Unclear);
    expect(saveRequests).toBe(1);
  });

  it('shows a frame around Save, then clicks it once', async () => {
    await page.evaluate(`
      var steps = [];
      const button = document.querySelector('button');
      button.animate = () => steps.push('frame');
      button.addEventListener('click', () => steps.push('click'));
    `);

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.Saved);
    expect(await page.evaluate('steps')).toEqual(['frame', 'click']);
  });

  it('ignores an error that stays on the screen from before Save', async () => {
    await page.evaluate("notify('Old error', 'danger'); notify = () => undefined;");

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.Saved);
  });

  it('is not saved when EspoCRM shows an error and sends no request', async () => {
    await crmService.fillField('a', 'name.lastName', '');

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.NotSaved);
    expect(saveRequests).toBe(0);
  });

  it('is not saved when EspoCRM answers 400', async () => {
    answerSave = (_, response) => response.writeHead(400).end();

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.NotSaved);
    expect(saveRequests).toBe(1);
  });

  it('cancels the duplicate warning, keeps the form and can save again', async () => {
    const answerNormally = answerSave;
    answerSave = (_, response) => response.writeHead(409).end();

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.NotSaved);
    expect(await page.locator('[id^="duplicate-modal-container"]').count()).toBe(0);
    expect(await page.evaluate('createdDuplicates')).toBe(0);
    expect(await page.getByPlaceholder('Last Name').inputValue()).toBe('Petrenko');
    expect(saveRequests).toBe(1);

    answerSave = answerNormally;
    expect(await crmService.saveContact('a')).toBe(SaveOutcome.Saved);
    expect(saveRequests).toBe(2);
  });

  it('is not saved when the duplicate warning cannot be closed', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await page.evaluate('setTimeout = () => undefined');
    answerSave = (_, response) => response.writeHead(409).end();

    expect(await crmService.saveContact('a')).toBe(SaveOutcome.NotSaved);
    expect(saveRequests).toBe(1);
  });

  it.each<[string, typeof answerSave]>([
    ['EspoCRM answers 500', (_, response) => response.writeHead(500).end()],
    ['EspoCRM does not answer in time', () => undefined],
    ['the contact page shows another value', (body, response) => response.end(body.replace('230815', '30815'))],
    ['the contact page shows a longer name', (body, response) => response.end(body.replace('Ivan', 'Ivanna'))],
    ['the browser closes after the click', () => void manager.close('a')],
  ])('is unclear when %s, and does not click Save again', async (_, answer) => {
    answerSave = answer;

    expect(await crmService.saveContact('a', SHORT_TIMEOUT_MS)).toBe(SaveOutcome.Unclear);
    expect(saveRequests).toBe(1);
    await manager.close('a');
  });

  it.each([
    ['the form is closed', "location.hash = '#Contact'"],
    ['the Save button is disabled', "document.querySelector('button').disabled = true"],
  ])('fails without saving when %s', async (_, change) => {
    await page.evaluate(change);

    await expect(crmService.saveContact('a', SHORT_TIMEOUT_MS)).rejects.toThrow();
    expect(saveRequests).toBe(0);
  });
});
