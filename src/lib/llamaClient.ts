export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';

export interface OllamaModelInfo {
  name: string;
  sizeBytes?: number;
}

export function normalizeOllamaUrl(raw: string): string | null {
  try {
    const parsed = new URL((raw || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function pickPreferredLlamaModel(models: OllamaModelInfo[], saved?: string): string {
  if (saved && models.some((m) => m.name === saved)) {
    return saved;
  }
  const scored = [...models].sort((a, b) => {
    const score = (name: string) => {
      const l = name.toLowerCase();
      if (l.includes('llama3.3') || l.includes('llama-3.3')) return 0;
      if (l.includes('llama3.2')) return 1;
      if (l.includes('llama3.1')) return 2;
      if (l.includes('llama3')) return 3;
      if (l.includes('llama')) return 4;
      if (l.includes('qwen')) return 5;
      if (l.includes('mistral')) return 6;
      return 10;
    };
    return score(a.name) - score(b.name);
  });
  return scored[0]?.name || '';
}

export function formatModelSize(sizeBytes?: number): string {
  if (!sizeBytes || sizeBytes <= 0) return '';
  const gb = sizeBytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(sizeBytes / (1024 * 1024))} MB`;
}

export function buildLocalHumanSystemPrompt(talkMode: boolean, memories: string[] = []): string {
  const memoryBlock =
    memories.length > 0
      ? `\nThings you remember about the user:\n${memories.slice(0, 8).map((m) => `- ${m}`).join('\n')}`
      : '';
  const talkAddon = talkMode
    ? '\nLive voice mode is ON: keep replies short (1-2 natural spoken sentences), no markdown, no bullets, no emojis.'
    : '';

  return (
    'You are a friendly, smart personal assistant talking directly to your user like a close, real friend on chat/voice.\n' +
    'Match the user language naturally (Hinglish, Hindi, or English).\n' +
    'CRITICAL STYLE RULE: Do NOT say "sir" or "boss" repeatedly. Speak normally like a real person: "Yes", "Haan", "Ji", "Bolo", "Kya kar rahe ho?", "Samajh gaya", "Achha suno".\n' +
    'Be warm, expressive, crisp, and natural—never robotic or stiff.' +
    talkAddon +
    memoryBlock
  );
}

export async function probeLocalOllama(rawUrl = DEFAULT_OLLAMA_URL): Promise<{
  ok: boolean;
  origin: string;
  models: OllamaModelInfo[];
  error?: string;
}> {
  const origin = normalizeOllamaUrl(rawUrl) || DEFAULT_OLLAMA_URL;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${origin}/api/tags`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, origin, models: [], error: `Ollama returned HTTP ${res.status}.` };
    }
    const data = (await res.json()) as { models?: Array<{ name?: string; size?: number }> };
    const models = (data.models || [])
      .filter((m): m is { name: string; size?: number } => typeof m.name === 'string' && m.name.length > 0)
      .map((m) => ({ name: m.name, sizeBytes: typeof m.size === 'number' ? m.size : undefined }));
    return { ok: true, origin, models };
  } catch {
    return {
      ok: false,
      origin,
      models: [],
      error:
        'Local Ollama offline hai ya browser CORS block kar raha hai. Local PC par run karein: setx OLLAMA_ORIGINS "*" (aur Ollama restart karein).',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function chatWithLocalOllama(params: {
  url: string;
  model: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  talkMode: boolean;
  memories?: string[];
}): Promise<{ reply: string; model: string }> {
  const origin = normalizeOllamaUrl(params.url) || DEFAULT_OLLAMA_URL;
  const system = buildLocalHumanSystemPrompt(params.talkMode, params.memories);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 45_000);
  try {
    const res = await fetch(`${origin}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: params.model,
        stream: false,
        messages: [{ role: 'system', content: system }, ...params.messages.slice(-14)],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Ollama HTTP ${res.status}`);
    }
    const data = (await res.json()) as { message?: { content?: string } };
    const reply = (data.message?.content || '').trim();
    if (!reply) throw new Error('Ollama returned an empty reply.');
    return { reply, model: params.model };
  } finally {
    window.clearTimeout(timer);
  }
}
