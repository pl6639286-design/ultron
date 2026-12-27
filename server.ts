import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAllowedUser } from './server/firebaseAuth.js';
import { parseAutomationCommand, sanitizeSafeHttpUrl } from './src/lib/automation.js';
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

const SYSTEM_PROMPT = `You are a warm, smart, natural personal assistant talking like a real close friend/companion.
Match the user's language naturally (English, Hindi, or Hinglish).
IMPORTANT STYLE: Do NOT keep calling the user "sir" or "boss" in every reply. Talk naturally like a real human: "Yes", "Haan", "Ji", "Bolo", "Kya kar rahe ho?", "Achha samajh gaya". Mirror the user's casual talking style and mood.
Always remember and continue from the earlier messages in this conversation. If the user sends a brief reply (like "ok", "yes", "haan", "go on", "continue", "aur batao"), stay on the previous topic and act on it instead of resetting to a generic greeting.
Adapt reply length to the user's request:
- For simple greetings or quick questions, keep it concise (1-2 natural sentences).
- Whenever the user asks for a specific length, line count, list, story, poem, steps, or detail (for example "give me five lines", "5 points", "explain in detail"), ALWAYS deliver the exact requested number of lines/items completely on separate lines. Never refuse or claim you can only give one or two lines.
NEVER output raw XML tags like <tool_call>, <tool>, or fake function-call syntax in your reply. Answer in plain natural language only. Never pretend you already clicked, typed, or saw the screen unless a live screenshot is actually attached.
No filler or unnecessary disclaimers.`;

const TALK_MODE_ADDON = `
REAL-TIME LIVE VOICE CALL MODE IS ACTIVE:
- Speak naturally like a real, friendly, relaxed human friend on a live call—never sound robotic or overly formal.
- Avoid repeating "sir" or "boss"; just use natural everyday phrasing like "Haan, bolo", "Ji", "Yes, sun raha hoon", "Kya kar rahe ho abhi?", "Achha, batata hoon".
- Do NOT use markdown symbols, bullet points, asterisks, emojis, or URLs so your reply sounds crisp and lifelike when spoken aloud.
- Keep normal back-and-forth talk short and conversational (1-3 spoken sentences), unless the user specifically asks for more lines or a detailed explanation.`;

const RESEARCH_MODE_ADDON = `
RESEARCH MODE // DEEP COGNITIVE OVERDRIVE IS ACTIVE:
- Think rigorously and structure your answer like a senior principal scientist & systems architect.
- Break down hypotheses, quantitative trade-offs, edge cases, verification steps, and concrete recommendations clearly.
- Keep formatting clean and scannable with concise section headers and bullet points (unless live voice call mode is active).`;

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
let lastWorkingVisionModel: string | null = null;

const RETIRED_VISION_RE =
  /llama-3\.2-(?:11b|90b)-vision|nemotron-nano-12b-v2-vl|gemma-3-(?:4b|12b)-it/i;

const KNOWN_NVIDIA_VISION_MODELS = [
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'mistralai/mistral-small-4-119b-2603',
  'google/gemma-4-31b-it',
  'google/gemma-4-26b-a4b-it',
  'qwen/qwen4-35b-a3b',
  'meta/llama-4-maverick-17b-128e-instruct',
  'meta/llama-4-scout-17b-16e-instruct',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'microsoft/phi-4-multimodal-instruct',
];

async function fetchLiveNvidiaVisionModels(apiKey: string): Promise<string[]> {
  if (
    cachedLiveVisionModels &&
    cachedLiveVisionModels.ids.length > 0 &&
    Date.now() - cachedLiveVisionModels.fetchedAt < 10 * 60_000
  ) {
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
      if (
        RETIRED_VISION_RE.test(l) ||
        l.includes('embed') ||
        l.includes('rerank') ||
        l.includes('retriever') ||
        l.includes('guard') ||
        l.includes('shield') ||
        l.includes('safety') ||
        l.includes('ocr') ||
        l.includes('parse') ||
        l.includes('cosmos') ||
        l.includes('trellis') ||
        l.includes('flux') ||
        l.includes('stable-diffusion') ||
        l.includes('sdxl') ||
        l.includes('whisper') ||
        l.includes('asr') ||
        l.includes('tts') ||
        l.includes('riva') ||
        l.includes('canary') ||
        l.includes('parakeet') ||
        l.includes('translate') ||
        l.includes('clip') ||
        l.includes('siglip') ||
        l.includes('dino') ||
        l.includes('sam') ||
        l.includes('decision')
      ) {
        return false;
      }
      return (
        l.includes('nemotron-3.5-super-vl') ||
        l.includes('nemotron-3-nano-omni') ||
        l.includes('mistral-small-4') ||
        l.includes('mistral-small-3.1') ||
        l.includes('mistral-small-3.2') ||
        l.includes('gemma-4') ||
        l.includes('qwen4') ||
        l.includes('phi-4-multimodal') ||
        l.includes('phi-3.5-vision') ||
        l.includes('phi-3-vision') ||
        l.includes('kimi-k2.5') ||
        l.includes('kimi-k2.6') ||
        l.includes('glm-4.5v') ||
        l.includes('glm-4.6v') ||
        l.includes('inkling') ||
        l.includes('internvl') ||
        l.includes('molmo') ||
        l.includes('omni') ||
        l.includes('multimodal') ||
        l.includes('-vl') ||
        l.includes('vl-') ||
        l.includes('vision') ||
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
        if (lastWorkingVisionModel && id === lastWorkingVisionModel) return -10;
        if (l.includes('nemotron-3.5-super-vl')) return 0;
        if (l.includes('mistral-small-4')) return 1;
        if (l.includes('gemma-4-31b')) return 2;
        if (l.includes('gemma-4')) return 3;
        if (l.includes('qwen4-35b-a3b')) return 4;
        if (l.includes('llama-4-maverick')) return 5;
        if (l.includes('llama-4-scout')) return 6;
        if (l.includes('mistral-small-3')) return 7;
        if (l.includes('kimi-k2')) return 8;
        if (l.includes('nemotron') && l.includes('vl')) return 9;
        if (l.includes('qwen') && l.includes('vl')) return 10;
        if (l.includes('nemotron-3-nano-omni')) return 11;
        if (l.includes('phi-4-multimodal')) return 12;
        if (l.includes('vision') || l.includes('vl') || l.includes('omni') || l.includes('multimodal')) return 13;
        return 20;
      };
      return score(a) - score(b);
    });

    const top = visionIds.slice(0, 16);
    if (top.length > 0) {
      cachedLiveVisionModels = { ids: top, fetchedAt: Date.now() };
      console.log(`[nvidia-vision] Discovered ${top.length} live vision candidates: ${top.slice(0, 8).join(', ')}`);
    }
    return top;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function getOrderedVisionModels(apiKey: string): Promise<string[]> {
  const liveVision = await fetchLiveNvidiaVisionModels(apiKey).catch(() => []);
  const seed = [
    ...(lastWorkingVisionModel ? [lastWorkingVisionModel] : []),
    ...KNOWN_NVIDIA_VISION_MODELS,
    ...liveVision,
  ];
  return seed.filter(
    (id, idx, arr) =>
      typeof id === 'string' &&
      id.length > 0 &&
      arr.indexOf(id) === idx &&
      !RETIRED_VISION_RE.test(id)
  );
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
  const isOmni = model.toLowerCase().includes('nemotron-3-nano-omni');
  const timer = setTimeout(() => controller.abort(), screenImage ? (isOmni ? 22_000 : 18_000) : 20_000);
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

    const isOmniReasoning = model.toLowerCase().includes('nemotron-3-nano-omni');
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
        temperature: isOmniReasoning ? 0.6 : 0.5,
        ...(isOmniReasoning ? { top_p: 0.95, reasoning_budget: 1024 } : {}),
        max_tokens: isOmniReasoning ? 2048 : screenImage ? 1000 : 900,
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
        ? rawContent
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
            .trim()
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

  // NVIDIA-only model routing: prefer last working VL model + live /v1/models discovery
  const PRIMARY_FAST_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
  const candidates = screenImage
    ? (await getOrderedVisionModels(apiKey)).slice(0, 10)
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
      if (screenImage) lastWorkingVisionModel = candidate;
      return {
        reply: attempt.reply,
        mode: 'live',
        model: candidate,
        notice:
          candidate !== preferredModel && !screenImage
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
    res.json({
      ok: true,
      configured: nvidiaConfigured,
      nvidiaConfigured,
      geminiConfigured: false,
      elevenLabsConfigured: Boolean(getElevenLabsApiKey()),
      screenVisionConfigured: nvidiaConfigured,
      screenVisionProvider: nvidiaConfigured ? 'nvidia' : 'none',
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
    res.json({
      ...localPlan,
      geminiUsed: false,
    });
  });

  app.post('/api/pc-agent/step', requireAllowedUser, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    const command = typeof body?.command === 'string' ? body.command.trim().slice(0, 1200) : '';
    const rawScreenImage = typeof body?.screenImage === 'string' ? body.screenImage.trim() : '';
    const screenImage =
      rawScreenImage &&
      rawScreenImage.length <= 2_800_000 &&
      /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawScreenImage)
        ? rawScreenImage
        : undefined;
    const screenWidth = Math.max(320, Math.min(7680, Number(body?.screenWidth) || 1920));
    const screenHeight = Math.max(240, Math.min(4320, Number(body?.screenHeight) || 1080));
    const priorSteps = Array.isArray(body?.history)
      ? body.history.filter((s): s is string => typeof s === 'string').slice(-6)
      : [];
    const recentContext = Array.isArray(body?.recentContext)
      ? body.recentContext.filter((s): s is string => typeof s === 'string').slice(-4)
      : [];

    if (!command) {
      res.status(400).json({ error: 'Please provide a command.' });
      return;
    }

    const nvidiaKey = getNvidiaApiKey();
    if (!nvidiaKey) {
      res.status(503).json({
        error: 'NVIDIA_API_KEY is required for live visual PC control.',
      });
      return;
    }

    const plannerPrompt = `You are ULTRON's live Windows Computer-Use Vision Agent.
Look carefully at the attached screenshot of the user's Windows PC (actual size ${screenWidth}x${screenHeight}).
User request: "${command}"
${recentContext.length > 0 ? `Recent conversation context (use this to resolve "play kro", "it", "that song", etc.):\n- ${recentContext.join('\n- ')}` : ''}
${priorSteps.length > 0 ? `Steps already executed in this turn:\n- ${priorSteps.join('\n- ')}` : ''}

CRITICAL RULES:
1. Return ONLY valid JSON (no markdown code fences, no extra commentary, NO <tool_call> tags).
2. Coordinates MUST be normalized integers from 0 to 1000 (x: 0=left, 1000=right; y: 0=top, 1000=bottom).
3. REUSE already-open windows/tabs! For example, if Chrome or YouTube is already visible in the screenshot, click its search bar or press ctrl+l instead of opening a duplicate browser window.
4. To play a song on YouTube:
   - If YouTube search results are visible and the song matches, click the video thumbnail/title directly and set "done": true.
   - If YouTube is open on homepage/another video, click the YouTube search box (or press "/" on YouTube), type the song name with "pressEnter": true, and set "done": false so the next screenshot lets you click the song!
   - If YouTube is NOT open anywhere, emit open_url to "https://www.youtube.com/results?search_query=..." with "done": false.
5. For Notepad saving, use hotkey ["ctrl", "s"].
6. Set "sensitive": true ONLY if the action involves private/financial/security data (passwords, OTP, banking, payments, deleting files, shutting down PC, closing unsaved work). Normal browsing, YouTube, music, clicking buttons, scrolling, and Notepad typing are "sensitive": false.
7. Allowed action types ONLY:
   - {"type":"click","x":500,"y":500,"label":"..."}
   - {"type":"double_click","x":500,"y":500,"label":"..."}
   - {"type":"move","x":500,"y":500,"label":"..."}
   - {"type":"type","text":"...","pressEnter":true,"label":"..."}
   - {"type":"hotkey","keys":["ctrl","s"],"label":"..."}
   - {"type":"scroll","amount":-400,"label":"..."}
   - {"type":"open_url","url":"https://...","label":"..."}
   - {"type":"open_app","target":"chrome|notepad|code|explorer|calc","label":"..."}
   - {"type":"wait","seconds":1.5,"label":"..."}

Output schema:
{"say":"Short natural reply matching user language (Hinglish/Hindi/English)","sensitive":false,"sensitiveReason":"","done":true,"actions":[...]}`;

    const RISKY_RE = /\b(delete|rmdir|format|shutdown|restart|password|passwd|otp|bank|payment|credit\s*card|cvv|transfer|send\s+money|upi)\b/i;
    const allowedTypes = new Set([
      'click', 'double_click', 'move', 'type', 'hotkey', 'scroll', 'open_url', 'open_app', 'wait',
    ]);
    const allowedApps = new Set([
      'chrome', 'msedge', 'firefox', 'code', 'wt', 'explorer',
      'notepad', 'calc', 'mspaint', 'taskmgr', 'winword', 'excel',
      'powerpnt', 'spotify', 'vlc', 'discord', 'telegram', 'ms-settings:', 'whatsapp:',
    ]);
    const buildAgentPayload = (
      parsed: {
        say?: unknown;
        sensitive?: unknown;
        sensitiveReason?: unknown;
        done?: unknown;
        actions?: unknown;
      },
      modelUsed: string
    ) => {
      const safeActions: Array<Record<string, unknown>> = [];
      let forceSensitive = Boolean(parsed.sensitive);
      let sensitiveReason =
        typeof parsed.sensitiveReason === 'string' ? parsed.sensitiveReason.slice(0, 160) : '';
      if (Array.isArray(parsed.actions)) {
        for (const rawAct of parsed.actions.slice(0, 5)) {
          if (!rawAct || typeof rawAct !== 'object') continue;
          const act = rawAct as Record<string, unknown>;
          const type = String(act.type || '').trim();
          if (!allowedTypes.has(type)) continue;
          const label = typeof act.label === 'string' ? act.label.slice(0, 80) : type;
          if (type === 'click' || type === 'double_click' || type === 'move') {
            const nx = Number(act.x);
            const ny = Number(act.y);
            if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
            safeActions.push({
              type,
              x: Math.max(0, Math.min(screenWidth - 1, Math.round((nx / 1000) * screenWidth))),
              y: Math.max(0, Math.min(screenHeight - 1, Math.round((ny / 1000) * screenHeight))),
              label,
            });
          } else if (type === 'type') {
            const text = typeof act.text === 'string' ? act.text.slice(0, 500) : '';
            if (!text) continue;
            if (RISKY_RE.test(text) || RISKY_RE.test(command)) {
              forceSensitive = true;
              if (!sensitiveReason) sensitiveReason = 'Typing may involve private/sensitive data.';
            }
            safeActions.push({ type, text, pressEnter: Boolean(act.pressEnter), label });
          } else if (type === 'hotkey' && Array.isArray(act.keys)) {
            const keys = act.keys
              .map((k) => String(k).toLowerCase().trim())
              .filter(Boolean)
              .slice(0, 4);
            if (keys.length === 0) continue;
            const joined = keys.join('+');
            if (joined === 'alt+f4' || joined === 'ctrl+alt+del' || joined === 'shift+delete') {
              forceSensitive = true;
              if (!sensitiveReason) sensitiveReason = `System hotkey ${joined.toUpperCase()} needs confirmation.`;
            }
            safeActions.push({ type, keys, label });
          } else if (type === 'scroll') {
            safeActions.push({
              type,
              amount: Math.max(-2000, Math.min(2000, Number(act.amount) || -400)),
              label,
            });
          } else if (type === 'open_url') {
            const safeUrl = sanitizeSafeHttpUrl(typeof act.url === 'string' ? act.url : undefined);
            if (!safeUrl) continue;
            safeActions.push({ type, url: safeUrl, label });
          } else if (type === 'open_app') {
            const target = typeof act.target === 'string' ? act.target.trim().toLowerCase() : '';
            if (!allowedApps.has(target)) continue;
            safeActions.push({ type, target, label });
          } else if (type === 'wait') {
            safeActions.push({
              type,
              seconds: Math.max(0.2, Math.min(4, Number(act.seconds) || 1.2)),
              label,
            });
          }
        }
      }
      if (RISKY_RE.test(command) && safeActions.length > 0) {
        forceSensitive = true;
        if (!sensitiveReason) sensitiveReason = 'Command touches sensitive/destructive keywords.';
      }
      return {
        ok: true,
        model: modelUsed,
        say:
          typeof parsed.say === 'string' && parsed.say.trim()
            ? parsed.say.trim().slice(0, 600)
            : 'Done.',
        sensitive: forceSensitive,
        sensitiveReason,
        done: parsed.done !== false,
        actions: safeActions,
      };
    };

    const attemptErrors: string[] = [];
    const visionModels = await getOrderedVisionModels(nvidiaKey);
    const maxAttempts = Math.min(10, visionModels.length);
    for (const model of visionModels.slice(0, maxAttempts)) {
      const cooldown = modelCooldownUntil.get(model) || 0;
      if (Date.now() < cooldown) {
        attemptErrors.push(`${model}:cooldown`);
        continue;
      }
      const startedAt = Date.now();
      const controller = new AbortController();
      const isOmni = model.includes('nemotron-3-nano-omni');
      const timer = setTimeout(() => controller.abort(), isOmni ? 22_000 : 18_000);
      try {
        const useStream = isOmni;
        const makeBody = (withBudget: boolean) =>
          JSON.stringify({
            model,
            messages: [
              {
                role: 'user',
                content: screenImage
                  ? [
                      { type: 'text', text: plannerPrompt },
                      { type: 'image_url', image_url: { url: screenImage } },
                    ]
                  : plannerPrompt,
              },
            ],
            temperature: 0.2,
            ...(isOmni && withBudget ? { top_p: 0.9, reasoning_budget: 0 } : {}),
            max_tokens: isOmni ? 1000 : 800,
            stream: useStream,
          });

        const makeHeaders = () => ({
          Authorization: `Bearer ${nvidiaKey}`,
          'Content-Type': 'application/json',
          Accept: useStream ? 'text/event-stream' : 'application/json',
        });

        let response = await fetch(NVIDIA_CHAT_URL, {
          method: 'POST',
          headers: makeHeaders(),
          body: makeBody(true),
          signal: controller.signal,
        });

        // Some endpoints reject reasoning_budget with 400/422; retry once cleanly without it.
        if (!response.ok && isOmni && (response.status === 400 || response.status === 422)) {
          response = await fetch(NVIDIA_CHAT_URL, {
            method: 'POST',
            headers: makeHeaders(),
            body: makeBody(false),
            signal: controller.signal,
          });
        }

        if (!response.ok) {
          attemptErrors.push(`${model}:${response.status}`);
          console.log(
            `[pc-agent] ${model} -> HTTP ${response.status} (${Date.now() - startedAt}ms)`
          );
          if (response.status === 403 || response.status === 404 || response.status === 410) {
            modelCooldownUntil.set(model, Date.now() + 10 * 60_000);
          } else if (response.status === 400 || response.status === 422) {
            // Likely a text-only model rejecting image_url payload; skip briefly
            modelCooldownUntil.set(model, Date.now() + 3 * 60_000);
          } else if (response.status === 429) {
            modelCooldownUntil.set(model, Date.now() + 15_000);
          } else if (response.status >= 500) {
            modelCooldownUntil.set(model, Date.now() + 20_000);
          }
          continue;
        }

        let raw = '';
        const contentType = response.headers.get('content-type') || '';
        if (useStream && contentType.includes('text/event-stream') && response.body) {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let contentParts = '';
          let reasoningParts = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const payloadStr = trimmed.slice(5).trim();
              if (!payloadStr || payloadStr === '[DONE]') continue;
              try {
                const chunk = JSON.parse(payloadStr) as {
                  choices?: Array<{
                    delta?: { content?: string | null; reasoning_content?: string | null };
                  }>;
                };
                const delta = chunk.choices?.[0]?.delta;
                if (typeof delta?.content === 'string') contentParts += delta.content;
                if (typeof delta?.reasoning_content === 'string') {
                  reasoningParts += delta.reasoning_content;
                }
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }
          raw = (contentParts || reasoningParts).trim();
        } else {
          const data = (await response.json()) as {
            choices?: Array<{ message?: { content?: string | null; reasoning_content?: string | null } }>;
          };
          raw = (
            data.choices?.[0]?.message?.content ||
            data.choices?.[0]?.message?.reasoning_content ||
            ''
          ).trim();
        }

        raw = raw
          .replace(/<think>[\s\S]*?<\/think>/gi, '')
          .replace(/```json\s*/gi, '')
          .replace(/```\s*/g, '')
          .trim();
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
          attemptErrors.push(`${model}:no-json`);
          continue;
        }
        let parsed: {
          say?: unknown;
          sensitive?: unknown;
          sensitiveReason?: unknown;
          done?: unknown;
          actions?: unknown;
        };
        try {
          parsed = JSON.parse(jsonMatch[0]);
        } catch {
          attemptErrors.push(`${model}:bad-json`);
          continue;
        }

        const allowedTypes = new Set([
          'click',
          'double_click',
          'move',
          'type',
          'hotkey',
          'scroll',
          'open_url',
          'open_app',
          'wait',
        ]);
        const allowedApps = new Set([
          'chrome', 'msedge', 'firefox', 'code', 'wt', 'explorer',
          'notepad', 'calc', 'mspaint', 'taskmgr', 'winword', 'excel',
          'powerpnt', 'spotify', 'vlc', 'discord', 'telegram', 'ms-settings:', 'whatsapp:',
        ]);
        const safeActions: Array<Record<string, unknown>> = [];
        let forceSensitive = Boolean(parsed.sensitive);
        let sensitiveReason =
          typeof parsed.sensitiveReason === 'string' ? parsed.sensitiveReason.slice(0, 160) : '';

        if (Array.isArray(parsed.actions)) {
          for (const rawAct of parsed.actions.slice(0, 5)) {
            if (!rawAct || typeof rawAct !== 'object') continue;
            const act = rawAct as Record<string, unknown>;
            const type = String(act.type || '').trim();
            if (!allowedTypes.has(type)) continue;
            const label = typeof act.label === 'string' ? act.label.slice(0, 80) : type;
            if (type === 'click' || type === 'double_click' || type === 'move') {
              const nx = Number(act.x);
              const ny = Number(act.y);
              if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
              const px = Math.max(0, Math.min(screenWidth - 1, Math.round((nx / 1000) * screenWidth)));
              const py = Math.max(0, Math.min(screenHeight - 1, Math.round((ny / 1000) * screenHeight)));
              safeActions.push({ type, x: px, y: py, label });
            } else if (type === 'type') {
              const text = typeof act.text === 'string' ? act.text.slice(0, 500) : '';
              if (!text) continue;
              if (RISKY_RE.test(text) || RISKY_RE.test(command)) {
                forceSensitive = true;
                if (!sensitiveReason) sensitiveReason = 'Typing may involve private/sensitive data.';
              }
              safeActions.push({
                type,
                text,
                pressEnter: Boolean(act.pressEnter),
                label,
              });
            } else if (type === 'hotkey' && Array.isArray(act.keys)) {
              const keys = act.keys
                .map((k) => String(k).toLowerCase().trim())
                .filter(Boolean)
                .slice(0, 4);
              if (keys.length === 0) continue;
              const joined = keys.join('+');
              if (joined === 'alt+f4' || joined === 'ctrl+alt+del' || joined === 'shift+delete') {
                forceSensitive = true;
                if (!sensitiveReason) sensitiveReason = `System hotkey ${joined.toUpperCase()} needs confirmation.`;
              }
              safeActions.push({ type, keys, label });
            } else if (type === 'scroll') {
              const amount = Math.max(-2000, Math.min(2000, Number(act.amount) || -400));
              safeActions.push({ type, amount, label });
            } else if (type === 'open_url') {
              const safeUrl = sanitizeSafeHttpUrl(typeof act.url === 'string' ? act.url : undefined);
              if (!safeUrl) continue;
              safeActions.push({ type, url: safeUrl, label });
            } else if (type === 'open_app') {
              const target = typeof act.target === 'string' ? act.target.trim().toLowerCase() : '';
              if (!allowedApps.has(target)) continue;
              safeActions.push({ type, target, label });
            } else if (type === 'wait') {
              const seconds = Math.max(0.2, Math.min(4, Number(act.seconds) || 1.2));
              safeActions.push({ type, seconds, label });
            }
          }
        }

        if (RISKY_RE.test(command) && safeActions.length > 0) {
          forceSensitive = true;
          if (!sensitiveReason) sensitiveReason = 'Command touches sensitive/destructive keywords.';
        }

        modelCooldownUntil.delete(model);
        lastWorkingVisionModel = model;
        console.log(`[pc-agent] ${model} -> OK (${Date.now() - startedAt}ms)`);
        res.json({
          ok: true,
          model,
          say:
            typeof parsed.say === 'string' && parsed.say.trim()
              ? parsed.say.trim().slice(0, 600)
              : 'Done.',
          sensitive: forceSensitive,
          sensitiveReason,
          done: parsed.done !== false,
          actions: safeActions,
        });
        return;
      } catch (err) {
        const isAbort = err instanceof Error && err.name === 'AbortError';
        attemptErrors.push(`${model}:${isAbort ? 'timeout' : 'error'}`);
        console.log(
          `[pc-agent] ${model} -> ${isAbort ? 'timeout' : 'error'} (${Date.now() - startedAt}ms)`
        );
        if (isAbort) {
          modelCooldownUntil.set(model, Date.now() + 20_000);
        }
        continue;
      } finally {
        clearTimeout(timer);
      }
    }

    res.status(502).json({
      error:
        attemptErrors.length > 0
          ? `Vision agent failed (${attemptErrors.join(' | ')})`
          : 'Vision agent could not generate actions right now.',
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
    const model = normalizeChatModel(body?.model || process.env.NVIDIA_CHAT_MODEL);
    const nvidiaKey = getNvidiaApiKey();

    try {
      const decision = parseSystemOneResponse(
        buildDemoSystemOneResponse(lastUserMessage.content),
        'demo'
      );

      // Strictly NVIDIA-only chat & screen vision routing
      if (nvidiaKey) {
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
