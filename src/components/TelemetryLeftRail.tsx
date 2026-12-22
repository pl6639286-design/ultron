import { useEffect, useState } from 'react';
import type { AvatarPhase } from '../lib/faceRig';
import type { ParsedDecisionSummary } from '../lib/nvidiaClient';

interface TelemetryLeftRailProps {
  phase: AvatarPhase;
  isThinking: boolean;
  lastLatencyMs: number | null;
  messageCount: number;
  cacheSize: number;
  latestDecision: ParsedDecisionSummary | null;
  decisionHistory: number[];
}

function buildWavePath(
  width: number,
  height: number,
  tick: number,
  freq: number,
  amp: number,
  phaseShift: number,
  baseline: number
): string {
  const pts: string[] = [];
  const steps = 36;
  for (let i = 0; i <= steps; i += 1) {
    const x = (i / steps) * width;
    const norm = i / steps;
    const spike =
      Math.sin(norm * Math.PI * 3.1 + tick * 0.25 + phaseShift) * 0.48 +
      Math.sin(norm * Math.PI * 7.4 - tick * 0.4 + phaseShift * 1.3) * 0.34 +
      Math.cos(norm * Math.PI * 13 + tick * 0.55) * 0.18;
    const envelope = Math.pow(Math.sin(norm * Math.PI), 0.45);
    const y = Math.max(4, Math.min(height - 3, baseline - spike * amp * envelope));
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export function TelemetryLeftRail({
  phase,
  isThinking,
  lastLatencyMs,
  messageCount,
  cacheSize,
  latestDecision,
  decisionHistory,
}: TelemetryLeftRailProps) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const intervalMs = phase !== 'idle' || isThinking ? 160 : 620;
    const id = window.setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => window.clearInterval(id);
  }, [phase, isThinking]);

  const activeBoost = isThinking ? 1.55 : phase === 'speaking' ? 1.4 : phase === 'listening' ? 1.25 : 0.92;

  const wavePrimary = buildWavePath(248, 74, tick, 3.2, 26 * activeBoost, 0.2, 48);
  const waveSecondary = buildWavePath(248, 74, tick + 3, 2.5, 19 * activeBoost, 1.8, 52);
  const waveTertiary = buildWavePath(248, 74, tick + 7, 4.1, 13 * activeBoost, 3.4, 56);

  const threadWave = buildWavePath(248, 42, tick + 2, 3.6, 15 * activeBoost, 0.9, 28);
  const threatWave = buildWavePath(248, 52, tick + 5, 2.8, 16 * (latestDecision && !latestDecision.safeToRun ? 1.7 : 0.95), 2.1, 36);

  const safetyPct = latestDecision ? Math.round(latestDecision.probability * 100) : 86;
  const latencyPct = lastLatencyMs ? Math.min(96, Math.round((lastLatencyMs / 6000) * 100)) : 28;
  const contextPct = Math.min(95, Math.round((Math.min(messageCount, 20) / 20) * 82 + 12));
  const coreTemp = isThinking ? 58 : phase === 'speaking' ? 51 : 42;
  const threadPct = isThinking ? 84 : phase === 'speaking' ? 66 : 36;
  const cachePct = Math.min(100, cacheSize * 20 + 30);

  const bars = [
    { label: 'CPU Core Breakdown', valueText: `${threadPct}% / 90%`, pct: threadPct },
    { label: 'Memory Cache Allocations', valueText: `${cachePct}% / 100%`, pct: cachePct },
    { label: 'Context Window Load', valueText: `${Math.min(messageCount, 20)} / 20 msgs`, pct: contextPct },
    { label: 'API Latency Ratio', valueText: lastLatencyMs ? `${Math.round(lastLatencyMs)} ms` : 'Standby', pct: latencyPct },
    { label: 'Core Thermal Profile', valueText: `${coreTemp}°C`, pct: Math.min(100, Math.round((coreTemp / 85) * 100)) },
  ];

  const freqHeights = Array.from({ length: 30 }, (_, idx) => {
    const val =
      Math.abs(Math.sin(tick * 0.35 + idx * 0.65)) * 0.65 +
      Math.abs(Math.cos(tick * 0.22 - idx * 0.38)) * 0.35;
    return Math.max(12, Math.round(val * 100 * (activeBoost * 0.85)));
  });

  const decisionSeries =
    decisionHistory.length >= 4
      ? decisionHistory.slice(-14)
      : [86, 84, 88, 79, 86, 82, safetyPct, 85, 81, safetyPct];

  const packetPath = decisionSeries
    .map((v, i, arr) => {
      const x = (i / Math.max(1, arr.length - 1)) * 116;
      const y = 30 - (v / 100) * 24;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <aside
      aria-label="System telemetry"
      className="hidden lg:flex flex-col gap-3 min-h-0 h-full overflow-y-auto pr-0.5"
    >
      {/* 1. Neural Synapse Spectrum */}
      <section className="hud-panel p-3 flex flex-col gap-2.5 shrink-0">
        <h2 className="font-display text-[11px] font-bold tracking-[0.1em] text-[#f1f5f9] uppercase">
          Neural Synapse Spectrum
        </h2>

        <div className="flex flex-col gap-1">
          <span className="font-sans text-[10px] text-[#94a3b8]">
            Real-time multi-threaded neural processing
          </span>
          <div className="border border-[#334155]/55 bg-[#06080c] p-1.5">
            <svg viewBox="0 0 248 74" className="w-full h-[68px]" aria-hidden="true">
              {/* Grid lines */}
              {[18, 36, 54].map((y) => (
                <line key={y} x1="0" y1={y} x2="248" y2={y} stroke="rgba(148,163,184,0.12)" strokeWidth="0.7" />
              ))}
              {[40, 82, 124, 166, 208].map((x) => (
                <line key={x} x1={x} y1="0" x2={x} y2="74" stroke="rgba(148,163,184,0.1)" strokeWidth="0.7" />
              ))}
              <path d={`${waveTertiary} L248,74 L0,74 Z`} fill="rgba(148,163,184,0.08)" />
              <path d={`${waveSecondary} L248,74 L0,74 Z`} fill="rgba(239,68,68,0.16)" />
              <path d={`${wavePrimary} L248,74 L0,74 Z`} fill="rgba(255,69,69,0.22)" />
              <path d={waveTertiary} fill="none" stroke="rgba(203,213,225,0.45)" strokeWidth="1" />
              <path d={waveSecondary} fill="none" stroke="#ef4444" strokeWidth="1.2" />
              <path d={wavePrimary} fill="none" stroke="#ff6b6b" strokeWidth="1.4" />
            </svg>
            <div className="flex justify-between font-mono text-[8px] text-[#64748b] tabular-nums mt-0.5 px-0.5">
              <span>50Hz</span>
              <span>100Hz</span>
              <span>200Hz</span>
              <span>500Hz</span>
              <span>1K</span>
              <span>5K</span>
              <span>10K</span>
            </div>
          </div>
        </div>

        {/* Frequency Response */}
        <div className="flex flex-col gap-1">
          <span className="font-sans text-[10px] text-[#94a3b8]">Frequency Response</span>
          <div className="grid grid-cols-2 gap-1.5 border border-[#334155]/45 bg-[#06080c] p-1.5 h-[34px]">
            <div className="flex items-end gap-[2px] h-full">
              {freqHeights.slice(0, 15).map((h, i) => (
                <div
                  key={i}
                  className="flex-1 bg-gradient-to-t from-[#991b1b] via-[#ef4444] to-[#fca5a5]/90"
                  style={{ height: `${Math.min(100, h)}%` }}
                />
              ))}
            </div>
            <div className="flex items-end gap-[2px] h-full">
              {freqHeights.slice(15).map((h, i) => (
                <div
                  key={i}
                  className="flex-1 bg-gradient-to-t from-[#475569] via-[#ef4444]/80 to-[#fca5a5]/80"
                  style={{ height: `${Math.min(100, Math.max(8, h * 0.72))}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Core Thread Distribution */}
        <div className="flex flex-col gap-1">
          <span className="font-sans text-[10px] text-[#94a3b8]">Core Thread Distribution</span>
          <div className="border border-[#334155]/45 bg-[#06080c] p-1.5">
            <svg viewBox="0 0 248 42" className="w-full h-[38px]" aria-hidden="true">
              <line x1="0" y1="21" x2="248" y2="21" stroke="rgba(148,163,184,0.12)" strokeWidth="0.7" />
              <path d={`${threadWave} L248,42 L0,42 Z`} fill="rgba(239,68,68,0.18)" />
              <path d={threadWave} fill="none" stroke="#ff4d4d" strokeWidth="1.2" />
            </svg>
            <div className="flex justify-between font-mono text-[8px] text-[#64748b] tabular-nums mt-0.5 px-1">
              <span>COR 1</span>
              <span>COR 2</span>
              <span>COR 3</span>
              <span>COR 4</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Resource Monitor // Hardware Telemetry */}
      <section className="hud-panel p-3 flex flex-col gap-2.5 shrink-0">
        <h2 className="font-display text-[11px] font-bold tracking-[0.1em] text-[#f1f5f9] uppercase">
          Resource Monitor // Telemetry
        </h2>

        <div className="flex flex-col gap-2.5">
          {bars.map((bar) => (
            <div key={bar.label} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-[10px]">
                <span className="text-[#cbd5e1] truncate">{bar.label}</span>
                <span className="font-mono text-[#ff6b6b] tabular-nums shrink-0">{bar.valueText}</span>
              </div>
              <div className="h-[7px] w-full bg-[#1a1f29] border border-[#334155]/50 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#b91c1c] via-[#ef4444] to-[#ff7b7b] transition-all duration-300"
                  style={{ width: `${Math.max(4, Math.min(100, bar.pct))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Threat & Anomaly Analysis */}
      <section className="hud-panel p-3 flex flex-col gap-2 shrink-0 flex-1 min-h-[168px]">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-[11px] font-bold tracking-[0.1em] text-[#f1f5f9] uppercase">
            Threat &amp; Anomaly Analysis
          </h2>
          <span
            className={`font-mono text-[9px] tabular-nums ${
              latestDecision && !latestDecision.safeToRun ? 'text-[#fca5a5]' : 'text-[#4ade80]'
            }`}
          >
            {safetyPct}% SAFE
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="font-sans text-[10px] text-[#94a3b8]">Real-time safety guard activity</span>
          <div className="border border-[#334155]/45 bg-[#06080c] p-1.5">
            <svg viewBox="0 0 248 52" className="w-full h-[46px]" aria-hidden="true">
              <line x1="0" y1="26" x2="248" y2="26" stroke="rgba(148,163,184,0.12)" strokeWidth="0.7" />
              <path d={`${threatWave} L248,52 L0,52 Z`} fill="rgba(239,68,68,0.16)" />
              <path d={threatWave} fill="none" stroke="#ff4545" strokeWidth="1.2" />
            </svg>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mt-auto">
          <div className="flex flex-col gap-1">
            <span className="font-sans text-[9px] text-[#94a3b8]">Packet Flow</span>
            <div className="border border-[#334155]/45 bg-[#06080c] p-1">
              <svg viewBox="0 0 116 32" className="w-full h-[28px]" aria-hidden="true">
                <path d={`${packetPath} L116,32 L0,32 Z`} fill="rgba(239,68,68,0.18)" />
                <path d={packetPath} fill="none" stroke="#ef4444" strokeWidth="1.2" />
              </svg>
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-sans text-[9px] text-[#94a3b8]">Data Throughput</span>
            <div className="border border-[#334155]/45 bg-[#06080c] p-1">
              <svg viewBox="0 0 116 32" className="w-full h-[28px]" aria-hidden="true">
                <path
                  d={`M0,26 L18,22 L36,24 L54,${isThinking ? '7' : '16'} L72,22 L92,${phase === 'speaking' ? '9' : '18'} L116,23 L116,32 L0,32 Z`}
                  fill="rgba(239,68,68,0.18)"
                />
                <path
                  d={`M0,26 L18,22 L36,24 L54,${isThinking ? '7' : '16'} L72,22 L92,${phase === 'speaking' ? '9' : '18'} L116,23`}
                  fill="none"
                  stroke="#ff6b6b"
                  strokeWidth="1.2"
                />
              </svg>
            </div>
          </div>
        </div>
      </section>
    </aside>
  );
}
