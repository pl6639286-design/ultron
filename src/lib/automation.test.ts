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

test('detects common typo commands like open chrom and open youtub', () => {
  const chromePlan = parseAutomationCommand('open chrom');
  assert.equal(chromePlan.intentDetected, true);
  assert.equal(chromePlan.actions[0].target, 'chrome');

  const ytPlan = parseAutomationCommand('open youtub');
  assert.equal(ytPlan.intentDetected, true);
  assert.equal(ytPlan.actions[0].url, 'https://www.youtube.com/');
});

test('handles YouTube search, cursor click, and open notepad + write', () => {
  const ytSearch = parseAutomationCommand('Open YouTube and search Hindi song');
  assert.equal(ytSearch.intentDetected, true);
  assert.equal(ytSearch.actions[0].type, 'open_url');
  assert.ok(ytSearch.actions[0].url?.includes('youtube.com/results?search_query=Hindi'));

  const cursorClick = parseAutomationCommand('jahan cursor hai click karo');
  assert.equal(cursorClick.intentDetected, true);
  assert.equal(cursorClick.actions[0].type, 'click');
  assert.equal(cursorClick.actions[0].x, undefined);

  const notepadWrite = parseAutomationCommand('Open notepad and write hello boss');
  assert.equal(notepadWrite.intentDetected, true);
  assert.equal(notepadWrite.actions.length, 2);
  assert.equal(notepadWrite.actions[0].type, 'open_app');
  assert.equal(notepadWrite.actions[0].target, 'notepad');
  assert.equal(notepadWrite.actions[1].type, 'type');
  assert.equal(notepadWrite.actions[1].text, 'hello boss');

  const ytSearchPrefix = parseAutomationCommand('search on youtube hendi new song');
  assert.equal(ytSearchPrefix.intentDetected, true);
  assert.equal(ytSearchPrefix.actions[0].type, 'open_url');
  assert.ok(ytSearchPrefix.actions[0].url?.includes('youtube.com/results?search_query=hendi%20new%20song'));

  const moveRight = parseAutomationCommand('move mouse right');
  assert.equal(moveRight.intentDetected, true);
  assert.equal(moveRight.actions[0].type, 'move');
  assert.equal(moveRight.actions[0].dx, 220);

  const moveCoord = parseAutomationCommand('move mouse to 500, 300');
  assert.equal(moveCoord.intentDetected, true);
  assert.equal(moveCoord.actions[0].type, 'move');
  assert.equal(moveCoord.actions[0].x, 500);
  assert.equal(moveCoord.actions[0].y, 300);

  const shotTypo = parseAutomationCommand('tec screen shorts');
  assert.equal(shotTypo.intentDetected, true);
  assert.equal(shotTypo.actions[0].type, 'screenshot');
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

test('handles instant YouTube autoplay, specific Chrome tabs, minimize, save, and zoom', () => {
  const playDirect = parseAutomationCommand('play Tere Bin');
  assert.equal(playDirect.intentDetected, true);
  assert.equal(playDirect.actions[0].type, 'play_youtube');
  assert.equal(playDirect.actions[0].text, 'Tere Bin');

  const playHindi = parseAutomationCommand('youtube par Kesariya song chalao');
  assert.equal(playHindi.intentDetected, true);
  assert.equal(playHindi.actions[0].type, 'play_youtube');

  const tab2 = parseAutomationCommand('tab 2');
  assert.equal(tab2.actions[0].type, 'switch_tab');
  assert.equal(tab2.actions[0].tab, 2);

  const dusraTab = parseAutomationCommand('dusra tab');
  assert.equal(dusraTab.actions[0].type, 'switch_tab');
  assert.equal(dusraTab.actions[0].tab, 2);

  const lastTab = parseAutomationCommand('last tab');
  assert.equal(lastTab.actions[0].type, 'switch_tab');
  assert.equal(lastTab.actions[0].tab, 9);

  const nextTab = parseAutomationCommand('next tab');
  assert.equal(nextTab.actions[0].type, 'switch_tab');
  assert.equal(nextTab.actions[0].direction, 'next');

  const newTab = parseAutomationCommand('new tab');
  assert.equal(newTab.actions[0].type, 'focus_app');
  assert.equal(newTab.actions[1].type, 'hotkey');
  assert.deepEqual(newTab.actions[1].keys, ['ctrl', 't']);

  const minChrome = parseAutomationCommand('chrome chhota karo');
  assert.equal(minChrome.actions[0].type, 'minimize_window');
  assert.equal(minChrome.actions[0].target, 'chrome');

  const saveAs = parseAutomationCommand('notepad save as notes.txt');
  assert.equal(saveAs.actions[0].type, 'save_file');
  assert.equal(saveAs.actions[0].target, 'notepad');
  assert.equal(saveAs.actions[0].filename, 'notes.txt');

  const zoomIn = parseAutomationCommand('chrome zoom karo');
  assert.equal(zoomIn.actions[0].type, 'hotkey');
  assert.deepEqual(zoomIn.actions[0].keys, ['ctrl', '=']);
});

