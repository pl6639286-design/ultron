import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMemoriesFromMessage,
  makeConversationTitle,
  mergeExtractedMemories,
  selectRelevantMemories,
} from './memoryEngine';

test('extractMemoriesFromMessage captures name, location, language, and remember facts', () => {
  const result = extractMemoriesFromMessage(
    'My name is Rohan, I live in Pune, reply in Hindi, and remember that I prefer concise bullet-free replies.'
  );
  assert.ok(result.some((m) => m.key === 'user_name' && /Rohan/.test(m.content)));
  assert.ok(result.some((m) => m.key === 'user_location' && /Pune/.test(m.content)));
  assert.ok(result.some((m) => m.key === 'preferred_language' && /Hindi/i.test(m.content)));
  assert.ok(result.some((m) => m.category === 'instruction'));
});

test('mergeExtractedMemories deduplicates identical facts and updates changed ones', () => {
  const first = mergeExtractedMemories([], [{ category: 'profile', key: 'user_name', content: "User's name is Rohan." }], 100);
  assert.equal(first.changed.length, 1);

  const dup = mergeExtractedMemories(first.next, [{ category: 'profile', key: 'user_name', content: "User's name is Rohan." }], 200);
  assert.equal(dup.changed.length, 0);

  const upd = mergeExtractedMemories(dup.next, [{ category: 'profile', key: 'user_name', content: "User's name is Kabir." }], 300);
  assert.equal(upd.changed.length, 1);
  assert.equal(upd.next[0].content, "User's name is Kabir.");
});

test('selectRelevantMemories prioritizes profile and query-matching memories within budget', () => {
  const memories = [
    { id: '1', category: 'fact' as const, key: 'dog', content: 'User has a golden retriever named Max.', source: 'manual' as const, updatedAtMs: 10 },
    { id: '2', category: 'profile' as const, key: 'user_name', content: "User's name is Priya.", source: 'auto' as const, updatedAtMs: 5 },
    { id: '3', category: 'fact' as const, key: 'coffee', content: 'User likes iced coffee.', source: 'manual' as const, updatedAtMs: 15 },
  ];
  const picked = selectRelevantMemories(memories, 'How is my dog doing?', 2, 300);
  assert.equal(picked.length, 2);
  assert.ok(picked.some((m) => m.key === 'dog'));
  assert.ok(picked.some((m) => m.key === 'user_name'));
});

test('makeConversationTitle trims long text cleanly', () => {
  assert.equal(makeConversationTitle('  Hello   world  '), 'Hello world');
  const long = makeConversationTitle('This is a very long first user prompt that should be trimmed neatly at the end');
  assert.ok(long.length <= 48);
  assert.ok(long.endsWith('...'));
});
