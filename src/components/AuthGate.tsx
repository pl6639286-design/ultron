import { ShieldCheck, Lock, LogIn } from 'lucide-react';
import ultronCoreImg from '../assets/images/ultron_core_crystal_1797921205127.jpg';

interface AuthGateProps {
  loading: boolean;
  busy: boolean;
  error: string | null;
  onSignIn: () => void;
}

export function AuthGate({ loading, busy, error, onSignIn }: AuthGateProps) {
  return (
    <div className="ultron-grid-bg min-h-screen w-screen flex items-center justify-center p-4 text-[#eef2f6]">
      <div className="hud-terminal hud-corner-brackets w-full max-w-[420px] p-6 sm:p-7 flex flex-col items-center gap-5 text-center">
        {/* Core emblem */}
        <div className="relative w-24 h-24 rounded-full overflow-hidden border border-[#ef4444]/65 shadow-[0_0_28px_rgba(239,68,68,0.28)]">
          <img
            src={ultronCoreImg}
            alt="ULTRON-OS core"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#080a0f]/70 via-transparent to-[#080a0f]/30"
            aria-hidden="true"
          />
        </div>

        {/* Title */}
        <div className="flex flex-col gap-1.5">
          <div className="inline-flex items-center justify-center gap-1.5 font-mono text-[10px] tracking-[0.14em] text-[#ff6b6b] uppercase">
            <Lock className="w-3 h-3" aria-hidden="true" />
            Private Workstation
          </div>
          <h1 className="font-display text-2xl font-bold tracking-[0.12em] text-white uppercase">
            ULTRON-OS
          </h1>
          <p className="font-mono text-[11px] text-[#94a3b8] leading-relaxed">
            Sign in with your authorized Google account to unlock chat, voice, screen vision, and memory.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="w-full px-3 py-2 font-mono text-[11px] text-[#fecaca] bg-[#2a0d10]/90 border border-[#ef4444]/60 text-left"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="w-full py-3 font-mono text-[11px] text-[#cbd5e1] tracking-wider border border-[#334155]/70 bg-[#090c12]">
            VERIFYING ACCESS...
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 font-mono text-xs font-semibold tracking-[0.08em] text-white bg-[#b91c1c] hover:bg-[#dc2626] disabled:opacity-55 border border-[#ff6b6b]/80 shadow-[0_0_20px_rgba(239,68,68,0.28)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4545]"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            {busy ? 'OPENING GOOGLE SIGN-IN...' : 'SIGN IN WITH GOOGLE'}
          </button>
        )}

        <div className="w-full pt-3 border-t border-[#334155]/50 flex items-center justify-center gap-1.5 font-mono text-[10px] text-[#64748b]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#4ade80]" aria-hidden="true" />
          <span>Protected by Firebase Auth &amp; Server Verification</span>
        </div>
      </div>
    </div>
  );
}
