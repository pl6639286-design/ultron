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

test('buildModeConfirmationReply gives warm human-like boss/sir greetings', () => {
  assert.match(buildModeConfirmationReply('talk', 'बात करो'), /बॉस|सर/);
  assert.match(buildModeConfirmationReply('talk', 'baat karo'), /boss|sir/i);
  assert.match(buildModeConfirmationReply('talk', 'talk mode'), /boss|sir/i);
  assert.match(buildModeConfirmationReply('chat', 'chat mode'), /chat mode/i);
});
