import { CheckSquare, FolderGit2, Workflow, Cpu } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AvatarPhase } from '../lib/faceRig';

interface TelemetryRightRailProps {
  phase: AvatarPhase;
  isThinking: boolean;
  audioLevelRef: React.MutableRefObject<number>;
  onActionTaskList: () => void;
  onActionExportLogs: () => void;
  onActionSandbox: () => void;
  onActionNetwork: () => void;
}

const GRAPH_NODES = [
  { id: 0, x: 120, y: 112, r: 9, hub: true },
  { id: 1, x: 74, y: 58, r: 5 },
  { id: 2, x: 174, y: 54, r: 6, hub: true },
  { id: 3, x: 204, y: 118, r: 5 },
  { id: 4, x: 162, y: 166, r: 6 },
  { id: 5, x: 74, y: 158, r: 5 },
  { id: 6, x: 42, y: 108, r: 4 },
  { id: 7, x: 126, y: 36, r: 4 },
  { id: 8, x: 116, y: 186, r: 4 },
  { id: 9, x: 212, y: 74, r: 3.5 },
  { id: 10, x: 38, y: 148, r: 3.5 },
  { id: 11, x: 152, y: 92, r: 4 },
  { id: 12, x: 92, y: 128, r: 4 },
  { id: 13, x: 196, y: 154, r: 3.5 },
];

const GRAPH_EDGES: Array<[number, number]> = [
  [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 11], [0, 12],
  [1, 7], [1, 6], [1, 12], [2, 7], [2, 9], [2, 11], [3, 9], [3, 13],
  [3, 11], [4, 8], [4, 13], [4, 12], [5, 8], [5, 10], [5, 6], [6, 10],
  [7, 11], [11, 4], [12, 5], [2, 3],
];

export function TelemetryRightRail({
  phase,
  isThinking,
  audioLevelRef,
  onActionTaskList,
  onActionExportLogs,
  onActionSandbox,
  onActionNetwork,
}: TelemetryRightRailProps) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const intervalMs = phase === 'speaking' ? 75 : isThinking || phase === 'listening' ? 140 : 520;
    const id = window.setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => window.clearInterval(id);
  }, [phase, isThinking]);

  const liveLevel = Math.max(0, Math.min(1, audioLevelRef.current));
  const energy =
    phase === 'speaking'
      ? Math.max(0.45, liveLevel * 1.15)
      : phase === 'listening'
        ? 0.55
        : isThinking
          ? 0.48
          : 0.22;

  const spectrumCols = Array.from({ length: 34 }, (_, i) => {
    const centerBias = 1 - Math.abs(i - 16.5) / 18;
    const wave =
      Math.abs(Math.sin(tick * 0.35 + i * 0.48)) * 0.6 +
      Math.abs(Math.cos(tick * 0.21 - i * 0.31)) * 0.4;
    const heightPct = Math.max(8, Math.min(96, wave * centerBias * 115 * (0.4 + energy)));
    return heightPct;
  });

  const workspaceRows = [
    {
      icon: CheckSquare,
      title: 'Task List',
      sub: 'Starter commands & prompts',
      btn: 'Task List',
      onClick: onActionTaskList,
    },
    {
      icon: FolderGit2,
      title: 'File Repository Index',
      sub: 'Export session transcript JSON',
      btn: 'Repository',
      onClick: onActionExportLogs,
    },
    {
      icon: Workflow,
      title: 'Script Automation',
      sub: 'Safety guard decision checks',
      btn: 'Automation',
      onClick: onActionSandbox,
    },
    {
      icon: Cpu,
      title: 'API Integration',
      sub: 'Live NVIDIA & ElevenLabs status',
      btn: 'Network',
      onClick: onActionNetwork,
    },
  ];

  return (
    <aside
      aria-label="Cognitive graph and workspace tools"
      className="hidden lg:flex flex-col gap-3 min-h-0 h-full overflow-y-auto pl-0.5"
    >
      {/* 1. Cognitive Graph // Data Architecture */}
      <section className="hud-panel p-3 flex flex-col gap-2 shrink-0">
        <h2 className="font-display text-[11px] font-bold tracking-[0.1em] text-[#f1f5f9] uppercase">
          Cognitive Graph // Architecture
        </h2>
        <div className="border border-[#334155]/45 bg-[#06080c] relative overflow-hidden h-[206px]">
          <svg viewBox="0 0 248 216" className="w-full h-full" aria-hidden="true">
            <defs>
              <radialGradient id="ultronNodeGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(255,69,69,0.75)" />
                <stop offset="100%" stopColor="rgba(239,68,68,0)" />
              </radialGradient>
            </defs>

            {/* Connecting graph lines */}
            {GRAPH_EDGES.map(([a, b], idx) => {
              const n1 = GRAPH_NODES[a];
              const n2 = GRAPH_NODES[b];
              const lit = (tick + idx) % 7 === 0 || isThinking;
              return (
                <line
                  key={`${a}-${b}`}
                  x1={n1.x}
                  y1={n1.y}
                  x2={n2.x}
                  y2={n2.y}
                  stroke={lit ? 'rgba(255,95,95,0.68)' : 'rgba(239,68,68,0.28)'}
                  strokeWidth={lit ? '1.1' : '0.75'}
                />
              );
            })}

            {/* Nodes */}
            {GRAPH_NODES.map((n, idx) => {
              const pulse = n.hub || (tick + idx) % 5 === 0 || phase === 'speaking';
              const driftX = Math.sin(tick * 0.14 + idx * 1.1) * 1.5;
              const driftY = Math.cos(tick * 0.12 + idx * 0.8) * 1.5;
              return (
                <g key={n.id} transform={`translate(${driftX.toFixed(1)}, ${driftY.toFixed(1)})`}>
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.r * (pulse ? 2.9 : 2)}
                    fill="url(#ultronNodeGlow)"
                    opacity={pulse ? 0.68 : 0.35}
                  />
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.r}
                    fill={n.hub ? '#ff4d4d' : '#f87171'}
                    stroke="#ffe4e6"
                    strokeWidth={n.hub ? '1.2' : '0.6'}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* 2. Workspace Manager */}
      <section className="hud-panel p-3 flex flex-col gap-2.5 shrink-0">
        <h2 className="font-display text-[11px] font-bold tracking-[0.1em] text-[#f1f5f9] uppercase">
          Workspace Manager
        </h2>

        <div className="flex flex-col gap-2.5">
          {workspaceRows.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.title} className="flex items-center justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <Icon className="w-3.5 h-3.5 text-[#ff5757] mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[#f1f5f9] truncate leading-tight">
                      {row.title}
                    </div>
                    <div className="text-[9px] text-[#94a3b8] truncate leading-tight mt-0.5">
                      {row.sub}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span aria-hidden="true" className="w-3 h-px bg-[#ef4444]/55" />
                  <button
                    type="button"
                    onClick={row.onClick}
                    className="px-2 py-1 text-[9px] font-mono tracking-wide text-[#e2e8f0] hover:text-white bg-[#171b24] hover:bg-[#ef4444]/22 border border-[#475569]/65 hover:border-[#ef4444]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ff4545]"
                  >
                    {row.btn}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Audio Spectrum Matrix */}
      <section className="hud-panel p-3 flex flex-col gap-2 shrink-0 flex-1 min-h-[168px]">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-[11px] font-bold tracking-[0.1em] text-[#f1f5f9] uppercase">
            Audio Spectrum Matrix
          </h2>
          <span className="font-mono text-[9px] text-[#94a3b8] tabular-nums">
            {phase === 'speaking' ? 'ACTIVE' : phase === 'listening' ? 'MIC' : 'IDLE'}
          </span>
        </div>

        <div className="relative border border-[#334155]/45 bg-[#06080c] p-2 flex-1 min-h-[120px] flex flex-col justify-between">
          {/* Y-axis faint labels */}
          <div className="pointer-events-none absolute inset-y-2 left-1.5 flex flex-col justify-between font-mono text-[8px] text-[#64748b] tabular-nums">
            <span>+20</span>
            <span>0</span>
            <span>-40</span>
            <span>-80</span>
          </div>

          {/* Symmetric waveform bars */}
          <div className="relative z-10 flex items-center justify-between gap-[2px] h-[94px] pl-6 pr-1 my-auto">
            {spectrumCols.map((h, i) => (
              <div key={i} className="flex-1 flex flex-col items-center justify-center h-full">
                <div
                  className="w-full bg-gradient-to-b from-[#ff6b6b] via-[#ef4444] to-[#7f1d1d] transition-[height] duration-75"
                  style={{ height: `${h}%`, opacity: 0.35 + (h / 100) * 0.65 }}
                />
              </div>
            ))}
          </div>

          {/* Mirror baseline */}
          <div className="flex items-end justify-between gap-[2px] h-[20px] pl-6 pr-1 border-t border-[#334155]/40 pt-0.5">
            {spectrumCols.map((h, i) => (
              <div
                key={i}
                className="flex-1 bg-[#cbd5e1]/30 transition-[height] duration-75"
                style={{ height: `${Math.max(10, h * 0.7)}%` }}
              />
            ))}
          </div>

          <div className="flex justify-between font-mono text-[8px] text-[#64748b] tabular-nums pl-6 pr-1 mt-0.5">
            <span>0</span>
            <span>20</span>
            <span>40</span>
            <span>60</span>
            <span>80</span>
          </div>
        </div>
      </section>
    </aside>
  );
}
