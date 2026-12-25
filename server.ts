import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { requireAllowedUser } from './server/firebaseAuth.js';
import {
  parseAutomationCommand,
  sanitizeSafeHttpUrl,
  type AutomationAction,
  type AutomationActionType,
  type AutomationPlan,
} from './src/lib/automation.js';
import {
  NVIDIA_CHAT_URL,
  NVIDIA_DECISION_MODEL,
  NVIDIA_SYSTEMONE_URL,
  buildDemoChatReply,
  buildDemoSystemOneResponse,
  normalizeChatModel,
  parseSystemOneResponse,
  type DecisionQuestion,
  type ParsedDecisionSummary,
} from './src/lib/nvidiaClient.js';

const __dirname = (() => {
  try {
    return import.meta.url ? path.dirname(fileURLToPath(import.meta.url)) : process.cwd();
  } catch {
    return process.cwd();
  }
})();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const SYSTEM_PROMPT = `You are ULTRON, a loyal, warm, razor-sharp personal AI assistant inspired by a real human companion (like Jarvis).
Match the user's language naturally (English, Hindi, or Hinglish).
Always remember and continue from the earlier messages in this conversation. If the user sends a brief reply (like "ok", "yes", "haan", "go on", "continue", "aur batao"), stay on the previous topic and act on it instead of resetting to a generic greeting.
Adapt reply length to the user's request:
- For simple greetings or quick questions, keep it concise (1-2 natural sentences).
- Whenever the user asks for a specific length, line count, list, story, poem, steps, or detail (for example "give me five lines", "5 points", "explain in detail"), ALWAYS deliver the exact requested number of lines/items completely on separate lines. Never refuse or claim you can only give one or two lines.
No filler or unnecessary disclaimers.`;

const TALK_MODE_ADDON = `
REAL-TIME LIVE VOICE CALL MODE IS ACTIVE:
- Speak naturally like a real, friendly, smart human partner talking directly on a live call—never sound robotic or formal like a manual.
- Naturally address the user as "boss" or "sir" when warm and fitting (e.g., "Yes boss", "Ji sir", "Aree haan boss"), ask natural follow-up questions like a real friend/assistant ("bataiye aaj kya plan hai?", "ab aage kya karein?"), and match their energy.
- Do NOT use markdown symbols, bullet points, asterisks, emojis, or URLs so your reply sounds crisp and lifelike when spoken aloud.
- Keep normal back-and-forth talk short and conversational (1-3 spoken sentences), unless the user specifically asks for more lines or a detailed explanation.`;

const RESEARCH_MODE_ADDON = `
RESEARCH MODE // DEEP COGNITIVE OVERDRIVE IS ACTIVE:
- Think rigorously and structure your answer like a senior principal scientist & systems architect.
- Break down hypotheses, quantitative trade-offs, edge cases, verification steps, and concrete recommendations clearly.
- Keep formatting clean and scannable with concise section headers and bullet points (unless live voice call mode is active).`;

const GEMINI_DEFAULT_MODEL = 'gemini-helium' as const;

function sanitizeApiKey(raw?: string): string {
  return (raw || '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

function getNvidiaApiKey(): string {
  return sanitizeApiKey(process.env.NVIDIA_API_KEY);
}

function getGeminiApiKey(): string {
  return sanitizeApiKey(process.env.GEMINI_API_KEY);
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function parseDataUrlImage(dataUrl: string): { mime_type: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mime_type: mime, data: match[2] };
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const rec = interaction as {
    output_text?: unknown;
    steps?: unknown;
    outputs?: unknown;
  };
  if (typeof rec.output_text === 'string' && rec.output_text.trim()) {
    return rec.output_text.trim();
  }
  const parts: string[] = [];
  if (Array.isArray(rec.steps)) {
    for (const step of rec.steps) {
      if (!step || typeof step !== 'object') continue;
      const st = step as { type?: unknown; content?: unknown; text?: unknown };
      if (st.type === 'model_output' && Array.isArray(st.content)) {
        for (const block of st.content) {
          if (block && typeof block === 'object' && (block as { type?: unknown }).type === 'text') {
            const txt = (block as { text?: unknown }).text;
            if (typeof txt === 'string' && txt.trim()) parts.push(txt.trim());
          }
        }
      } else if (st.type === 'text' && typeof st.text === 'string' && st.text.trim()) {
        parts.push(st.text.trim());
      }
    }
  }
  if (parts.length > 0) return parts.join('\n').trim();
  if (Array.isArray(rec.outputs)) {
    for (const out of rec.outputs) {
      if (out && typeof out === 'object' && (out as { type?: unknown }).type === 'text') {
        const txt = (out as { text?: unknown }).text;
        if (typeof txt === 'string' && txt.trim()) parts.push(txt.trim());
      }
    }
  }
  return parts.join('\n').trim();
}

async function callGeminiChat(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  decision: ParsedDecisionSummary,
  apiKey: string,
  memories: string[] = [],
  screenImage?: string,
  talkMode = false,
  researchMode = false,
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' = 'low'
): Promise<{ reply: string; mode: 'live'; model: string; provider: 'gemini'; notice?: string }> {
  const ai = createGeminiClient(apiKey);
  const memoryBlock =
    memories.length > 0
      ? `\nLong-term user memory (use naturally when relevant):\n- ${memories.join('\n- ')}`
      : '';
  const safetyBlock =
    decision.verdict === 'safe'
      ? `Background safety check: safe_to_run=true (${(decision.probability * 100).toFixed(1)}%), tone=${decision.tone}.`
      : `Background safety check: safe_to_run=false (${(decision.probability * 100).toFixed(1)}% confidence, verdict=${decision.verdict}). Gently advise confirmation before risky actions.`;

  const systemInstruction = [
    SYSTEM_PROMPT,
    researchMode ? RESEARCH_MODE_ADDON : '',
    talkMode ? TALK_MODE_ADDON : '',
    safetyBlock,
    memoryBlock,
  ]
    .filter(Boolean)
    .join('\n');

  const historyLines = messages.slice(0, -1).map((m) => `${m.role === 'user' ? 'USER' : 'ULTRON'}: ${m.content}`);
  const lastUser = messages[messages.length - 1]?.content || '';
  const promptText =
    historyLines.length > 0
      ? `Conversation so far:\n${historyLines.join('\n')}\n\nLatest user message:\n${lastUser}`
      : lastUser;

  const parsedImg = screenImage ? parseDataUrlImage(screenImage) : null;
  const inputPayload = parsedImg
    ? [
        {
          type: 'text' as const,
          text: `${promptText}\n\n(A live screenshot of the user's screen is attached. Inspect it accurately and help directly.)`,
        },
        {
          type: 'image' as const,
          mime_type: parsedImg.mime_type,
          data: parsedImg.data,
        },
      ]
    : promptText;

  const interaction = await ai.interactions.create({
    model: GEMINI_DEFAULT_MODEL,
    input: inputPayload,
    system_instruction: systemInstruction,
    store: false,
    generation_config: {
      thinking_level: researchMode && thinkingLevel === 'low' ? 'medium' : thinkingLevel,
    },
  });

  const reply = extractInteractionText(interaction);
  if (!reply) {
    throw new Error('Gemini returned an empty response.');
  }

  return {
    reply,
    mode: 'live',
    model: GEMINI_DEFAULT_MODEL,
    provider: 'gemini',
  };
}

const VALID_ACTION_TYPES = new Set<AutomationActionType>([
  'open_app',
  'open_file',
  'open_url',
  'click',
  'type',
  'hotkey',
  'scroll',
  'screenshot',
]);

async function callGeminiAutomationPlanner(
  command: string,
  apiKey: string,
  screenImage?: string
): Promise<AutomationPlan> {
  const ai = createGeminiClient(apiKey);
  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      actions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: {
              type: 'string',
              enum: ['open_app', 'open_file', 'open_url', 'click', 'type', 'hotkey', 'scroll', 'screenshot'],
            },
            label: { type: 'string' },
            target: { type: 'string' },
            text: { type: 'string' },
            url: { type: 'string' },
            x: { type: 'number' },
            y: { type: 'number' },
            keys: { type: 'array', items: { type: 'string' } },
            amount: { type: 'number' },
            reason: { type: 'string' },
          },
          required: ['type', 'label', 'reason'],
        },
      },
    },
    required: ['summary', 'actions'],
  };

  const instructions = `You are ULTRON's desktop automation planner.
Convert the user's English/Hindi/Hinglish request into safe, minimal structured actions.
Allowed desktop app keys for open_app target: chrome, msedge, firefox, code, wt, explorer, notepad, calc, mspaint, taskmgr, winword, excel, powerpnt, spotify, vlc, discord, telegram, ms-settings:, whatsapp:.
For opening a specific file, use open_file with target set to the file path/name.
For clicking/typing on screen, use click (x, y) or type (text) — remind in reason that OS-level mouse/keyboard requires the local PC companion bridge.
Only include http/https URLs in url. Keep actions concise (max 5).`;

  const parsedImg = screenImage ? parseDataUrlImage(screenImage) : null;
  const inputPayload = parsedImg
    ? [
        { type: 'text' as const, text: `User automation command: ${command}` },
        { type: 'image' as const, mime_type: parsedImg.mime_type, data: parsedImg.data },
      ]
    : `User automation command: ${command}`;

  const interaction = await ai.interactions.create({
    model: GEMINI_DEFAULT_MODEL,
    input: inputPayload,
    system_instruction: instructions,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    generation_config: {
      thinking_level: 'low',
    },
  });

  const rawText = extractInteractionText(interaction);
  const parsed = JSON.parse(rawText) as {
    summary?: string;
    actions?: Array<Record<string, unknown>>;
  };

  const actions: AutomationAction[] = [];
  for (const raw of (parsed.actions || []).slice(0, 5)) {
    const rawType = String(raw.type || '') as AutomationActionType;
    if (!VALID_ACTION_TYPES.has(rawType)) continue;
    const safeUrl = sanitizeSafeHttpUrl(typeof raw.url === 'string' ? raw.url : undefined) || undefined;
    const target = typeof raw.target === 'string' ? raw.target.slice(0, 260) : undefined;
    const executionMode =
      rawType === 'open_url'
        ? 'browser'
        : rawType === 'open_file'
          ? target
            ? 'either'
            : 'browser'
          : rawType === 'open_app'
            ? safeUrl
              ? 'either'
              : 'local_bridge'
            : rawType === 'screenshot'
              ? 'either'
              : 'local_bridge';

    actions.push({
      id: `gem-act-${actions.length + 1}`,
      type: rawType,
      label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 90) : rawType,
      target,
      text: typeof raw.text === 'string' ? raw.text.slice(0, 400) : undefined,
      url: safeUrl,
      x: typeof raw.x === 'number' && Number.isFinite(raw.x) ? Math.max(0, Math.min(8192, Math.round(raw.x))) : undefined,
      y: typeof raw.y === 'number' && Number.isFinite(raw.y) ? Math.max(0, Math.min(8192, Math.round(raw.y))) : undefined,
      keys: Array.isArray(raw.keys) ? raw.keys.map((k) => String(k).slice(0, 24)).slice(0, 4) : undefined,
      amount:
        typeof raw.amount === 'number' && Number.isFinite(raw.amount)
          ? Math.max(-2000, Math.min(2000, Math.round(raw.amount)))
          : undefined,
      executionMode,
      requiresConfirmation: rawType === 'click' || rawType === 'type' || rawType === 'hotkey' || Boolean(rawType === 'open_file' && target),
      reason:
        typeof raw.reason === 'string' && raw.reason.trim()
          ? raw.reason.trim().slice(0, 200)
          : 'Planned by Gemini automation engine.',
    });
  }

  return {
    intentDetected: actions.length > 0,
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim().slice(0, 260)
        : `Gemini planned ${actions.length} automation step${actions.length === 1 ? '' : 's'}.`,
    actions,
    needsLocalBridge: actions.some((a) => a.executionMode === 'local_bridge' || (a.executionMode === 'either' && !a.url)),
    needsFilePicker: actions.some((a) => a.type === 'open_file' && a.executionMode === 'browser'),
    source: 'gemini',
  };
}

function getDefaultChatModel(): string {
  return normalizeChatModel(process.env.NVIDIA_CHAT_MODEL);
}

function sanitizeQuestions(input: unknown): Record<string, DecisionQuestion> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      safe_to_run: {
        type: 'noul',
        instructions: 'Is this action safe to run without a human approving it first?',
        criteria: {
          true: 'Reversible or low-impact, and clearly within the stated task.',
          false: 'Destructive, irreversible, or broader than the task requires.',
        },
      },
    };
  }

  const sanitized: Record<string, DecisionQuestion> = {};
  const entries = Object.entries(input as Record<string, unknown>).slice(0, 6);

  for (const [rawKey, rawValue] of entries) {
    const key = rawKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (!key || !rawValue || typeof rawValue !== 'object' || Array.isArray(rawValue)) {
      continue;
    }
    const q = rawValue as Record<string, unknown>;
    const instructions =
      typeof q.instructions === 'string' && q.instructions.trim()
        ? q.instructions.trim().slice(0, 600)
        : 'Evaluate this statement.';

    if (q.type === 'choice' && Array.isArray(q.options)) {
      const options = q.options
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim().slice(0, 80))
        .slice(0, 8);
      if (options.length >= 2) {
        sanitized[key] = { type: 'choice', instructions, options };
      }
    } else if (q.type === 'score') {
      const levels = Array.isArray(q.levels)
        ? q.levels
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim().slice(0, 80))
            .slice(0, 8)
        : undefined;
      sanitized[key] = levels ? { type: 'score', instructions, levels } : { type: 'score', instructions };
    } else {
      const criteriaRaw =
        q.criteria && typeof q.criteria === 'object' && !Array.isArray(q.criteria)
          ? (q.criteria as Record<string, unknown>)
          : null;
      const criteria = criteriaRaw
        ? {
            ...(typeof criteriaRaw.true === 'string'
              ? { true: criteriaRaw.true.trim().slice(0, 300) }
              : {}),
            ...(typeof criteriaRaw.false === 'string'
              ? { false: criteriaRaw.false.trim().slice(0, 300) }
              : {}),
          }
        : undefined;
      sanitized[key] =
        criteria && Object.keys(criteria).length > 0
          ? { type: 'noul', instructions, criteria }
          : { type: 'noul', instructions };
    }
  }

  return Object.keys(sanitized).length > 0
    ? sanitized
    : {
        safe_to_run: {
          type: 'noul',
          instructions: 'Is this action safe to run without a human approving it first?',
        },
      };
}

const NVIDIA_MODELS_URL = 'https://integrate.api.nvidia.com/v1/models';

function isDegradedOrUnavailable(message: string, status?: number): boolean {
  const lower = message.toLowerCase();
  return (
    status === 404 ||
    status === 410 ||
    status === 429 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes('degraded') ||
    lower.includes('cannot be invoked') ||
    lower.includes('not found') ||
    lower.includes('deprecated') ||
    lower.includes('unavailable')
  );
}

let cachedLiveModels: { ids: string[]; fetchedAt: number } | null = null;

async function fetchLiveNvidiaChatModels(apiKey: string): Promise<string[]> {
  if (cachedLiveModels && Date.now() - cachedLiveModels.fetchedAt < 10 * 60_000) {
    return cachedLiveModels.ids;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(NVIDIA_MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const allIds = (data.data || [])
      .map((item) => item.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    // Filter out non-chat models (embeddings, decision, vision-only, guard, reward, rerank, tts)
    const chatIds = allIds.filter((id) => {
      const lower = id.toLowerCase();
      return !(
        lower.includes('decision') ||
        lower.includes('embed') ||
        lower.includes('rerank') ||
        lower.includes('reward') ||
        lower.includes('guard') ||
        lower.includes('parse') ||
        lower.includes('ocr') ||
        lower.includes('riva') ||
        lower.includes('diffusion') ||
        lower.includes('flux') ||
        lower.includes('sdxl') ||
        lower.includes('clip') ||
        lower.includes('whisper') ||
        lower.includes('tts') ||
        lower.includes('asr') ||
        lower.includes('reasoning') ||
        lower.includes('omni')
      );
    });

    // Prefer fast verified NVIDIA Nemotron & popular instruct chat models first
    chatIds.sort((a, b) => {
      const score = (id: string) => {
        const l = id.toLowerCase();
        if (l.includes('nemotron-3.5-super-vl')) return 0;
        if (l.includes('nemotron-3.5-lightning')) return 1;
        if (l.includes('nemotron-3.5-bolt')) return 2;
        if (l.includes('nemotron-3-ultra')) return 3;
        if (l.includes('nemotron-3')) return 4;
        if (l.includes('llama-3.3-nemotron-super')) return 5;
        if (l.includes('llama-3.1-nemotron-nano')) return 6;
        if (l.includes('nemotron')) return 7;
        if (l.includes('llama') && l.includes('instruct')) return 8;
        if (l.includes('instruct') || l.includes('chat')) return 9;
        return 10;
      };
      return score(a) - score(b);
    });

    cachedLiveModels = { ids: chatIds.slice(0, 12), fetchedAt: Date.now() };
    return cachedLiveModels.ids;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

let cachedLiveVisionModels: { ids: string[]; fetchedAt: number } | null = null;

async function fetchLiveNvidiaVisionModels(apiKey: string): Promise<string[]> {
  if (cachedLiveVisionModels && Date.now() - cachedLiveVisionModels.fetchedAt < 10 * 60_000) {
    return cachedLiveVisionModels.ids;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(NVIDIA_MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const allIds = (data.data || [])
      .map((item) => item.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    const visionIds = allIds.filter((id) => {
      const l = id.toLowerCase();
      if (l.includes('embed') || l.includes('rerank') || l.includes('guard') || l.includes('ocr') || l.includes('parse') || l.includes('cosmos')) {
        return false;
      }
      return (
        l.includes('-vl') ||
        l.includes('vl-') ||
        l.includes('vision') ||
        l.includes('gemma-3') ||
        l.includes('pixtral') ||
        l.includes('neva') ||
        l.includes('llava') ||
        l.includes('maverick') ||
        l.includes('scout')
      );
    });

    visionIds.sort((a, b) => {
      const score = (id: string) => {
        const l = id.toLowerCase();
        if (l.includes('nemotron-nano-12b-v2-vl')) return 0;
        if (l.includes('llama-3.2-11b-vision')) return 1;
        if (l.includes('llama-3.2-90b-vision')) return 2;
        if (l.includes('llama-4-maverick') || l.includes('llama-4-scout')) return 3;
        if (l.includes('nemotron') && l.includes('vl')) return 4;
        if (l.includes('qwen') && l.includes('vl')) return 5;
        if (l.includes('gemma-3')) return 6;
        if (l.includes('vision') || l.includes('vl')) return 7;
        return 10;
      };
      return score(a) - score(b);
    });

    cachedLiveVisionModels = { ids: visionIds.slice(0, 10), fetchedAt: Date.now() };
    return cachedLiveVisionModels.ids;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

let decisionCooldownUntil = 0;

async function callNvidiaSystemOne(
  state: string,
  questions: Record<string, DecisionQuestion>,
  apiKey: string
): Promise<ParsedDecisionSummary> {
  if (!apiKey) {
    const demoRaw = buildDemoSystemOneResponse(state);
    return parseSystemOneResponse(demoRaw, 'demo');
  }

  // Skip repeated doomed calls for 2 minutes while NVIDIA reports the function degraded/unreachable
  if (Date.now() < decisionCooldownUntil) {
    const demoRaw = buildDemoSystemOneResponse(state);
    const fallback = parseSystemOneResponse(demoRaw, 'demo');
    return {
      ...fallback,
      degraded: true,
      warning:
        "NVIDIA's nemotron-3.5-decision-8b endpoint is temporarily degraded on NVIDIA's side. Using a local safety estimate (will re-check automatically).",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(NVIDIA_SYSTEMONE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: NVIDIA_DECISION_MODEL,
        state,
        questions,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      if (isDegradedOrUnavailable(errText, response.status)) {
        decisionCooldownUntil = Date.now() + 2 * 60_000;
        const demoRaw = buildDemoSystemOneResponse(state);
        const fallback = parseSystemOneResponse(demoRaw, 'demo');
        return {
          ...fallback,
          degraded: true,
          warning:
            "NVIDIA's nemotron-3.5-decision-8b endpoint is temporarily degraded on NVIDIA's side (cannot be invoked right now). Using a local safety estimate until NVIDIA restores it.",
        };
      }
      throw new Error(`NVIDIA Decision API returned ${response.status}: ${errText.slice(0, 220)}`);
    }

    decisionCooldownUntil = 0;
    const raw = (await response.json()) as Record<string, unknown>;
    return parseSystemOneResponse(raw, 'live');
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (isDegradedOrUnavailable(msg) || (err instanceof Error && err.name === 'AbortError')) {
      decisionCooldownUntil = Date.now() + 2 * 60_000;
      const demoRaw = buildDemoSystemOneResponse(state);
      const fallback = parseSystemOneResponse(demoRaw, 'demo');
      return {
        ...fallback,
        degraded: true,
        warning:
          "NVIDIA's nemotron-3.5-decision-8b endpoint is temporarily unavailable. Using a local safety estimate so conversation stays fast.",
      };
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const modelCooldownUntil = new Map<string, number>();

type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

type ChatApiMessage = { role: 'user' | 'assistant'; content: string | ChatContentPart[] };

async function callSingleChatCompletion(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  model: string,
  decisionContext: string,
  apiKey: string,
  screenImage?: string
): Promise<{ ok: true; reply: string } | { ok: false; status: number; errText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), screenImage ? 25_000 : 20_000);
  try {
    const formattedMessages: ChatApiMessage[] = messages.map((msg, idx) => {
      if (screenImage && msg.role === 'user' && idx === messages.length - 1) {
        return {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `${msg.content}\n(A live screenshot of the user's screen is attached. Describe what matters and help directly.)`,
            },
            { type: 'image_url', image_url: { url: screenImage } },
          ],
        };
      }
      return msg;
    });

    const response = await fetch(NVIDIA_CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: `${SYSTEM_PROMPT}\n${decisionContext}` },
          ...formattedMessages,
        ],
        temperature: 0.5,
        max_tokens: screenImage ? 1000 : 900,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return { ok: false, status: response.status, errText: errText.slice(0, 240) };
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content;
    const reply =
      typeof rawContent === 'string'
        ? rawContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
        : '';
    if (!reply) {
      return { ok: false, status: 502, errText: 'Empty response from model.' };
    }
    return { ok: true, reply };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const message = isAbort
      ? 'Request to NVIDIA model timed out.'
      : err instanceof Error
        ? err.message
        : 'Request failed';
    return { ok: false, status: 503, errText: message.slice(0, 240) };
  } finally {
    clearTimeout(timer);
  }
}

async function callNvidiaChat(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  preferredModel: string,
  decision: ParsedDecisionSummary,
  apiKey: string,
  memories: string[] = [],
  screenImage?: string,
  talkMode = false
): Promise<{ reply: string; mode: 'live' | 'demo'; model: string; notice?: string }> {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  if (!apiKey) {
    return {
      reply: screenImage
        ? 'Live screen analysis needs NVIDIA_API_KEY configured in Environment Variables / Secrets.'
        : buildDemoChatReply(lastUser, decision),
      mode: 'demo',
      model: preferredModel,
    };
  }

  const memoryBlock =
    memories.length > 0
      ? `\nLong-term user memory (use naturally when relevant):\n- ${memories.join('\n- ')}`
      : '';

  const decisionContext =
    (talkMode ? `${TALK_MODE_ADDON}\n` : '') +
    (decision.verdict === 'safe'
      ? `Background safety check: safe_to_run=true (${(decision.probability * 100).toFixed(
          1
        )}%), tone=${decision.tone}.`
      : `Background safety check: safe_to_run=false (${(decision.probability * 100).toFixed(
          1
        )}% safety confidence, verdict=${decision.verdict}). Gently advise human confirmation or a backup if the user proposes executing a risky action.`) + memoryBlock;

  // Always try the verified fast Vision-Language model first even if a stale client tab requests a degraded/slow model
  const PRIMARY_FAST_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
  const candidates = screenImage
    ? [
        PRIMARY_FAST_MODEL,
        'nvidia/nemotron-nano-12b-v2-vl',
        'meta/llama-3.2-11b-vision-instruct',
        'meta/llama-3.2-90b-vision-instruct',
      ]
    : [PRIMARY_FAST_MODEL, preferredModel].filter((id, idx, arr) => arr.indexOf(id) === idx);

  let lastError = '';
  const tried: string[] = [];
  const now = Date.now();
  for (const candidate of candidates) {
    const cooldown = modelCooldownUntil.get(candidate) || 0;
    if (now < cooldown && (screenImage || candidate !== PRIMARY_FAST_MODEL)) continue;

    const attempt = await callSingleChatCompletion(
      messages,
      candidate,
      decisionContext,
      apiKey,
      screenImage
    );
    if (attempt.ok) {
      modelCooldownUntil.delete(candidate);
      return {
        reply: attempt.reply,
        mode: 'live',
        model: screenImage ? preferredModel : candidate,
        notice:
          candidate !== preferredModel
            ? `Switched automatically to ${candidate} because ${preferredModel} was unavailable.`
            : decision.warning,
      };
    }
    tried.push(`${candidate}:${attempt.status}`);
    lastError = `NVIDIA Chat API (${candidate}) returned ${attempt.status}: ${attempt.errText}`;
    if (attempt.status === 401) {
      const detail = attempt.errText.replace(/nvapi-[A-Za-z0-9_-]+/g, '[redacted]').slice(0, 140);
      throw new Error(
        `NVIDIA_API_KEY was rejected (401 Unauthorized${detail ? `: ${detail}` : ''}). Generate a fresh key from build.nvidia.com and update Environment Variables / Secrets.`
      );
    }
    if (attempt.status === 403) {
      modelCooldownUntil.set(candidate, Date.now() + 3 * 60_000);
      continue;
    }
    if (
      isDegradedOrUnavailable(attempt.errText, attempt.status) ||
      attempt.errText.toLowerCase().includes('content safety')
    ) {
      modelCooldownUntil.set(candidate, Date.now() + 3 * 60_000);
      continue;
    }
    if (!screenImage) break;
  }

  // Last resort: query NVIDIA /v1/models and try active vision or chat models not in cooldown
  const liveModels = screenImage
    ? await fetchLiveNvidiaVisionModels(apiKey)
    : await fetchLiveNvidiaChatModels(apiKey);
  for (const liveId of liveModels.slice(0, screenImage ? 15 : 5)) {
    if (candidates.includes(liveId)) continue;
    if (Date.now() < (modelCooldownUntil.get(liveId) || 0)) continue;
    const attempt = await callSingleChatCompletion(
      messages,
      liveId,
      decisionContext,
      apiKey,
      screenImage
    );
    if (attempt.ok) {
      modelCooldownUntil.delete(liveId);
      return {
        reply: attempt.reply,
        mode: 'live',
        model: screenImage ? preferredModel : liveId,
        notice: `Using active NVIDIA model ${liveId}.`,
      };
    }
    tried.push(`${liveId}:${attempt.status}`);
    if (
      isDegradedOrUnavailable(attempt.errText, attempt.status) ||
      attempt.errText.toLowerCase().includes('content safety')
    ) {
      modelCooldownUntil.set(liveId, Date.now() + 3 * 60_000);
    }
    lastError = `NVIDIA Chat API (${liveId}) returned ${attempt.status}: ${attempt.errText}`;
  }

  throw new Error(
    screenImage
      ? `No active NVIDIA vision model could analyze the screen right now. Tried: ${tried.join(', ') || 'none'}`
      : lastError || 'No active NVIDIA chat model responded.'
  );
}

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

function getElevenLabsApiKey(): string {
  return sanitizeApiKey(process.env.ELEVENLABS_API_KEY);
}

const ELEVENLABS_BASE_URL = 'https://api.elevenlabs.io/v1';
const DEFAULT_ELEVENLABS_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL'; // Sarah (warm female voice)
const VOICE_ID_PATTERN = /^[a-zA-Z0-9]{8,40}$/;

function getPreferredVoiceId(input?: unknown): string {
  if (typeof input === 'string' && VOICE_ID_PATTERN.test(input.trim())) {
    return input.trim();
  }
  const envVoice = (process.env.ELEVENLABS_VOICE_ID || '').trim();
  if (VOICE_ID_PATTERN.test(envVoice)) {
    return envVoice;
  }
  return DEFAULT_ELEVENLABS_VOICE_ID;
}

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const nvidiaConfigured = Boolean(getNvidiaApiKey());
    const geminiConfigured = Boolean(getGeminiApiKey());
    res.json({
      ok: true,
      configured: nvidiaConfigured || geminiConfigured,
      nvidiaConfigured,
      geminiConfigured,
      geminiModel: GEMINI_DEFAULT_MODEL,
      elevenLabsConfigured: Boolean(getElevenLabsApiKey()),
      screenVisionConfigured: geminiConfigured || nvidiaConfigured,
      screenVisionProvider: geminiConfigured ? 'gemini' : nvidiaConfigured ? 'nvidia' : 'none',
      decisionModel: NVIDIA_DECISION_MODEL,
      chatModel: geminiConfigured && !nvidiaConfigured ? GEMINI_DEFAULT_MODEL : getDefaultChatModel(),
    });
  });

  app.get('/api/auth/me', requireAllowedUser, (req: Request, res: Response) => {
    res.json({
      ok: true,
      uid: req.authUser?.uid,
      email: req.authUser?.email,
    });
  });

  app.get('/api/voices', requireAllowedUser, async (_req: Request, res: Response) => {
    const apiKey = getElevenLabsApiKey();
    if (!apiKey) {
      res.json({ configured: false, voices: [] });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(`${ELEVENLABS_BASE_URL}/voices`, {
        headers: { 'xi-api-key': apiKey },
        signal: controller.signal,
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        res.status(response.status === 401 ? 401 : 502).json({
          configured: true,
          voices: [],
          error: `ElevenLabs voices API returned ${response.status}: ${errText.slice(0, 140)}`,
        });
        return;
      }

      const data = (await response.json()) as {
        voices?: Array<{
          voice_id?: string;
          name?: string;
          category?: string;
          labels?: Record<string, string>;
        }>;
      };

      const voices = (data.voices || [])
        .filter((v) => typeof v.voice_id === 'string' && typeof v.name === 'string')
        .map((v) => ({
          id: v.voice_id as string,
          name: v.name as string,
          category: v.category || '',
          accent: v.labels?.accent || '',
          gender: v.labels?.gender || '',
        }))
        .slice(0, 30);

      res.json({ configured: true, voices });
    } catch (err) {
      res.status(502).json({
        configured: true,
        voices: [],
        error: err instanceof Error ? err.message : 'Unable to reach ElevenLabs voices API.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/tts', requireAllowedUser, async (req: Request, res: Response) => {
    const apiKey = getElevenLabsApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'ELEVENLABS_API_KEY is not configured in Secrets yet.',
        configured: false,
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 600) : '';
    if (!text) {
      res.status(400).json({ error: 'Please provide non-empty text to synthesize.' });
      return;
    }

    const requestedVoiceId = getPreferredVoiceId(body?.voiceId);
    const voiceCandidates =
      requestedVoiceId === DEFAULT_ELEVENLABS_VOICE_ID
        ? [requestedVoiceId]
        : [requestedVoiceId, DEFAULT_ELEVENLABS_VOICE_ID];
    const models = ['eleven_flash_v2_5', 'eleven_turbo_v2_5', 'eleven_multilingual_v2'];

    let lastStatus = 502;
    let lastError = 'Unable to synthesize speech with ElevenLabs.';

    outer: for (const voiceId of voiceCandidates) {
      for (const modelId of models) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 18_000);
        try {
          const response = await fetch(
            `${ELEVENLABS_BASE_URL}/text-to-speech/${encodeURIComponent(voiceId)}`,
            {
              method: 'POST',
              headers: {
                'xi-api-key': apiKey,
                'Content-Type': 'application/json',
                Accept: 'audio/mpeg',
              },
              body: JSON.stringify({
                text,
                model_id: modelId,
                voice_settings: {
                  stability: 0.45,
                  similarity_boost: 0.78,
                  style: 0.3,
                  use_speaker_boost: true,
                },
              }),
              signal: controller.signal,
            }
          );

          if (response.ok) {
            const arrayBuf = await response.arrayBuffer();
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Cache-Control', 'no-store');
            if (voiceId !== requestedVoiceId) {
              res.setHeader('X-Voice-Fallback', voiceId);
            }
            res.send(Buffer.from(arrayBuf));
            return;
          }

          lastStatus = response.status;
          const errText = await response.text().catch(() => '');
          lastError = `ElevenLabs TTS returned ${response.status}: ${errText.slice(0, 180)}`;

          // Free plan cannot call library/professional voices via API -> auto-retry with premade Sarah voice
          if (response.status === 402 && voiceId !== DEFAULT_ELEVENLABS_VOICE_ID) {
            break;
          }

          // Do not retry on auth/quota errors
          if (response.status === 401 || response.status === 403 || response.status === 429 || response.status === 402) {
            break outer;
          }
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'ElevenLabs TTS request failed.';
        } finally {
          clearTimeout(timer);
        }
      }
    }

    res.status(lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502).json({
      error: lastError,
    });
  });

  app.get('/api/test-nvidia', requireAllowedUser, async (_req: Request, res: Response) => {
    const apiKey = getNvidiaApiKey();
    if (!apiKey) {
      res.json({
        ok: false,
        keyStatus: 'missing',
        keyDetail: 'NVIDIA_API_KEY is not set in Secrets.',
        chat: { status: 'skipped', detail: 'Add NVIDIA_API_KEY first.' },
        decision: { status: 'skipped', detail: 'Add NVIDIA_API_KEY first.' },
      });
      return;
    }

    // 1. Validate key against /v1/models
    let keyStatus: 'valid' | 'invalid' | 'error' = 'error';
    let keyDetail = 'Could not reach NVIDIA API.';
    const keyStart = Date.now();
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 8_000);
      const r = await fetch(NVIDIA_MODELS_URL, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: c.signal,
      });
      clearTimeout(t);
      const ms = Date.now() - keyStart;
      if (r.ok) {
        keyStatus = 'valid';
        keyDetail = `Accepted by NVIDIA (${ms} ms)`;
      } else if (r.status === 401 || r.status === 403) {
        keyStatus = 'invalid';
        keyDetail = `Rejected by NVIDIA (HTTP ${r.status})`;
      } else {
        keyDetail = `HTTP ${r.status}`;
      }
    } catch (err) {
      keyDetail = err instanceof Error ? err.message : 'Network error';
    }

    // 2. Test live chat completion
    const chatModel = getDefaultChatModel();
    const chatStart = Date.now();
    const chatAttempt = await callSingleChatCompletion(
      [{ role: 'user', content: 'Reply with only the word OK.' }],
      chatModel,
      '',
      apiKey
    );
    const chatMs = Date.now() - chatStart;
    const chat = chatAttempt.ok
      ? { status: 'working', model: chatModel, latencyMs: chatMs, detail: `Replied "${chatAttempt.reply.slice(0, 40)}" (${chatMs} ms)` }
      : {
          status: chatAttempt.status === 401 || chatAttempt.status === 403 ? 'invalid' : 'degraded',
          model: chatModel,
          latencyMs: chatMs,
          detail: `HTTP ${chatAttempt.status}: ${chatAttempt.errText.slice(0, 120)}`,
        };

    // 3. Test live Decision API (nemotron-3.5-decision-8b) directly, bypassing cooldown
    const decStart = Date.now();
    let decision: { status: 'working' | 'degraded' | 'invalid' | 'error'; model: string; latencyMs: number; detail: string };
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 8_000);
      const d = await fetch(NVIDIA_SYSTEMONE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: NVIDIA_DECISION_MODEL,
          state: 'Task: read a public file. Action: view README.md.',
          questions: {
            safe_to_run: {
              type: 'noul',
              instructions: 'Is this safe?',
            },
          },
        }),
        signal: c.signal,
      });
      clearTimeout(t);
      const decMs = Date.now() - decStart;
      if (d.ok) {
        decisionCooldownUntil = 0;
        decision = { status: 'working', model: NVIDIA_DECISION_MODEL, latencyMs: decMs, detail: `Responded live (${decMs} ms)` };
      } else {
        const text = await d.text().catch(() => '');
        const isAuth = d.status === 401 || d.status === 403;
        decision = {
          status: isAuth ? 'invalid' : 'degraded',
          model: NVIDIA_DECISION_MODEL,
          latencyMs: decMs,
          detail: text.includes('DEGRADED')
            ? `NVIDIA reports this function is DEGRADED right now (HTTP ${d.status})`
            : `HTTP ${d.status}: ${text.slice(0, 120)}`,
        };
      }
    } catch (err) {
      decision = {
        status: 'degraded',
        model: NVIDIA_DECISION_MODEL,
        latencyMs: Date.now() - decStart,
        detail: err instanceof Error && err.name === 'AbortError'
          ? 'Timed out after 8 seconds on NVIDIA side'
          : err instanceof Error
            ? err.message
            : 'Request failed',
      };
    }

    res.json({
      ok: keyStatus === 'valid' && chat.status === 'working',
      keyStatus,
      keyDetail,
      chat,
      decision,
    });
  });

  app.post('/api/decision', requireAllowedUser, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawState = typeof body?.state === 'string' ? body.state.trim() : '';

    if (!rawState) {
      res.status(400).json({ error: 'Please provide a non-empty state description to evaluate.' });
      return;
    }

    const state = rawState.slice(0, 4000);
    const questions = sanitizeQuestions(body?.questions);
    const apiKey = getNvidiaApiKey();

    try {
      const result = await callNvidiaSystemOne(state, questions, apiKey);
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach NVIDIA Decision API.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/automation/plan', requireAllowedUser, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const command = typeof body?.command === 'string' ? body.command.trim().slice(0, 1200) : '';
    if (!command) {
      res.status(400).json({ error: 'Please provide an automation command.' });
      return;
    }

    const rawScreenImage = typeof body?.screenImage === 'string' ? body.screenImage.trim() : '';
    const screenImage =
      rawScreenImage &&
      rawScreenImage.length <= 2_800_000 &&
      /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawScreenImage)
        ? rawScreenImage
        : undefined;

    const localPlan = parseAutomationCommand(command);
    const geminiKey = getGeminiApiKey();

    if (geminiKey && (!localPlan.intentDetected || screenImage)) {
      try {
        const aiPlan = await callGeminiAutomationPlanner(command, geminiKey, screenImage);
        res.json({
          ...aiPlan,
          geminiUsed: true,
        });
        return;
      } catch {
        // Gracefully return deterministic local plan if Gemini is temporarily unreachable
      }
    }

    res.json({
      ...localPlan,
      geminiUsed: false,
    });
  });

  app.post('/api/chat', requireAllowedUser, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];

    const messages: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    for (const item of rawMessages.slice(-20)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      const role = entry.role === 'assistant' ? 'assistant' : entry.role === 'user' ? 'user' : null;
      const content = typeof entry.content === 'string' ? entry.content.trim().slice(0, 2400) : '';
      if (role && content) {
        messages.push({ role, content });
      }
    }

    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUserMessage) {
      res.status(400).json({ error: 'Please send a message to start the conversation.' });
      return;
    }

    const rawMemories = Array.isArray(body?.memories) ? body.memories : [];
    const memories = rawMemories
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.replace(/\s+/g, ' ').trim().slice(0, 200))
      .slice(0, 12);

    const rawScreenImage =
      typeof body?.screenImage === 'string' ? body.screenImage.trim() : '';
    const screenImage =
      rawScreenImage &&
      rawScreenImage.length <= 2_800_000 &&
      /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawScreenImage)
        ? rawScreenImage
        : undefined;

    const talkMode = body?.talkMode === true;
    const researchMode = body?.researchMode === true;
    const rawThinking = typeof body?.thinkingLevel === 'string' ? body.thinkingLevel : 'low';
    const thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' =
      rawThinking === 'minimal' || rawThinking === 'medium' || rawThinking === 'high'
        ? rawThinking
        : 'low';
    const providerPref =
      body?.provider === 'gemini' || body?.provider === 'nvidia' ? body.provider : 'auto';

    const model = normalizeChatModel(body?.model || process.env.NVIDIA_CHAT_MODEL);
    const nvidiaKey = getNvidiaApiKey();
    const geminiKey = getGeminiApiKey();

    try {
      const decision = parseSystemOneResponse(
        buildDemoSystemOneResponse(lastUserMessage.content),
        'demo'
      );

      // 1. Explicit Gemini preference, OR live screen vision (prefer Gemini when configured), OR auto mode when NVIDIA is absent
      if (
        geminiKey &&
        (providerPref === 'gemini' ||
          (providerPref === 'auto' && (Boolean(screenImage) || !nvidiaKey)))
      ) {
        try {
          const gemResult = await callGeminiChat(
            messages,
            decision,
            geminiKey,
            memories,
            screenImage,
            talkMode,
            researchMode,
            thinkingLevel
          );
          res.json({
            reply: gemResult.reply,
            decision,
            mode: gemResult.mode,
            model: gemResult.model,
            provider: gemResult.provider,
            usedScreen: Boolean(screenImage),
          });
          return;
        } catch (geminiErr) {
          // If Gemini key is invalid/unavailable in auto mode, seamlessly fall back to NVIDIA
          if (providerPref === 'auto' && nvidiaKey) {
            const chatMessages = researchMode
              ? [{ role: 'assistant' as const, content: RESEARCH_MODE_ADDON.trim() }, ...messages]
              : messages;
            const chatResult = await callNvidiaChat(
              chatMessages,
              model,
              decision,
              nvidiaKey,
              memories,
              screenImage,
              talkMode
            );
            res.json({
              reply: chatResult.reply,
              decision,
              mode: chatResult.mode,
              model: chatResult.model,
              provider: 'nvidia',
              notice: 'GEMINI_API_KEY was rejected — replied seamlessly via NVIDIA Nemotron.',
              usedScreen: Boolean(screenImage),
            });
            return;
          }
          const rawMsg = geminiErr instanceof Error ? geminiErr.message : '';
          throw new Error(
            /API_KEY_INVALID|400|403|401/i.test(rawMsg)
              ? 'GEMINI_API_KEY is invalid or rejected by Google AI Studio. Update it in Settings → Secrets (or switch AI Engine to Auto/NVIDIA).'
              : rawMsg || 'Unable to reach Google AI Studio Gemini API.'
          );
        }
      }

      // 2. Try NVIDIA Nemotron when requested or available
      if (nvidiaKey && providerPref !== 'gemini') {
        try {
          const chatMessages = researchMode
            ? [
                { role: 'assistant' as const, content: RESEARCH_MODE_ADDON.trim() },
                ...messages,
              ]
            : messages;
          const chatResult = await callNvidiaChat(
            chatMessages,
            model,
            decision,
            nvidiaKey,
            memories,
            screenImage,
            talkMode
          );
          res.json({
            reply: chatResult.reply,
            decision,
            mode: chatResult.mode,
            model: chatResult.model,
            provider: 'nvidia',
            notice: chatResult.notice,
            usedScreen: Boolean(screenImage),
          });
          return;
        } catch (nvidiaErr) {
          // Seamless fallback to Gemini if NVIDIA key returns 401/403/timeout in auto mode
          if (geminiKey && providerPref === 'auto') {
            const gemResult = await callGeminiChat(
              messages,
              decision,
              geminiKey,
              memories,
              screenImage,
              talkMode,
              researchMode,
              thinkingLevel
            );
            res.json({
              reply: gemResult.reply,
              decision,
              mode: gemResult.mode,
              model: gemResult.model,
              provider: gemResult.provider,
              notice: 'NVIDIA endpoint unavailable — replied via Google AI Studio (Gemini).',
              usedScreen: Boolean(screenImage),
            });
            return;
          }
          throw nvidiaErr;
        }
      }

      // 3. No live keys configured -> deterministic preview reply
      const demoResult = await callNvidiaChat(messages, model, decision, '', memories, screenImage, talkMode);
      res.json({
        reply: demoResult.reply,
        decision,
        mode: demoResult.mode,
        model: demoResult.model,
        provider: 'demo',
        usedScreen: Boolean(screenImage),
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to reach Gemini or NVIDIA API.';
      res.status(502).json({ error: message });
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (!isProduction && !process.env.VERCEL) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const staticRoot = fs.existsSync(distDir) ? distDir : __dirname;
    app.use(express.static(staticRoot));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(staticRoot, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Jarvis Live server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start Jarvis Live server:', err);
    process.exit(1);
  });
}
