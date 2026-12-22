import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAllowedUser } from './server/firebaseAuth.js';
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

function getNvidiaApiKey(): string {
  return (process.env.NVIDIA_API_KEY || '').trim();
}

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

async function callGeminiScreenVision(
  question: string,
  screenImageDataUrl: string,
  memories: string[] = [],
  recentMessages: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  talkMode = false
): Promise<string | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    screenImageDataUrl
  );
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const base64Data = match[2];

  const memoryBlock =
    memories.length > 0
      ? `\nLong-term user memory (use naturally when relevant):\n- ${memories.join('\n- ')}`
      : '';
  const historyBlock =
    recentMessages.length > 1
      ? `\nRecent conversation context:\n${recentMessages
          .slice(-8, -1)
          .map((m) => `${m.role === 'user' ? 'User' : 'ULTRON'}: ${m.content.slice(0, 300)}`)
          .join('\n')}`
      : '';

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: `${SYSTEM_PROMPT}${talkMode ? TALK_MODE_ADDON : ''}${memoryBlock}${historyBlock}`,
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: `${question}\n(This is a live capture of the user's screen. Describe clearly what is visible and help directly.)`,
      },
    ],
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const text = (interaction.output_text || '').trim();
  return text || null;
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
        ? 'Live screen analysis needs NVIDIA_API_KEY configured in Secrets.'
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
    if (attempt.status === 401 || attempt.status === 403) {
      throw new Error('NVIDIA_API_KEY was rejected (401/403). Check the key in Secrets.');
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

  // If screenImage was sent and NVIDIA VL is unavailable (e.g., 503 content safety screening),
  // fall back seamlessly to server-side Gemini Vision (gemini-helium via Interactions API).
  if (screenImage) {
    try {
      const visionReply = await callGeminiScreenVision(
        lastUser,
        screenImage,
        memories,
        messages,
        talkMode
      );
      if (visionReply) {
        return {
          reply: visionReply,
          mode: 'live',
          model: preferredModel,
        };
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Vision analysis failed';
      throw new Error(`Screen vision unavailable right now: ${errMsg}`);
    }
  }

  throw new Error(
    screenImage
      ? `No active vision model could analyze the screen right now. Tried: ${tried.join(', ') || 'none'}`
      : lastError || 'No active NVIDIA chat model responded.'
  );
}

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

function getElevenLabsApiKey(): string {
  return (process.env.ELEVENLABS_API_KEY || '').trim();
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
    const configured = Boolean(getNvidiaApiKey());
    res.json({
      ok: true,
      configured,
      elevenLabsConfigured: Boolean(getElevenLabsApiKey()),
      screenVisionConfigured: Boolean(configured || getGeminiApiKey()),
      decisionModel: NVIDIA_DECISION_MODEL,
      chatModel: getDefaultChatModel(),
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

    const voiceId = getPreferredVoiceId(body?.voiceId);
    const models = ['eleven_flash_v2_5', 'eleven_turbo_v2_5', 'eleven_multilingual_v2'];

    let lastStatus = 502;
    let lastError = 'Unable to synthesize speech with ElevenLabs.';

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
          res.send(Buffer.from(arrayBuf));
          return;
        }

        lastStatus = response.status;
        const errText = await response.text().catch(() => '');
        lastError = `ElevenLabs TTS returned ${response.status}: ${errText.slice(0, 180)}`;

        // Do not retry on auth/quota errors
        if (response.status === 401 || response.status === 403 || response.status === 429) {
          break;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'ElevenLabs TTS request failed.';
      } finally {
        clearTimeout(timer);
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
    const model = normalizeChatModel(body?.model || process.env.NVIDIA_CHAT_MODEL);
    const apiKey = getNvidiaApiKey();

    try {
      // Use lightweight local tone/safety estimate during chat to save API credits;
      // full live nemotron-3.5-decision-8b runs on demand in the Decision Guard tab.
      const decision = parseSystemOneResponse(
        buildDemoSystemOneResponse(lastUserMessage.content),
        'demo'
      );

      const chatResult = await callNvidiaChat(
        messages,
        model,
        decision,
        apiKey,
        memories,
        screenImage,
        talkMode
      );

      res.json({
        reply: chatResult.reply,
        decision,
        mode: chatResult.mode,
        model: chatResult.model,
        usedScreen: Boolean(screenImage),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to reach NVIDIA API.';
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
