export type MemoryCategory = 'profile' | 'preference' | 'project' | 'fact' | 'instruction';

export interface MemoryRecord {
  id: string;
  category: MemoryCategory;
  key: string;
  content: string;
  source: 'auto' | 'manual';
  updatedAtMs: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  updatedAtMs: number;
}

export function normalizeMemoryKey(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'memory_note';
}

export function makeConversationTitle(firstMessage: string): string {
  const cleaned = firstMessage.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  return cleaned.length > 48 ? `${cleaned.slice(0, 45).trim()}...` : cleaned;
}

interface ExtractedMemoryCandidate {
  category: MemoryCategory;
  key: string;
  content: string;
}

/**
 * Deterministic, zero-API-cost extractor that pulls durable user facts,
 * preferences, language choices, and explicit "remember that..." notes.
 */
export function extractMemoriesFromMessage(text: string): ExtractedMemoryCandidate[] {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (trimmed.length < 4 || trimmed.length > 1000) return [];

  const found: ExtractedMemoryCandidate[] = [];
  const pushUnique = (item: ExtractedMemoryCandidate) => {
    const content = item.content.replace(/\s+/g, ' ').trim().slice(0, 380);
    if (content.length < 3) return;
    if (!found.some((f) => f.key === item.key)) {
      found.push({ category: item.category, key: normalizeMemoryKey(item.key), content });
    }
  };

  // Explicit remember requests (English + Hinglish)
  const rememberMatch = trimmed.match(
    /(?:remember(?:\s+that)?|please\s+remember|don'?t\s+forget(?:\s+that)?|yaad\s+rakh(?:na|o)?(?:\s+ki)?|save\s+this\s*:?)\s+(.{4,220})/i
  );
  if (rememberMatch?.[1]) {
    const fact = rememberMatch[1].replace(/[.!?]+$/, '').trim();
    pushUnique({
      category: 'instruction',
      key: `remember_${normalizeMemoryKey(fact.slice(0, 28))}`,
      content: fact,
    });
  }

  // Name
  const nameMatch = trimmed.match(
    /(?:my\s+name\s+is|call\s+me|mera\s+naam)\s+([a-zA-Z][a-zA-Z\s'-]{1,28})/i
  );
  if (nameMatch?.[1]) {
    const name = nameMatch[1]
      .replace(/\b(and|from|in|who|is|hai)\b.*$/i, '')
      .trim();
    if (name.length >= 2 && name.length <= 32) {
      pushUnique({
        category: 'profile',
        key: 'user_name',
        content: `User's name is ${name}.`,
      });
    }
  }

  // Location / city
  const locMatch = trimmed.match(
    /(?:i\s+live\s+in|i'?m\s+from|i\s+am\s+from|main\s+rehta\s+hoon|i\s+am\s+in)\s+([a-zA-Z][a-zA-Z\s,]{1,36})/i
  );
  if (locMatch?.[1]) {
    const loc = locMatch[1].replace(/[.!?].*$/, '').trim();
    if (loc.length >= 2 && !/^(here|good|great|fine|doing|working)$/i.test(loc)) {
      pushUnique({
        category: 'profile',
        key: 'user_location',
        content: `User is located in ${loc}.`,
      });
    }
  }

  // Language preference
  const langMatch = trimmed.match(
    /(?:reply|speak|talk|answer|respond|baat\s+karo)\s+(?:in|to\s+me\s+in)?\s*(hindi|english|hinglish|marathi|tamil|telugu|bengali|gujarati|punjabi)/i
  );
  if (langMatch?.[1]) {
    pushUnique({
      category: 'preference',
      key: 'preferred_language',
      content: `User prefers replies in ${langMatch[1]}.`,
    });
  }

  // Role / work / building
  const workMatch = trimmed.match(
    /(?:i\s+work\s+as\s+(?:a|an)\s+|i\s+am\s+building\s+|i'?m\s+working\s+on\s+)(.{3,90})/i
  );
  if (workMatch?.[1]) {
    const detail = workMatch[1].replace(/[.!?].*$/, '').trim();
    pushUnique({
      category: 'project',
      key: 'active_project',
      content: `User mentioned: ${trimmed.slice(0, 140)}`,
    });
    if (detail.length < 3) found.pop();
  }

  // Preferences ("I prefer ...", "always ...", "I love ...")
  const prefMatch = trimmed.match(/\b(i\s+prefer|i\s+always\s+want|i\s+love|i\s+hate|always\s+keep)\s+(.{4,120})/i);
  if (prefMatch?.[2]) {
    const snippet = `${prefMatch[1]} ${prefMatch[2]}`.replace(/[.!?]+$/, '').trim();
    pushUnique({
      category: 'preference',
      key: `pref_${normalizeMemoryKey(prefMatch[2].slice(0, 26))}`,
      content: snippet.charAt(0).toUpperCase() + snippet.slice(1),
    });
  }

  return found;
}

/**
 * Selects the most relevant memories (compact prompt budget) for a chat turn.
 */
export function selectRelevantMemories(
  memories: MemoryRecord[],
  queryText: string,
  maxItems = 10,
  maxChars = 1100
): MemoryRecord[] {
  if (memories.length === 0) return [];
  const terms = new Set(
    queryText
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3)
  );

  const scored = memories.map((m) => {
    let score = 0;
    if (m.category === 'profile') score += 5;
    if (m.category === 'instruction') score += 4;
    if (m.category === 'preference') score += 3;
    const hay = `${m.key} ${m.content}`.toLowerCase();
    for (const term of terms) {
      if (hay.includes(term)) score += 6;
    }
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score || b.m.updatedAtMs - a.m.updatedAtMs);

  const picked: MemoryRecord[] = [];
  let totalChars = 0;
  for (const item of scored) {
    if (picked.length >= maxItems) break;
    const cost = item.m.content.length + 16;
    if (totalChars + cost > maxChars && picked.length > 0) continue;
    picked.push(item.m);
    totalChars += cost;
  }
  return picked;
}

export function mergeExtractedMemories(
  existing: MemoryRecord[],
  candidates: ExtractedMemoryCandidate[],
  nowMs = Date.now()
): { next: MemoryRecord[]; changed: MemoryRecord[] } {
  if (candidates.length === 0) return { next: existing, changed: [] };
  const map = new Map<string, MemoryRecord>();
  for (const item of existing) {
    map.set(item.key, item);
  }
  const changed: MemoryRecord[] = [];
  for (const cand of candidates) {
    const prev = map.get(cand.key);
    if (prev && prev.content.toLowerCase() === cand.content.toLowerCase()) {
      continue;
    }
    const record: MemoryRecord = {
      id: prev?.id || `mem-${normalizeMemoryKey(cand.key)}`,
      category: cand.category,
      key: cand.key,
      content: cand.content,
      source: 'auto',
      updatedAtMs: nowMs,
    };
    map.set(cand.key, record);
    changed.push(record);
  }
  const next = Array.from(map.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs).slice(0, 60);
  return { next, changed };
}
