import type { AvatarMood, AvatarPhase } from '../lib/faceRig';

interface UltronCoreStageProps {
  phase: AvatarPhase;
  mood: AvatarMood;
  subtitle: string;
  audioLevelRef?: React.MutableRefObject<number>;
  onPulseCore: () => void;
}

const CORE_IMAGE_SRC = '/src/assets/images/ultron_core_crystal_1797921205127.jpg';

export function UltronCoreStage({
  phase,
  mood,
  subtitle,
  onPulseCore,
}: UltronCoreStageProps) {
  const statusText =
    phase === 'speaking'
      ? 'SPEAKING'
      : phase === 'listening'
        ? 'LISTENING'
        : phase === 'thinking'
          ? 'PROCESSING'
          : 'SENTIENT';

  const statusSub =
    phase === 'speaking'
      ? '// AUDIO OUTPUT ACTIVE'
      : phase === 'listening'
        ? '// MIC CAPTURE OPEN'
        : phase === 'thinking'
          ? '// NEURAL SYNTHESIS'
          : `// ${mood.toUpperCase()} · STANDBY`;

  const isActive = phase !== 'idle';

  return (
    <section
      aria-label="ULTRON Cognitive Core"
      className="relative flex flex-col items-center justify-center h-full w-full min-h-[280px] select-none overflow-hidden"
    >
      {/* Subtle crosshairs radiating outward across the stage */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="w-full max-w-[540px] h-px bg-gradient-to-r from-transparent via-[#ef4444]/30 to-transparent" />
      </div>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-full max-h-[540px] w-px bg-gradient-to-b from-transparent via-[#ef4444]/28 to-transparent" />
      </div>

      {/* Main interactive core button */}
      <button
        type="button"
        onClick={onPulseCore}
        aria-label="Pulse ULTRON cognitive core"
        data-phase={phase}
        data-mood={mood}
        className="group relative flex items-center justify-center w-[280px] h-[280px] sm:w-[370px] sm:h-[370px] xl:w-[430px] xl:h-[430px] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ff4545]"
      >
        {/* Outer rotating cybernetic HUD rings */}
        <svg
          viewBox="0 0 440 440"
          className="pointer-events-none absolute inset-0 w-full h-full animate-spin-slow opacity-75"
          aria-hidden="true"
        >
          <circle
            cx="220"
            cy="220"
            r="206"
            fill="none"
            stroke="rgba(239,68,68,0.28)"
            strokeWidth="1"
            strokeDasharray="18 10 4 10"
          />
          <circle
            cx="220"
            cy="220"
            r="192"
            fill="none"
            stroke="rgba(255,69,69,0.5)"
            strokeWidth="1.2"
            strokeDasharray="60 130"
          />
          <line x1="220" y1="6" x2="220" y2="26" stroke="#ff4545" strokeWidth="1.5" />
          <line x1="220" y1="414" x2="220" y2="434" stroke="#ff4545" strokeWidth="1.5" />
          <line x1="6" y1="220" x2="26" y2="220" stroke="#ff4545" strokeWidth="1.5" />
          <line x1="414" y1="220" x2="434" y2="220" stroke="#ff4545" strokeWidth="1.5" />
        </svg>

        <svg
          viewBox="0 0 440 440"
          className="pointer-events-none absolute inset-0 w-full h-full animate-spin-reverse-slow opacity-65"
          aria-hidden="true"
        >
          <circle
            cx="220"
            cy="220"
            r="176"
            fill="none"
            stroke="rgba(239,68,68,0.34)"
            strokeWidth="1"
            strokeDasharray="8 22"
          />
        </svg>

        {/* Ambient radial crimson aura */}
        <div
          className={`pointer-events-none absolute inset-[10%] rounded-full blur-3xl transition-opacity duration-300 ${
            isActive ? 'bg-[#ef4444]/40 opacity-100' : 'bg-[#dc2626]/22 opacity-80 group-hover:opacity-100'
          }`}
        />

        {/* High-detail faceted crimson obsidian crystal core image */}
        <div
          className={`relative w-[84%] h-[84%] rounded-full overflow-hidden transition-transform duration-300 ${
            isActive ? 'animate-core-pulse scale-[1.03]' : 'group-hover:scale-[1.02]'
          }`}
          style={{
            maskImage: 'radial-gradient(circle, rgba(0,0,0,1) 58%, rgba(0,0,0,0) 76%)',
            WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,1) 58%, rgba(0,0,0,0) 76%)',
          }}
        >
          <img
            src={CORE_IMAGE_SRC}
            alt="U.L.T.R.O.N. faceted obsidian and crimson energy core"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover mix-blend-lighten scale-[1.08]"
          />
        </div>

        {/* Center text aperture matching the reference neatly inside the red ring */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center justify-center text-center w-[46%] h-[46%] rounded-full bg-[radial-gradient(circle,rgba(6,7,10,0.92)_46%,rgba(6,7,10,0.55)_78%,rgba(6,7,10,0)_100%)] px-2">
            <div
              className="font-display text-sm sm:text-[18px] xl:text-[21px] font-bold tracking-[0.12em] text-white leading-none whitespace-nowrap"
              style={{ textShadow: '0 0 14px rgba(255, 69, 69, 0.8)' }}
            >
              U.L.T.R.O.N.
            </div>
            <div className="font-mono text-[6.5px] sm:text-[8px] tracking-[0.12em] text-[#e2e8f0]/90 mt-1.5 whitespace-nowrap">
              // COGNITIVE CORE v10.4
            </div>
            <div className="font-mono text-[6.5px] sm:text-[8px] tracking-[0.1em] text-[#ff5a5a] mt-1 font-medium whitespace-nowrap">
              STATUS: {statusText}
            </div>
            <div className="hidden sm:block font-mono text-[7px] tracking-[0.08em] text-[#fda4af]/85 mt-0.5 whitespace-nowrap">
              {statusSub}
            </div>
          </div>
        </div>
      </button>

      {/* Quiet subtitle line directly beneath the core */}
      {subtitle && (
        <p className="pointer-events-none mt-2 px-6 max-w-md text-center font-mono text-[11px] text-[#cbd5e1]/85 line-clamp-1">
          {subtitle}
        </p>
      )}
    </section>
  );
}
