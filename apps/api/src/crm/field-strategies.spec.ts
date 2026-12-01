import { expect, it } from 'vitest';
import { getFieldStrategy } from './field-strategies';

it('converts dates between our format, the form and the saved page', () => {
  const strategy = getFieldStrategy('birthday');

  expect(strategy.parseFormText('05/04/1990')).toBe('1990-04-05');
  expect(strategy.formatForSavedPage('1990-04-05')).toBe('05 Apr, 1990');
  expect(strategy.formatForSavedPage('1978-12-31')).toBe('31 Dec, 1978');
});

it('keeps an empty or unexpected date as it is', () => {
  const strategy = getFieldStrategy('birthday');

  for (const text of ['', '5 April']) {
    expect(strategy.parseFormText(text)).toBe(text);
    expect(strategy.formatForSavedPage(text)).toBe(text);
  }
});

it('does not change text that looks like a date in other fields', () => {
  const strategy = getFieldStrategy('description');

  expect(strategy.parseFormText('05/04/1990')).toBe('05/04/1990');
  expect(strategy.formatForSavedPage('1990-04-05')).toBe('1990-04-05');
});
