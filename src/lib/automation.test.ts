import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_CATALOG,
  buildWindowsOpenCommand,
  findCatalogApp,
  normalizeBridgeUrl,
  parseAutomationCommand,
  sanitizeSafeHttpUrl,
} from './automation';

test('detects Hinglish Chrome launch command', () => {
  const plan = parseAutomationCommand('Chrome open karo');
  assert.equal(plan.intentDetected, true);
  assert.equal(plan.actions.length, 1);
  assert.equal(plan.actions[0].type, 'open_app');
  assert.equal(plan.actions[0].target, 'chrome');
  assert.equal(plan.actions[0].url, 'https://www.google.com/');
});

test('detects Hindi file open intent and opens browser file picker', () => {
  const plan = parseAutomationCommand('यह फाइल ओपन करो');
  assert.equal(plan.intentDetected, true);
  assert.equal(plan.actions[0].type, 'open_file');
  assert.equal(plan.actions[0].executionMode, 'browser');
  assert.equal(plan.needsFilePicker, true);
});

test('detects specific Windows file path open request', () => {
  const plan = parseAutomationCommand('open file D:\\Docs\\budget.xlsx');
  assert.equal(plan.intentDetected, true);
  assert.equal(plan.actions[0].type, 'open_file');
  assert.equal(plan.actions[0].target, 'D:\\Docs\\budget.xlsx');
  assert.equal(buildWindowsOpenCommand(plan.actions[0]), 'start "" "D:\\Docs\\budget.xlsx"');
});

test('detects bare filename open command', () => {
  const plan = parseAutomationCommand('ye particular file open karo report_2026.pdf');
  assert.equal(plan.intentDetected, true);
  assert.equal(plan.actions[0].type, 'open_file');
  assert.equal(plan.actions[0].target, 'report_2026.pdf');
});

test('detects mouse click coordinates for local bridge', () => {
  const plan = parseAutomationCommand('click at 640, 360');
  assert.equal(plan.intentDetected, true);
  assert.equal(plan.actions[0].type, 'click');
  assert.equal(plan.actions[0].x, 640);
  assert.equal(plan.actions[0].y, 360);
  assert.equal(plan.needsLocalBridge, true);
});

test('detects typing command for local bridge', () => {
  const plan = parseAutomationCommand('type hello boss');
  assert.equal(plan.intentDetected, true);
  assert.equal(plan.actions[0].type, 'type');
  assert.equal(plan.actions[0].text, 'hello boss');
  assert.equal(plan.needsLocalBridge, true);
});

test('finds desktop software across aliases', () => {
  assert.equal(findCatalogApp('vs code kholo')?.id, 'vscode');
  assert.equal(findCatalogApp('notepad chalao')?.id, 'notepad');
  assert.equal(findCatalogApp('calculator open')?.id, 'calculator');
  assert.ok(APP_CATALOG.length >= 18);
});

test('validates safe HTTP URLs and blocks javascript URIs', () => {
  assert.equal(sanitizeSafeHttpUrl('https://github.com'), 'https://github.com/');
  assert.equal(sanitizeSafeHttpUrl('youtube.com'), 'https://youtube.com/');
  assert.equal(sanitizeSafeHttpUrl('javascript:alert(1)'), null);
});

test('allows only localhost/127.0.0.1 for local PC bridge URL', () => {
  assert.equal(normalizeBridgeUrl('http://127.0.0.1:8787/'), 'http://127.0.0.1:8787');
  assert.equal(normalizeBridgeUrl('http://localhost:8787'), 'http://localhost:8787');
  assert.equal(normalizeBridgeUrl('https://evil.example.com:8787'), null);
});
