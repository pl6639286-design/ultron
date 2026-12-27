import {
  Terminal,
  FolderOpen,
  ExternalLink,
  Copy,
  Download,
  Play,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Laptop,
  RefreshCw,
  X,
  MousePointerClick,
  Keyboard,
  Search,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  APP_CATALOG,
  DEFAULT_LOCAL_BRIDGE_URL,
  buildWindowsOpenCommand,
  normalizeBridgeUrl,
  parseAutomationCommand,
  sanitizeSafeHttpUrl,
  type AppCatalogEntry,
  type AutomationAction,
  type AutomationPlan,
} from '../lib/automation';
import { authedFetch } from '../lib/firebase';
import {
  PC_AGENT_FILENAME,
  PC_AGENT_PYTHON_SCRIPT,
  PC_AGENT_SETUP_STEPS,
} from '../lib/pcAgentTemplate';

interface AutomationPanelProps {
  geminiConfigured: boolean;
  isScreenSharing: boolean;
  captureScreenFrame: (maxWidth?: number, quality?: number) => string | null;
  bridgeStatus: 'offline' | 'online' | 'checking';
  initialPlan?: AutomationPlan | null;
  onBridgeStatusChange: (status: 'offline' | 'online' | 'checking') => void;
  onPlannedActions?: (plan: AutomationPlan) => void;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: 'all' | AppCatalogEntry['category']; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'browser', label: 'BROWSER' },
  { id: 'dev', label: 'DEV' },
  { id: 'system', label: 'SYSTEM' },
  { id: 'office', label: 'OFFICE' },
  { id: 'media', label: 'MEDIA' },
  { id: 'social', label: 'SOCIAL' },
];

export function AutomationPanel({
  geminiConfigured,
  isScreenSharing,
  captureScreenFrame,
  bridgeStatus,
  initialPlan,
  onBridgeStatusChange,
  onPlannedActions,
  onClose,
}: AutomationPanelProps) {
  const [command, setCommand] = useState('');
  const [planning, setPlanning] = useState(false);
  const [plan, setPlan] = useState<AutomationPlan | null>(() => initialPlan ?? null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<'all' | AppCatalogEntry['category']>('all');
  const [appSearch, setAppSearch] = useState('');
  const [showBridgeSetup, setShowBridgeSetup] = useState(false);
  const [bridgeUrl, setBridgeUrl] = useState(() => {
    try {
      return window.sessionStorage.getItem('ultron_pc_bridge_url') || DEFAULT_LOCAL_BRIDGE_URL;
    } catch {
      return DEFAULT_LOCAL_BRIDGE_URL;
    }
  });
  const [bridgeToken, setBridgeToken] = useState(() => {
    try {
      return window.sessionStorage.getItem('ultron_pc_bridge_token') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (initialPlan && initialPlan.actions.length > 0) {
      setPlan(initialPlan);
      setErrorMessage(null);
      if (bridgeStatus !== 'online' && !bridgeToken.trim() && initialPlan.needsLocalBridge) {
        setShowBridgeSetup(true);
      }
    }
  }, [initialPlan, bridgeStatus, bridgeToken]);
  const [pickedFile, setPickedFile] = useState<{
    name: string;
    sizeLabel: string;
    type: string;
    previewText?: string;
    objectUrl?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePlan = async (e?: React.FormEvent, overrideCommand?: string) => {
    if (e) e.preventDefault();
    const target = (overrideCommand ?? command).trim();
    if (!target) return;
    if (overrideCommand) setCommand(overrideCommand);

    setPlanning(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const local = parseAutomationCommand(target);
      const frame = isScreenSharing ? captureScreenFrame(1024, 0.72) : null;

      if (geminiConfigured && (!local.intentDetected || frame)) {
        const res = await authedFetch('/api/automation/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            command: target,
            ...(frame ? { screenImage: frame } : {}),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as AutomationPlan;
          setPlan(data);
          onPlannedActions?.(data);
          if (data.needsFilePicker) {
            setStatusMessage('Ready — click "Pick Local File" to open a file directly in your browser.');
          }
          return;
        }
      }

      setPlan(local);
      onPlannedActions?.(local);
    } catch {
      const fallback = parseAutomationCommand(target);
      setPlan(fallback);
      onPlannedActions?.(fallback);
    } finally {
      setPlanning(false);
    }
  };

  const handleCheckBridge = async () => {
    const safeOrigin = normalizeBridgeUrl(bridgeUrl);
    if (!safeOrigin) {
      setErrorMessage('Bridge URL must be http://127.0.0.1:8787 or http://localhost:8787.');
      return;
    }
    onBridgeStatusChange('checking');
    setErrorMessage(null);
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${safeOrigin}/health`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      window.clearTimeout(timer);
      if (res.ok) {
        onBridgeStatusChange('online');
        setStatusMessage('Local PC Companion Bridge is ONLINE on your machine.');
      } else {
        onBridgeStatusChange('offline');
        setStatusMessage('Bridge responded with an unexpected status.');
      }
    } catch {
      onBridgeStatusChange('offline');
      setStatusMessage('PC Bridge is offline. Download and run ultron_pc_agent.py on your Windows PC for OS mouse/keyboard/app control.');
    }
  };

  const handleExecuteOnBridge = async (action: AutomationAction) => {
    const safeOrigin = normalizeBridgeUrl(bridgeUrl);
    if (!safeOrigin) {
      setErrorMessage('Only localhost / 127.0.0.1 bridge addresses are allowed.');
      return;
    }
    if (!bridgeToken.trim()) {
      setShowBridgeSetup(true);
      setErrorMessage('Paste the Pairing Token printed by ultron_pc_agent.py first.');
      return;
    }

    setErrorMessage(null);
    if (action.type === 'screenshot') {
      setStatusMessage('Capturing desktop screenshot via local PC bridge...');
      try {
        const res = await fetch(`${safeOrigin}/screenshot`, {
          headers: { Authorization: `Bearer ${bridgeToken.trim()}` },
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          image?: string;
          width?: number;
          height?: number;
          error?: string;
        };
        if (res.ok && data.ok && data.image) {
          onBridgeStatusChange('online');
          setPickedFile({
            name: `screenshot-${data.width || 0}x${data.height || 0}.jpg`,
            sizeLabel: 'Live capture',
            type: 'image/jpeg',
            objectUrl: data.image,
          });
          setStatusMessage(
            `Screenshot captured (${data.width || '?'}x${data.height || '?'}). Ask ULTRON "mere screen par kya chal raha hai" to analyze it.`
          );
        } else {
          setErrorMessage(
            data.error ||
              'Screenshot failed. Download the latest ultron_pc_agent.py and run: py -m pip install pillow'
          );
        }
      } catch {
        onBridgeStatusChange('offline');
        setErrorMessage('Could not reach local PC bridge. Make sure ultron_pc_agent.py is running.');
      }
      return;
    }

    const needsTerminalConfirm =
      action.type === 'click' ||
      action.type === 'type' ||
      action.type === 'hotkey' ||
      (action.type === 'open_file' && Boolean(action.target));
    setStatusMessage(
      needsTerminalConfirm
        ? `Sending "${action.label}" — check your PowerShell window and type y + Enter to confirm (or start with --auto-confirm).`
        : `Sending "${action.label}" to local PC bridge...`
    );
    try {
      const res = await fetch(`${safeOrigin}/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bridgeToken.trim()}`,
        },
        body: JSON.stringify(action),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (res.ok && data.ok) {
        onBridgeStatusChange('online');
        setStatusMessage(data.message || `Executed: ${action.label}`);
      } else {
        setErrorMessage(data.error || data.message || 'PC bridge rejected the action.');
      }
    } catch {
      onBridgeStatusChange('offline');
      setErrorMessage('Could not reach local PC bridge. Make sure ultron_pc_agent.py is running on your PC.');
    }
  };

  const handleOpenWebUrl = (url?: string) => {
    const safe = sanitizeSafeHttpUrl(url);
    if (!safe) return;
    const anchor = document.createElement('a');
    anchor.href = safe;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
    setStatusMessage(`Opened ${safe} in a new browser tab.`);
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setStatusMessage(`Copied ${label} to clipboard.`);
    } catch {
      setErrorMessage('Clipboard access was denied by the browser.');
    }
  };

  const handleDownloadAgent = () => {
    const blob = new Blob([PC_AGENT_PYTHON_SCRIPT], { type: 'text/x-python' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = PC_AGENT_FILENAME;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage(`Downloaded ${PC_AGENT_FILENAME}.`);
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeLabel =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    if (pickedFile?.objectUrl) {
      URL.revokeObjectURL(pickedFile.objectUrl);
    }

    const isText =
      file.type.startsWith('text/') ||
      /\.(md|txt|json|csv|py|ts|tsx|js|jsx|html|css|log|yaml|yml)$/i.test(file.name);

    if (isText) {
      const reader = new FileReader();
      reader.onload = () => {
        setPickedFile({
          name: file.name,
          sizeLabel,
          type: file.type || 'text/plain',
          previewText: String(reader.result || '').slice(0, 1200),
        });
      };
      reader.readAsText(file);
    } else {
      const objectUrl = URL.createObjectURL(file);
      setPickedFile({
        name: file.name,
        sizeLabel,
        type: file.type || 'binary/file',
        objectUrl,
      });
    }
    setStatusMessage(`Opened local file: ${file.name}`);
  };

  const filteredApps = APP_CATALOG.filter((app) => {
    const catMatch = activeCategory === 'all' || app.category === activeCategory;
    const q = appSearch.trim().toLowerCase();
    const searchMatch =
      !q ||
      app.name.toLowerCase().includes(q) ||
      app.aliases.some((a) => a.toLowerCase().includes(q));
    return catMatch && searchMatch;
  });

  return (
    <section
      aria-label="Desktop & Browser Automation Hub"
      className="hud-terminal hud-corner-brackets flex flex-col h-full min-h-0 p-3.5 sm:p-4 gap-3 overflow-hidden"
    >
      {/* Hidden local file picker */}
      <input
        ref={fileInputRef}
        type="file"
        onChange={handleFilePicked}
        className="hidden"
        aria-label="Pick a local file to open"
      />

      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#ef4444]/30 pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-4 h-4 text-[#ff5a5a] shrink-0" aria-hidden="true" />
          <span className="font-mono text-[10px] sm:text-[11px] font-semibold tracking-[0.08em] text-[#ff6b6b] truncate">
            [ AUTOMATION HUB // APPS • FILES • PC CONTROL ]
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close automation hub"
          className="p-1 text-[#cbd5e1] hover:text-white border border-transparent hover:border-[#ef4444]/40 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3 font-mono text-[11px]">
        {/* Honest Sandbox Notice */}
        <div className="px-3 py-2 bg-[#1a0a0d]/90 border border-[#ef4444]/35 text-[#e2e8f0] leading-relaxed flex items-start gap-2">
          <Laptop className="w-4 h-4 text-[#ff6b6b] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-[10px]">
            <strong className="text-[#ffe4e6]">How OS Control Works:</strong> Browser apps can open local files (picker) &amp; web apps directly. For real Windows mouse clicks, keyboard typing, or launching native software (Chrome, VS Code, Notepad), run the local <span className="text-[#fca5a5]">ultron_pc_agent.py</span> bridge below.
          </div>
          <button
            type="button"
            onClick={() => setShowBridgeSetup((v) => !v)}
            className={`px-2 py-1 text-[9px] border shrink-0 whitespace-nowrap cursor-pointer ${
              bridgeStatus === 'online'
                ? 'text-[#bbf7d0] bg-[#14532d]/45 border-[#4ade80]/60'
                : 'text-[#fecaca] bg-[#2a0f12] hover:bg-[#ef4444]/30 border-[#ef4444]/55'
            }`}
          >
            {bridgeStatus === 'online' ? 'BRIDGE ONLINE' : 'PC BRIDGE SETUP'}
          </button>
        </div>

        {/* Optional Local PC Bridge Setup Card */}
        {showBridgeSetup && (
          <div className="p-3 bg-[#0e0709]/95 border border-[#ef4444]/50 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold tracking-wider text-[#ff8b8b]">
                LOCAL WINDOWS COMPANION BRIDGE (127.0.0.1:8787)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadAgent}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[9px] text-white bg-[#b91c1c] hover:bg-[#dc2626] border border-[#ff7a7a]/70 cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  DOWNLOAD .PY
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyText(PC_AGENT_PYTHON_SCRIPT, 'PC agent script')}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[9px] text-[#fecaca] bg-[#1f0d10] hover:bg-[#ef4444]/25 border border-[#ef4444]/45 cursor-pointer"
                >
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  COPY
                </button>
              </div>
            </div>

            <ol className="list-decimal list-inside text-[10px] text-[#cbd5e1] space-y-1">
              {PC_AGENT_SETUP_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <label className="flex flex-col gap-1 text-[9px] text-[#94a3b8]">
                LOCAL BRIDGE URL
                <input
                  type="text"
                  value={bridgeUrl}
                  onChange={(e) => {
                    setBridgeUrl(e.target.value);
                    try {
                      window.sessionStorage.setItem('ultron_pc_bridge_url', e.target.value);
                    } catch {
                      // ignore
                    }
                  }}
                  className="px-2 py-1.5 bg-[#070506] border border-[#ef4444]/40 text-[#f1f5f9] text-[10px] focus:outline-none focus:border-[#ff5a5a]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[9px] text-[#94a3b8]">
                LOCAL PAIRING TOKEN (FROM TERMINAL)
                <input
                  type="password"
                  value={bridgeToken}
                  onChange={(e) => {
                    setBridgeToken(e.target.value);
                    try {
                      window.sessionStorage.setItem('ultron_pc_bridge_token', e.target.value);
                    } catch {
                      // ignore
                    }
                  }}
                  placeholder="Paste session token printed by script"
                  className="px-2 py-1.5 bg-[#070506] border border-[#ef4444]/40 text-[#f1f5f9] text-[10px] focus:outline-none focus:border-[#ff5a5a]"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCheckBridge()}
                disabled={bridgeStatus === 'checking'}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[9px] text-white bg-[#1e293b] hover:bg-[#334155] border border-[#64748b]/60 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${bridgeStatus === 'checking' ? 'animate-spin' : ''}`} aria-hidden="true" />
                {bridgeStatus === 'checking' ? 'CHECKING...' : 'TEST LOCAL BRIDGE'}
              </button>
            </div>
          </div>
        )}

        {/* Command Planner Input */}
        <form onSubmit={(e) => void handlePlan(e)} className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder='Try: "Chrome open karo", "ye file open karo", "click 640, 360", "type hello"'
              aria-label="Automation command"
              className="flex-1 min-w-0 px-3 py-2 bg-[#0c0608] border border-[#ef4444]/60 text-[11px] text-[#f8fafc] placeholder:text-[#94a3b8] focus:outline-none focus:border-[#ff6b6b]"
            />
            <button
              type="submit"
              disabled={!command.trim() || planning}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#b91c1c] hover:bg-[#dc2626] disabled:opacity-45 text-white text-[10px] font-semibold tracking-wider border border-[#ff7a7a]/75 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              {planning ? 'PLANNING...' : 'PLAN'}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              'Chrome open karo',
              'VS Code kholo',
              'File open karo',
              'click 640, 360',
              'type hello boss',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void handlePlan(undefined, chip)}
                className="px-2 py-0.5 text-[9px] text-[#fecaca] bg-[#1d0b0e] hover:bg-[#ef4444]/25 border border-[#ef4444]/35 cursor-pointer"
              >
                {chip}
              </button>
            ))}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] text-[#bbf7d0] bg-[#0f291a] hover:bg-[#15803d]/40 border border-[#4ade80]/55 cursor-pointer"
            >
              <FolderOpen className="w-3 h-3" aria-hidden="true" />
              PICK LOCAL FILE
            </button>
          </div>
        </form>

        {/* Feedback banners */}
        {statusMessage && (
          <div className="px-2.5 py-1.5 bg-[#0d2115]/90 border border-[#4ade80]/50 text-[#bbf7d0] text-[10px] flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        )}
        {errorMessage && (
          <div role="alert" className="px-2.5 py-1.5 bg-[#2a0c10]/90 border border-[#ef4444]/60 text-[#fecaca] text-[10px] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Picked local file preview */}
        {pickedFile && (
          <div className="p-2.5 bg-[#09120d]/90 border border-[#4ade80]/45 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-[#86efac] font-semibold truncate">
                {pickedFile.name} ({pickedFile.sizeLabel})
              </span>
              {pickedFile.objectUrl && (
                <a
                  href={pickedFile.objectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#bbf7d0] hover:text-white underline shrink-0"
                >
                  Open
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
            {pickedFile.previewText && (
              <pre className="max-h-24 overflow-y-auto p-2 bg-black/50 border border-[#4ade80]/20 text-[10px] text-[#e2e8f0] whitespace-pre-wrap">
                {pickedFile.previewText}
              </pre>
            )}
          </div>
        )}

        {/* Planned Automation Queue */}
        {plan && (
          <div className="p-2.5 bg-[#120709]/92 border border-[#ef4444]/45 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-[#ff8b8b] font-semibold">
                {plan.source === 'gemini' ? 'GEMINI ACTION PLAN' : 'PARSED ACTION PLAN'}
              </span>
              <span className="text-[#94a3b8]">{plan.actions.length} STEP(S)</span>
            </div>
            <p className="text-[10px] text-[#e2e8f0]">{plan.summary}</p>
            {plan.actions.map((act) => {
              const winCmd = buildWindowsOpenCommand(act);
              return (
                <div
                  key={act.id}
                  className="p-2 bg-[#090506]/90 border border-[#ef4444]/28 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-white inline-flex items-center gap-1.5">
                      {act.type === 'click' ? (
                        <MousePointerClick className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
                      ) : act.type === 'type' || act.type === 'hotkey' ? (
                        <Keyboard className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
                      ) : (
                        <Play className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
                      )}
                      {act.label}
                    </span>
                    <span className="text-[9px] text-[#fca5a5] uppercase">{act.executionMode.replace('_', ' ')}</span>
                  </div>
                  <p className="text-[9px] text-[#94a3b8]">{act.reason}</p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {act.type === 'open_file' && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[9px] text-[#bbf7d0] bg-[#14532d]/45 border border-[#4ade80]/55 cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" aria-hidden="true" />
                        PICK FILE
                      </button>
                    )}
                    {act.url && (
                      <button
                        type="button"
                        onClick={() => handleOpenWebUrl(act.url)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[9px] text-white bg-[#1e293b] hover:bg-[#334155] border border-[#64748b]/60 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        OPEN IN BROWSER
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleExecuteOnBridge(act)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[9px] text-white bg-[#991b1b] hover:bg-[#dc2626] border border-[#ff6b6b]/70 cursor-pointer"
                    >
                      <Laptop className="w-3 h-3" aria-hidden="true" />
                      RUN ON PC
                    </button>
                    {winCmd && (
                      <button
                        type="button"
                        onClick={() => void handleCopyText(winCmd, 'Windows command')}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[9px] text-[#cbd5e1] hover:text-white bg-[#140a0c] border border-[#475569]/60 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        COPY CMD
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Software Catalog Launcher */}
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] font-semibold tracking-wider text-[#ff8b8b]">
              SOFTWARE &amp; WEB LAUNCHER ({filteredApps.length})
            </span>
            <div className="relative">
              <Search className="w-3 h-3 text-[#94a3b8] absolute left-2 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search app..."
                aria-label="Search software catalog"
                className="pl-6 pr-2 py-1 w-36 bg-[#0a0506] border border-[#ef4444]/35 text-[10px] text-[#f1f5f9] focus:outline-none focus:border-[#ff5a5a]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-2 py-0.5 text-[9px] border cursor-pointer ${
                  activeCategory === cat.id
                    ? 'text-white bg-[#ef4444]/32 border-[#ff6b6b]'
                    : 'text-[#94a3b8] hover:text-white bg-[#120709] border-[#334155]/70'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {filteredApps.map((app) => (
              <div
                key={app.id}
                className="px-2.5 py-2 bg-[#110608]/88 border border-[#ef4444]/25 hover:border-[#ef4444]/55 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-[#f8fafc] truncate">{app.name}</div>
                  <div className="text-[9px] text-[#94a3b8] uppercase">{app.category}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {app.webUrl && (
                    <button
                      type="button"
                      onClick={() => handleOpenWebUrl(app.webUrl)}
                      title={`Open ${app.name} in browser`}
                      className="px-1.5 py-1 text-[9px] text-[#cbd5e1] hover:text-white bg-[#1e293b] border border-[#475569]/70 cursor-pointer"
                    >
                      WEB
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleExecuteOnBridge({
                        id: `app-${app.id}`,
                        type: 'open_app',
                        label: `Launch ${app.name}`,
                        target: app.windowsCommand,
                        url: app.webUrl,
                        executionMode: app.webUrl ? 'either' : 'local_bridge',
                        requiresConfirmation: false,
                        reason: app.note,
                      })
                    }
                    title={`Launch desktop ${app.name} via PC bridge`}
                    className="px-1.5 py-1 text-[9px] text-[#ffe4e6] bg-[#7f1d1d]/80 hover:bg-[#b91c1c] border border-[#ef4444]/55 cursor-pointer"
                  >
                    PC
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
