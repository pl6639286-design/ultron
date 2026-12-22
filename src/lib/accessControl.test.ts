import assert from 'node:assert/strict';
import test from 'node:test';
import { isEmailAllowed, parseAllowedEmails } from './accessControl';

test('parseAllowedEmails defaults to authorized owner Gmails when unset', () => {
  assert.deepEqual(parseAllowedEmails(''), ['stytufut@gmail.com', 'pl6639286@gmail.com']);
  assert.deepEqual(parseAllowedEmails(undefined), ['stytufut@gmail.com', 'pl6639286@gmail.com']);
});

test('parseAllowedEmails supports future comma-separated allowlist', () => {
  assert.deepEqual(
    parseAllowedEmails('Stytufut@gmail.com, friend@example.com,  invalid '),
    ['stytufut@gmail.com', 'friend@example.com']
  );
});

test('isEmailAllowed matches case-insensitively and rejects others', () => {
  const list = parseAllowedEmails('stytufut@gmail.com');
  assert.equal(isEmailAllowed('STYTUFUT@GMAIL.COM', list), true);
  assert.equal(isEmailAllowed('other@gmail.com', list), false);
  assert.equal(isEmailAllowed(null, list), false);
});
