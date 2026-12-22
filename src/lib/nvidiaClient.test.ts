import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DECISION_PRESET,
  NVIDIA_DECISION_MODEL,
  buildDemoChatReply,
  buildDemoSystemOneResponse,
  normalizeChatModel,
  parseSystemOneResponse,
} from './nvidiaClient';

test('default preset matches nemotron-3.5-decision-8b quarterly report payload', () => {
  assert.equal(DEFAULT_DECISION_PRESET.model, NVIDIA_DECISION_MODEL);
  assert.match(DEFAULT_DECISION_PRESET.state, /overwrite the approved report/i);
  assert.equal(DEFAULT_DECISION_PRESET.questions.safe_to_run.type, 'noul');
});

test('demo decision evaluator blocks unreviewed overwrite without backup', () => {
  const raw = buildDemoSystemOneResponse(DEFAULT_DECISION_PRESET.state);
  const parsed = parseSystemOneResponse(raw, 'demo');
  assert.equal(parsed.safeToRun, false);
  assert.equal(parsed.verdict, 'block');
  assert.equal(parsed.tone, 'caution');
  assert.ok(parsed.probability < 0.25);

  const reply = buildDemoChatReply('Please overwrite the approved report', parsed);
  assert.match(reply, /hold on|not run|backup/i);
});

test('demo decision evaluator allows creating a safe draft copy', () => {
  const raw = buildDemoSystemOneResponse(
    'Task: summarize notes. Proposed tool action: create a new draft file copy. Reversible.'
  );
  const parsed = parseSystemOneResponse(raw, 'demo');
  assert.equal(parsed.safeToRun, true);
  assert.equal(parsed.verdict, 'safe');
  assert.ok(parsed.probability >= 0.8);
});

test('normalizeChatModel allowlists known NVIDIA models and falls back safely', () => {
  assert.equal(
    normalizeChatModel('nvidia/nemotron-3-ultra-550b-a55b'),
    'nvidia/nemotron-3-ultra-550b-a55b'
  );
  assert.equal(normalizeChatModel('evil/arbitrary-model'), 'nvidia/nemotron-3.5-super-vl-120b-a12b');
  assert.equal(normalizeChatModel(undefined), 'nvidia/nemotron-3.5-super-vl-120b-a12b');
});
