import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HandGestureEngine,
  countExtendedFingers,
  type HandLandmark,
} from './handGestures.ts';

function makeHand({
  cx = 0.5,
  cy = 0.5,
  thumb = false,
  index = false,
  middle = false,
  ring = false,
  pinky = false,
}: {
  cx?: number;
  cy?: number;
  thumb?: boolean;
  index?: boolean;
  middle?: boolean;
  ring?: boolean;
  pinky?: boolean;
}): HandLandmark[] {
  const pts: HandLandmark[] = Array.from({ length: 21 }, () => ({ x: cx, y: cy }));
  // Wrist & knuckles
  pts[0] = { x: cx, y: cy + 0.12 };
  pts[1] = { x: cx - 0.04, y: cy + 0.08 };
  pts[2] = { x: cx - 0.06, y: cy + 0.04 };
  pts[3] = { x: cx - 0.075, y: cy + 0.01 };
  pts[4] = thumb ? { x: cx - 0.14, y: cy - 0.01 } : { x: cx - 0.03, y: cy + 0.02 };

  const finger = (mcp: number, pip: number, dip: number, tip: number, ox: number, up: boolean) => {
    pts[mcp] = { x: cx + ox, y: cy + 0.02 };
    pts[pip] = { x: cx + ox, y: cy - 0.03 };
    pts[dip] = { x: cx + ox, y: up ? cy - 0.08 : cy + 0.02 };
    pts[tip] = { x: cx + ox, y: up ? cy - 0.13 : cy + 0.06 };
  };

  finger(5, 6, 7, 8, -0.045, index);
  finger(9, 10, 11, 12, -0.015, middle);
  finger(13, 14, 15, 16, 0.015, ring);
  finger(17, 18, 19, 20, 0.045, pinky);
  return pts;
}

test('countExtendedFingers distinguishes fist, peace, 3-finger, and open palm', () => {
  assert.equal(countExtendedFingers(makeHand({})), 0);
  assert.equal(countExtendedFingers(makeHand({ index: true, middle: true })), 2);
  assert.equal(countExtendedFingers(makeHand({ index: true, middle: true, ring: true })), 3);
  assert.equal(
    countExtendedFingers(makeHand({ thumb: true, index: true, middle: true, ring: true, pinky: true })),
    5
  );
});

test('two-hand spread triggers zoom_in and pinch together triggers zoom_out', () => {
  const engine = new HandGestureEngine({ zoomStep: 0.06 });
  // Initial baseline hands at x=0.4 and x=0.6 (dist=0.2)
  let res = engine.update(
    [makeHand({ cx: 0.4, thumb: true, index: true }), makeHand({ cx: 0.6, thumb: true, index: true })],
    1000
  );
  assert.equal(res.command, null);

  // Spread hands apart steadily
  for (let i = 1; i <= 5; i++) {
    res = engine.update(
      [makeHand({ cx: 0.25, thumb: true, index: true }), makeHand({ cx: 0.75, thumb: true, index: true })],
      1000 + i * 80
    );
    if (res.command) break;
  }
  assert.equal(res.command?.type, 'zoom_in');
  assert.deepEqual(res.command?.bridgeAction, {
    type: 'hotkey',
    keys: ['ctrl', '='],
    label: 'Zoom In Chrome',
  });

  // Bring hands back close together
  let zoomOutCmd = null;
  for (let i = 1; i <= 8; i++) {
    const out = engine.update(
      [makeHand({ cx: 0.44, thumb: true, index: true }), makeHand({ cx: 0.56, thumb: true, index: true })],
      1500 + i * 80
    );
    if (out.command?.type === 'zoom_out') {
      zoomOutCmd = out.command;
      break;
    }
  }
  assert.equal(zoomOutCmd?.type, 'zoom_out');
  assert.deepEqual(zoomOutCmd?.bridgeAction, {
    type: 'hotkey',
    keys: ['ctrl', '-'],
    label: 'Zoom Out Chrome',
  });
});

test('open-palm swipe right and left trigger Next/Prev Chrome tabs (mirrored)', () => {
  const engine = new HandGestureEngine({ swipeMode: 'tabs', mirrorX: true, swipeDistanceX: 0.16 });
  // In raw camera coordinates, user moving hand to their RIGHT decreases raw cx.
  engine.update([makeHand({ cx: 0.7, index: true, middle: true, ring: true, pinky: true })], 100);
  engine.update([makeHand({ cx: 0.6, index: true, middle: true, ring: true, pinky: true })], 180);
  const right = engine.update([makeHand({ cx: 0.45, index: true, middle: true, ring: true, pinky: true })], 260);
  assert.equal(right.command?.type, 'swipe_right');
  assert.deepEqual(right.command?.bridgeAction, {
    type: 'hotkey',
    keys: ['ctrl', 'tab'],
    label: 'Next Chrome Tab',
  });

  // Move to user's LEFT -> raw cx increases
  engine.update([makeHand({ cx: 0.3, index: true, middle: true, ring: true, pinky: true })], 1100);
  engine.update([makeHand({ cx: 0.45, index: true, middle: true, ring: true, pinky: true })], 1180);
  const left = engine.update([makeHand({ cx: 0.62, index: true, middle: true, ring: true, pinky: true })], 1260);
  assert.equal(left.command?.type, 'swipe_left');
  assert.deepEqual(left.command?.bridgeAction, {
    type: 'hotkey',
    keys: ['ctrl', 'shift', 'tab'],
    label: 'Previous Chrome Tab',
  });
});

test('holding peace sign opens new tab once without spamming', () => {
  const engine = new HandGestureEngine();
  const peace = [makeHand({ index: true, middle: true })];
  assert.equal(engine.update(peace, 0).command, null);
  assert.equal(engine.update(peace, 350).command, null);
  const triggered = engine.update(peace, 700);
  assert.equal(triggered.command?.type, 'new_tab');
  assert.deepEqual(triggered.command?.bridgeAction, {
    type: 'hotkey',
    keys: ['ctrl', 't'],
    label: 'New Tab',
  });
  // Still holding -> does not repeat
  assert.equal(engine.update(peace, 2500).command, null);
});

test('holding 3 fingers resets zoom and fist shrinks/minimizes window', () => {
  const engine = new HandGestureEngine();
  const three = [makeHand({ index: true, middle: true, ring: true })];
  engine.update(three, 0);
  assert.equal(engine.update(three, 750).command?.type, 'reset_zoom');

  const fist = [makeHand({})];
  engine.update(fist, 2000);
  const minRes = engine.update(fist, 2900);
  assert.equal(minRes.command?.type, 'minimize_window');
  assert.deepEqual(minRes.command?.bridgeAction, {
    type: 'hotkey',
    keys: ['win', 'down'],
    label: 'Shrink / Minimize',
  });
});
