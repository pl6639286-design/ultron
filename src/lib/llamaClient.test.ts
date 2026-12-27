import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLocalHumanSystemPrompt,
  formatModelSize,
  normalizeOllamaUrl,
  pickPreferredLlamaModel,
} from './llamaClient';

test('normalizeOllamaUrl accepts only localhost origins', () => {
  assert.equal(normalizeOllamaUrl('http://127.0.0.1:11434/api/tags'), 'http://127.0.0.1:11434');
  assert.equal(normalizeOllamaUrl('http://localhost:11434'), 'http://localhost:11434');
  assert.equal(normalizeOllamaUrl('https://example.com'), null);
});

test('pickPreferredLlamaModel selects best installed llama model or saved preference', () => {
  const models = [{ name: 'mistral:7b' }, { name: 'llama3.2:3b' }, { name: 'qwen2.5:7b' }];
  assert.equal(pickPreferredLlamaModel(models), 'llama3.2:3b');
  assert.equal(pickPreferredLlamaModel(models, 'mistral:7b'), 'mistral:7b');
  assert.equal(pickPreferredLlamaModel([]), '');
});

test('formatModelSize formats bytes neatly', () => {
  assert.equal(formatModelSize(2 * 1024 * 1024 * 1024), '2.0 GB');
  assert.equal(formatModelSize(512 * 1024 * 1024), '512 MB');
  assert.equal(formatModelSize(undefined), '');
});

test('buildLocalHumanSystemPrompt discourages sir/boss spam', () => {
  const p = buildLocalHumanSystemPrompt(true, ['Likes Hinglish']);
  assert.match(p, /Do NOT say "sir" or "boss"/i);
  assert.match(p, /Likes Hinglish/);
});
