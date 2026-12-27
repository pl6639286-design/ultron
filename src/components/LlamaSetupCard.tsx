import { Check, Copy, Download, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import {
  DEFAULT_OLLAMA_URL,
  formatModelSize,
  probeLocalOllama,
  type OllamaModelInfo,
} from '../lib/llamaClient';
import {
  ISLAND_AGENT_FILENAME,
  ISLAND_AGENT_PYTHON_SCRIPT,
  LLAMA_AGENT_FILENAME,
  LLAMA_AGENT_PYTHON_SCRIPT,
} from '../lib/pcAgentTemplate';

interface LlamaSetupCardProps {
  useLocalLlama: boolean;
  onToggleLocalLlama: (enabled: boolean) => void;
  ollamaUrl: string;
  onChangeOllamaUrl: (url: string) => void;
  selectedModel: string;
  onSelectModel: (model: string) => void;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

async function copyText(content: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(content);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function LlamaSetupCard({
  useLocalLlama,
  onToggleLocalLlama,
  ollamaUrl,
  onChangeOllamaUrl,
  selectedModel,
  onSelectModel,
}: LlamaSetupCardProps) {
  const [checking, setChecking] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [models, setModels] = useState<OllamaModelInfo[]>([]);
  const [copiedIsland, setCopiedIsland] = useState(false);
  const [dlNotice, setDlNotice] = useState<string | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    setStatusText(null);
    const res = await probeLocalOllama(ollamaUrl || DEFAULT_OLLAMA_URL);
    setChecking(false);
    if (res.ok) {
      setModels(res.models);
      if (res.models.length === 0) {
        setStatusText('Ollama chal raha hai, par koi model downloaded nahi mila.');
      } else {
        setStatusText(`Connected · ${res.models.length} local model mila`);
        if (!selectedModel || !res.models.some((m) => m.name === selectedModel)) {
          onSelectModel(res.models[0].name);
        }
      }
    } else {
      setModels([]);
      setStatusText(res.error || 'Ollama connect nahi hua.');
    }
  };

  const handleDownload = (filename: string, content: string) => {
    downloadTextFile(filename, content);
    setDlNotice(`${filename} download start ho gaya — agar Downloads mein na dikhe to "Copy Code" dabao.`);
    window.setTimeout(() => setDlNotice(null), 5000);
  };

  const handleCopyIsland = async () => {
    const ok = await copyText(ISLAND_AGENT_PYTHON_SCRIPT);
    if (ok) {
      setCopiedIsland(true);
      setDlNotice('ultron_island.py copy ho gaya! Ab niche wali PowerShell line chalao.');
      window.setTimeout(() => setCopiedIsland(false), 3000);
      window.setTimeout(() => setDlNotice(null), 6000);
    } else {
      setDlNotice('Copy block ho gaya — Download button try karo.');
    }
  };

  return (
    <div className="flex flex-col gap-3 text-xs text-[#d4d4d8]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium text-white">Offline Llama Mode</div>
          <div className="text-[11px] text-[#a1a1aa]">
            Apne laptop ke local Ollama Llama model se seedha baat karo
          </div>
        </div>
        <button
          type="button"
          onClick={() => onToggleLocalLlama(!useLocalLlama)}
          aria-pressed={useLocalLlama}
          className={`px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            useLocalLlama
              ? 'bg-white text-[#09090b]'
              : 'bg-white/8 text-[#d4d4d8] hover:bg-white/14'
          }`}
        >
          {useLocalLlama ? 'Active' : 'Use Local'}
        </button>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={ollamaUrl}
          onChange={(e) => onChangeOllamaUrl(e.target.value)}
          placeholder="http://127.0.0.1:11434"
          aria-label="Local Ollama URL"
          className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 font-mono text-[11px] text-white placeholder:text-[#71717a] focus:outline-none focus:border-white/30"
        />
        <button
          type="button"
          onClick={() => void handleCheck()}
          disabled={checking}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-[11px] font-medium text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
          Detect
        </button>
      </div>

      {statusText && (
        <div className="text-[11px] text-[#a1a1aa] leading-snug">{statusText}</div>
      )}

      {models.length > 0 && (
        <select
          value={selectedModel}
          onChange={(e) => onSelectModel(e.target.value)}
          aria-label="Select local Llama model"
          className="w-full px-3 py-1.5 rounded-lg bg-[#141418] border border-white/12 font-mono text-[11px] text-white focus:outline-none focus:border-white/30"
        >
          {models.map((m) => (
            <option key={m.name} value={m.name}>
              {m.name} {m.sizeBytes ? `(${formatModelSize(m.sizeBytes)})` : ''}
            </option>
          ))}
        </select>
      )}

      <div className="pt-2 border-t border-white/8 flex flex-col gap-2">
        <div className="text-[12px] font-medium text-white">Desktop Floating Dynamic Island + Python Files</div>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
          <button
            type="button"
            onClick={() => handleDownload(ISLAND_AGENT_FILENAME, ISLAND_AGENT_PYTHON_SCRIPT)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white text-[#09090b] hover:bg-[#e4e4e7] text-[11.5px] font-medium whitespace-nowrap cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download {ISLAND_AGENT_FILENAME}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyIsland()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/12 hover:bg-white/20 text-white text-[11.5px] font-medium whitespace-nowrap cursor-pointer transition-colors"
          >
            {copiedIsland ? (
              <Check className="w-3.5 h-3.5 text-[#4ade80]" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copiedIsland ? 'Copied!' : 'Copy Code'}
          </button>
        </div>

        {dlNotice && (
          <div className="text-[11px] text-[#4ade80] leading-snug">{dlNotice}</div>
        )}

        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => handleDownload(LLAMA_AGENT_FILENAME, LLAMA_AGENT_PYTHON_SCRIPT)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-white text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {LLAMA_AGENT_FILENAME} (CLI fallback)
          </button>
        </div>

        <div className="flex flex-col gap-1 pt-1 text-[10.5px] text-[#a1a1aa]">
          <div>1. Smart Hinglish + Vision model (recommended):</div>
          <code className="px-2.5 py-1 rounded-md bg-black/55 font-mono text-[#e4e4e7] select-all overflow-x-auto whitespace-nowrap">
            ollama pull qwen3.5:4b
          </code>
          <div className="pt-1">2. Local ElevenLabs voice (key sirf apne PC ki .env file mein rakho):</div>
          <code className="px-2.5 py-1 rounded-md bg-black/55 font-mono text-[#e4e4e7] select-all overflow-x-auto whitespace-nowrap">
            Set-Content -Path ".\.env" -Value "ELEVENLABS_API_KEY=APNI_KEY_YAHAN" -Encoding UTF8
          </code>
          <div className="pt-1">3. Packages (ek baar install):</div>
          <code className="px-2.5 py-1 rounded-md bg-black/55 font-mono text-[#e4e4e7] select-all overflow-x-auto whitespace-nowrap">
            py -m pip install pyautogui requests SpeechRecognition pyttsx3 pyaudio pygame edge-tts rapidocr-onnxruntime
          </code>
        </div>
      </div>
    </div>
  );
}
