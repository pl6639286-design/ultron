import { useEffect, useRef } from 'react';
import type { AvatarPhase } from '../lib/faceRig';

interface NeuralNetworkCanvasProps {
  phase: AvatarPhase;
  syncLevel: number;
  entropy: number;
  className?: string;
}

export function NeuralNetworkCanvas({
  phase,
  syncLevel,
  entropy,
  className = '',
}: NeuralNetworkCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const nodes = Array.from({ length: 46 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 46);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 0.45 + ((i * 37) % 100) / 170;
      return {
        bx: Math.sin(phi) * Math.cos(theta) * r,
        by: Math.cos(phi) * r * 0.85,
        bz: Math.sin(phi) * Math.sin(theta) * r,
        size: 1.8 + (i % 4) * 0.9,
        seed: i * 1.13,
      };
    });

    let raf = 0;
    let angle = 0;

    const draw = (time: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const targetW = Math.round(rect.width * dpr);
        const targetH = Math.round(rect.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const w = rect.width;
        const h = rect.height;
        const cx = w * 0.5;
        const cy = h * 0.52;
        const radius = Math.min(w, h) * 0.42;

        ctx.clearRect(0, 0, w, h);

        const speed =
          phase === 'thinking'
            ? 0.011
            : phase === 'speaking'
              ? 0.008
              : phase === 'listening'
                ? 0.006
                : 0.0028;
        if (!prefersReduced) {
          angle += speed;
        }

        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const jitterAmt = (entropy / 100) * 0.08 + (phase === 'speaking' ? 0.045 : 0.012);
        const maxDist = radius * (0.56 + (syncLevel / 100) * 0.24);

        const projected = nodes.map((n) => {
          const jx = Math.sin(time * 0.002 + n.seed) * jitterAmt;
          const jy = Math.cos(time * 0.0024 + n.seed * 1.3) * jitterAmt;
          const x0 = n.bx + jx;
          const y0 = n.by + jy;
          const z0 = n.bz;

          const rx = x0 * cosA - z0 * sinA;
          const rz = x0 * sinA + z0 * cosA;
          const scale = 1.7 / (2.4 - rz);
          return {
            x: cx + rx * radius * scale,
            y: cy + y0 * radius * scale,
            z: rz,
            s: n.size * scale,
          };
        });

        // Subtle glowing vertical beams down toward pedestal
        const beamGrad = ctx.createRadialGradient(cx, h * 0.88, 6, cx, cy, radius * 1.25);
        beamGrad.addColorStop(0, 'rgba(255, 64, 64, 0.22)');
        beamGrad.addColorStop(0.55, 'rgba(220, 38, 38, 0.08)');
        beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = beamGrad;
        ctx.fillRect(0, 0, w, h);

        // Edges
        for (let i = 0; i < projected.length; i += 1) {
          for (let j = i + 1; j < projected.length; j += 1) {
            const a = projected[i];
            const b = projected[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dist = Math.hypot(dx, dy);
            if (dist < maxDist) {
              const alpha = (1 - dist / maxDist) * (0.28 + ((a.z + b.z + 2) / 4) * 0.36);
              ctx.strokeStyle = `rgba(255, 84, 84, ${alpha.toFixed(3)})`;
              ctx.lineWidth = alpha > 0.36 ? 1.2 : 0.7;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
            }
          }
        }

        // Nodes
        for (const p of projected) {
          const glow = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, p.s * 3.8);
          glow.addColorStop(0, 'rgba(255, 224, 224, 0.95)');
          glow.addColorStop(0.35, 'rgba(255, 74, 74, 0.85)');
          glow.addColorStop(1, 'rgba(255, 40, 40, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.s * 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!prefersReduced) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [entropy, phase, syncLevel]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="neural-network-canvas"
      aria-hidden="true"
      className={`w-full h-full pointer-events-none ${className}`}
    />
  );
}

export function ParticleClusterCanvas({ entropy = 42 }: { entropy?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const pts = Array.from({ length: 54 }, (_, i) => ({
      a: (i * 137.5 * Math.PI) / 180,
      r: 0.15 + Math.sqrt(i / 54) * 0.72,
      z: Math.sin(i * 0.8) * 0.6,
    }));

    let raf = 0;
    const render = (t: number) => {
      const w = (canvas.width = 240);
      const h = (canvas.height = 128);
      const cx = w * 0.5;
      const cy = h * 0.52;
      ctx.clearRect(0, 0, w, h);

      // XYZ axes
      ctx.strokeStyle = 'rgba(255, 110, 110, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 10);
      ctx.lineTo(cx, h - 10);
      ctx.moveTo(22, cy);
      ctx.lineTo(w - 22, cy);
      ctx.moveTo(cx - 58, cy + 32);
      ctx.lineTo(cx + 58, cy - 32);
      ctx.stroke();

      ctx.fillStyle = 'rgba(252, 165, 165, 0.85)';
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.fillText('Z', cx + 5, 16);
      ctx.fillText('X', w - 18, cy + 4);
      ctx.fillText('Y', cx - 68, cy + 40);

      const spin = prefersReduced ? 0 : t * 0.0007;
      const spread = 0.75 + (entropy / 100) * 0.35;

      // Core glow
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 42);
      g.addColorStop(0, 'rgba(255, 120, 120, 0.55)');
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const ang = p.a + spin;
        const x = cx + Math.cos(ang) * p.r * 64 * spread;
        const y = cy + Math.sin(ang) * p.r * 36 * spread + p.z * 14;
        ctx.fillStyle = i % 5 === 0 ? '#ffe4e6' : '#ff5555';
        ctx.beginPath();
        ctx.arc(x, y, i % 6 === 0 ? 2.6 : 1.5, 0, Math.PI * 2);
        ctx.fill();
        if (i % 7 === 0) {
          ctx.strokeStyle = 'rgba(255, 100, 100, 0.32)';
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      }

      if (!prefersReduced) raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [entropy]);

  return <canvas ref={canvasRef} className="w-full h-[116px]" aria-label="Molecular node cluster visualization" />;
}

export function SurfaceMeshCanvas({
  refinement = 68,
  amplitude = 18,
}: {
  refinement?: number;
  amplitude?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let raf = 0;
    const draw = (t: number) => {
      const w = (canvas.width = 240);
      const h = (canvas.height = 112);
      ctx.clearRect(0, 0, w, h);

      const cols = 13;
      const rows = 8;
      const speed = prefersReduced ? 0 : t * 0.0014;
      const freq = 0.52 + (refinement / 100) * 0.35;

      const project = (ix: number, iz: number) => {
        const nx = ix / (cols - 1) - 0.5;
        const nz = iz / (rows - 1) - 0.5;
        const wave =
          Math.sin(ix * freq + speed) * Math.cos(iz * freq * 0.9 - speed * 0.7) * amplitude +
          Math.exp(-((nx * 3.1) ** 2 + (nz * 3.1) ** 2)) * (amplitude * 1.15);
        const x = w * 0.5 + (nx - nz * 0.52) * 168;
        const y = h * 0.64 + (nx * 0.32 + nz * 0.66) * 56 - wave * 0.85;
        return { x, y };
      };

      ctx.lineWidth = 1;
      for (let z = 0; z < rows; z += 1) {
        ctx.strokeStyle = `rgba(255, ${80 + z * 8}, ${80 + z * 6}, 0.65)`;
        ctx.beginPath();
        for (let x = 0; x < cols; x += 1) {
          const p = project(x, z);
          if (x === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      for (let x = 0; x < cols; x += 1) {
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.beginPath();
        for (let z = 0; z < rows; z += 1) {
          const p = project(x, z);
          if (z === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      if (!prefersReduced) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [amplitude, refinement]);

  return <canvas ref={canvasRef} className="w-full h-[104px]" aria-label="Surface topography plot" />;
}

export function HistogramTowerCanvas({ values }: { values: number[] }) {
  const safeValues =
    values.length >= 10
      ? values.slice(-14)
      : [42, 58, 76, 62, 88, 94, 70, 52, 80, 66, 90, 48, 72, 60].map(
          (v, idx) => values[idx] ?? v
        );

  return (
    <div className="relative h-[126px] w-full flex items-end justify-center overflow-hidden">
      <svg viewBox="0 0 240 120" className="w-full h-full" aria-label="Metric histogram tower">
        {/* Radial base rings */}
        <ellipse cx="120" cy="94" rx="88" ry="18" fill="none" stroke="rgba(255,74,74,0.28)" strokeWidth="1" />
        <ellipse cx="120" cy="94" rx="64" ry="12" fill="none" stroke="rgba(255,74,74,0.45)" strokeWidth="1" />
        <ellipse cx="120" cy="94" rx="34" ry="6" fill="rgba(239,68,68,0.12)" stroke="rgba(255,110,110,0.55)" strokeWidth="1" />

        {safeValues.map((raw, i) => {
          const pct = Math.max(12, Math.min(100, raw));
          const h = (pct / 100) * 66;
          const x = 38 + i * 11.8;
          const arcOffset = Math.sin((i / (safeValues.length - 1)) * Math.PI) * 11;
          const yBase = 88 + arcOffset;
          return (
            <g key={i}>
              <rect
                x={x}
                y={yBase - h}
                width="7.5"
                height={h}
                rx="1"
                fill="url(#towerGrad)"
                stroke="rgba(255,140,140,0.7)"
                strokeWidth="0.5"
              />
              <line x1={x} y1={yBase - h} x2={x + 7.5} y2={yBase - h} stroke="#ffe4e6" strokeWidth="1.2" />
            </g>
          );
        })}
        <defs>
          <linearGradient id="towerGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff6b6b" stopOpacity="0.95" />
            <stop offset="65%" stopColor="#dc2626" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#7f1d1d" stopOpacity="0.18" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

export function HelixWaveInstrument({ latencyHistory }: { latencyHistory: number[] }) {
  const wave =
    latencyHistory.length >= 6
      ? latencyHistory.slice(-12)
      : [1.1, 0.85, 1.4, 0.92, 0.72, 1.05, 0.68, 0.9, 0.75, 1.15];
  const maxVal = Math.max(1.5, ...wave);
  const pathPoints = wave
    .map((v, i) => {
      const x = (i / Math.max(1, wave.length - 1)) * 180;
      const y = 38 - (v / maxVal) * 28;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="flex flex-col gap-2">
      {/* Compact glowing DNA helix SVG */}
      <svg viewBox="0 0 200 44" className="w-full h-10" aria-hidden="true">
        {Array.from({ length: 14 }, (_, i) => {
          const x = 10 + i * 13.8;
          const s = Math.sin(i * 0.75);
          const y1 = 22 + s * 13;
          const y2 = 22 - s * 13;
          return (
            <g key={i}>
              <line x1={x} y1={y1} x2={x} y2={y2} stroke="rgba(255,92,92,0.45)" strokeWidth="1" />
              <circle cx={x} cy={y1} r="2.2" fill="#ff5c5c" />
              <circle cx={x} cy={y2} r="2.2" fill="#fecaca" />
            </g>
          );
        })}
      </svg>

      {/* Latency / signal waveform */}
      <svg viewBox="0 0 180 42" className="w-full h-9" aria-label="Signal latency waveform">
        <line x1="0" y1="38" x2="180" y2="38" stroke="rgba(148,163,184,0.2)" strokeWidth="1" />
        <path
          d={`${pathPoints} L180,38 L0,38 Z`}
          fill="rgba(239,68,68,0.18)"
        />
        <path d={pathPoints} fill="none" stroke="#ff5a5a" strokeWidth="1.6" />
      </svg>
    </div>
  );
}
