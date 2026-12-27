export interface HandLandmark {
  x: number;
  y: number;
  z?: number;
}

export type SwipeMode = 'tabs' | 'arrows';

export type GestureActionType =
  | 'zoom_in'
  | 'zoom_out'
  | 'swipe_right'
  | 'swipe_left'
  | 'scroll_up'
  | 'scroll_down'
  | 'new_tab'
  | 'reset_zoom'
  | 'minimize_window';

export type BridgeGestureAction =
  | { type: 'hotkey'; keys: string[]; label: string }
  | { type: 'scroll'; amount: number; label: string };

export interface GestureCommand {
  type: GestureActionType;
  label: string;
  detail: string;
  bridgeAction: BridgeGestureAction;
  timestamp: number;
}

export interface GestureFrameState {
  handCount: number;
  fingersPerHand: number[];
  twoHandDistance: number | null;
  twoHandAnchor: { x: number; y: number } | null;
  twoHandPoints: Array<{ x: number; y: number }> | null;
  twoHandZoomDir: 'in' | 'out' | null;
  activePoseLabel: string | null;
  holdProgress: number;
  swipeTrail: Array<{ x: number; y: number }>;
  command: GestureCommand | null;
}

export interface GestureEngineOptions {
  swipeMode?: SwipeMode;
  mirrorX?: boolean;
  zoomStep?: number;
  swipeDistanceX?: number;
  swipeDistanceY?: number;
  scrollEnabled?: boolean;
}

function dist(a: HandLandmark, b: HandLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/** Compute normalized palm center (0..1) from wrist + 4 knuckle landmarks. */
export function getPalmCenter(landmarks: HandLandmark[], mirrorX = true): { x: number; y: number } {
  const indices = [0, 5, 9, 13, 17];
  let sx = 0;
  let sy = 0;
  for (const idx of indices) {
    const pt = landmarks[idx] || landmarks[0];
    sx += pt.x;
    sy += pt.y;
  }
  const avgX = sx / indices.length;
  const avgY = sy / indices.length;
  return {
    x: mirrorX ? 1 - avgX : avgX,
    y: avgY,
  };
}

/** Return per-finger extension flags [thumb, index, middle, ring, pinky]. Rotation-invariant. */
export function getExtendedFingerFlags(
  landmarks: HandLandmark[]
): [boolean, boolean, boolean, boolean, boolean] {
  if (landmarks.length < 21) return [false, false, false, false, false];
  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const pinkyMcp = landmarks[17];

  // Thumb: compare distance to pinky MCP (17) so it works mirrored or unmirrored for left & right hands.
  const thumbTipToPinky = dist(landmarks[4], pinkyMcp);
  const thumbIpToPinky = dist(landmarks[3], pinkyMcp);
  const thumbTipToIndexMcp = dist(landmarks[4], indexMcp);
  const palmWidth = Math.max(0.05, dist(indexMcp, pinkyMcp));
  const thumbExtended =
    thumbTipToPinky > thumbIpToPinky * 1.12 && thumbTipToIndexMcp > palmWidth * 0.55;

  const isFingerExtended = (mcpIdx: number, pipIdx: number, tipIdx: number): boolean => {
    const tipDist = dist(wrist, landmarks[tipIdx]);
    const pipDist = dist(wrist, landmarks[pipIdx]);
    const mcpDist = dist(wrist, landmarks[mcpIdx]);
    return tipDist > pipDist * 1.1 && tipDist > mcpDist * 1.18;
  };

  return [
    thumbExtended,
    isFingerExtended(5, 6, 8),
    isFingerExtended(9, 10, 12),
    isFingerExtended(13, 14, 16),
    isFingerExtended(17, 18, 20),
  ];
}

export function countExtendedFingers(landmarks: HandLandmark[]): number {
  return getExtendedFingerFlags(landmarks).filter(Boolean).length;
}

type StaticPose = 'new_tab' | 'reset_zoom' | 'minimize_window' | null;

function classifyStaticPose(landmarks: HandLandmark[]): StaticPose {
  const [, index, middle, ring, pinky] = getExtendedFingerFlags(landmarks);
  if (index && middle && !ring && !pinky) return 'new_tab';
  if (index && middle && ring && !pinky) return 'reset_zoom';
  if (!index && !middle && !ring && !pinky) {
    const total = countExtendedFingers(landmarks);
    if (total === 0) return 'minimize_window';
  }
  return null;
}

const HOLD_META: Record<
  Exclude<StaticPose, null>,
  { holdMs: number; cooldownMs: number; label: string; detail: string; keys: string[] }
> = {
  new_tab: {
    holdMs: 650,
    cooldownMs: 1600,
    label: 'New Tab',
    detail: 'Ctrl + T',
    keys: ['ctrl', 't'],
  },
  reset_zoom: {
    holdMs: 700,
    cooldownMs: 1500,
    label: 'Reset Zoom (100%)',
    detail: 'Ctrl + 0',
    keys: ['ctrl', '0'],
  },
  minimize_window: {
    holdMs: 850,
    cooldownMs: 1600,
    label: 'Shrink / Minimize',
    detail: 'Win + Down',
    keys: ['win', 'down'],
  },
};

export class HandGestureEngine {
  private swipeMode: SwipeMode;
  private mirrorX: boolean;
  private zoomStep: number;
  private swipeDistanceX: number;
  private swipeDistanceY: number;
  private scrollEnabled: boolean;

  private zoomBaseline: number | null = null;
  private smoothedZoomDist: number | null = null;
  private lastZoomAt = -Infinity;
  private lastZoomDir: 'in' | 'out' | null = null;
  private lastZoomDirAt = -Infinity;

  private trail: Array<{ x: number; y: number; t: number }> = [];
  private lastSwipeAt = -Infinity;

  private holdPose: StaticPose = null;
  private holdStartedAt = 0;
  private lastHoldTriggerAt = -Infinity;
  private holdLocked = false;

  constructor(options: GestureEngineOptions = {}) {
    this.swipeMode = options.swipeMode ?? 'tabs';
    this.mirrorX = options.mirrorX ?? true;
    this.zoomStep = options.zoomStep ?? 0.07;
    this.swipeDistanceX = options.swipeDistanceX ?? 0.16;
    this.swipeDistanceY = options.swipeDistanceY ?? 0.17;
    this.scrollEnabled = options.scrollEnabled ?? true;
  }

  public setOptions(options: Partial<GestureEngineOptions>): void {
    if (options.swipeMode !== undefined) this.swipeMode = options.swipeMode;
    if (options.mirrorX !== undefined) this.mirrorX = options.mirrorX;
    if (options.zoomStep !== undefined) this.zoomStep = options.zoomStep;
    if (options.swipeDistanceX !== undefined) this.swipeDistanceX = options.swipeDistanceX;
    if (options.swipeDistanceY !== undefined) this.swipeDistanceY = options.swipeDistanceY;
    if (options.scrollEnabled !== undefined) this.scrollEnabled = options.scrollEnabled;
  }

  public reset(): void {
    this.zoomBaseline = null;
    this.smoothedZoomDist = null;
    this.trail = [];
    this.holdPose = null;
    this.holdStartedAt = 0;
    this.holdLocked = false;
  }

  public update(hands: HandLandmark[][], now: number): GestureFrameState {
    const validHands = hands.filter((h) => h.length >= 21);
    const fingersPerHand = validHands.map((h) => countExtendedFingers(h));

    // --- 1. TWO-HAND ZOOM (Iron Man spread / pinch) ---
    if (validHands.length >= 2) {
      this.trail = [];
      this.holdPose = null;
      this.holdLocked = false;

      const p1 = getPalmCenter(validHands[0], this.mirrorX);
      const p2 = getPalmCenter(validHands[1], this.mirrorX);
      const rawDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const anchor = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

      if (this.smoothedZoomDist === null) {
        this.smoothedZoomDist = rawDist;
        this.zoomBaseline = rawDist;
      } else {
        this.smoothedZoomDist = this.smoothedZoomDist * 0.55 + rawDist * 0.45;
      }

      let command: GestureCommand | null = null;
      if (this.zoomBaseline !== null && now - this.lastZoomAt >= 260) {
        const delta = this.smoothedZoomDist - this.zoomBaseline;
        if (delta >= this.zoomStep) {
          this.zoomBaseline = this.smoothedZoomDist;
          this.lastZoomAt = now;
          this.lastZoomDir = 'in';
          this.lastZoomDirAt = now;
          command = {
            type: 'zoom_in',
            label: 'Zoom In',
            detail: 'Ctrl + =',
            bridgeAction: { type: 'hotkey', keys: ['ctrl', '='], label: 'Zoom In Chrome' },
            timestamp: now,
          };
        } else if (delta <= -this.zoomStep) {
          this.zoomBaseline = this.smoothedZoomDist;
          this.lastZoomAt = now;
          this.lastZoomDir = 'out';
          this.lastZoomDirAt = now;
          command = {
            type: 'zoom_out',
            label: 'Zoom Out',
            detail: 'Ctrl + -',
            bridgeAction: { type: 'hotkey', keys: ['ctrl', '-'], label: 'Zoom Out Chrome' },
            timestamp: now,
          };
        }
      }

      const activeDir = now - this.lastZoomDirAt < 650 ? this.lastZoomDir : null;
      return {
        handCount: validHands.length,
        fingersPerHand,
        twoHandDistance: this.smoothedZoomDist,
        twoHandAnchor: anchor,
        twoHandPoints: [p1, p2],
        twoHandZoomDir: activeDir,
        activePoseLabel: activeDir === 'in' ? 'Zooming In' : activeDir === 'out' ? 'Zooming Out' : 'Two-Hand Zoom Ready',
        holdProgress: 0,
        swipeTrail: [],
        command,
      };
    }

    // Clear two-hand zoom baseline once hands drop below 2.
    this.zoomBaseline = null;
    this.smoothedZoomDist = null;

    if (validHands.length === 0) {
      this.trail = [];
      this.holdPose = null;
      this.holdLocked = false;
      return {
        handCount: 0,
        fingersPerHand: [],
        twoHandDistance: null,
        twoHandAnchor: null,
        twoHandPoints: null,
        twoHandZoomDir: null,
        activePoseLabel: null,
        holdProgress: 0,
        swipeTrail: [],
        command: null,
      };
    }

    // --- 2. SINGLE-HAND OPEN PALM (4-5 fingers) SWIPE RIGHT / LEFT / UP / DOWN ---
    const hand = validHands[0];
    const fingers = fingersPerHand[0];
    const center = getPalmCenter(hand, this.mirrorX);

    if (fingers >= 4) {
      this.holdPose = null;
      this.holdLocked = false;

      this.trail.push({ x: center.x, y: center.y, t: now });
      this.trail = this.trail.filter((pt) => now - pt.t <= 420);

      let command: GestureCommand | null = null;
      if (this.trail.length >= 3 && now - this.lastSwipeAt >= 650) {
        const start = this.trail[0];
        const dx = center.x - start.x;
        const dy = center.y - start.y;

        if (Math.abs(dx) >= this.swipeDistanceX && Math.abs(dx) > Math.abs(dy) * 1.45) {
          this.lastSwipeAt = now;
          this.trail = [];
          if (dx > 0) {
            const isTabs = this.swipeMode === 'tabs';
            command = {
              type: 'swipe_right',
              label: isTabs ? 'Next Tab' : 'Right',
              detail: isTabs ? 'Ctrl + Tab' : 'Right Arrow',
              bridgeAction: {
                type: 'hotkey',
                keys: isTabs ? ['ctrl', 'tab'] : ['right'],
                label: isTabs ? 'Next Chrome Tab' : 'Arrow Right',
              },
              timestamp: now,
            };
          } else {
            const isTabs = this.swipeMode === 'tabs';
            command = {
              type: 'swipe_left',
              label: isTabs ? 'Prev Tab' : 'Left',
              detail: isTabs ? 'Ctrl + Shift + Tab' : 'Left Arrow',
              bridgeAction: {
                type: 'hotkey',
                keys: isTabs ? ['ctrl', 'shift', 'tab'] : ['left'],
                label: isTabs ? 'Previous Chrome Tab' : 'Arrow Left',
              },
              timestamp: now,
            };
          }
        } else if (
          this.scrollEnabled &&
          Math.abs(dy) >= this.swipeDistanceY &&
          Math.abs(dy) > Math.abs(dx) * 1.55
        ) {
          this.lastSwipeAt = now;
          this.trail = [];
          if (dy < 0) {
            command = {
              type: 'scroll_up',
              label: 'Scroll Up',
              detail: 'Scroll +420',
              bridgeAction: { type: 'scroll', amount: 420, label: 'Scroll Up' },
              timestamp: now,
            };
          } else {
            command = {
              type: 'scroll_down',
              label: 'Scroll Down',
              detail: 'Scroll -420',
              bridgeAction: { type: 'scroll', amount: -420, label: 'Scroll Down' },
              timestamp: now,
            };
          }
        }
      }

      return {
        handCount: 1,
        fingersPerHand,
        twoHandDistance: null,
        twoHandAnchor: null,
        twoHandPoints: null,
        twoHandZoomDir: null,
        activePoseLabel: `${fingers} Fingers • Swipe`,
        holdProgress: 0,
        swipeTrail: this.trail.map(({ x, y }) => ({ x, y })),
        command,
      };
    }

    // --- 3. STATIC HOLD POSES (2=New Tab, 3=Reset Zoom, Fist=Minimize/Shrink) ---
    this.trail = [];
    const pose = classifyStaticPose(hand);
    if (!pose) {
      this.holdPose = null;
      this.holdLocked = false;
      return {
        handCount: 1,
        fingersPerHand,
        twoHandDistance: null,
        twoHandAnchor: null,
        twoHandPoints: null,
        twoHandZoomDir: null,
        activePoseLabel: `${fingers} Finger${fingers === 1 ? '' : 's'}`,
        holdProgress: 0,
        swipeTrail: [],
        command: null,
      };
    }

    const meta = HOLD_META[pose];
    if (this.holdPose !== pose) {
      this.holdPose = pose;
      this.holdStartedAt = now;
      this.holdLocked = false;
    }

    const elapsed = now - this.holdStartedAt;
    const progress = this.holdLocked ? 1 : Math.max(0, Math.min(1, elapsed / meta.holdMs));
    let command: GestureCommand | null = null;
    if (!this.holdLocked && elapsed >= meta.holdMs && now - this.lastHoldTriggerAt >= meta.cooldownMs) {
      this.holdLocked = true;
      this.lastHoldTriggerAt = now;
      command = {
        type: pose,
        label: meta.label,
        detail: meta.detail,
        bridgeAction: { type: 'hotkey', keys: meta.keys, label: meta.label },
        timestamp: now,
      };
    }

    return {
      handCount: 1,
      fingersPerHand,
      twoHandDistance: null,
      twoHandAnchor: null,
      twoHandPoints: null,
      twoHandZoomDir: null,
      activePoseLabel: this.holdLocked ? `${meta.label} ✓` : `Hold: ${meta.label}`,
      holdProgress: progress,
      swipeTrail: [],
      command,
    };
  }
}
