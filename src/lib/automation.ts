export type AutomationActionType =
  | 'open_app'
  | 'open_file'
  | 'open_url'
  | 'play_youtube'
  | 'switch_tab'
  | 'minimize_window'
  | 'maximize_window'
  | 'focus_app'
  | 'save_file'
  | 'click'
  | 'move'
  | 'type'
  | 'hotkey'
  | 'scroll'
  | 'screenshot';

export type AutomationExecutionMode = 'browser' | 'local_bridge' | 'either';

export interface AutomationAction {
  id: string;
  type: AutomationActionType;
  label: string;
  target?: string;
  text?: string;
  filename?: string;
  tab?: number;
  direction?: 'next' | 'prev';
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  keys?: string[];
  amount?: number;
  url?: string;
  executionMode: AutomationExecutionMode;
  requiresConfirmation: boolean;
  reason: string;
}

export interface AutomationPlan {
  intentDetected: boolean;
  summary: string;
  actions: AutomationAction[];
  needsLocalBridge: boolean;
  needsFilePicker: boolean;
  source: 'local-parser' | 'gemini';
}

export interface AppCatalogEntry {
  id: string;
  name: string;
  category: 'browser' | 'dev' | 'system' | 'media' | 'office' | 'social';
  aliases: string[];
  windowsCommand: string;
  webUrl?: string;
  note: string;
}

export const APP_CATALOG: AppCatalogEntry[] = [
  {
    id: 'chrome',
    name: 'Google Chrome',
    category: 'browser',
    aliases: ['chrome', 'chrom', 'chorme', 'google chrome', 'browser', 'क्रोम'],
    windowsCommand: 'chrome',
    webUrl: 'https://www.google.com',
    note: 'Launches Chrome via local bridge, or opens a browser tab.',
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    category: 'browser',
    aliases: ['edge', 'microsoft edge', 'ms edge'],
    windowsCommand: 'msedge',
    note: 'Launches Microsoft Edge desktop browser.',
  },
  {
    id: 'firefox',
    name: 'Mozilla Firefox',
    category: 'browser',
    aliases: ['firefox', 'mozilla'],
    windowsCommand: 'firefox',
    note: 'Launches Firefox desktop browser.',
  },
  {
    id: 'vscode',
    name: 'VS Code',
    category: 'dev',
    aliases: ['vs code', 'vs cod', 'vscode', 'vscod', 'visual studio code', 'code editor'],
    windowsCommand: 'code',
    webUrl: 'https://vscode.dev',
    note: 'Opens desktop VS Code or web vscode.dev.',
  },
  {
    id: 'terminal',
    name: 'Terminal / PowerShell',
    category: 'dev',
    aliases: ['terminal', 'cmd', 'command prompt', 'powershell', 'shell'],
    windowsCommand: 'wt',
    note: 'Opens Windows Terminal / Command Prompt on local PC.',
  },
  {
    id: 'explorer',
    name: 'File Explorer',
    category: 'system',
    aliases: ['explorer', 'file explorer', 'my computer', 'this pc', 'files', 'folder', 'फाइल मैनेजर'],
    windowsCommand: 'explorer',
    note: 'Opens Windows File Explorer or browser file picker.',
  },
  {
    id: 'notepad',
    name: 'Notepad',
    category: 'system',
    aliases: ['notepad', 'notepd', 'note pad', 'notes', 'text editor', 'नोटपैड'],
    windowsCommand: 'notepad',
    note: 'Launches Windows Notepad.',
  },
  {
    id: 'calculator',
    name: 'Calculator',
    category: 'system',
    aliases: ['calculator', 'calc', 'कैलकुलेटर'],
    windowsCommand: 'calc',
    note: 'Launches Windows Calculator.',
  },
  {
    id: 'paint',
    name: 'Paint',
    category: 'system',
    aliases: ['paint', 'mspaint', 'drawing'],
    windowsCommand: 'mspaint',
    note: 'Launches Windows Paint.',
  },
  {
    id: 'settings',
    name: 'System Settings',
    category: 'system',
    aliases: ['settings', 'windows settings', 'control panel', 'सेटिंग्स'],
    windowsCommand: 'ms-settings:',
    note: 'Opens Windows Settings panel.',
  },
  {
    id: 'taskmgr',
    name: 'Task Manager',
    category: 'system',
    aliases: ['task manager', 'taskmgr', 'processes'],
    windowsCommand: 'taskmgr',
    note: 'Opens Windows Task Manager.',
  },
  {
    id: 'word',
    name: 'Microsoft Word',
    category: 'office',
    aliases: ['word', 'ms word', 'winword', 'microsoft word'],
    windowsCommand: 'winword',
    webUrl: 'https://www.office.com/launch/word',
    note: 'Opens desktop Word or Office Web.',
  },
  {
    id: 'excel',
    name: 'Microsoft Excel',
    category: 'office',
    aliases: ['excel', 'ms excel', 'spreadsheet', 'microsoft excel'],
    windowsCommand: 'excel',
    webUrl: 'https://www.office.com/launch/excel',
    note: 'Opens desktop Excel or Office Web.',
  },
  {
    id: 'powerpoint',
    name: 'PowerPoint',
    category: 'office',
    aliases: ['powerpoint', 'ppt', 'slides'],
    windowsCommand: 'powerpnt',
    webUrl: 'https://www.office.com/launch/powerpoint',
    note: 'Opens desktop PowerPoint or Office Web.',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'media',
    aliases: ['spotify', 'music', 'songs', 'स्पॉटिफाई'],
    windowsCommand: 'spotify',
    webUrl: 'https://open.spotify.com',
    note: 'Opens Spotify app or Web Player.',
  },
  {
    id: 'vlc',
    name: 'VLC Media Player',
    category: 'media',
    aliases: ['vlc', 'media player', 'video player'],
    windowsCommand: 'vlc',
    note: 'Launches VLC desktop player.',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'social',
    aliases: ['whatsapp', 'wa', 'व्हाट्सएप'],
    windowsCommand: 'whatsapp:',
    webUrl: 'https://web.whatsapp.com',
    note: 'Opens WhatsApp desktop or Web.',
  },
  {
    id: 'discord',
    name: 'Discord',
    category: 'social',
    aliases: ['discord'],
    windowsCommand: 'discord',
    webUrl: 'https://discord.com/app',
    note: 'Opens Discord desktop or Web.',
  },
  {
    id: 'telegram',
    name: 'Telegram',
    category: 'social',
    aliases: ['telegram'],
    windowsCommand: 'telegram',
    webUrl: 'https://web.telegram.org',
    note: 'Opens Telegram desktop or Web.',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'media',
    aliases: ['youtube', 'youtub', 'yt', 'यूट्यूब'],
    windowsCommand: 'https://www.youtube.com',
    webUrl: 'https://www.youtube.com',
    note: 'Opens YouTube in browser.',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'office',
    aliases: ['gmail', 'email', 'mail'],
    windowsCommand: 'https://mail.google.com',
    webUrl: 'https://mail.google.com',
    note: 'Opens Gmail in browser.',
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'dev',
    aliases: ['github', 'git repo'],
    windowsCommand: 'https://github.com',
    webUrl: 'https://github.com',
    note: 'Opens GitHub in browser.',
  },
  {
    id: 'drive',
    name: 'Google Drive',
    category: 'office',
    aliases: ['google drive', 'drive', 'gdrive'],
    windowsCommand: 'https://drive.google.com',
    webUrl: 'https://drive.google.com',
    note: 'Opens Google Drive in browser.',
  },
];

export const DEFAULT_LOCAL_BRIDGE_URL = 'http://127.0.0.1:8787';

const OPEN_VERB_RE =
  /\b(open|launch|start|run|kholo|khol|chalu|chalao|shuru)\b|(?:ओपन|खोलो|खोल|चालू|चलाओ|शुरू)/i;

const GENERIC_FILE_RE =
  /\b(file|files|document|doc|folder|pdf|photo|image|video)\b|(?:फाइल|डॉक्यूमेंट|फ़ोल्डर)/i;

export function sanitizeSafeHttpUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : null;
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function findCatalogApp(query: string): AppCatalogEntry | null {
  const lower = query.toLowerCase();
  const sorted = [...APP_CATALOG].sort((a, b) => {
    const maxA = Math.max(...a.aliases.map((al) => al.length));
    const maxB = Math.max(...b.aliases.map((al) => al.length));
    return maxB - maxA;
  });

  for (const app of sorted) {
    for (const alias of app.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = /^[a-z0-9 ]+$/i.test(alias)
        ? new RegExp(`\\b${escaped}\\b`, 'i')
        : new RegExp(escaped, 'i');
      if (re.test(lower)) {
        return app;
      }
    }
  }
  return null;
}

function extractFilePath(text: string): string | null {
  // Windows path like C:\Users\name\file.pdf or D:/docs/report.xlsx
  const winPath = text.match(/([a-zA-Z]:[\\/][^\n"'`<>|]+?\.[a-zA-Z0-9]{1,8})/);
  if (winPath?.[1]) return winPath[1].trim();

  // Explicit quoted target
  const quoted = text.match(/["'`]([^"'`]+\.[a-zA-Z0-9]{1,8})["'`]/);
  if (quoted?.[1]) return quoted[1].trim();

  // Bare filename with known extension
  const bare = text.match(
    /\b([a-zA-Z0-9._-]+\.(?:pdf|txt|md|doc|docx|xls|xlsx|ppt|pptx|csv|json|png|jpg|jpeg|webp|mp4|mp3|zip|py|ts|tsx|js|html|css))\b/i
  );
  if (bare?.[1]) return bare[1].trim();

  return null;
}

function makeId(prefix: string, idx: number): string {
  return `${prefix}-${idx + 1}`;
}

export function parseAutomationCommand(rawText: string): AutomationPlan {
  const text = rawText.trim();
  const actions: AutomationAction[] = [];

  if (!text) {
    return {
      intentDetected: false,
      summary: 'Enter a command to plan an automation.',
      actions: [],
      needsLocalBridge: false,
      needsFilePicker: false,
      source: 'local-parser',
    };
  }

  // 1. Explicit mouse click coordinates: "click 420, 300" or "click at 420 300"
  const clickMatch = text.match(
    /\b(?:click|tap|press mouse|क्लिक)\s*(?:at|on|par)?\s*\(?(\d{1,5})\s*[,xX\s]\s*(\d{1,5})\)?/i
  );
  if (clickMatch) {
    const x = Math.min(8192, Number(clickMatch[1]));
    const y = Math.min(8192, Number(clickMatch[2]));
    actions.push({
      id: makeId('act', actions.length),
      type: 'click',
      label: `Click screen at (${x}, ${y})`,
      x,
      y,
      executionMode: 'local_bridge',
      requiresConfirmation: true,
      reason: 'Moves OS cursor and clicks outside the browser sandbox via local PC bridge.',
    });
  }

  // 1b. Click at current cursor: "click here", "click where cursor is", "jahan cursor hai click karo"
  const clickCurrentMatch =
    !clickMatch &&
    /\b(?:click\s+(?:here|now|cursor|where\s+(?:the\s+)?cursor)|jahan\s+cursor\s+hai.{0,12}click|cursor\s+(?:pe|par|pr)\s+click)\b/i.test(
      text
    );
  if (clickCurrentMatch) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'click',
      label: 'Click at current cursor position',
      executionMode: 'local_bridge',
      requiresConfirmation: true,
      reason: 'Clicks wherever your Windows mouse cursor is currently positioned.',
    });
  }

  // 1c. Mouse move: "move mouse to 500, 300" or "move mouse left/right/up/down"
  const moveCoordMatch = text.match(
    /\b(?:move\s+(?:the\s+)?(?:mouse|cursor)|mouse\s+move|cursor\s+move)\s*(?:to|at|par|pe)?\s*\(?(\d{1,5})\s*[,xX\s]\s*(\d{1,5})\)?/i
  );
  const moveDirMatch =
    !moveCoordMatch &&
    text.match(
      /\b(?:move\s+(?:the\s+)?(?:mouse|cursor)|(?:mouse|cursor)\s+(?:ko\s+)?(?:move|le\s*jao|hatao))\s*(left|right|up|down|upar|niche|neeche|daaye|baaye)(?:\s+(\d{1,4}))?/i
    );
  if (moveCoordMatch) {
    const x = Math.min(8192, Number(moveCoordMatch[1]));
    const y = Math.min(8192, Number(moveCoordMatch[2]));
    actions.push({
      id: makeId('act', actions.length),
      type: 'move',
      label: `Move mouse to (${x}, ${y})`,
      x,
      y,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Moves OS cursor to the target coordinates via local PC bridge.',
    });
  } else if (moveDirMatch) {
    const rawDir = moveDirMatch[1].toLowerCase();
    const step = Math.min(1200, Number(moveDirMatch[2] || 220));
    let dx = 0;
    let dy = 0;
    if (rawDir === 'left' || rawDir === 'baaye') dx = -step;
    else if (rawDir === 'right' || rawDir === 'daaye') dx = step;
    else if (rawDir === 'up' || rawDir === 'upar') dy = -step;
    else if (rawDir === 'down' || rawDir === 'niche' || rawDir === 'neeche') dy = step;
    actions.push({
      id: makeId('act', actions.length),
      type: 'move',
      label: `Move mouse ${rawDir} (${step}px)`,
      dx,
      dy,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Moves OS cursor relative to its current position via local PC bridge.',
    });
  }

  // 2. Keyboard typing: "type hello world" / "write hello" / "likho hello" / "open notepad and write hello"
  const typeMatch = text.match(
    /(?:^|\b)(?:and\s+)?(?:type|write(?:\s+text|\s+over\s+there|\s+down\s+here|\s+here)?|likho|टाइप करो)\s+["']?(.+?)["']?$/i
  );
  if (typeMatch?.[1] && !clickMatch && !clickCurrentMatch) {
    const toType = typeMatch[1].replace(/\s+(?:karo|do|kar)$/i, '').trim();
    if (toType) {
      actions.push({
        id: makeId('act', actions.length),
        type: 'type',
        label: `Type "${toType.slice(0, 40)}"`,
        text: toType,
        executionMode: 'local_bridge',
        requiresConfirmation: true,
        reason: 'Sends OS keyboard strokes into the active desktop window via local PC bridge.',
      });
    }
  }

  // 3. Hotkey shortcut: "press ctrl+c" / "hotkey alt+tab" / "press enter"
  const hotkeyMatch = text.match(
    /\b(?:press|hotkey|shortcut)\s+([a-z0-9]+(?:\s*\+\s*[a-z0-9]+)*)/i
  );
  if (hotkeyMatch?.[1] && actions.length === 0) {
    const keys = hotkeyMatch[1]
      .split('+')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 4);
    if (keys.length > 0) {
      actions.push({
        id: makeId('act', actions.length),
        type: 'hotkey',
        label: `Press shortcut ${keys.join(' + ').toUpperCase()}`,
        keys,
        executionMode: 'local_bridge',
        requiresConfirmation: true,
        reason: 'Dispatches system key combination via local PC bridge.',
      });
    }
  }

  // 3b. Direct save command: "save", "save karo", "save as notes.txt", "notepad save karo"
  const saveAsMatch = text.match(
    /\b(?:save\s+(?:file\s+|it\s+|notepad\s+)?(?:as|name|naam)?\s+["']?([a-zA-Z0-9._-]+\.[a-zA-Z0-9]{1,8})["']?|([a-zA-Z0-9._-]+\.[a-zA-Z0-9]{1,8})\s+(?:mein|me|naam\s+se)\s+save)/i
  );
  if (saveAsMatch && !actions.some((a) => a.type === 'save_file')) {
    const filename = (saveAsMatch[1] || saveAsMatch[2] || '').trim();
    const targetApp = /notepad/i.test(text) ? 'notepad' : undefined;
    actions.push({
      id: makeId('act', actions.length),
      type: 'save_file',
      label: `Save file as "${filename}"`,
      target: targetApp,
      filename,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Presses Ctrl+S, types the filename, and presses Enter on your PC.',
    });
  } else if (
    !actions.some((a) => a.type === 'hotkey' || a.type === 'save_file') &&
    /\b(?:save\s+(?:it|this|file|notepad|karo|kro|kar|do)|(?:notepad|file)\s+save(?:\s+karo|\s+kro)?)\b/i.test(
      text
    )
  ) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'save_file',
      label: 'Save active window (Ctrl+S)',
      target: /notepad/i.test(text) ? 'notepad' : undefined,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Focuses the window and presses Ctrl+S via local PC bridge.',
    });
  }

  // 3c. Chrome Tab Controls: "tab 2", "second tab", "dusra tab", "last tab", "next tab", "prev tab", "new tab", "close tab"
  const wordToTab: Record<string, number> = {
    first: 1, pehla: 1, '1st': 1, one: 1, ek: 1,
    second: 2, dusra: 2, doosra: 2, '2nd': 2, two: 2,
    third: 3, teesra: 3, '3rd': 3, three: 3,
    fourth: 4, chautha: 4, '4th': 4, four: 4,
    fifth: 5, paanchva: 5, '5th': 5, five: 5,
    sixth: 6, chhata: 6, '6th': 6, six: 6,
    seventh: 7, saatva: 7, '7th': 7, seven: 7,
    eighth: 8, aathva: 8, '8th': 8, eight: 8,
    last: 9, aakhri: 9, aakhiri: 9,
  };
  const numericTabMatch = text.match(/\btabs?\s*(?:number|no\.?)?\s*([1-9])\b/i);
  const wordTabMatch = text.match(
    /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|last|pehla|dusra|doosra|teesra|chautha|paanchva|chhata|saatva|aathva|aakhri|aakhiri|1st|2nd|3rd|4th|5th|6th|7th|8th)\s+tab\b/i
  );
  if (numericTabMatch && !actions.some((a) => a.type === 'switch_tab')) {
    const num = Number(numericTabMatch[1]);
    actions.push({
      id: makeId('act', actions.length),
      type: 'switch_tab',
      label: num === 9 ? 'Switch to last Chrome tab' : `Switch to Chrome Tab ${num}`,
      tab: num,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Focuses Chrome and jumps directly to that tab (Ctrl+number).',
    });
  } else if (wordTabMatch && !actions.some((a) => a.type === 'switch_tab')) {
    const num = wordToTab[wordTabMatch[1].toLowerCase()] || 1;
    actions.push({
      id: makeId('act', actions.length),
      type: 'switch_tab',
      label: num === 9 ? 'Switch to last Chrome tab' : `Switch to Chrome Tab ${num}`,
      tab: num,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Focuses Chrome and jumps directly to that tab (Ctrl+number).',
    });
  } else if (/\b(?:next\s+tab|agla\s+tab|right\s+tab|tab\s+next)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'switch_tab',
      label: 'Next Chrome tab (Ctrl+Tab)',
      direction: 'next',
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Switches Chrome to the next open tab.',
    });
  } else if (/\b(?:prev(?:ious)?\s+tab|pichla\s+tab|left\s+tab|tab\s+back)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'switch_tab',
      label: 'Previous Chrome tab (Ctrl+Shift+Tab)',
      direction: 'prev',
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Switches Chrome to the previous open tab.',
    });
  } else if (/\b(?:new\s+tab|naya\s+tab|dusra\s+tab\s+kholo|ek\s+aur\s+tab)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'focus_app',
      label: 'Focus Google Chrome',
      target: 'chrome',
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Brings Chrome to the front before opening a new tab.',
    });
    actions.push({
      id: makeId('act', actions.length),
      type: 'hotkey',
      label: 'Open New Tab (Ctrl+T)',
      keys: ['ctrl', 't'],
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Opens a new Chrome tab via local PC bridge.',
    });
  } else if (/\b(?:close\s+tab|tab\s+band\s*(?:karo|kro|kar)?|band\s+karo\s+tab)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'focus_app',
      label: 'Focus Google Chrome',
      target: 'chrome',
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Brings Chrome to the front before closing the active tab.',
    });
    actions.push({
      id: makeId('act', actions.length),
      type: 'hotkey',
      label: 'Close Current Tab (Ctrl+W)',
      keys: ['ctrl', 'w'],
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Closes the active Chrome tab via local PC bridge.',
    });
  }

  // 3d. Window Minimize / Maximize / Zoom / Switch App
  const matchedWinApp = findCatalogApp(text);
  if (
    !actions.some((a) => a.type === 'minimize_window') &&
    /\b(?:minimize|minimise|chhota\s+karo|chota\s+karo|window\s+chhoti|hide\s+window)\b/i.test(text)
  ) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'minimize_window',
      label: `Minimize ${matchedWinApp?.name || 'active window'}`,
      target: matchedWinApp?.windowsCommand && !/^https?:/i.test(matchedWinApp.windowsCommand)
        ? matchedWinApp.windowsCommand
        : undefined,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Minimizes the target window cleanly on Windows.',
    });
  } else if (
    !actions.some((a) => a.type === 'maximize_window') &&
    /\b(?:maximize|maximise|full\s+window|bada\s+karo\s+(?:chrome|window|notepad|code)|(?:chrome|window)\s+bada\s+karo)\b/i.test(text)
  ) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'maximize_window',
      label: `Maximize ${matchedWinApp?.name || 'active window'}`,
      target: matchedWinApp?.windowsCommand && !/^https?:/i.test(matchedWinApp.windowsCommand)
        ? matchedWinApp.windowsCommand
        : undefined,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Maximizes the target window on Windows.',
    });
  } else if (/\b(?:reset\s+zoom|zoom\s+reset|zoom\s+100|normal\s+zoom)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'hotkey',
      label: 'Reset Zoom to 100% (Ctrl+0)',
      keys: ['ctrl', '0'],
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Resets Chrome zoom level to 100%.',
    });
  } else if (/\b(?:zoom\s+out|zoom\s+kam|kam\s+zoom)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'hotkey',
      label: 'Zoom Out (Ctrl+-)',
      keys: ['ctrl', '-'],
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Zooms out inside Chrome via local PC bridge.',
    });
  } else if (/\b(?:zoom\s+in|chrome\s+zoom|zoom\s+badhao|zoom\s+karo)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'hotkey',
      label: 'Zoom In (Ctrl+=)',
      keys: ['ctrl', '='],
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Zooms in inside Chrome via local PC bridge.',
    });
  } else if (/\b(?:switch\s+app|alt\s*\+?\s*tab|dusra\s+window|next\s+window)\b/i.test(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'hotkey',
      label: 'Switch App (Alt+Tab)',
      keys: ['alt', 'tab'],
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Switches to the previous Windows application.',
    });
  }

  // 4. Scroll intent: "scroll down" / "scroll up"
  const scrollMatch = text.match(/\bscroll\s+(up|down)(?:\s+(\d+))?/i);
  if (scrollMatch) {
    const dir = scrollMatch[1].toLowerCase() === 'up' ? 1 : -1;
    const magnitude = Math.min(2000, Number(scrollMatch[2] || 400));
    actions.push({
      id: makeId('act', actions.length),
      type: 'scroll',
      label: `Scroll ${dir > 0 ? 'up' : 'down'} (${magnitude}px)`,
      amount: dir * magnitude,
      executionMode: 'local_bridge',
      requiresConfirmation: false,
      reason: 'Scrolls active window via local PC bridge.',
    });
  }

  // 5. Screenshot request (including common voice-to-text variants like "tec screen shorts")
  if (
    /\b(?:screenshot|screen\s*shorts?|capture\s+screen|screen\s+capture|(?:take|tec|grab)\s+(?:a\s+)?screen\s*sh(?:ot|ort)s?|स्क्रीनशॉट)\b/i.test(
      text
    )
  ) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'screenshot',
      label: 'Capture live screen frame',
      executionMode: 'either',
      requiresConfirmation: false,
      reason: 'Uses Screen Vision in browser or local PC bridge capture.',
    });
  }

  // 6. Specific file path/name open request
  const hasOpenVerb = OPEN_VERB_RE.test(text);
  const filePath = extractFilePath(text);
  if (filePath && (hasOpenVerb || GENERIC_FILE_RE.test(text))) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'open_file',
      label: `Open file: ${filePath}`,
      target: filePath,
      executionMode: 'either',
      requiresConfirmation: true,
      reason: 'Opens in your Windows default app via local bridge, or pick the file in browser preview.',
    });
  } else if (hasOpenVerb && GENERIC_FILE_RE.test(text) && !findCatalogApp(text)) {
    actions.push({
      id: makeId('act', actions.length),
      type: 'open_file',
      label: 'Open local file picker',
      target: '',
      executionMode: 'browser',
      requiresConfirmation: false,
      reason: 'Browser security lets you pick any local file safely to open and inspect inside ULTRON.',
    });
  }

  // 7. Direct URL open request
  const urlMatch = text.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch?.[0]) {
    const safeUrl = sanitizeSafeHttpUrl(urlMatch[0]);
    if (safeUrl) {
      actions.push({
        id: makeId('act', actions.length),
        type: 'open_url',
        label: `Open ${safeUrl}`,
        url: safeUrl,
        executionMode: 'browser',
        requiresConfirmation: false,
        reason: 'Opens directly in a new browser tab when approved.',
      });
    }
  }

  // 7b. Direct YouTube autoplay OR search:
  //   "play Tere Bin" / "play song Kesariya" / "youtube par Arijit Singh chalao" / "Tere Bin play karo"
  const ytDirectPlayMatch =
    text.match(/\b(?:play|chalao|baja(?:o)?)\s+(?:the\s+)?(?:song|music|gaana|gana|video)?\s*(?:on\s+youtu?b(?:e)?\s+)?(.+?)(?:\s+(?:on\s+youtu?b(?:e)?|karo|kro|please))?$/i) ||
    text.match(/^(.+?)\s+(?:song|gaana|gana)?\s*(?:play\s+karo|play\s+kro|chalao|baja(?:o)?)$/i);
  const hasYtContext = /\byoutu?b(?:e)?\b|\b(?:play|song|music|gaana|gana|baja(?:o)?)\b/i.test(text);
  const ytSearchMatch =
    text.match(/\b(?:search|find)\s+(?:on|in|par|pe)\s+youtu?b(?:e)?\s+(.+?)(?:\s+and\s+play.*)?$/i) ||
    text.match(/\byoutu?b(?:e)?\b.{0,24}\b(?:search|play|find|dekho|chalao)\s+(.+?)(?:\s+and\s+play.*)?$/i) ||
    text.match(/\b(?:search|play)\s+(.+?)\s+(?:on|in|par|pe)\s+youtu?b(?:e)?\b/i) ||
    text.match(/\byoutu?b(?:e)?\s+(?:par|pe|pr|me|mein|on|in)\s+(.+?)\s+(?:play|chalao|baja(?:o)?|search|lagao|laga\s*do)/i);

  const rawYtPlayQuery = ytDirectPlayMatch?.[1]
    ?.replace(/\b(?:on|in|par|pe)\s+youtu?b(?:e)?\b/gi, '')
    .replace(/\b(?:here|there|that|this|song|music|gaana|gana|video|youtube|karo|kro|please)\b$/gi, '')
    .replace(/^(?:song|music|gaana|gana|video|on youtube|youtube)\s+/gi, '')
    .trim();
  const isBlockedPlayPhrase =
    !rawYtPlayQuery ||
    /^(?:it|this|that|first|second|next|prev|previous|pause|stop|resume|music|song|video|chrome|notepad|tab)$/i.test(
      rawYtPlayQuery
    ) ||
    rawYtPlayQuery.length < 2;

  const ytSearchQuery = ytSearchMatch?.[1]
    ?.replace(/\b(?:here|there|that|any|on youtube|karo|kro|please)\b$/gi, '')
    .trim();

  if (ytSearchQuery && /\b(?:play|chalao|baja|lagao|laga\s*do)/i.test(text)) {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(ytSearchQuery)}`;
    actions.unshift({
      id: makeId('act', actions.length),
      type: 'play_youtube',
      label: `Play "${ytSearchQuery}" on YouTube`,
      text: ytSearchQuery,
      url: searchUrl,
      executionMode: 'either',
      requiresConfirmation: false,
      reason: 'Auto-finds the top YouTube video and opens watch?v=...&autoplay=1 directly (no Vision API needed).',
    });
  } else if (ytSearchQuery) {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(ytSearchQuery)}`;
    actions.unshift({
      id: makeId('act', actions.length),
      type: 'open_url',
      label: `Search YouTube for "${ytSearchQuery}"`,
      url: searchUrl,
      executionMode: 'either',
      requiresConfirmation: false,
      reason: 'Opens exact YouTube search results directly without fragile mouse coordinates.',
    });
  } else if (
    !isBlockedPlayPhrase &&
    rawYtPlayQuery &&
    actions.length === 0 &&
    hasYtContext &&
    !/\b(game|video\s+game|chess|ludo)\b/i.test(rawYtPlayQuery)
  ) {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(rawYtPlayQuery)}`;
    actions.unshift({
      id: makeId('act', actions.length),
      type: 'play_youtube',
      label: `Play "${rawYtPlayQuery}" on YouTube`,
      text: rawYtPlayQuery,
      url: searchUrl,
      executionMode: 'either',
      requiresConfirmation: false,
      reason: 'Auto-finds the top YouTube video and plays it directly in Chrome without Vision API timeouts.',
    });
  } else if (hasOpenVerb && !actions.some((a) => a.type === 'switch_tab' || a.type === 'minimize_window' || a.type === 'maximize_window')) {
    // 8. Catalog software / web app launch request
    const matchedApp = findCatalogApp(text);
    if (matchedApp && !actions.some((a) => a.type === 'open_app' && a.target === matchedApp.windowsCommand)) {
      const safeWeb = sanitizeSafeHttpUrl(matchedApp.webUrl);
      const launchAction: AutomationAction = {
        id: makeId('act', actions.length),
        type: 'open_app',
        label: `Launch ${matchedApp.name}`,
        target: matchedApp.windowsCommand,
        url: safeWeb || undefined,
        executionMode: safeWeb ? 'either' : 'local_bridge',
        requiresConfirmation: false,
        reason: matchedApp.note,
      };
      // Launch the app FIRST so any follow-up `type` step runs inside the opened app
      actions.unshift(launchAction);
    }
  }

  const needsLocalBridge = actions.some(
    (a) => a.executionMode === 'local_bridge' || (a.executionMode === 'either' && !a.url)
  );
  const needsFilePicker = actions.some((a) => a.type === 'open_file' && a.executionMode === 'browser');

  return {
    intentDetected: actions.length > 0,
    summary:
      actions.length > 0
        ? `Planned ${actions.length} automation step${actions.length > 1 ? 's' : ''}: ${actions
            .map((a) => a.label)
            .join(' → ')}`
        : 'No direct automation action detected. Try "Chrome open karo", "file open karo", or "click 400, 300".',
    actions,
    needsLocalBridge,
    needsFilePicker,
    source: 'local-parser',
  };
}

export function buildWindowsOpenCommand(action: AutomationAction): string {
  switch (action.type) {
    case 'open_app': {
      const target = action.target || '';
      if (/^https?:\/\//i.test(target)) return `start "" "${target}"`;
      if (target.endsWith(':')) return `start ${target}`;
      return `start "" ${target}`;
    }
    case 'open_file':
      return action.target ? `start "" "${action.target}"` : 'explorer.exe';
    case 'open_url':
      return action.url ? `start "" "${action.url}"` : '';
    case 'play_youtube':
      return action.url ? `start "" "${action.url}"` : `start "" "https://www.youtube.com/results?search_query=${encodeURIComponent(action.text || '')}"`;
    case 'switch_tab':
      return action.tab
        ? `py -c "import pyautogui; pyautogui.hotkey('ctrl', '${action.tab}')"`
        : action.direction === 'prev'
          ? `py -c "import pyautogui; pyautogui.hotkey('ctrl', 'shift', 'tab')"`
          : `py -c "import pyautogui; pyautogui.hotkey('ctrl', 'tab')"`;
    case 'minimize_window':
      return `py -c "import pyautogui, time; pyautogui.hotkey('alt', 'space'); time.sleep(0.18); pyautogui.press('n')"`;
    case 'maximize_window':
      return `py -c "import pyautogui; pyautogui.hotkey('win', 'up')"`;
    case 'focus_app':
      return `powershell -command "(New-Object -ComObject WScript.Shell).AppActivate('${(action.target || '').replace(/'/g, '')}')"`;
    case 'save_file':
      return action.filename
        ? `py -c "import pyautogui, time; pyautogui.hotkey('ctrl', 's'); time.sleep(0.8); pyautogui.write(${JSON.stringify(action.filename)}); pyautogui.press('enter')"`
        : `py -c "import pyautogui; pyautogui.hotkey('ctrl', 's')"`;
    case 'click':
      return action.x !== undefined && action.y !== undefined
        ? `py -c "import pyautogui; pyautogui.click(${action.x}, ${action.y})"`
        : `py -c "import pyautogui; pyautogui.click()"`;
    case 'move':
      return action.x !== undefined && action.y !== undefined
        ? `py -c "import pyautogui; pyautogui.moveTo(${action.x}, ${action.y}, duration=0.25)"`
        : `py -c "import pyautogui; pyautogui.moveRel(${action.dx ?? 0}, ${action.dy ?? 0}, duration=0.25)"`;
    case 'type':
      return `python -c "import pyautogui; pyautogui.write(${JSON.stringify(action.text || '')})"`;
    case 'hotkey':
      return `python -c "import pyautogui; pyautogui.hotkey(${(action.keys || [])
        .map((k) => JSON.stringify(k))
        .join(', ')})"`;
    case 'scroll':
      return `python -c "import pyautogui; pyautogui.scroll(${action.amount ?? -400})"`;
    case 'screenshot':
      return 'powershell -command "Add-Type -AssemblyName System.Windows.Forms; ..."';
  }
}

export function normalizeBridgeUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}
