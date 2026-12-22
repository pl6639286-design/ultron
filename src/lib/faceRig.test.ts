import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpeechSchedule,
  createBlinkState,
  estimateSpeechDurationMs,
  sampleSpeechSchedule,
  stepBlinkState,
  triggerBlink,
} from './faceRig';

test('blink state machine closes, holds, opens, and returns to open', () => {
  let state = createBlinkState(50);
  state = stepBlinkState(state, 60, 'warm', 'idle', () => 0.5);
  assert.equal(state.phase, 'closing');

  // advance through close
  state = stepBlinkState(state, 80, 'warm', 'idle', () => 0.5);
  assert.equal(state.phase, 'hold');
  assert.equal(state.progress, 1);

  // advance through hold
  state = stepBlinkState(state, 60, 'warm', 'idle', () => 0.5);
  assert.equal(state.phase, 'opening');

  // advance through opening (clamped dtMs max 120ms, so two steps complete 148ms)
  state = stepBlinkState(state, 100, 'warm', 'idle', () => 0.5);
  state = stepBlinkState(state, 80, 'warm', 'idle', () => 0.5);
  assert.equal(state.phase, 'open');
  assert.equal(state.progress, 0);
  assert.ok(state.nextBlinkInMs > 0);
});

test('triggerBlink transitions an open state straight to closing', () => {
  const initial = createBlinkState(4000);
  const triggered = triggerBlink(initial);
  assert.equal(triggered.phase, 'closing');
});

test('speech schedule produces natural mouth openness and non-zero duration', () => {
  const schedule = buildSpeechSchedule('Hello, Jarvis!');
  assert.ok(schedule.length > 5);
  const totalMs = estimateSpeechDurationMs(schedule);
  assert.ok(totalMs > 400);

  const vowelFrame = sampleSpeechSchedule(schedule, 80);
  assert.ok(vowelFrame.open > 0.2);

  const doneFrame = sampleSpeechSchedule(schedule, totalMs + 50);
  assert.equal(doneFrame.open, 0);
});

test('empty speech schedule closes the mouth', () => {
  const schedule = buildSpeechSchedule('   ');
  assert.equal(schedule.length, 0);
  assert.equal(sampleSpeechSchedule(schedule, 100).open, 0);
});
