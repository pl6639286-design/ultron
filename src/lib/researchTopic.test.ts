import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyResearchTopic, groupConversationsByDate } from './researchTopic.ts';

test('classifyResearchTopic detects biotech / DNA topics', () => {
  assert.equal(classifyResearchTopic('Explain CRISPR DNA editing mechanisms').kind, 'biotech');
  assert.equal(classifyResearchTopic('protein folding research').kind, 'biotech');
});

test('classifyResearchTopic detects quantum / physics topics', () => {
  assert.equal(classifyResearchTopic('quantum entanglement simulation').kind, 'quantum');
  assert.equal(classifyResearchTopic('black hole event horizon gravity').kind, 'quantum');
});

test('classifyResearchTopic detects quantitative / metrics topics', () => {
  assert.equal(classifyResearchTopic('compare stock market growth and revenue data').kind, 'metrics');
});

test('classifyResearchTopic detects software / systems topics', () => {
  assert.equal(classifyResearchTopic('design a scalable API server architecture with Docker').kind, 'systems');
  assert.equal(classifyResearchTopic('debug react deploy on vercel').kind, 'systems');
});

test('classifyResearchTopic defaults to neural synthesis for AI/general queries', () => {
  assert.equal(classifyResearchTopic('how do transformer attention heads learn?').kind, 'neural');
  assert.equal(classifyResearchTopic('summarize my research plan').kind, 'neural');
});

test('groupConversationsByDate groups threads into ChatGPT-style buckets', () => {
  const now = new Date('2026-12-25T15:00:00Z').getTime();
  const oneDay = 86_400_000;
  const groups = groupConversationsByDate(
    [
      { id: '1', updatedAtMs: now - 10_000 },
      { id: '2', updatedAtMs: now - oneDay },
      { id: '3', updatedAtMs: now - 4 * oneDay },
      { id: '4', updatedAtMs: now - 20 * oneDay },
    ],
    now
  );

  assert.deepEqual(
    groups.map((g) => [g.label, g.items.map((x) => x.id)]),
    [
      ['Today', ['1']],
      ['Yesterday', ['2']],
      ['Previous 7 Days', ['3']],
      ['Older', ['4']],
    ]
  );
});
