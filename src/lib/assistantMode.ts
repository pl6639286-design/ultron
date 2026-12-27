export type AssistantMode = 'chat' | 'talk';

export interface ModeCommandResult {
  targetMode: AssistantMode | null;
  isPureSwitch: boolean;
  remainder: string;
}

const TALK_MODE_PATTERNS: RegExp[] = [
  /\b(?:switch|change|set|put|turn|go|convert)\s+(?:your\s+|the\s+|my\s+)?(?:mode\s+)?(?:from\s+chat(?:\s+mode)?\s+)?(?:to|in|into)\s+(?:talk(?:ing)?|voice|speak(?:ing)?|audio|call)(?:\s+mode)?\b/gi,
  /\bchat(?:\s+mode)?\s+(?:se|to)\s+talk(?:ing)?(?:\s+mode)?\b/gi,
  /\b(?:talk(?:ing)?|voice|speak(?:ing)?|audio|call)\s+mode(?:\s+(?:on|mein|me|karo|kar\s*do|please|plz|aa\s*jao|chalu|convert\s*ho\s*jao))?\b/gi,
  /\bbaat[\s-]*karne\s+wala\s+mode(?:\s+(?:on|chalu|karo|kar\s*do|mein|me|please|plz))?\b/gi,
  /\bbaat[\s-]*wala\s+mode(?:\s+(?:on|chalu|karo|kar\s*do|mein|me))?\b/gi,
  /\bbaat[\s-]*(?:chit|cheet)\s+(?:karne\s+)?ka\s+(?:samay|time|waqt)(?:\s+aa\s*gaya(?:\s+hai)?|\s+ho\s*gaya(?:\s+hai)?)?\b/gi,
  /\bbaat\s+karne\s+ka\s+(?:samay|time|waqt)(?:\s+aa\s*gaya(?:\s+hai)?|\s+ho\s*gaya(?:\s+hai)?)?\b/gi,
  /\b(?:chalo|aao)\s+baat[\s-]*(?:chit|cheet)?\s*(?:karte\s*hain|karein|shuru\s*karo|karo)\b/gi,
  /\bbaat[\s-]*(?:chit|cheet)?\s+shuru\s+(?:karo|kar\s*do|karte\s*hain)\b/gi,
  /\b(?:real[\s-]?time\s+(?:baat|talk|voice)|live\s+(?:baat|talk|call|voice))\b/gi,
  /\b(?:start|begin)\s+(?:talking|call)\b/gi,
  /\bturn\s+on\s+(?:the\s+)?voice\b/gi,
  /\breply\s+(?:by|with|in)\s+(?:voice|speaking|talking)\b/gi,
  /\b(?:bol\s*ke|bolkar|awaaz\s*(?:on|se)|awaz\s*(?:on|se))\s*(?:answer|reply|batao|baat\s*karo)?\b/gi,
  /\b(?:mujhe\s+|mujhse\s+)?baat(?:cheet|chit)?\s+(?:karo|karni|karna|kare|karne)\b/gi,
  /(?:चैट\s*मोड\s*से\s*)?(?:टॉक|टॉकिंग|वॉयस|वॉइस|कॉल)\s*मोड(?:\s*(?:में|मे|ऑन|चालू|करो|कर\s*दो|आ\s*जाओ|बदलो))?/g,
  /बात\s*करने\s*वाला\s*मोड(?:\s*(?:ऑन|चालू|करो|कर\s*दो))?/g,
  /बात(?:\s*[-–]?\s*चीत)?\s*करने\s*का\s*(?:समय|टाइम|वक्त)(?:\s*आ\s*गया(?:\s*है)?|\s*हो\s*गया(?:\s*है)?)?/g,
  /(?:चलो\s+)?बात(?:\s*[-–]?\s*चीत)?\s*(?:करते\s*हैं|शुरू\s*करो)/g,
  /(?:मुझसे\s+)?(?:बातचीत|बात)\s*(?:करो|करनी|करने(?:\s*के\s*लिए)?)/g,
  /(?:बोल\s*के|बोलकर)\s*(?:बताओ|आंसर\s*दो|जवाब\s*दो|बात\s*करो)?/g,
];

const CHAT_MODE_PATTERNS: RegExp[] = [
  /\b(?:switch|change|set|put|turn|go|convert)\s+(?:your\s+|the\s+|my\s+)?(?:mode\s+)?(?:from\s+talk(?:ing)?(?:\s+mode)?\s+)?(?:to|in|into)\s+(?:chat(?:ting)?|text|silent|quiet|mute)(?:\s+mode)?\b/gi,
  /\btalk(?:ing)?(?:\s+mode)?\s+(?:se|to)\s+chat(?:\s+mode)?\b/gi,
  /\b(?:chat|text|silent|quiet|mute)\s+mode(?:\s+(?:on|mein|me|karo|kar\s*do|please|plz|aa\s*jao|convert\s*ho\s*jao))?\b/gi,
  /\b(?:only|just)\s+(?:chat|text|type)\b/gi,
  /\b(?:answer|reply)\s+(?:only\s+)?in\s+(?:chat|text)\b/gi,
  /\b(?:turn\s+off\s+(?:the\s+)?voice|end\s+(?:the\s+)?call|hang\s+up)\b/gi,
  /\bstop\s+(?:talking|speaking)\b/gi,
  /\b(?:baat\s+band\s+karo|so\s+jao|chup\s+ho\s+jao|sirf\s+chat|sirf\s+likh\s*ke|likh\s*ke\s*batao|likhkar\s*batao|awaaz\s*band|awaz\s*band|call\s*band)\b/gi,
  /(?:टॉक\s*मोड\s*से\s*)?(?:चैट|टेक्स्ट|साइलेंट|म्यूट)\s*मोड(?:\s*(?:में|मे|ऑन|चालू|करो|कर\s*दो|आ\s*जाओ))?/g,
  /(?:बात\s*बंद\s*करो|सिर्फ\s*चैट|चुप\s*हो\s*जाओ|लिख\s*के\s*बताओ|लिखकर\s*बताओ|आवाज़\s*बंद|आवाज\s*बंद|कॉल\s*बंद)/g,
];

const FILLER_CLEANUP =
  /\b(?:hey|hi|ok|okay|yo|please|plz|ultron|jarvis|now|yaar|bhai|bro|and|aur|or|then|change|convert|your|mode|from|to|in|into|me|mein|se|sirf|only|just|chalu|karo|kar\s*do|ho\s*jao|aa\s*jao|on|for|real[\s-]?time|baat(?:cheet|chit)?|karne|ke|liye|chat|talk|talking|voice)\b|[,.;:!?।]/gi;

const DEVANAGARI_FILLER_CLEANUP =
  /(?:अल्ट्रॉन|जार्विस|अब|प्लीज़|प्लीज|और|तो|या|मेरा|मेरी|मोड|ऑन|चालू|करो|कर\s*दो|सिर्फ|में|मे|से|बदलो|बदल|कन्वर्ट|हो\s*जाओ|आ\s*जाओ|चेंज|दो|के\s*लिए|बातचीत|करने|चैट|टॉक|टॉकिंग|वॉयस|वॉइस)/g;

function findLastMatchIndex(input: string, patterns: RegExp[]): { matched: boolean; lastIndex: number } {
  let matched = false;
  let lastIndex = -1;
  for (const raw of patterns) {
    const regex = new RegExp(raw.source, raw.flags.includes('g') ? raw.flags : `${raw.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = regex.exec(input)) !== null) {
      matched = true;
      const endPos = m.index + m[0].length;
      if (endPos >= lastIndex) {
        lastIndex = endPos;
      }
    }
  }
  return { matched, lastIndex };
}

function stripPatterns(input: string, patterns: RegExp[]): string {
  let out = input;
  for (const raw of patterns) {
    const regex = new RegExp(raw.source, raw.flags.includes('g') ? raw.flags : `${raw.flags}g`);
    out = out.replace(regex, ' ');
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function detectModeCommand(input: string): ModeCommandResult {
  const cleaned = input.trim();
  if (!cleaned) {
    return { targetMode: null, isPureSwitch: false, remainder: '' };
  }

  const talkMatch = findLastMatchIndex(cleaned, TALK_MODE_PATTERNS);
  const chatMatch = findLastMatchIndex(cleaned, CHAT_MODE_PATTERNS);

  if (!talkMatch.matched && !chatMatch.matched) {
    return { targetMode: null, isPureSwitch: false, remainder: cleaned };
  }

  // Handle explicit transition phrases ("from chat to talk" / "chat mode se talk mode")
  let targetMode: AssistantMode;
  if (/(?:chat|चैट).{0,18}(?:se|to|से).{0,14}(?:talk|voice|टॉक|वॉयस)/i.test(cleaned)) {
    targetMode = 'talk';
  } else if (/(?:talk|voice|टॉक|वॉयस).{0,18}(?:se|to|से).{0,14}(?:chat|text|चैट|टेक्स्ट)/i.test(cleaned)) {
    targetMode = 'chat';
  } else {
    targetMode = talkMatch.lastIndex >= chatMatch.lastIndex ? 'talk' : 'chat';
  }

  const stripped = stripPatterns(
    stripPatterns(cleaned, targetMode === 'talk' ? TALK_MODE_PATTERNS : CHAT_MODE_PATTERNS),
    targetMode === 'talk' ? CHAT_MODE_PATTERNS : TALK_MODE_PATTERNS
  )
    .replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '')
    .trim();

  const meaningfulLeftover = stripped
    .replace(FILLER_CLEANUP, ' ')
    .replace(DEVANAGARI_FILLER_CLEANUP, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const isPureSwitch = meaningfulLeftover.length < 3;
  return {
    targetMode,
    isPureSwitch,
    remainder: isPureSwitch ? '' : stripped,
  };
}

const SCREEN_QUERY_PATTERNS: RegExp[] = [
  /\b(?:what(?:'s|s|\s+is)|show|read|check|see|look(?:\s+at)?|watch|explain|describe|analyze|analyse|debug|fix|help(?:\s+me)?\s+with)\b.{0,28}\b(?:my\s+|the\s+|this\s+)?(?:scree?n|pc|laptop|desktop|chrome|browser)\b/i,
  /\b(?:on|in)\s+(?:my|the|this)\s+(?:scree?n|pc|laptop|desktop|chrome|browser)\b/i,
  /\b(?:(?:scree?n|chrome|browser|laptop|pc)\s+(?:dekho|dekh|batao|padho|check|pe|par|pr|share|capture|read|kya))\b/i,
  /\b(?:meri|mere)\s+(?:scree?n|pc|laptop|chrome)\b/i,
  /\b(?:take|tec|grab|capture)\s+(?:a\s+)?(?:screenshot|screen\s*shorts?)\b|\b(?:screenshot|screen\s*shorts?)\s+(?:lo|le|dekho|batao)\b/i,
  /\bwhat\s+am\s+i\s+(?:looking\s+at|seeing|viewing|working\s+on)\b/i,
  /(?:मेरे|मेरी|अभी)?\s*स्क्रीन\s*(?:पे|पर|को)?\s*(?:क्या|देखो|देख|बताओ|पढ़ो|चेक)/i,
  /स्क्रीन\s*पर\s*क्या\s*चल\s*रहा/i,
  /स्क्रीन\s*देख/i,
];

export function isScreenQuery(input: string): boolean {
  const cleaned = input.trim();
  if (!cleaned) return false;
  return SCREEN_QUERY_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export function isDevanagariOrHinglish(input: string): boolean {
  if (/[\u0900-\u097F]/.test(input)) return true;
  return /\b(?:karo|batao|baat|kya|hai|hain|mera|meri|mere|mujhe|dekho|screen pe|chup|sirf|bol ke|likh ke|nahi|yaar|bhai|kaise|aaj|kaam|haan|ji)\b/i.test(
    input
  );
}

const TALK_GREETINGS_HINGLISH = [
  'Haan, bolo! Kya kar rahe ho abhi?',
  'Ji, sun raha hoon. Batao kya baat karni hai?',
  'Yes, aa gaya! Kya scene hai, bolo?',
];

const TALK_GREETINGS_HINDI = [
  'हाँ, बोलो! क्या कर रहे हो अभी?',
  'जी, सुन रहा हूँ। बताओ क्या बात करनी है?',
  'येस, आ गया! बोलो आज क्या प्लान है?',
];

const TALK_GREETINGS_ENGLISH = [
  'Yes, I am listening! What are you up to?',
  'Hey, I am right here. What is on your mind?',
  'Talk mode is on. Go ahead, I am listening!',
];

let greetingCursor = 0;

function pickNext(list: string[]): string {
  const item = list[greetingCursor % list.length];
  greetingCursor += 1;
  return item;
}

export function buildModeConfirmationReply(targetMode: AssistantMode, userInput: string): string {
  const useHindi = /[\u0900-\u097F]/.test(userInput);
  const useHinglish = !useHindi && isDevanagariOrHinglish(userInput);

  if (targetMode === 'talk') {
    if (useHindi) return pickNext(TALK_GREETINGS_HINDI);
    if (useHinglish) return pickNext(TALK_GREETINGS_HINGLISH);
    return pickNext(TALK_GREETINGS_ENGLISH);
  }

  if (useHindi) return 'ठीक है, चैट मोड ऑन है। अब मैं सिर्फ लिखकर जवाब दूँगा।';
  if (useHinglish) return 'Theek hai, chat mode on hai. Ab sirf likh ke jawab dunga.';
  return 'Got it. Chat mode active—text replies only from here.';
}

export function buildScreenNotSharedReply(userInput: string): string {
  const useHindi = /[\u0900-\u097F]/.test(userInput);
  const useHinglish = !useHindi && isDevanagariOrHinglish(userInput);

  if (useHindi) return 'स्क्रीन देखने के लिए ऊपर Screen बटन दबाओ, फिर मैं तुरंत देखकर बताता हूँ।';
  if (useHinglish) return 'Screen dekhne ke liye upar Screen icon dabao, phir main turant dekh ke batata hoon.';
  return 'Tap the Screen icon above and I will look right at your display.';
}

export type UiWorkspaceMode = 'core' | 'research';

export interface ResearchModeCommandResult {
  targetUiMode: UiWorkspaceMode | null;
  isPureSwitch: boolean;
  remainder: string;
}

const RESEARCH_ON_PATTERNS: RegExp[] = [
  /\b(?:turn\s+on|enable|activate|start|open|switch\s+(?:to|into)|enter|go\s+(?:to|into))\s+(?:the\s+)?(?:deep\s+)?(?:research|overdrive|advanced)(?:\s+mode)?\b/gi,
  /\b(?:deep\s+)?(?:research|overdrive)\s+mode(?:\s+(?:on|start|activate|chalu|karo|kar\s*do|mein|me|please|plz))?\b/gi,
  /\badvanced\s+mode(?:\s+(?:on|chalu|karo|kar\s*do))?\b/gi,
  /(?:रिसर्च|ओवरड्राइव|एडवांस)\s*मोड(?:\s*(?:ऑन|चालू|शुरू|करो|कर\s*दो|में|मे))?/g,
];

const RESEARCH_OFF_PATTERNS: RegExp[] = [
  /\b(?:turn\s+off|disable|exit|close|leave|stop)\s+(?:the\s+)?(?:deep\s+)?(?:research|overdrive)(?:\s+mode)?\b/gi,
  /\b(?:research|overdrive)\s+(?:mode\s+)?(?:off|band|close|stop)(?:\s+karo|\s+kar\s*do)?\b/gi,
  /\b(?:back\s+to\s+|switch\s+(?:to|into)\s+|go\s+(?:to|into)\s+)?(?:normal|core|standard|default)\s+mode(?:\s+(?:on|mein|me|karo|kar\s*do|wapas))?\b/gi,
  /(?:रिसर्च|ओवरड्राइव)\s*(?:मोड\s*)?(?:बंद|ऑफ)(?:\s*(?:करो|कर\s*दो))?/g,
  /(?:नॉर्मल|कोर|सामान्य)\s*मोड(?:\s*(?:में|मे|ऑन|करो|कर\s*दो|वापस))?/g,
];

export function detectResearchModeCommand(input: string): ResearchModeCommandResult {
  const cleaned = input.trim();
  if (!cleaned) return { targetUiMode: null, isPureSwitch: false, remainder: '' };

  const onMatch = findLastMatchIndex(cleaned, RESEARCH_ON_PATTERNS);
  const offMatch = findLastMatchIndex(cleaned, RESEARCH_OFF_PATTERNS);

  if (!onMatch.matched && !offMatch.matched) {
    return { targetUiMode: null, isPureSwitch: false, remainder: cleaned };
  }

  const targetUiMode: UiWorkspaceMode = onMatch.lastIndex >= offMatch.lastIndex ? 'research' : 'core';
  const stripped = stripPatterns(
    stripPatterns(cleaned, targetUiMode === 'research' ? RESEARCH_ON_PATTERNS : RESEARCH_OFF_PATTERNS),
    targetUiMode === 'research' ? RESEARCH_OFF_PATTERNS : RESEARCH_ON_PATTERNS
  )
    .replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '')
    .trim();

  const meaningful = stripped
    .replace(/\b(?:hey|hi|ok|okay|ultron|jarvis|please|plz|bro|yaar|now|on|off|mode|karo|kar\s*do|band|chalu|in|to|mein|me)\b|[,.;:!?।]/gi, ' ')
    .replace(/(?:अल्ट्रॉन|प्लीज़|अब|मोड|ऑन|ऑफ|बंद|चालू|करो|कर\s*दो|में|मे)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const isPureSwitch = meaningful.length < 3;
  return {
    targetUiMode,
    isPureSwitch,
    remainder: isPureSwitch ? '' : stripped,
  };
}

export function buildResearchModeReply(targetUiMode: UiWorkspaceMode, userInput: string): string {
  const useHindi = /[\u0900-\u097F]/.test(userInput);
  const useHinglish = !useHindi && isDevanagariOrHinglish(userInput);

  if (targetUiMode === 'research') {
    if (useHindi) return 'रिसर्च मोड ऑन है। बताओ किस चीज़ को गहराई से देखना है?';
    if (useHinglish) return 'Research Mode on hai! Batao kis cheez ko deep mein dekhna hai?';
    return 'Research Mode active. What would you like to dig into?';
  }

  if (useHindi) return 'ठीक है, वापस सिंपल मोड में आ गए।';
  if (useHinglish) return 'Theek hai, wapas normal simple mode mein aa gaye.';
  return 'Back to the minimal dynamic island.';
}
