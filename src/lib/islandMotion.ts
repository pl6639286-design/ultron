import type { AvatarPhase } from './faceRig';

export type IslandEmotion =
  | 'calm'
  | 'warm'
  | 'excited'
  | 'playful'
  | 'listening'
  | 'thinking'
  | 'focused'
  | 'alert';

export interface IslandMotionProfile {
  emotion: IslandEmotion;
  label: string;
  accentHex: string;
  accentSoft: string;
  barSpeedMs: number;
  barMultipliers: [number, number, number, number, number];
  islandScale: number;
  animationClass: string;
}

const PROFILES: Record<IslandEmotion, IslandMotionProfile> = {
  calm: {
    emotion: 'calm',
    label: 'Ready',
    accentHex: '#e2e8f0',
    accentSoft: 'rgba(226, 232, 240, 0.22)',
    barSpeedMs: 1800,
    barMultipliers: [0.28, 0.44, 0.56, 0.42, 0.26],
    islandScale: 1,
    animationClass: 'island-motion-calm',
  },
  warm: {
    emotion: 'warm',
    label: 'Talking',
    accentHex: '#fb7185',
    accentSoft: 'rgba(251, 113, 133, 0.28)',
    barSpeedMs: 920,
    barMultipliers: [0.5, 0.8, 0.92, 0.72, 0.46],
    islandScale: 1.02,
    animationClass: 'island-motion-warm',
  },
  excited: {
    emotion: 'excited',
    label: 'Energetic',
    accentHex: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.30)',
    barSpeedMs: 560,
    barMultipliers: [0.72, 1.0, 0.88, 1.0, 0.68],
    islandScale: 1.04,
    animationClass: 'island-motion-excited',
  },
  playful: {
    emotion: 'playful',
    label: 'Casual',
    accentHex: '#c084fc',
    accentSoft: 'rgba(192, 132, 252, 0.28)',
    barSpeedMs: 700,
    barMultipliers: [0.42, 0.96, 0.54, 0.9, 0.38],
    islandScale: 1.025,
    animationClass: 'island-motion-playful',
  },
  listening: {
    emotion: 'listening',
    label: 'Listening',
    accentHex: '#4ade80',
    accentSoft: 'rgba(74, 222, 128, 0.30)',
    barSpeedMs: 650,
    barMultipliers: [0.58, 0.86, 1.0, 0.84, 0.54],
    islandScale: 1.03,
    animationClass: 'island-motion-listening',
  },
  thinking: {
    emotion: 'thinking',
    label: 'Thinking',
    accentHex: '#fbbf24',
    accentSoft: 'rgba(251, 191, 36, 0.28)',
    barSpeedMs: 1100,
    barMultipliers: [0.36, 0.6, 0.82, 0.6, 0.36],
    islandScale: 1.015,
    animationClass: 'island-motion-thinking',
  },
  focused: {
    emotion: 'focused',
    label: 'Working',
    accentHex: '#ef4444',
    accentSoft: 'rgba(239, 68, 68, 0.30)',
    barSpeedMs: 780,
    barMultipliers: [0.65, 0.78, 0.94, 0.78, 0.62],
    islandScale: 1.02,
    animationClass: 'island-motion-focused',
  },
  alert: {
    emotion: 'alert',
    label: 'Notice',
    accentHex: '#f97316',
    accentSoft: 'rgba(249, 115, 22, 0.32)',
    barSpeedMs: 420,
    barMultipliers: [0.9, 0.45, 0.95, 0.45, 0.9],
    islandScale: 1.03,
    animationClass: 'island-motion-alert',
  },
};

export interface MotionInput {
  phase: AvatarPhase;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  hasError?: boolean;
  text?: string;
}

export function detectIslandEmotion(input: MotionInput): IslandEmotion {
  if (input.hasError) return 'alert';
  if (input.isListening || input.phase === 'listening') return 'listening';
  if (input.isThinking || input.phase === 'thinking') return 'thinking';

  const t = (input.text || '').trim().toLowerCase();

  if (/\b(?:error|failed|offline|blocked|nahi mila|could not|unable|stopped|issue)\b/.test(t)) {
    return 'alert';
  }
  if (/\b(?:chrome|youtube|notepad|tab|scroll|click|mouse|keyboard|minimize|zoom|save|open|pc bridge)\b/.test(t)) {
    return 'focused';
  }
  if (/\b(?:haha|hehe|lol|joke|mazak|funny|mast|chill|kya scene)\b/.test(t)) {
    return 'playful';
  }
  if (/\b(?:done|ready|awesome|amazing|badiya|badhiya|shandaar|super|great|wow|let's go|chalo)\b/.test(t) || /!{1,}/.test(t)) {
    if (input.isSpeaking || input.phase === 'speaking' || t.length > 0) {
      return 'excited';
    }
  }
  if (
    input.isSpeaking ||
    input.phase === 'speaking' ||
    /\b(?:haan|ji|yes|batao|bolo|sun raha|kya kar rahe|kaise ho|theek hoon|hello|hi|hey)\b/.test(t)
  ) {
    return 'warm';
  }
  return 'calm';
}

export function getIslandMotionProfile(input: MotionInput): IslandMotionProfile {
  return PROFILES[detectIslandEmotion(input)];
}
