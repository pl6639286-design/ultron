import { Mic, MicOff, PhoneOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import holoHeadImg from '../assets/images/ultron_holo_head_1798215488230.jpg';
import type { AvatarPhase } from '../lib/faceRig';

interface UltronLiveVoiceOrbProps {
  phase: AvatarPhase;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  audioLevelRef: React.MutableRefObject<number>;
  subtitle: string;
  compact?: boolean;
  onTapOrb: () => void;
  onEndCall?: () => void;
}

export function UltronLiveVoiceOrb({
  phase,
  isListening,
  isThinking,
  isSpeaking,
  audioLevelRef,
  subtitle,
  compact = false,
  onTapOrb,
  onEndCall,
}: UltronLiveVoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(phase);
  const listeningRef = useRef(isListening);
  const thinkingRef = useRef(isThinking);
  const speakingRef = useRef(isSpeaking);

  phaseRef.current = phase;
  listeningRef.current = isListening;
  thinkingRef.current = isThinking;
  speakingRef.current = isSpeaking;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let raf = 0;
    let smoothLevel = 0.08;

    const draw = (t: number) => {
      const size = compact ? 210 : 280;
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
      }
      const cx = size / 2;
      const cy = size / 2;
      const baseR = size * 0.29;
      ctx.clearRect(0, 0, size, size);

      const activeListening = listeningRef.current;
      const activeSpeaking = speakingRef.current;
      const activeThinking = thinkingRef.current;

      const synthWave = activeSpeaking
        ? 0.28 + Math.abs(Math.sin(t * 0.0085)) * 0.42
        : activeListening
          ? 0.22 + Math.abs(Math.sin(t * 0.006)) * 0.24
          : activeThinking
            ? 0.18 + Math.abs(Math.sin(t * 0.005)) * 0.14
            : 0.06;

      const targetLevel = Math.max(audioLevelRef.current || 0, synthWave);
      smoothLevel += (targetLevel - smoothLevel) * 0.18;

      const accent = activeListening
        ? [74, 222, 128]
        : activeThinking
          ? [251, 191, 36]
          : [255, 74, 74];
      const rgb = `${accent[0]}, ${accent[1]}, ${accent[2]}`;

      // Outer radial plasma aura
      const aura = ctx.createRadialGradient(cx, cy, baseR * 0.35, cx, cy, baseR * (1.7 + smoothLevel * 0.35));
      aura.addColorStop(0, `rgba(${rgb}, ${(0.28 + smoothLevel * 0.28).toFixed(3)})`);
      aura.addColorStop(0.55, `rgba(${rgb}, 0.09)`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, size, size);

      // Rotating segmented precision outer ring
      const rot = prefersReduced ? 0 : t * (activeThinking ? 0.0018 : 0.0005);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      for (let i = 0; i < 36; i += 1) {
        const a = (i / 36) * Math.PI * 2;
        const barH =
          (activeSpeaking || activeListening ? 6 + Math.sin(t * 0.011 + i * 0.85) * 9 * (0.4 + smoothLevel) : 4) +
          (i % 3 === 0 ? 4 : 0);
        const r1 = baseR * 1.18;
        const r2 = r1 + Math.max(3, barH);
        ctx.strokeStyle = `rgba(${rgb}, ${(i % 3 === 0 ? 0.88 : 0.44).toFixed(2)})`;
        ctx.lineWidth = i % 3 === 0 ? 2 : 1.1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.stroke();
      }
      ctx.restore();

      // Fluid organic waveform ring (Gemini / ChatGPT Live feel in ULTRON crimson)
      ctx.beginPath();
      const segs = 72;
      for (let i = 0; i <= segs; i += 1) {
        const a = (i / segs) * Math.PI * 2;
        const wobble =
          Math.sin(a * 5 + t * 0.0065) * 5.5 * smoothLevel +
          Math.cos(a * 8 - t * 0.008) * 3.8 * smoothLevel;
        const r = baseR * (1.02 + smoothLevel * 0.14) + wobble;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(${rgb}, 0.9)`;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Counter-rotating thin dashed reticle ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-rot * 1.5);
      ctx.setLineDash([8, 12]);
      ctx.strokeStyle = `rgba(255, 224, 224, 0.32)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      if (!prefersReduced) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [audioLevelRef, compact]);

  const statusLabel = isListening
    ? 'LISTENING...'
    : isSpeaking
      ? 'ULTRON SPEAKING'
      : isThinking
        ? 'THINKING...'
        : 'LIVE VOICE READY';

  const statusColor = isListening
    ? 'text-[#4ade80]'
    : isThinking
      ? 'text-[#fbbf24]'
      : 'text-[#ff8b8b]';

  return (
    <div className="flex flex-col items-center justify-center gap-2 select-none">
      {/* Interactive Orbital Voice Core Button (Tap to speak or interrupt!) */}
      <button
        type="button"
        onClick={onTapOrb}
        aria-label={isSpeaking ? 'Interrupt ULTRON and speak' : isListening ? 'Listening — tap to pause' : 'Tap to speak with ULTRON'}
        className={`relative flex items-center justify-center rounded-full cursor-pointer transition-transform hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff4a4a] ${
          compact ? 'w-[196px] h-[196px]' : 'w-[244px] h-[244px] sm:w-[264px] sm:h-[264px]'
        }`}
      >
        <canvas
          ref={canvasRef}
          data-testid="ultron-live-voice-orb"
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Central ULTRON Wireframe Head Hologram */}
        <div
          className={`relative z-10 rounded-full flex items-center justify-center ${
            compact ? 'w-24 h-24' : 'w-28 h-28 sm:w-32 sm:h-32'
          }`}
        >
          <img
            src={holoHeadImg}
            alt="ULTRON live voice core"
            className="w-full h-full object-contain rounded-full mix-blend-screen [mask-image:radial-gradient(circle,black_46%,transparent_72%)] [-webkit-mask-image:radial-gradient(circle,black_46%,transparent_72%)] drop-shadow-[0_0_26px_rgba(255,74,74,0.85)]"
          />
        </div>
      </button>

      {/* Crisp Status & Subtitle */}
      <div className="flex flex-col items-center text-center gap-1 max-w-[300px] px-2">
        <div className={`font-mono text-[10px] font-semibold tracking-[0.16em] ${statusColor}`}>
          {statusLabel}
        </div>
        {subtitle && (
          <p className="font-sans text-xs text-[#e2e8f0]/90 leading-snug line-clamp-2">
            {subtitle}
          </p>
        )}

        {/* Quick Live Call Controls */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onTapOrb}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-mono text-[10px] font-semibold tracking-wider border transition-colors cursor-pointer ${
              isListening
                ? 'text-[#bbf7d0] bg-[#14532d]/55 border-[#4ade80]'
                : 'text-white bg-[#b91c1c]/85 hover:bg-[#dc2626] border-[#ff7a7a]/80'
            }`}
          >
            {isListening ? <MicOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Mic className="w-3.5 h-3.5" aria-hidden="true" />}
            {isSpeaking ? 'INTERRUPT' : isListening ? 'PAUSE MIC' : 'SPEAK'}
          </button>

          {onEndCall && (
            <button
              type="button"
              onClick={onEndCall}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-mono text-[10px] font-semibold tracking-wider text-[#fecaca] hover:text-white bg-[#1e0a0d]/90 hover:bg-[#dc2626] border border-[#ef4444]/55 cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" aria-hidden="true" />
              END
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
