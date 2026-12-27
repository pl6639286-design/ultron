import assert from 'node:assert/strict';
import test from 'node:test';
import { detectIslandEmotion, getIslandMotionProfile } from './islandMotion';

test('detectIslandEmotion prioritizes live listening, thinking, and errors', () => {
  assert.equal(
    detectIslandEmotion({ phase: 'listening', isListening: true, isThinking: false, isSpeaking: false }),
    'listening'
  );
  assert.equal(
    detectIslandEmotion({ phase: 'thinking', isListening: false, isThinking: true, isSpeaking: false }),
    'thinking'
  );
  assert.equal(
    detectIslandEmotion({
      phase: 'idle',
      isListening: false,
      isThinking: false,
      isSpeaking: false,
      hasError: true,
    }),
    'alert'
  );
});

test('detectIslandEmotion matches casual Hinglish talking style tones', () => {
  assert.equal(
    detectIslandEmotion({
      phase: 'speaking',
      isListening: false,
      isThinking: false,
      isSpeaking: true,
      text: 'Haan ji, batao kya kar rahe ho?',
    }),
    'warm'
  );
  assert.equal(
    detectIslandEmotion({
      phase: 'speaking',
      isListening: false,
      isThinking: false,
      isSpeaking: true,
      text: 'Haha, bilkul mast plan hai',
    }),
    'playful'
  );
  assert.equal(
    detectIslandEmotion({
      phase: 'idle',
      isListening: false,
      isThinking: false,
      isSpeaking: false,
      text: 'Done! Chrome open ho gaya',
    }),
    'focused'
  );
  assert.equal(
    detectIslandEmotion({
      phase: 'speaking',
      isListening: false,
      isThinking: false,
      isSpeaking: true,
      text: 'Badhiya! Chalo shuru karte hain!',
    }),
    'excited'
  );
});

test('getIslandMotionProfile returns complete visual timing metadata', () => {
  const calm = getIslandMotionProfile({
    phase: 'idle',
    isListening: false,
    isThinking: false,
    isSpeaking: false,
  });
  assert.equal(calm.emotion, 'calm');
  assert.equal(calm.barMultipliers.length, 5);
  assert.ok(calm.barSpeedMs > 0);
});
