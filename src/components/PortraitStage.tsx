import { Volume2, VolumeX, Sparkles, Eye } from 'lucide-react';
import { useEffect, useRef } from 'react';
import {
  MOOD_VISUALS,
  PORTRAIT_DIMENSIONS,
  PORTRAIT_LANDMARKS,
  buildSpeechSchedule,
  createBlinkState,
  estimateSpeechDurationMs,
  sampleSpeechSchedule,
  smoothValue,
  stepBlinkState,
  triggerBlink,
  type AvatarMood,
  type AvatarPhase,
  type EyeLandmark,
  type SyllableTarget,
} from '../lib/faceRig';

export interface VoiceOption {
  id: string;
  name: string;
  category?: string;
  accent?: string;
  gender?: string;
}

interface PortraitStageProps {
  phase: AvatarPhase;
  mood: AvatarMood;
  speakingText: string;
  subtitle: string;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onTestSpeech: () => void;
  onSpeechComplete?: () => void;
  boundaryPulseRef: React.MutableRefObject<number>;
  audioLevelRef?: React.MutableRefObject<number>;
  audioPlayingRef?: React.MutableRefObject<boolean>;
  voiceOptions?: VoiceOption[];
  selectedVoiceId?: string;
  onSelectVoice?: (voiceId: string) => void;
  voiceProviderLabel?: string;
  decisionSummary?: {
    verdict: 'safe' | 'review' | 'block';
    label: string;
    probability: number;
  } | null;
}

const PORTRAIT_SRC = '/assets/jarvis-face.jpg';

function createSoftEllipticalPatch(
  source: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw));
  c.height = Math.max(1, Math.round(sh));
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, c.width, c.height);

  // Feather outer edges so patches blend invisibly into surrounding digits
  ctx.globalCompositeOperation = 'destination-in';
  const grad = ctx.createRadialGradient(
    c.width * 0.5,
    c.height * 0.5,
    Math.min(c.width, c.height) * 0.24,
    c.width * 0.5,
    c.height * 0.5,
    Math.max(c.width, c.height) * 0.52
  );
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.76, 'rgba(0,0,0,0.92)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function createVignetteOverlay(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const edgeGrad = ctx.createRadialGradient(
    w * 0.58,
    h * 0.46,
    Math.min(w, h) * 0.34,
    w * 0.52,
    h * 0.48,
    Math.max(w, h) * 0.58
  );
  edgeGrad.addColorStop(0, 'rgba(7, 6, 7, 0)');
  edgeGrad.addColorStop(0.76, 'rgba(7, 6, 7, 0.24)');
  edgeGrad.addColorStop(1, 'rgba(7, 6, 7, 1)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, w, h);

  // Fade all 4 edges seamlessly into obsidian #070607
  const topFade = ctx.createLinearGradient(0, 0, 0, h * 0.14);
  topFade.addColorStop(0, 'rgba(7, 6, 7, 1)');
  topFade.addColorStop(1, 'rgba(7, 6, 7, 0)');
  ctx.fillStyle = topFade;
  ctx.fillRect(0, 0, w, h * 0.14);

  const bottomFade = ctx.createLinearGradient(0, h * 0.84, 0, h);
  bottomFade.addColorStop(0, 'rgba(7, 6, 7, 0)');
  bottomFade.addColorStop(1, 'rgba(7, 6, 7, 1)');
  ctx.fillStyle = bottomFade;
  ctx.fillRect(0, h * 0.84, w, h * 0.16);

  const leftFade = ctx.createLinearGradient(0, 0, w * 0.16, 0);
  leftFade.addColorStop(0, 'rgba(7, 6, 7, 1)');
  leftFade.addColorStop(1, 'rgba(7, 6, 7, 0)');
  ctx.fillStyle = leftFade;
  ctx.fillRect(0, 0, w * 0.16, h);

  const rightFade = ctx.createLinearGradient(w * 0.88, 0, w, 0);
  rightFade.addColorStop(0, 'rgba(7, 6, 7, 0)');
  rightFade.addColorStop(1, 'rgba(7, 6, 7, 1)');
  ctx.fillStyle = rightFade;
  ctx.fillRect(w * 0.88, 0, w * 0.12, h);

  return c;
}

function createMatrixPattern(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 6;
  c.height = 6;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(14, 6, 8, 0.28)';
    ctx.fillRect(0, 0, 1, 6);
    ctx.fillRect(0, 0, 6, 1);
  }
  return c;
}

function drawEyelidBlink(
  ctx: CanvasRenderingContext2D,
  eye: EyeLandmark,
  skinPatch: HTMLCanvasElement,
  gridPattern: CanvasPattern | null,
  progress: number,
  scaleX: number,
  scaleY: number
) {
  if (progress <= 0.01) return;

  const cx = eye.cx * scaleX;
  const cy = eye.cy * scaleY;
  const rx = eye.rx * scaleX * 1.08;
  const ry = eye.ry * scaleY * 1.16;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(eye.angle);

  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();

  const upperBottom = -ry + progress * (ry * 1.82);
  const patchHeight = Math.max(2, upperBottom + ry + 6);
  ctx.globalAlpha = Math.min(1, 0.42 + progress * 0.62);
  ctx.drawImage(skinPatch, -rx - 4, -ry - 4, rx * 2 + 8, patchHeight);

  // Subtle warm shading across upper eyelid
  const shadeGrad = ctx.createLinearGradient(0, -ry, 0, upperBottom + 2);
  shadeGrad.addColorStop(0, 'rgba(34, 18, 16, 0.28)');
  shadeGrad.addColorStop(0.65, 'rgba(186, 132, 102, 0.14)');
  shadeGrad.addColorStop(1, 'rgba(26, 10, 12, 0.62)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(-rx - 4, -ry - 4, rx * 2 + 8, patchHeight);

  // Lower lid subtle rise
  const lowerTop = ry - progress * (ry * 0.34);
  if (progress > 0.15) {
    ctx.drawImage(skinPatch, -rx - 2, lowerTop, rx * 2 + 4, ry - lowerTop + 4);
  }

  // Fast cached matrix grid overlay matching portrait digits
  if (gridPattern) {
    ctx.fillStyle = gridPattern;
    ctx.fillRect(-rx, -ry, rx * 2, ry * 2);
  }

  // Natural dark lash curve along the closing edge
  const curveY = -ry * 0.14 + progress * (ry * 0.72);
  ctx.beginPath();
  ctx.moveTo(-rx * 0.96, curveY - ry * 0.12);
  ctx.quadraticCurveTo(0, curveY + ry * (0.3 + progress * 0.26), rx * 0.96, curveY - ry * 0.08);
  ctx.strokeStyle = `rgba(20, 9, 11, ${0.46 + progress * 0.5})`;
  ctx.lineWidth = Math.max(2, (2.3 + progress * 2.4) * scaleY);
  ctx.lineCap = 'round';
  ctx.stroke();

  if (progress > 0.55) {
    ctx.beginPath();
    ctx.moveTo(-rx * 0.78, -ry * 0.56 + progress * ry * 0.2);
    ctx.quadraticCurveTo(
      0,
      -ry * 0.76 + progress * ry * 0.22,
      rx * 0.78,
      -ry * 0.48 + progress * ry * 0.18
    );
    ctx.strokeStyle = `rgba(60, 28, 22, ${(progress - 0.55) * 0.85})`;
    ctx.lineWidth = Math.max(1, 1.4 * scaleY);
    ctx.stroke();
  }

  ctx.restore();
}

function drawSpeakingMouth(
  ctx: CanvasRenderingContext2D,
  lowerLipPatch: HTMLCanvasElement,
  gridPattern: CanvasPattern | null,
  mouthOpen: number,
  mouthWidth: number,
  smileLift: number,
  scaleX: number,
  scaleY: number
) {
  if (mouthOpen <= 0.025) return;

  const mouth = PORTRAIT_LANDMARKS.mouth;
  const cx = mouth.cx * scaleX;
  const cy = mouth.cy * scaleY;
  const rx = mouth.rx * scaleX * (0.86 + mouthWidth * 0.14);
  const openH = mouth.ry * scaleY * (0.3 + mouthOpen * 1.05);

  // Subtle jaw / lower-lip drop below the aperture using the real portrait pixels
  ctx.save();
  const dropOffset = mouthOpen * 16 * scaleY;
  ctx.translate(cx, cy + dropOffset * 0.65);
  ctx.rotate(mouth.angle);
  ctx.globalAlpha = Math.min(0.96, mouthOpen * 1.45);
  ctx.drawImage(
    lowerLipPatch,
    -rx * 1.12,
    -openH * 0.28,
    rx * 2.24,
    lowerLipPatch.height * scaleY * 0.95
  );
  ctx.restore();

  // Inner oral cavity with subtle upper teeth row & warm tongue depth
  ctx.save();
  ctx.translate(cx, cy + mouthOpen * 2.5 * scaleY);
  ctx.rotate(mouth.angle);

  ctx.beginPath();
  ctx.moveTo(-rx * 0.92, -smileLift * 4 * scaleY);
  ctx.quadraticCurveTo(0, -openH * 0.72, rx * 0.92, -smileLift * 4 * scaleY);
  ctx.quadraticCurveTo(0, openH * (1.2 + mouthOpen * 0.26), -rx * 0.92, -smileLift * 4 * scaleY);
  ctx.closePath();
  ctx.save();
  ctx.clip();

  ctx.fillStyle = '#240b10';
  ctx.fillRect(-rx, -openH * 1.2, rx * 2, openH * 2.6);

  // Upper teeth highlight rendered in matrix-segmented highlights
  if (mouthOpen > 0.12) {
    const teethHeight = Math.min(openH * 0.56, 12 * scaleY);
    ctx.fillStyle = `rgba(246, 224, 206, ${0.46 + mouthOpen * 0.36})`;
    ctx.fillRect(-rx * 0.68, -openH * 0.52, rx * 1.36, teethHeight);
  }

  // Soft rose inner tongue depth for open vowels
  if (mouthOpen > 0.38) {
    ctx.fillStyle = `rgba(164, 68, 72, ${(mouthOpen - 0.32) * 0.72})`;
    ctx.beginPath();
    ctx.ellipse(0, openH * 0.92, rx * 0.52, openH * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (gridPattern) {
    ctx.fillStyle = gridPattern;
    ctx.fillRect(-rx, -openH, rx * 2, openH * 2.2);
  }

  ctx.restore();

  // Warm upper & lower lip contour definition
  ctx.beginPath();
  ctx.moveTo(-rx * 0.94, -smileLift * 4 * scaleY);
  ctx.quadraticCurveTo(0, -openH * 0.74, rx * 0.94, -smileLift * 4 * scaleY);
  ctx.strokeStyle = 'rgba(138, 52, 58, 0.7)';
  ctx.lineWidth = Math.max(1.5, 2.2 * scaleY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-rx * 0.92, -smileLift * 4 * scaleY);
  ctx.quadraticCurveTo(0, openH * (1.18 + mouthOpen * 0.26), rx * 0.92, -smileLift * 4 * scaleY);
  ctx.strokeStyle = 'rgba(190, 78, 82, 0.78)';
  ctx.lineWidth = Math.max(1.8, 3.2 * scaleY);
  ctx.stroke();

  ctx.restore();
}

export function PortraitStage({
  phase,
  mood,
  speakingText,
  subtitle,
  voiceEnabled,
  onToggleVoice,
  onTestSpeech,
  onSpeechComplete,
  boundaryPulseRef,
  audioLevelRef,
  audioPlayingRef,
  voiceOptions = [],
  selectedVoiceId = '',
  onSelectVoice,
  voiceProviderLabel,
  decisionSummary,
}: PortraitStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Refs prevent React re-renders from interrupting the smooth animation loop
  const phaseRef = useRef<AvatarPhase>(phase);
  const moodRef = useRef<AvatarMood>(mood);
  const onCompleteRef = useRef(onSpeechComplete);
  const scheduleRef = useRef<SyllableTarget[]>([]);
  const speechStartRef = useRef<number>(0);
  const speechDoneFiredRef = useRef<boolean>(true);
  const blinkRef = useRef(createBlinkState(1800));
  const mouthOpenRef = useRef(0);
  const mouthWidthRef = useRef(1);
  const pointerRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });
  const imageAssetsRef = useRef<{
    image: HTMLImageElement;
    leftLid: HTMLCanvasElement;
    rightLid: HTMLCanvasElement;
    lowerLip: HTMLCanvasElement;
    vignette: HTMLCanvasElement;
    gridCanvas: HTMLCanvasElement;
  } | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    onCompleteRef.current = onSpeechComplete;
  }, [onSpeechComplete]);

  useEffect(() => {
    if (phase === 'speaking' && speakingText.trim()) {
      scheduleRef.current = buildSpeechSchedule(speakingText);
      speechStartRef.current = performance.now();
      speechDoneFiredRef.current = false;
      blinkRef.current = triggerBlink(blinkRef.current);
    } else if (phase !== 'speaking') {
      scheduleRef.current = [];
      speechDoneFiredRef.current = true;
    }
  }, [phase, speakingText]);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.src = PORTRAIT_SRC;
    img.onload = () => {
      if (!active) return;
      // Sample clean skin-digit strips directly above each eye and across the lower lip/chin
      const leftLid = createSoftEllipticalPatch(img, 232, 226, 82, 28);
      const rightLid = createSoftEllipticalPatch(img, 396, 246, 86, 30);
      const lowerLip = createSoftEllipticalPatch(img, 258, 444, 166, 62);
      const vignette = createVignetteOverlay(PORTRAIT_DIMENSIONS.width, PORTRAIT_DIMENSIONS.height);
      const gridCanvas = createMatrixPattern();
      imageAssetsRef.current = { image: img, leftLid, rightLid, lowerLip, vignette, gridCanvas };
    };
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let cachedPattern: CanvasPattern | null = null;
    let vw = 1;
    let vh = 1;
    let lastBlinkAttr = '';
    let lastMouthAttr = '';

    const resize = () => {
      const rect = container.getBoundingClientRect();
      vw = Math.max(1, rect.width);
      vh = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const render = (now: number) => {
      const dtMs = Math.min(80, Math.max(1, now - lastTime));
      lastTime = now;

      const currentPhase = phaseRef.current;
      const currentMood = moodRef.current;
      const moodInfo = MOOD_VISUALS[currentMood];

      // Step blink state machine
      blinkRef.current = stepBlinkState(blinkRef.current, dtMs, currentMood, currentPhase);

      // Decay word-boundary pulse smoothly
      boundaryPulseRef.current = Math.max(0, boundaryPulseRef.current - dtMs / 180);

      // Determine target mouth openness from live speech or mic listening level
      let targetOpen = 0;
      let targetWidth = 1;
      let speechEnergy = 0;

      if (currentPhase === 'speaking' && audioPlayingRef?.current) {
        // Real-time lip-sync directly driven by ElevenLabs Web Audio RMS amplitude
        const liveLevel = Math.max(0, Math.min(1, audioLevelRef?.current ?? 0));
        targetOpen = liveLevel;
        targetWidth = 0.94 + liveLevel * 0.16;
        speechEnergy = Math.min(1, liveLevel * 0.95 + 0.14);
      } else if (currentPhase === 'speaking' && scheduleRef.current.length > 0) {
        const elapsed = now - speechStartRef.current;
        const total = estimateSpeechDurationMs(scheduleRef.current);
        const frame = sampleSpeechSchedule(scheduleRef.current, elapsed, boundaryPulseRef.current);
        targetOpen = frame.open;
        targetWidth = frame.width;
        speechEnergy = frame.energy;

        if (!speechDoneFiredRef.current && elapsed > total + 250) {
          speechDoneFiredRef.current = true;
          onCompleteRef.current?.();
        }
      } else if (currentPhase === 'listening') {
        const micLevel = audioLevelRef?.current ?? 0;
        speechEnergy = Math.max(0.22, micLevel);
        targetOpen = Math.min(0.18, micLevel * 0.25);
      } else if (currentPhase === 'thinking') {
        speechEnergy = 0.14 + Math.sin(now * 0.0045) * 0.08;
      }

      mouthOpenRef.current = smoothValue(mouthOpenRef.current, targetOpen, 0.28);
      mouthWidthRef.current = smoothValue(mouthWidthRef.current, targetWidth, 0.2);

      // Update smooth gaze/parallax motion
      pointerRef.current.x = smoothValue(pointerRef.current.x, pointerRef.current.targetX, 0.07);
      pointerRef.current.y = smoothValue(pointerRef.current.y, pointerRef.current.targetY, 0.07);

      // Clear obsidian stage
      ctx.fillStyle = '#070607';
      ctx.fillRect(0, 0, vw, vh);

      // Ambient warm halo drawn behind the portrait, responding to speech energy & mood
      const [ar, ag, ab] = moodInfo.accentRgb;
      const haloIntensity = 0.13 + speechEnergy * 0.16 + (currentPhase === 'listening' ? 0.08 : 0);
      const halo = ctx.createRadialGradient(
        vw * 0.5 + pointerRef.current.x * 12,
        vh * 0.45 + pointerRef.current.y * 8,
        Math.min(vw, vh) * 0.08,
        vw * 0.5,
        vh * 0.48,
        Math.max(vw, vh) * 0.56
      );
      halo.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, ${haloIntensity.toFixed(3)})`);
      halo.addColorStop(0.55, `rgba(${ar}, ${ag}, ${ab}, ${(haloIntensity * 0.26).toFixed(3)})`);
      halo.addColorStop(1, 'rgba(7, 6, 7, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, vw, vh);

      const assets = imageAssetsRef.current;
      if (assets) {
        if (!cachedPattern) {
          cachedPattern = ctx.createPattern(assets.gridCanvas, 'repeat');
        }
        const aspect = PORTRAIT_DIMENSIONS.width / PORTRAIT_DIMENSIONS.height;
        let drawH = vh * 0.94;
        let drawW = drawH * aspect;
        if (drawW > vw * 0.92) {
          drawW = vw * 0.92;
          drawH = drawW / aspect;
        }

        const scaleX = drawW / PORTRAIT_DIMENSIONS.width;
        const scaleY = drawH / PORTRAIT_DIMENSIONS.height;

        const breathY = Math.sin(now * 0.00145) * 2.6;
        const speakBob =
          currentPhase === 'speaking' ? Math.sin(now * 0.011) * mouthOpenRef.current * 1.9 : 0;
        const tilt =
          pointerRef.current.x * 0.014 +
          (currentPhase === 'thinking' ? Math.sin(now * 0.0012) * 0.012 : 0);

        const focusOffsetX = (PORTRAIT_DIMENSIONS.width * 0.5 - PORTRAIT_DIMENSIONS.focusX) * scaleX * 0.48;
        const drawX = (vw - drawW) * 0.5 + focusOffsetX + pointerRef.current.x * 8;
        const drawY = (vh - drawH) * 0.5 + breathY + speakBob + pointerRef.current.y * 5;

        ctx.save();
        ctx.translate(drawX + drawW * 0.5, drawY + drawH * 0.5);
        ctx.rotate(tilt);
        ctx.translate(-drawW * 0.5, -drawH * 0.5);

        // Draw exact attached numeric-matrix face portrait
        ctx.drawImage(assets.image, 0, 0, drawW, drawH);

        // Composite synchronized lip-sync mouth movement
        drawSpeakingMouth(
          ctx,
          assets.lowerLip,
          cachedPattern,
          mouthOpenRef.current,
          mouthWidthRef.current,
          moodInfo.smileLift,
          scaleX,
          scaleY
        );

        // Composite synchronized organic eye blinking
        drawEyelidBlink(ctx, PORTRAIT_LANDMARKS.leftEye, assets.leftLid, cachedPattern, blinkRef.current.progress, scaleX, scaleY);
        drawEyelidBlink(ctx, PORTRAIT_LANDMARKS.rightEye, assets.rightLid, cachedPattern, blinkRef.current.progress, scaleX, scaleY);

        // Subtle warm luminance pulse when speaking or listening (source-over avoids GPU/CPU readback)
        if (speechEnergy > 0.06) {
          ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, ${(speechEnergy * 0.045).toFixed(3)})`;
          ctx.fillRect(0, 0, drawW, drawH);
        }

        // Single fast blit of pre-baked 4-edge vignette overlay (no per-frame gradient allocations)
        ctx.drawImage(assets.vignette, 0, 0, drawW, drawH);

        ctx.restore();
      }

      // Sync lightweight DOM attributes for testability without mutating DOM on unchanged frames
      const nextBlink = blinkRef.current.progress.toFixed(1);
      const nextMouth = mouthOpenRef.current.toFixed(1);
      if (nextBlink !== lastBlinkAttr) {
        lastBlinkAttr = nextBlink;
        container.setAttribute('data-blink', nextBlink);
      }
      if (nextMouth !== lastMouthAttr) {
        lastMouthAttr = nextMouth;
        container.setAttribute('data-mouth', nextMouth);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [audioLevelRef, boundaryPulseRef]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerRef.current.targetX = Math.max(-1, Math.min(1, nx));
    pointerRef.current.targetY = Math.max(-1, Math.min(1, ny));
  };

  const handlePointerLeave = () => {
    pointerRef.current.targetX = 0;
    pointerRef.current.targetY = 0;
  };

  const handleManualBlink = () => {
    blinkRef.current = triggerBlink(blinkRef.current);
  };

  const phaseLabel =
    phase === 'speaking'
      ? 'Speaking'
      : phase === 'listening'
        ? 'Listening'
        : phase === 'thinking'
          ? 'Thinking'
          : 'Ready';

  return (
    <section
      aria-label="Live AI Portrait"
      className="relative flex flex-col h-full min-h-[340px] lg:min-h-0 bg-[#070607] overflow-hidden"
    >
      {/* Canvas Stage */}
      <div
        ref={containerRef}
        data-phase={phase}
        data-mood={mood}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleManualBlink}
        className="relative flex-1 w-full cursor-pointer select-none overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          data-testid="portrait-canvas"
          aria-label="Animated numeric-matrix portrait that blinks and lip-syncs with the conversation"
          className="block w-full h-full"
        />

        {/* Quiet top-left state caption (unboxed typography, zero pills/dots) */}
        <div className="pointer-events-none absolute top-4 left-5 right-5 flex items-baseline justify-between gap-4 text-xs text-[#c7b5a6]">
          <div className="flex items-center gap-2 font-mono">
            <span className="text-[#f5ece4]">{phaseLabel}</span>
            <span aria-hidden="true" className="text-[#f4dbc6]/30">·</span>
            <span className="capitalize">{mood}</span>
          </div>
          {decisionSummary && (
            <div
              className={`font-mono text-xs tabular-nums ${
                decisionSummary.verdict === 'safe'
                  ? 'text-[#6ee7b7]'
                  : decisionSummary.verdict === 'review'
                    ? 'text-[#fcd34d]'
                    : 'text-[#fca5a5]'
              }`}
            >
              {decisionSummary.label} · {(decisionSummary.probability * 100).toFixed(0)}%
            </div>
          )}
        </div>
      </div>

      {/* Bottom subtitle and minimalist controls */}
      <div className="border-t border-[#f4dbc6]/10 bg-[#0c0a0b] px-5 py-3.5 flex flex-col gap-3">
        <p className="text-sm text-[#e7d8cc] leading-relaxed line-clamp-2 min-h-[2.6rem]">
          {subtitle || 'Tap the portrait to blink, or say hello below to start a live conversation.'}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleManualBlink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#e7d8cc] bg-[#171315] hover:bg-[#221c20] border border-[#f4dbc6]/12 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882]"
            >
              <Eye className="w-3.5 h-3.5 text-[#f2a882]" aria-hidden="true" />
              Blink
            </button>

            <button
              type="button"
              onClick={onTestSpeech}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#e7d8cc] bg-[#171315] hover:bg-[#221c20] border border-[#f4dbc6]/12 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#f2a882]" aria-hidden="true" />
              Test speech
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {voiceOptions.length > 0 && onSelectVoice && (
              <label className="flex items-center gap-1.5 text-xs text-[#b6a69a]">
                <span className="sr-only">ElevenLabs voice</span>
                <select
                  value={selectedVoiceId}
                  onChange={(e) => onSelectVoice(e.target.value)}
                  aria-label="ElevenLabs voice"
                  className="bg-[#171315] border border-[#f4dbc6]/14 text-[#e7d8cc] text-xs rounded-md px-2.5 py-1.5 max-w-[160px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882]"
                >
                  {voiceOptions.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={voiceEnabled}
              title={voiceProviderLabel || undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882] ${
                voiceEnabled
                  ? 'bg-[#f2a882]/14 text-[#ffd7c2] border-[#f2a882]/35'
                  : 'bg-[#171315] text-[#b6a69a] border-[#f4dbc6]/12 hover:text-[#f5ece4]'
              }`}
            >
              {voiceEnabled ? (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {voiceEnabled ? 'Auto-voice on' : 'Auto-voice off'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
