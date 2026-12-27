import {
  Activity,
  Brain,
  Database,
  FolderCog,
  Hand,
  LogOut,
  Monitor,
  MonitorOff,
  Plus,
  ShieldAlert,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useState } from 'react';
import holoHeadImg from '../assets/images/ultron_holo_head_1798215488230.jpg';
import type { MemoryCategory, MemoryRecord } from '../lib/memoryEngine';
import type { AiProviderPref, WorkspacePanelMode } from './CognitiveCoreView';

interface SystemSideDrawerProps {
  open: boolean;
  userEmail: string | null;
  geminiConfigured: boolean;
  nvidiaConfigured: boolean;
  elevenLabsConfigured: boolean;
  isScreenSharing: boolean;
  bridgeStatus: 'offline' | 'online' | 'checking';
  lastLatencyMs: number | null;
  cacheSize: number;
  providerPref: AiProviderPref;
  onChangeProviderPref: (pref: AiProviderPref) => void;
  memories: MemoryRecord[];
  onAddMemory: (category: MemoryCategory, content: string) => void;
  onDeleteMemory: (id: string) => void;
  voiceOptions: Array<{ id: string; name: string }>;
  selectedVoiceId: string;
  onSelectVoice: (id: string) => void;
  onToggleScreenShare: () => void;
  handControlOpen?: boolean;
  onToggleHandControl?: () => void;
  onOpenTool: (mode: WorkspacePanelMode) => void;
  onSignOut: () => void;
  onClose: () => void;
}

export function SystemSideDrawer({
  open,
  userEmail,
  geminiConfigured: _geminiConfigured,
  nvidiaConfigured,
  elevenLabsConfigured,
  isScreenSharing,
  bridgeStatus,
  lastLatencyMs,
  cacheSize,
  providerPref,
  onChangeProviderPref,
  memories,
  onAddMemory,
  onDeleteMemory,
  voiceOptions,
  selectedVoiceId,
  onSelectVoice,
  onToggleScreenShare,
  handControlOpen = false,
  onToggleHandControl,
  onOpenTool,
  onSignOut,
  onClose,
}: SystemSideDrawerProps) {
  const [tab, setTab] = useState<'overview' | 'memory' | 'network'>('overview');
  const [memDraft, setMemDraft] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('fact');

  if (!open) return null;

  const networkRows = [
    {
      label: 'NVIDIA AI (Nemotron & VL)',
      detail: nvidiaConfigured ? 'Chat & Screen Vision ready' : 'Add NVIDIA_API_KEY in .env',
      ok: nvidiaConfigured,
    },
    {
      label: 'ElevenLabs Voice',
      detail: elevenLabsConfigured ? 'Realtime TTS ready' : 'Add ELEVENLABS_API_KEY',
      ok: elevenLabsConfigured,
    },
    {
      label: 'Screen Vision',
      detail: isScreenSharing ? 'Sharing live frame' : 'Standby (click Share)',
      ok: isScreenSharing,
    },
    {
      label: 'Firebase Cloud Sync',
      detail: userEmail ? 'Verified & synced' : 'Local only',
      ok: Boolean(userEmail),
    },
    {
      label: 'PC Bridge Agent',
      detail: bridgeStatus === 'online' ? 'Connected on localhost' : 'Offline (optional)',
      ok: bridgeStatus === 'online',
    },
  ];

  const handleSaveMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = memDraft.trim();
    if (!cleaned) return;
    onAddMemory(memCategory, cleaned);
    setMemDraft('');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="ULTRON Logo, Memory and Network">
      <button
        type="button"
        aria-label="Close side panel"
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] cursor-default"
      />

      <aside className="relative z-10 h-full w-[320px] sm:w-[360px] max-w-[92vw] bg-[#0b0507]/95 backdrop-blur-xl border-l border-white/12 shadow-[-12px_0_48px_rgba(0,0,0,0.65)] flex flex-col p-4 gap-4">
        {/* LOGO & IDENTITY SECTION */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#1f080c] border border-[#ef4444]/40 flex items-center justify-center shrink-0 overflow-hidden shadow-[0_0_24px_rgba(239,68,68,0.22)]">
              <img
                src={holoHeadImg}
                alt="ULTRON"
                className="w-9 h-9 object-contain rounded-full mix-blend-screen [mask-image:radial-gradient(circle,black_45%,transparent_74%)] [-webkit-mask-image:radial-gradient(circle,black_45%,transparent_74%)]"
              />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-[0.12em] text-white">ULTRON</div>
              <div className="font-sans text-[11px] text-[#94a3b8] truncate">
                {userEmail || 'Personal AI Workstation'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-1.5 rounded-full text-[#94a3b8] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Dedicated Segmented Tabs: Logo/Controls | Memory | Network */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
          {([
            { id: 'overview', label: 'Core' },
            { id: 'memory', label: `Memory (${memories.length})` },
            { id: 'network', label: 'Network' },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-1.5 rounded-lg font-sans text-[11px] font-medium transition-colors cursor-pointer ${
                tab === item.id ? 'bg-[#b91c1c] text-white' : 'text-[#cbd5e1] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 flex flex-col gap-3">
          {tab === 'overview' && (
            <>
              <div className="rounded-2xl bg-white/4 border border-white/10 p-3 flex flex-col gap-2.5">
                <label className="flex flex-col gap-1 font-sans text-[11px] text-[#cbd5e1]">
                  AI Engine
                  <select
                    value={providerPref === 'gemini' ? 'nvidia' : providerPref}
                    onChange={(e) => onChangeProviderPref(e.target.value as AiProviderPref)}
                    className="px-3 py-2 rounded-xl bg-[#14070a] border border-white/15 text-xs text-white focus:outline-none focus:border-[#ff6b6b] cursor-pointer"
                  >
                    <option value="auto">Auto (NVIDIA Vision + Nemotron)</option>
                    <option value="nvidia">NVIDIA Nemotron</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={onToggleScreenShare}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#14070a] hover:bg-white/8 border border-white/12 text-xs text-white cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    {isScreenSharing ? (
                      <MonitorOff className="w-4 h-4 text-[#4ade80]" aria-hidden="true" />
                    ) : (
                      <Monitor className="w-4 h-4 text-[#ff6b6b]" aria-hidden="true" />
                    )}
                    Screen Vision
                  </span>
                  <span className={`font-mono text-[10px] ${isScreenSharing ? 'text-[#4ade80]' : 'text-[#94a3b8]'}`}>
                    {isScreenSharing ? 'ON' : 'OFF'}
                  </span>
                </button>

                {onToggleHandControl && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleHandControl();
                      onClose();
                    }}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#14070a] hover:bg-white/8 border border-white/12 text-xs text-white cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Hand className={`w-4 h-4 ${handControlOpen ? 'text-[#4ade80]' : 'text-[#ff6b6b]'}`} aria-hidden="true" />
                      Hand Gestures
                    </span>
                    <span className={`font-mono text-[10px] ${handControlOpen ? 'text-[#4ade80]' : 'text-[#94a3b8]'}`}>
                      {handControlOpen ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                {voiceOptions.length > 0 && (
                  <label className="flex flex-col gap-1 font-sans text-[11px] text-[#cbd5e1]">
                    Voice (ElevenLabs)
                    <select
                      value={selectedVoiceId}
                      onChange={(e) => onSelectVoice(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[#14070a] border border-white/15 text-xs text-white focus:outline-none cursor-pointer"
                    >
                      {voiceOptions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="rounded-2xl bg-white/4 border border-white/10 p-3 flex flex-col gap-1.5">
                <div className="px-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[#94a3b8]">
                  Workspace Tools
                </div>
                {([
                  { id: 'automation', label: 'Automation Hub', icon: FolderCog },
                  { id: 'sandbox', label: 'Decision Guard', icon: ShieldAlert },
                  { id: 'logs', label: 'Session Logs', icon: Database },
                  { id: 'network', label: 'Diagnostics', icon: Activity },
                ] as const).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onOpenTool(id);
                      onClose();
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/8 text-xs text-[#e2e8f0] hover:text-white transition-colors cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-[#ff6b6b]" aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === 'memory' && (
            <>
              <form onSubmit={handleSaveMemory} className="rounded-2xl bg-white/4 border border-white/10 p-3 flex flex-col gap-2">
                <div className="flex items-center gap-1.5 font-sans text-xs font-medium text-white">
                  <Brain className="w-3.5 h-3.5 text-[#ff6b6b]" aria-hidden="true" />
                  Save a fact or preference
                </div>
                <select
                  value={memCategory}
                  onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                  aria-label="Memory category"
                  className="px-2.5 py-1.5 rounded-xl bg-[#14070a] border border-white/15 font-sans text-xs text-white"
                >
                  <option value="fact">Fact</option>
                  <option value="profile">Profile</option>
                  <option value="preference">Preference</option>
                  <option value="project">Project</option>
                  <option value="instruction">Instruction</option>
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={memDraft}
                    onChange={(e) => setMemDraft(e.target.value)}
                    placeholder="e.g., Reply concisely in Hinglish"
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-[#14070a] border border-white/15 font-sans text-xs text-white placeholder:text-[#64748b] focus:outline-none focus:border-[#ff6b6b]"
                  />
                  <button
                    type="submit"
                    disabled={!memDraft.trim()}
                    aria-label="Save memory"
                    className="px-2.5 py-1.5 rounded-xl bg-[#b91c1c] hover:bg-[#dc2626] disabled:opacity-40 text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </form>

              <div className="flex flex-col gap-2">
                {memories.length === 0 ? (
                  <div className="py-8 text-center font-sans text-xs text-[#94a3b8]">
                    No saved memories yet.
                  </div>
                ) : (
                  memories.map((mem) => (
                    <div
                      key={mem.id}
                      className="flex items-start justify-between gap-2 p-3 rounded-xl bg-white/4 border border-white/10"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-[9px] uppercase tracking-wider text-[#ff8b8b]">
                          {mem.category}
                        </div>
                        <div className="font-sans text-xs text-[#f1f5f9] mt-0.5 leading-snug">
                          {mem.content}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(mem.id)}
                        aria-label="Delete memory"
                        className="p-1 rounded-lg text-[#64748b] hover:text-[#fca5a5] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {tab === 'network' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-white/4 border border-white/10 p-3">
                  <div className="font-mono text-[9px] text-[#94a3b8]">LATENCY</div>
                  <div className="font-sans text-sm font-semibold text-white mt-0.5 tabular-nums">
                    {lastLatencyMs ? `${Math.round(lastLatencyMs)} ms` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-white/4 border border-white/10 p-3">
                  <div className="font-mono text-[9px] text-[#94a3b8]">VOICE CACHE</div>
                  <div className="font-sans text-sm font-semibold text-white mt-0.5 tabular-nums">
                    {cacheSize} clips
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-white/4 border border-white/10 p-3 flex flex-col gap-2.5">
                <div className="flex items-center gap-1.5 font-sans text-xs font-medium text-white">
                  <Wifi className="w-3.5 h-3.5 text-[#ff6b6b]" aria-hidden="true" />
                  Connections
                </div>
                {networkRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-sans text-[#f1f5f9] truncate">{row.label}</div>
                      <div className="font-sans text-[10px] text-[#94a3b8] truncate">{row.detail}</div>
                    </div>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${row.ok ? 'bg-[#4ade80]' : 'bg-[#64748b]'}`}
                      aria-label={row.ok ? 'Online' : 'Offline'}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {userEmail && (
          <button
            type="button"
            onClick={onSignOut}
            className="shrink-0 w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl bg-white/6 hover:bg-[#dc2626]/28 border border-white/12 text-xs font-sans text-[#fecaca] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </button>
        )}
      </aside>
    </div>
  );
}
