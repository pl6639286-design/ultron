import { ShieldCheck, Lock, LogIn } from 'lucide-react';
import chamberBg from '../assets/images/ultron_core_chamber_1798215486635.jpg';
import holoHeadImg from '../assets/images/ultron_holo_head_1798215488230.jpg';

interface AuthGateProps {
  loading: boolean;
  busy: boolean;
  error: string | null;
  onSignIn: () => void;
}

export function AuthGate({ loading, busy, error, onSignIn }: AuthGateProps) {
  return (
    <div className="relative min-h-screen w-screen overflow-hidden bg-[#050507] flex items-center justify-center p-4 text-[#f4f6f9]">
      {/* Holographic Command Bay Backdrop */}
      <img
        src={chamberBg}
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-bottom opacity-65"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(239,68,68,0.14)_0%,rgba(5,5,7,0.68)_52%,rgba(5,5,7,0.92)_100%)]"
      />

      <main className="relative z-10 w-full max-w-[440px] flex flex-col items-center gap-5">
        {/* Holographic head silhouette hovering seamlessly over the pedestal */}
        <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center rounded-full">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-2 rounded-full bg-[radial-gradient(circle,rgba(255,74,74,0.38)_0%,rgba(220,38,38,0.12)_48%,transparent_74%)]"
          />
          <img
            src={holoHeadImg}
            alt="ULTRON holographic core"
            className="relative w-full h-full object-contain rounded-full mix-blend-screen [mask-image:radial-gradient(circle,black_44%,transparent_72%)] [-webkit-mask-image:radial-gradient(circle,black_44%,transparent_72%)] drop-shadow-[0_0_24px_rgba(255,74,74,0.65)]"
          />
        </div>

        <section
          aria-label="ULTRON-OS Sign In"
          className="hud-terminal hud-corner-brackets w-full p-6 sm:p-7 flex flex-col items-center gap-5 text-center"
        >
          <div className="flex flex-col gap-1.5">
            <div className="inline-flex items-center justify-center gap-1.5 font-mono text-[10px] tracking-[0.16em] text-[#ff6b6b] uppercase">
              <Lock className="w-3 h-3" aria-hidden="true" />
              Cognitive Core v2.0 // Access Gate
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.14em] text-white uppercase">
              ULTRON-OS
            </h1>
            <p className="font-mono text-[11px] text-[#cbd5e1] leading-relaxed">
              Sign in with Google to unlock Dual-Mode Core &amp; Research Workstation, Screen Vision, Voice, and PC Automation.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="w-full px-3 py-2 font-mono text-[11px] text-[#fecaca] bg-[#2a0d10]/90 border border-[#ef4444]/65 text-left"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="w-full py-3 font-mono text-[11px] text-[#e2e8f0] tracking-[0.12em] border border-[#ef4444]/40 bg-[#120709]">
              VERIFYING ACCESS...
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 font-mono text-xs font-semibold tracking-[0.1em] text-white bg-[#b91c1c] hover:bg-[#dc2626] disabled:opacity-55 border border-[#ff7a7a]/80 shadow-[0_0_24px_rgba(239,68,68,0.34)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4a4a]"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              {busy ? 'OPENING GOOGLE SIGN-IN...' : 'SIGN IN WITH GOOGLE'}
            </button>
          )}

          <div className="w-full pt-3 border-t border-[#ef4444]/25 flex items-center justify-center gap-1.5 font-mono text-[10px] text-[#94a3b8]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#4ade80]" aria-hidden="true" />
            <span>Protected by Firebase Auth &amp; Server Verification</span>
          </div>
        </section>
      </main>
    </div>
  );
}
