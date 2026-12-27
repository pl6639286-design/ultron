import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildModeConfirmationReply,
  detectModeCommand,
  isScreenQuery,
} from './assistantMode';

test('detectModeCommand recognizes English talk mode commands', () => {
  const a = detectModeCommand('Ultron, change your mode in talking');
  assert.equal(a.targetMode, 'talk');
  assert.equal(a.isPureSwitch, true);

  const b = detectModeCommand('talk mode');
  assert.equal(b.targetMode, 'talk');
  assert.equal(b.isPureSwitch, true);
});

test('detectModeCommand recognizes chat-to-talk transition phrases in Hindi and Hinglish', () => {
  const a = detectModeCommand('चैट मोड से टॉक मोड में बातचीत करने के लिए कन्वर्ट हो जाओ');
  assert.equal(a.targetMode, 'talk');
  assert.equal(a.isPureSwitch, true);

  const b = detectModeCommand('chat mode se talk mode mein convert ho jao');
  assert.equal(b.targetMode, 'talk');
  assert.equal(b.isPureSwitch, true);

  const c = detectModeCommand('talk mode se chat mode kar do');
  assert.equal(c.targetMode, 'chat');
  assert.equal(c.isPureSwitch, true);
});

test('detectModeCommand recognizes Hinglish and Hindi talk mode commands', () => {
  const a = detectModeCommand('baat karo');
  assert.equal(a.targetMode, 'talk');
  assert.equal(a.isPureSwitch, true);

  const b = detectModeCommand('अल्ट्रॉन टॉक मोड चालू करो');
  assert.equal(b.targetMode, 'talk');
  assert.equal(b.isPureSwitch, true);

  const c = detectModeCommand('baat-chit karne ka samay aa gaya');
  assert.equal(c.targetMode, 'talk');
  assert.equal(c.isPureSwitch, true);

  const d = detectModeCommand('baat karne wala mode on karo');
  assert.equal(d.targetMode, 'talk');
  assert.equal(d.isPureSwitch, true);
});

test('detectModeCommand recognizes chat mode commands in English, Hinglish, and Hindi', () => {
  const a = detectModeCommand('chat mode');
  assert.equal(a.targetMode, 'chat');
  assert.equal(a.isPureSwitch, true);

  const b = detectModeCommand('चैट मोड');
  assert.equal(b.targetMode, 'chat');
  assert.equal(b.isPureSwitch, true);

  const c = detectModeCommand('sirf chat mode please');
  assert.equal(c.targetMode, 'chat');
  assert.equal(c.isPureSwitch, true);
});

test('detectModeCommand preserves extra question when switching mode', () => {
  const res = detectModeCommand('talk mode, what is on my screen?');
  assert.equal(res.targetMode, 'talk');
  assert.equal(res.isPureSwitch, false);
  assert.match(res.remainder, /screen/i);
});

test('detectModeCommand ignores normal messages', () => {
  const res = detectModeCommand('How is the weather in Mumbai today?');
  assert.equal(res.targetMode, null);
  assert.equal(res.isPureSwitch, false);
});

test('isScreenQuery detects English, Hinglish, and Hindi screen requests', () => {
  assert.equal(isScreenQuery("What's on my screen right now?"), true);
  assert.equal(isScreenQuery('abhi mere screen pe kya chal raha hai'), true);
  assert.equal(isScreenQuery('अभी मेरे स्क्रीन पे क्या चल रहा है'), true);
  assert.equal(isScreenQuery('read my screen and help me fix this'), true);
  assert.equal(isScreenQuery('Tell me a short joke'), false);
});

test('buildModeConfirmationReply gives warm casual human greetings without repeating sir or boss', () => {
  const hi = buildModeConfirmationReply('talk', 'बात करो');
  const hing = buildModeConfirmationReply('talk', 'baat karo');
  const en = buildModeConfirmationReply('talk', 'talk mode');
  assert.match(hi, /हाँ|जी|येस/);
  assert.match(hing, /haan|ji|yes/i);
  assert.doesNotMatch(hi, /सर|बॉस/);
  assert.doesNotMatch(hing, /\b(sir|boss)\b/i);
  assert.doesNotMatch(en, /\b(sir|boss)\b/i);
  assert.match(buildModeConfirmationReply('chat', 'chat mode'), /chat mode/i);
});

import { buildResearchModeReply, detectResearchModeCommand } from './assistantMode';

test('detectResearchModeCommand switches to research mode in English, Hinglish, and Hindi', () => {
  assert.equal(detectResearchModeCommand('research mode on karo').targetUiMode, 'research');
  assert.equal(detectResearchModeCommand('research mode on karo').isPureSwitch, true);
  assert.equal(detectResearchModeCommand('turn on research mode').targetUiMode, 'research');
  assert.equal(detectResearchModeCommand('रिसर्च मोड ऑन करो').targetUiMode, 'research');
  assert.equal(detectResearchModeCommand('research mode, explain quantum tunneling').isPureSwitch, false);
});

test('detectResearchModeCommand switches back to core mode cleanly', () => {
  assert.equal(detectResearchModeCommand('research mode off karo').targetUiMode, 'core');
  assert.equal(detectResearchModeCommand('normal mode').targetUiMode, 'core');
  assert.equal(detectResearchModeCommand('नॉर्मल मोड में आ जाओ').targetUiMode, 'core');
  assert.equal(detectResearchModeCommand('what is the capital of India?').targetUiMode, null);
  assert.match(buildResearchModeReply('research', 'research mode on karo'), /Research Mode/i);
});
