import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';

interface UltronHeaderProps {
  latencyHistory: number[];
  lastLatencyMs: number | null;
  configured: boolean | null;
  elevenLabsConfigured: boolean;
  isThinking: boolean;
  modelName: string;
  sessionStartMs: number;
  onSignOut?: () => void;
  authBusy?: boolean;
}

function formatIstClock(now: Date): string {
  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })
    .format(now)
    .toUpperCase()} IST`;
}

function formatIstDate(now: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
    .format(now)
    .toUpperCase();
}

function formatUptime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function UltronHeader({
  latencyHistory,
  lastLatencyMs,
  configured,
  elevenLabsConfigured,
  isThinking,
  modelName,
  sessionStartMs,
  onSignOut,
  authBusy,
}: UltronHeaderProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const shortModel = modelName
    .replace(/^nvidia\//, '')
    .replace(/-a\d+b$/i, '')
    .toUpperCase();

  const samples = latencyHistory.length > 0 ? latencyHistory : [1.4, 1.8, 1.2, 1.6, 1.5, 2.0, 1.4, 1.7, 1.3, 1.5, 1.9, 1.6];
  const maxVal = Math.max(3, ...samples);
  const sparkPath = samples
    .slice(-18)
    .map((val, idx, arr) => {
      const x = (idx / Math.max(1, arr.length - 1)) * 124;
      const y = 26 - Math.min(24, (val / maxVal) * 23);
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const loadPct = isThinking ? 84.6 : lastLatencyMs ? Math.min(68.4, 14.2 + lastLatencyMs / 180) : 18.4;

  return (
    <header className="hud-top-bar shrink-0 w-full relative z-20">
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 h-[52px] min-w-0 overflow-hidden">
        {/* Left: Brand Lockup */}
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <div className="w-7 h-7 flex items-center justify-center border border-[#ef4444]/60 bg-[#ef4444]/12 shrink-0">
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-[#ff4545]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2" />
              <circle cx="12" cy="12" r="3" fill="currentColor" />
            </svg>
          </div>
          <div className="flex items-baseline gap-2 min-w-0 whitespace-nowrap">
            <span className="font-display text-sm sm:text-base font-bold tracking-[0.14em] text-[#ff4d4d]">
              ULTRON-OS
            </span>
            <span className="hidden xl:inline font-mono text-[10px] tracking-wider text-[#cbd5e1]/80">
              // SYNAPSE COGNITIVE WORKSTATION
            </span>
            <span className="hidden 2xl:inline font-mono text-[10px] tracking-wider text-[#64748b]">
              // AGENT TERMINAL
            </span>
          </div>
        </div>

        {/* Center-Left: Latency Sparkline */}
        <div className="hidden lg:flex flex-col items-start shrink-0 px-3 border-l border-[#334155]/50">
          <svg width="112" height="26" viewBox="0 0 126 28" className="overflow-visible" aria-hidden="true">
            <line x1="0" y1="26" x2="126" y2="26" stroke="rgba(148,163,184,0.22)" strokeWidth="1" />
            <path d={`${sparkPath} L124,26 L0,26 Z`} fill="rgba(239,68,68,0.16)" />
            <path d={sparkPath} fill="none" stroke="#ff4545" strokeWidth="1.5" />
          </svg>
          <span className="font-mono text-[9px] tracking-[0.12em] text-[#94a3b8] tabular-nums leading-none mt-0.5">
            {lastLatencyMs ? `LATENCY ${Math.round(lastLatencyMs)} MS` : 'API NODE LATENCY'}
          </span>
        </div>

        {/* Center: Live Indian Standard Time (IST) Clock */}
        <div className="flex flex-col items-center shrink-0 px-2 sm:px-3 border-x border-[#334155]/45">
          <span className="font-display text-sm sm:text-[18px] font-bold tracking-[0.08em] text-[#f8fafc] tabular-nums leading-tight whitespace-nowrap">
            {formatIstClock(now)}
          </span>
          <span className="hidden sm:block font-mono text-[9px] tracking-[0.1em] text-[#94a3b8] tabular-nums leading-none mt-0.5 whitespace-nowrap">
            {formatIstDate(now)} · UP {formatUptime(now.getTime() - sessionStartMs)}
          </span>
        </div>

        {/* Center-Right: Active Model */}
        <div className="hidden xl:flex flex-col items-start shrink-0 px-3 border-r border-[#334155]/50">
          <span className="font-mono text-[10px] tracking-[0.06em] text-[#cbd5e1] whitespace-nowrap">
            MODEL: <span className="text-[#f8fafc] font-medium">{shortModel}</span>
          </span>
          <span className="font-mono text-[10px] tracking-[0.06em] text-[#94a3b8] tabular-nums mt-0.5 whitespace-nowrap">
            LOAD: {loadPct.toFixed(1)}%
          </span>
        </div>

        {/* Right: Real API Status Strip + Sign Out */}
        <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.06em] text-[#cbd5e1] shrink-0 whitespace-nowrap tabular-nums">
          <span className="hidden sm:inline">
            AI: <strong className={configured ? 'text-[#f8fafc]' : 'text-[#fca5a5]'}>{configured ? 'LIVE' : 'OFF'}</strong>
          </span>
          <span className="hidden sm:inline text-[#475569]">|</span>
          <span className="hidden md:inline">
            TTS: <strong className={elevenLabsConfigured ? 'text-[#f8fafc]' : 'text-[#94a3b8]'}>{elevenLabsConfigured ? 'READY' : 'OFF'}</strong>
          </span>
          <span className="hidden md:inline text-[#475569]">|</span>
          <span className={`hidden sm:inline ${isThinking ? 'text-[#fbbf24] font-semibold' : 'text-[#4ade80] font-semibold'}`}>
            {isThinking ? 'ACTIVE' : 'ONLINE'}
          </span>
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              title="Lock workstation & sign out"
              aria-label="Sign out and lock workstation"
              className="ml-1 inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono tracking-wider text-[#fecaca] bg-[#ef4444]/15 hover:bg-[#ef4444]/30 border border-[#ef4444]/50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-3 h-3" aria-hidden="true" />
              <span className="hidden md:inline">LOCK</span>
            </button>
          )}
        </div>
      </div>

      {/* Thin angled crimson accent bars along header bottom matching reference */}
      <div className="flex items-center justify-between h-[2px] w-full pointer-events-none">
        <div className="w-[18%] h-full bg-gradient-to-r from-[#ff4545] to-transparent" />
        <div className="w-[10%] h-full bg-[#ff4545]/75 hidden md:block" />
        <div className="w-[10%] h-full bg-[#ff4545]/75 hidden md:block" />
        <div className="w-[18%] h-full bg-gradient-to-l from-[#ff4545] to-transparent" />
      </div>
    </header>
  );
}
