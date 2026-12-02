import { expect, it } from 'vitest';
import { getFieldStrategy, isSupportedDateFormat } from './field-strategies';

const DAY_FIRST = { dateFormat: 'DD/MM/YYYY' };

it('converts dates between our format, the form and the saved page', () => {
  const strategy = getFieldStrategy('birthday');

  expect(strategy.parseFormText('05/04/1990', DAY_FIRST)).toBe('1990-04-05');
  expect(strategy.formatForSavedPage('1990-04-05')).toBe('05 Apr, 1990');
  expect(strategy.formatForSavedPage('1978-12-31')).toBe('31 Dec, 1978');
});

it.each([
  ['MM/DD/YYYY', '04/01/1960'],
  ['DD.MM.YYYY', '01.04.1960'],
  ['YYYY-MM-DD', '1960-04-01'],
])('reads a date in the %s format from the form', (dateFormat, text) => {
  expect(getFieldStrategy('birthday').parseFormText(text, { dateFormat })).toBe('1960-04-01');
});

it('keeps an empty or unexpected date as it is', () => {
  const strategy = getFieldStrategy('birthday');

  for (const text of ['', '5 April', '1960-04-01']) {
    expect(strategy.parseFormText(text, DAY_FIRST)).toBe(text);
    expect(strategy.formatForSavedPage(text)).toBe(text === '1960-04-01' ? '01 Apr, 1960' : text);
  }
});

it('does not change text that looks like a date in other fields', () => {
  const strategy = getFieldStrategy('description');

  expect(strategy.parseFormText('05/04/1990', DAY_FIRST)).toBe('05/04/1990');
  expect(strategy.formatForSavedPage('1990-04-05')).toBe('1990-04-05');
});

it.each([
  ['MM/DD/YYYY', true],
  ['DD.MM.YYYY', true],
  ['YYYY-MM-DD', true],
  ['DD MMM YYYY', false],
  ['MM/DD/YY', false],
  ['', false],
])('supports the date format %j: %j', (dateFormat, isSupported) => {
  expect(isSupportedDateFormat(dateFormat)).toBe(isSupported);
});
