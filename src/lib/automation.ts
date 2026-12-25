export type AutomationActionType =
  | 'open_app'
  | 'open_file'
  | 'open_url'
  | 'click'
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
  x?: number;
  y?: number;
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
    aliases: ['chrome', 'google chrome', 'browser', 'क्रोम'],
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
    aliases: ['vs code', 'vscode', 'visual studio code', 'code editor'],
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
    aliases: ['notepad', 'notes', 'text editor', 'नोटपैड'],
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
    aliases: ['youtube', 'yt', 'यूट्यूब'],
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

  // 2. Keyboard typing: "type hello world" / "likho hello"
  const typeMatch = text.match(/(?:^|\b)(?:type|write text|likho|टाइप करो)\s+["']?(.+?)["']?$/i);
  if (typeMatch?.[1] && !clickMatch) {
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

  // 5. Screenshot request
  if (/\b(?:screenshot|capture screen|screen capture|स्क्रीनशॉट)\b/i.test(text)) {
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

  // 8. Catalog software / web app launch request
  if (hasOpenVerb) {
    const matchedApp = findCatalogApp(text);
    if (matchedApp && !actions.some((a) => a.type === 'open_app' && a.target === matchedApp.windowsCommand)) {
      const safeWeb = sanitizeSafeHttpUrl(matchedApp.webUrl);
      actions.push({
        id: makeId('act', actions.length),
        type: 'open_app',
        label: `Launch ${matchedApp.name}`,
        target: matchedApp.windowsCommand,
        url: safeWeb || undefined,
        executionMode: safeWeb ? 'either' : 'local_bridge',
        requiresConfirmation: false,
        reason: matchedApp.note,
      });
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
    case 'click':
      return `python -c "import pyautogui; pyautogui.click(${action.x ?? 0}, ${action.y ?? 0})"`;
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
