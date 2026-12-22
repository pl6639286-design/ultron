export type AvatarMood = 'warm' | 'curious' | 'serious' | 'thoughtful' | 'caution';
export type AvatarPhase = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface EyeLandmark {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
}

export interface MouthLandmark {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
}

export const PORTRAIT_DIMENSIONS = {
  width: 540,
  height: 700,
  /** Horizontal anchor for nose bridge so the face sits optically centered. */
  focusX: 356,
  focusY: 325,
} as const;

export const PORTRAIT_LANDMARKS = {
  leftEye: { cx: 272, cy: 266, rx: 41, ry: 18, angle: 0.11 } satisfies EyeLandmark,
  rightEye: { cx: 436, cy: 285, rx: 44, ry: 19, angle: 0.12 } satisfies EyeLandmark,
  mouth: { cx: 339, cy: 438, rx: 75, ry: 27, angle: 0.12 } satisfies MouthLandmark,
} as const;

export interface BlinkState {
  phase: 'open' | 'closing' | 'hold' | 'opening';
  progress: number; // 0 = fully open, 1 = fully closed
  phaseElapsedMs: number;
  nextBlinkInMs: number;
  doubleBlinkQueued: boolean;
}

export interface SpeechFrame {
  open: number; // 0..1
  width: number; // 0.88..1.14
  energy: number; // 0..1 ambient speech glow
}

export interface MoodVisuals {
  accentRgb: [number, number, number];
  smileLift: number;
  browTension: number;
  blinkIntervalRange: [number, number];
}

export const MOOD_VISUALS: Record<AvatarMood, MoodVisuals> = {
  warm: {
    accentRgb: [242, 168, 130],
    smileLift: 0.25,
    browTension: 0,
    blinkIntervalRange: [2900, 5200],
  },
  curious: {
    accentRgb: [245, 198, 140],
    smileLift: 0.15,
    browTension: -0.15,
    blinkIntervalRange: [2400, 4400],
  },
  serious: {
    accentRgb: [222, 174, 152],
    smileLift: -0.15,
    browTension: 0.2,
    blinkIntervalRange: [3200, 5600],
  },
  thoughtful: {
    accentRgb: [232, 184, 158],
    smileLift: 0.05,
    browTension: 0.1,
    blinkIntervalRange: [2200, 3900],
  },
  caution: {
    accentRgb: [248, 146, 130],
    smileLift: -0.25,
    browTension: 0.3,
    blinkIntervalRange: [2100, 3600],
  },
};

export function createBlinkState(nextBlinkInMs = 2600): BlinkState {
  return {
    phase: 'open',
    progress: 0,
    phaseElapsedMs: 0,
    nextBlinkInMs,
    doubleBlinkQueued: false,
  };
}

export function triggerBlink(state: BlinkState): BlinkState {
  if (state.phase !== 'open') {
    return state;
  }
  return {
    ...state,
    phase: 'closing',
    phaseElapsedMs: 0,
  };
}

function sampleInterval(range: [number, number], rand: number): number {
  const clamped = Math.max(0, Math.min(1, rand));
  return range[0] + (range[1] - range[0]) * clamped;
}

const BLINK_CLOSE_MS = 72;
const BLINK_HOLD_MS = 46;
const BLINK_OPEN_MS = 148;
const DOUBLE_BLINK_GAP_MS = 115;

export function stepBlinkState(
  state: BlinkState,
  dtMs: number,
  mood: AvatarMood,
  phase: AvatarPhase,
  randomFn: () => number = Math.random
): BlinkState {
  const dt = Math.max(0, Math.min(dtMs, 120));
  const moodRange = MOOD_VISUALS[mood].blinkIntervalRange;
  const speedScale = phase === 'thinking' || phase === 'speaking' ? 0.85 : 1;

  if (state.phase === 'open') {
    const remaining = state.nextBlinkInMs - dt;
    if (remaining <= 0) {
      return {
        phase: 'closing',
        progress: 0,
        phaseElapsedMs: 0,
        nextBlinkInMs: 0,
        doubleBlinkQueued: !state.doubleBlinkQueued && randomFn() < 0.18,
      };
    }
    return {
      ...state,
      progress: 0,
      nextBlinkInMs: remaining,
    };
  }

  const elapsed = state.phaseElapsedMs + dt;

  if (state.phase === 'closing') {
    const t = Math.min(1, elapsed / BLINK_CLOSE_MS);
    const eased = 1 - Math.pow(1 - t, 2);
    if (t >= 1) {
      return { ...state, phase: 'hold', progress: 1, phaseElapsedMs: 0 };
    }
    return { ...state, progress: eased, phaseElapsedMs: elapsed };
  }

  if (state.phase === 'hold') {
    if (elapsed >= BLINK_HOLD_MS) {
      return { ...state, phase: 'opening', progress: 1, phaseElapsedMs: 0 };
    }
    return { ...state, progress: 1, phaseElapsedMs: elapsed };
  }

  // opening
  const t = Math.min(1, elapsed / BLINK_OPEN_MS);
  const eased = 1 - Math.pow(t, 1.8);
  if (t >= 1) {
    const nextDelay = state.doubleBlinkQueued
      ? DOUBLE_BLINK_GAP_MS
      : sampleInterval(moodRange, randomFn()) * speedScale;
    return {
      phase: 'open',
      progress: 0,
      phaseElapsedMs: 0,
      nextBlinkInMs: nextDelay,
      doubleBlinkQueued: false,
    };
  }
  return { ...state, progress: Math.max(0, eased), phaseElapsedMs: elapsed };
}

export interface SyllableTarget {
  open: number;
  width: number;
  durationMs: number;
}

/**
 * Generates deterministic lip-sync targets from spoken text so mouth shapes
 * follow natural vowel openness, bilabial closures, and punctuation pauses.
 */
export function buildSpeechSchedule(text: string): SyllableTarget[] {
  const cleaned = text.trim().toLowerCase();
  if (!cleaned) return [];

  const targets: SyllableTarget[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === ' ' || ch === '\n' || ch === '\t') {
      targets.push({ open: 0.08, width: 1.0, durationMs: 36 });
    } else if (ch === '.' || ch === '!' || ch === '?') {
      targets.push({ open: 0, width: 1.0, durationMs: 210 });
    } else if (ch === ',' || ch === ';' || ch === ':' || ch === '—') {
      targets.push({ open: 0.02, width: 1.0, durationMs: 120 });
    } else if (ch === 'a' || ch === 'o') {
      targets.push({ open: 0.92, width: ch === 'o' ? 0.9 : 1.08, durationMs: 78 });
    } else if (ch === 'e' || ch === 'i' || ch === 'y') {
      targets.push({ open: 0.62, width: 1.12, durationMs: 68 });
    } else if (ch === 'u') {
      targets.push({ open: 0.56, width: 0.87, durationMs: 70 });
    } else if (ch === 'p' || ch === 'b' || ch === 'm') {
      targets.push({ open: 0.03, width: 0.98, durationMs: 62 });
    } else if (ch === 'f' || ch === 'v' || ch === 'w') {
      targets.push({ open: 0.24, width: 0.94, durationMs: 56 });
    } else if (/[a-z0-9]/.test(ch)) {
      targets.push({ open: 0.34, width: 1.01, durationMs: 48 });
    }
  }
  return targets;
}

export function sampleSpeechSchedule(
  schedule: SyllableTarget[],
  elapsedMs: number,
  boundaryPulse = 0
): SpeechFrame {
  if (schedule.length === 0 || elapsedMs < 0) {
    return { open: Math.min(1, boundaryPulse * 0.45), width: 1, energy: boundaryPulse * 0.5 };
  }

  let cursor = 0;
  for (let i = 0; i < schedule.length; i += 1) {
    const seg = schedule[i];
    if (elapsedMs < cursor + seg.durationMs) {
      const localT = (elapsedMs - cursor) / seg.durationMs;
      const nextSeg = schedule[i + 1] ?? { open: 0, width: 1, durationMs: 60 };
      const smooth = localT * localT * (3 - 2 * localT);
      const baseOpen = seg.open + (nextSeg.open - seg.open) * smooth;
      const baseWidth = seg.width + (nextSeg.width - seg.width) * smooth;
      const open = Math.max(0, Math.min(1, baseOpen * 0.82 + boundaryPulse * 0.35));
      return {
        open,
        width: baseWidth,
        energy: Math.max(0, Math.min(1, open * 0.9 + 0.12)),
      };
    }
    cursor += seg.durationMs;
  }

  return { open: 0, width: 1, energy: 0 };
}

export function smoothValue(current: number, target: number, factor: number): number {
  const f = Math.max(0, Math.min(1, factor));
  return current + (target - current) * f;
}

export function estimateSpeechDurationMs(schedule: SyllableTarget[]): number {
  return schedule.reduce((sum, item) => sum + item.durationMs, 0);
}
