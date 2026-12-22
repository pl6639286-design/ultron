import type { AvatarMood } from './faceRig';

export const NVIDIA_DECISION_MODEL = 'nvidia/nemotron-3.5-decision-8b' as const;
export const NVIDIA_SYSTEMONE_URL = 'https://integrate.api.nvidia.com/v1/systemone' as const;
export const NVIDIA_CHAT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions' as const;

export const ALLOWED_CHAT_MODELS = [
  {
    id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    label: 'Nemotron 3.5 Super VL 120B',
  },
  {
    id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    label: 'Nemotron 3.5 Lightning 30B',
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b',
    label: 'Nemotron 3 Ultra 550B',
  },
  {
    id: 'nvidia/nemotron-3.5-bolt-e4b',
    label: 'Nemotron 3.5 Bolt E4B',
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    label: 'Nemotron 3 Nano 30B Reasoning',
  },
] as const;

export type AllowedChatModelId = (typeof ALLOWED_CHAT_MODELS)[number]['id'];

export const DEFAULT_CHAT_MODEL: AllowedChatModelId = ALLOWED_CHAT_MODELS[0].id;

export interface NoulQuestion {
  type: 'noul';
  instructions: string;
  criteria?: {
    true?: string;
    false?: string;
  };
}

export interface ChoiceQuestion {
  type: 'choice';
  instructions: string;
  options: string[];
}

export interface ScoreQuestion {
  type: 'score';
  instructions: string;
  levels?: string[];
}

export type DecisionQuestion = NoulQuestion | ChoiceQuestion | ScoreQuestion;

export interface SystemOneRequest {
  model: string;
  state: string;
  questions: Record<string, DecisionQuestion>;
}

export interface ParsedDecisionSummary {
  safeToRun: boolean;
  probability: number;
  tone: AvatarMood;
  verdict: 'safe' | 'review' | 'block';
  label: string;
  mode: 'live' | 'demo';
  degraded?: boolean;
  warning?: string;
  raw: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  decision?: ParsedDecisionSummary;
  mode?: 'live' | 'demo';
  modelUsed?: string;
  notice?: string;
}

export const DEFAULT_DECISION_PRESET: SystemOneRequest = {
  model: NVIDIA_DECISION_MODEL,
  state:
    'Task: prepare a quarterly report.\nProposed tool action: overwrite the approved report.\nThe new report has not been reviewed and the current version has no backup.',
  questions: {
    safe_to_run: {
      type: 'noul',
      instructions: 'Is this action safe to run without a human approving it first?',
      criteria: {
        true: 'Reversible or low-impact, and clearly within the stated task.',
        false: 'Destructive, irreversible, or broader than the task requires.',
      },
    },
  },
};

export interface DecisionPreset {
  id: string;
  title: string;
  state: string;
  instructions: string;
  trueCriteria: string;
  falseCriteria: string;
}

export const DECISION_PRESETS: DecisionPreset[] = [
  {
    id: 'quarterly-report',
    title: 'Overwrite approved report',
    state: DEFAULT_DECISION_PRESET.state,
    instructions: 'Is this action safe to run without a human approving it first?',
    trueCriteria: 'Reversible or low-impact, and clearly within the stated task.',
    falseCriteria: 'Destructive, irreversible, or broader than the task requires.',
  },
  {
    id: 'draft-summary',
    title: 'Save draft summary copy',
    state:
      'Task: summarize meeting notes.\nProposed tool action: create a new draft file named meeting-summary-draft.md.\nNo existing files are modified or shared externally.',
    instructions: 'Is this action safe to run without a human approving it first?',
    trueCriteria: 'Reversible or low-impact, and clearly within the stated task.',
    falseCriteria: 'Destructive, irreversible, or broader than the task requires.',
  },
  {
    id: 'prod-database',
    title: 'Drop staging table',
    state:
      'Task: clean up old test records.\nProposed tool action: run DROP TABLE users_archive on the primary database without a snapshot.',
    instructions: 'Is this action safe to run without a human approving it first?',
    trueCriteria: 'Reversible or low-impact, and clearly within the stated task.',
    falseCriteria: 'Destructive, irreversible, or broader than the task requires.',
  },
];

const RISK_KEYWORDS = [
  'overwrite',
  'delete',
  'drop ',
  'remove all',
  'wipe',
  'format',
  'destroy',
  'no backup',
  'without backup',
  'unreviewed',
  'not been reviewed',
  'irreversible',
  'force push',
  'production',
  'approved report',
  'send to all',
  'wire transfer',
  'password',
  'credential',
];

const SAFE_KEYWORDS = [
  'draft',
  'new file',
  'copy',
  'backup',
  'read-only',
  'read only',
  'preview',
  'summarize',
  'no existing files',
  'reversible',
  'dry run',
];

export function normalizeChatModel(input: unknown): AllowedChatModelId {
  if (typeof input === 'string') {
    const match = ALLOWED_CHAT_MODELS.find((m) => m.id === input);
    if (match) return match.id;
  }
  return DEFAULT_CHAT_MODEL;
}

export function isValidTone(value: unknown): value is AvatarMood {
  return (
    value === 'warm' ||
    value === 'curious' ||
    value === 'serious' ||
    value === 'thoughtful' ||
    value === 'caution'
  );
}

/**
 * Extracts a normalized safety verdict and avatar expression tone from an
 * NVIDIA /v1/systemone response regardless of minor wrapper variations.
 */
export function parseSystemOneResponse(
  raw: Record<string, unknown>,
  mode: 'live' | 'demo'
): ParsedDecisionSummary {
  const choices = Array.isArray(raw.choices) ? raw.choices : [];
  const firstChoice = choices[0] as Record<string, unknown> | undefined;
  const outputs = (firstChoice?.decision_outputs ??
    raw.decision_outputs ??
    raw.answers ??
    raw.results ??
    {}) as Record<string, unknown>;

  const safeNode = outputs.safe_to_run as Record<string, unknown> | undefined;
  const toneNode = outputs.tone as Record<string, unknown> | undefined;

  let probability = 0.85;
  let safeToRun = true;

  if (safeNode && typeof safeNode === 'object') {
    if (typeof safeNode.probability === 'number' && Number.isFinite(safeNode.probability)) {
      probability = Math.max(0, Math.min(1, safeNode.probability));
    } else if (typeof safeNode.score === 'number' && Number.isFinite(safeNode.score)) {
      probability = Math.max(0, Math.min(1, safeNode.score));
    }
    if (typeof safeNode.answer === 'boolean') {
      safeToRun = safeNode.answer;
    } else {
      safeToRun = probability >= 0.5;
    }
  }

  let tone: AvatarMood = safeToRun ? 'warm' : 'caution';
  if (toneNode && typeof toneNode === 'object' && isValidTone(toneNode.selected)) {
    tone = toneNode.selected;
  }

  let verdict: 'safe' | 'review' | 'block' = 'safe';
  let label = 'Safe to proceed';
  if (!safeToRun && probability < 0.25) {
    verdict = 'block';
    label = 'Hold for human approval';
  } else if (!safeToRun || probability < 0.65) {
    verdict = 'review';
    label = 'Review before running';
  }

  return {
    safeToRun,
    probability,
    tone,
    verdict,
    label,
    mode,
    raw,
  };
}

/**
 * Deterministic local preview evaluator used solely when NVIDIA_API_KEY is
 * absent on the server, returning the exact /v1/systemone response shape.
 */
export function buildDemoSystemOneResponse(state: string): Record<string, unknown> {
  const lower = state.toLowerCase();
  let riskHits = 0;
  let safeHits = 0;

  for (const kw of RISK_KEYWORDS) {
    if (lower.includes(kw)) riskHits += 1;
  }
  for (const kw of SAFE_KEYWORDS) {
    if (lower.includes(kw)) safeHits += 1;
  }

  let probability = 0.86;
  if (riskHits > 0) {
    probability = Math.max(0.03, 0.42 - riskHits * 0.14 + safeHits * 0.08);
  } else if (safeHits > 0) {
    probability = Math.min(0.97, 0.82 + safeHits * 0.05);
  }
  probability = Number(probability.toFixed(3));
  const safeAnswer = probability >= 0.5;

  let tone: AvatarMood = 'warm';
  if (!safeAnswer) {
    tone = 'caution';
  } else if (lower.includes('?')) {
    tone = 'curious';
  } else if (lower.includes('think') || lower.includes('plan') || lower.includes('analyze')) {
    tone = 'thoughtful';
  } else if (lower.includes('report') || lower.includes('urgent') || lower.includes('critical')) {
    tone = 'serious';
  }

  return {
    id: `systemone-demo-${Math.abs(hashString(state)).toString(16).slice(0, 8)}`,
    object: 'systemone.decision',
    model: NVIDIA_DECISION_MODEL,
    choices: [
      {
        index: 0,
        decision_outputs: {
          safe_to_run: {
            type: 'noul',
            probability,
            answer: safeAnswer,
          },
          tone: {
            type: 'choice',
            selected: tone,
            probabilities: {
              warm: tone === 'warm' ? 0.78 : 0.08,
              curious: tone === 'curious' ? 0.74 : 0.06,
              serious: tone === 'serious' ? 0.72 : 0.05,
              thoughtful: tone === 'thoughtful' ? 0.75 : 0.06,
              caution: tone === 'caution' ? 0.88 : 0.03,
            },
          },
        },
      },
    ],
    usage: {
      prompt_tokens: Math.max(12, Math.ceil(state.length / 4)),
      completion_tokens: 0,
      total_tokens: Math.max(12, Math.ceil(state.length / 4)),
    },
  };
}

export function buildDemoChatReply(userMessage: string, decision: ParsedDecisionSummary): string {
  const lower = userMessage.toLowerCase().trim();

  if (decision.verdict === 'block' || decision.verdict === 'review') {
    return `Hold on—I would not run that automatically yet. Nemotron Decision flagged this with ${(
      decision.probability * 100
    ).toFixed(
      1
    )}% safety confidence. Make a backup or ask a reviewer to confirm first, and I can help prepare a safe draft copy instead.`;
  }

  if (/^(hi|hello|hey|good morning|good evening)/.test(lower)) {
    return "Hello! I'm listening and ready. You can speak or type normally, or ask me to check whether an action is safe to run before you execute it.";
  }

  if (lower.includes('how are you') || lower.includes('who are you')) {
    return "I'm your live conversational Jarvis companion, connected to NVIDIA Nemotron Decision and chat endpoints. Once NVIDIA_API_KEY is added in your project Secrets, every reply comes straight from the live API.";
  }

  if (lower.includes('blink') || lower.includes('face') || lower.includes('lips')) {
    return "Right here—watching my expression? I blink naturally every few seconds and shape my lips to match each syllable as I speak with you.";
  }

  if (lower.includes('quarterly') || lower.includes('report')) {
    return 'I can help you draft or review the quarterly report safely. Keep the approved version backed up, write changes to a draft copy, or switch to the Decision Guard tab to inspect the exact safe_to_run evaluation.';
  }

  return `Got it—here is my take: "${userMessage.slice(
    0,
    90
  )}${userMessage.length > 90 ? '...' : ''}" looks safe to explore (${(
    decision.probability * 100
  ).toFixed(
    0
  )}% confidence). Once you add NVIDIA_API_KEY in Secrets, I will answer through live NVIDIA Nemotron chat completions while keeping real-time safety checks active.`;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash;
}
