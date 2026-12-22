import assert from 'node:assert/strict';
import test from 'node:test';
import { isEmailAllowed, parseAllowedEmails } from './accessControl';

test('parseAllowedEmails returns empty list by default so any verified Google account can sign in', () => {
  assert.deepEqual(parseAllowedEmails(''), []);
  assert.deepEqual(parseAllowedEmails(undefined), []);
});

test('isEmailAllowed allows any valid email when allowlist is empty', () => {
  assert.equal(isEmailAllowed('anyone@gmail.com', []), true);
  assert.equal(isEmailAllowed('stytufut@gmail.com', []), true);
  assert.equal(isEmailAllowed(null, []), false);
  assert.equal(isEmailAllowed('not-an-email', []), false);
});

test('parseAllowedEmails and isEmailAllowed still support an optional comma-separated allowlist', () => {
  const list = parseAllowedEmails('Stytufut@gmail.com, friend@example.com,  invalid ');
  assert.deepEqual(list, ['stytufut@gmail.com', 'friend@example.com']);
  assert.equal(isEmailAllowed('STYTUFUT@GMAIL.COM', list), true);
  assert.equal(isEmailAllowed('other@gmail.com', list), false);
});
