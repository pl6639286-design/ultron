import {
  Menu,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PanelRightOpen,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import researchBg from '../assets/images/ultron_research_chamber_1798215487079.jpg';
import type { AvatarPhase } from '../lib/faceRig';
import { classifyResearchTopic, type ResearchVisualKind } from '../lib/researchTopic';
import type { AiProviderPref, WorkspacePanelMode } from './CognitiveCoreView';
import {
  HelixWaveInstrument,
  HistogramTowerCanvas,
  NeuralNetworkCanvas,
  ParticleClusterCanvas,
  SurfaceMeshCanvas,
} from './ResearchVisuals';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

interface ResearchModeViewProps {
  phase: AvatarPhase;
  isThinking: boolean;
  isListening: boolean;
  playingMessageId: string | null;
  isScreenSharing: boolean;
  geminiConfigured: boolean;
  nvidiaConfigured: boolean;
  latencyHistory: number[];
  decisionHistory: number[];
  messageCount: number;
  memoryCount: number;
  activeModel: string;
  latestQuery: string;
  projectionOpen: boolean;
  onSetProjectionOpen: (open: boolean) => void;
  projectionBurstKey: number;
  providerPref: AiProviderPref;
  onChangeProviderPref: (pref: AiProviderPref) => void;
  thinkingLevel: ThinkingLevel;
  onChangeThinkingLevel: (level: ThinkingLevel) => void;
  panelMode: WorkspacePanelMode;
  onSelectPanelMode: (mode: WorkspacePanelMode) => void;
  onSwitchToCore: () => void;
  onSendCommand: (text: string) => void;
  onToggleListen: () => void;
  onToggleScreenShare: () => void;
  onOpenHistoryDrawer: () => void;
  onOpenSystemDrawer: () => void;
  onNewChat: () => void;
  onExportLogs: () => void;
  onSignOut: () => void;
  agentLogs: Array<{ timestamp: string; summary: string }>;
  children: ReactNode;
}

const TOPIC_STARTERS: Array<{ label: string; prompt: string; kind: ResearchVisualKind }> = [
  { label: 'Quantum Physics', prompt: 'Simulate quantum entanglement interference and real-world limits', kind: 'quantum' },
  { label: 'DNA & Biotech', prompt: 'Analyze CRISPR DNA gene editing pathways and safety risks', kind: 'biotech' },
  { label: 'AI Architecture', prompt: 'Break down transformer neural attention scaling trade-offs', kind: 'neural' },
  { label: 'Market Data', prompt: 'Compare data growth metrics and key risk factors for startups', kind: 'metrics' },
  { label: 'System Design', prompt: 'Design a resilient cloud API server architecture with Docker', kind: 'systems' },
];

export function ResearchModeView({
  phase,
  isThinking,
  isListening,
  isScreenSharing,
  latencyHistory,
  decisionHistory,
  latestQuery,
  projectionOpen,
  onSetProjectionOpen,
  projectionBurstKey,
  thinkingLevel,
  onChangeThinkingLevel,
  onSwitchToCore,
  onSendCommand,
  onToggleListen,
  onToggleScreenShare,
  onOpenHistoryDrawer,
  onOpenSystemDrawer,
  onNewChat,
  children,
}: ResearchModeViewProps) {
  const [draft, setDraft] = useState('');
  const profile = classifyResearchTopic(latestQuery || '');

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || isThinking) return;
    setDraft('');
    onSendCommand(cleaned);
  };

  const renderAdaptiveVisual = () => {
    switch (profile.kind) {
      case 'quantum':
        return <ParticleClusterCanvas entropy={56} />;
      case 'biotech':
        return <HelixWaveInstrument latencyHistory={latencyHistory} />;
      case 'metrics':
        return <HistogramTowerCanvas values={decisionHistory} />;
      case 'systems':
        return <SurfaceMeshCanvas refinement={82} amplitude={20} />;
      default:
        return <NeuralNetworkCanvas phase={phase} syncLevel={92} entropy={38} className="h-[190px]" />;
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#050406] text-[#f4f6f9] flex flex-col">
      {/* Unobstructed Quantum Research Chamber Backdrop */}
      <img
        src={researchBg}
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-bottom opacity-85"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-colors duration-700"
        style={{
          background: `radial-gradient(circle at 50% 48%, ${profile.glowRgba} 0%, rgba(6,3,5,0.42) 56%, rgba(5,3,5,0.88) 100%)`,
        }}
      />

      {/* Ambient subtle topic-reactive 3D lattice in idle open chamber */}
      {!projectionOpen && (
        <div className="pointer-events-none absolute inset-0 z-0 opacity-50">
          <NeuralNetworkCanvas phase={phase} syncLevel={88} entropy={42} />
        </div>
      )}

      {/* Minimal Floating Top Bar */}
      <header className="relative z-20 shrink-0 h-14 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenHistoryDrawer}
            aria-label="Open chat history"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md text-[#e2e8f0] hover:text-white font-sans text-xs transition-colors cursor-pointer"
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Chats</span>
          </button>
          <button
            type="button"
            onClick={onNewChat}
            aria-label="New research chat"
            className="p-2 rounded-full bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md text-[#e2e8f0] hover:text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Center Clean Mode Toggle */}
        <nav
          aria-label="Workspace mode"
          className="inline-flex items-center gap-1 p-1 rounded-full bg-black/50 border border-white/12 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={onSwitchToCore}
            aria-pressed={false}
            className="px-3.5 py-1 rounded-full font-sans text-xs font-medium text-[#cbd5e1] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Core
          </button>
          <button
            type="button"
            aria-pressed={true}
            className="px-3.5 py-1 rounded-full font-sans text-xs font-medium text-white cursor-default whitespace-nowrap"
            style={{ backgroundColor: profile.accentHex }}
          >
            Research
          </button>
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleScreenShare}
            aria-label={isScreenSharing ? 'Stop screen share' : 'Share screen'}
            className={`p-2 rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
              isScreenSharing
                ? 'bg-[#14532d]/60 border-[#4ade80]/70 text-[#bbf7d0]'
                : 'bg-black/45 hover:bg-black/65 border-white/12 text-[#e2e8f0] hover:text-white'
            }`}
          >
            {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenSystemDrawer}
            aria-label="Open Logo, Memory and Network panel"
            className="p-2 rounded-full bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md text-[#e2e8f0] hover:text-white transition-colors cursor-pointer"
          >
            <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* ADAPTIVE RESEARCH STAGE */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-end overflow-hidden px-3 sm:px-6 pb-2">
        {!projectionOpen ? (
          /* CLEAN OPEN RESEARCH CHAMBER AT REST */
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-5 px-4 text-center max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/45 border border-white/14 backdrop-blur-md font-mono text-[10px] tracking-[0.12em] uppercase text-[#fecaca]">
              <Sparkles className="w-3 h-3" style={{ color: profile.accentHex }} aria-hidden="true" />
              Adaptive Research Mode
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-wide">
              What should we investigate?
            </h1>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {TOPIC_STARTERS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onSendCommand(item.prompt)}
                  className="px-3.5 py-1.5 rounded-full font-sans text-xs text-[#f1f5f9] bg-black/48 hover:bg-white/14 border border-white/15 backdrop-blur-md transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* ON-DEMAND TOPIC-ADAPTIVE UPWARD PROJECTION */
          <div
            key={`research-${profile.kind}-${projectionBurstKey}`}
            className="relative z-10 w-full max-w-[1060px] flex-1 min-h-0 max-h-[600px] flex flex-col gap-2 holo-projected-shell"
          >
            {/* Minimal Top Controls */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: profile.accentHex }}
                />
                <span className="font-sans text-xs font-medium text-white truncate">
                  {profile.label}
                </span>
                <span className="hidden sm:inline font-sans text-[11px] text-[#94a3b8] truncate">
                  {profile.subtitle}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label="Thinking depth"
                  value={thinkingLevel}
                  onChange={(e) => onChangeThinkingLevel(e.target.value as ThinkingLevel)}
                  className="px-2.5 py-1 rounded-full bg-black/55 border border-white/15 font-sans text-[11px] text-[#e2e8f0] focus:outline-none cursor-pointer"
                >
                  <option value="minimal">Fast</option>
                  <option value="low">Balanced</option>
                  <option value="medium">Deep</option>
                  <option value="high">Max Depth</option>
                </select>

                <button
                  type="button"
                  onClick={() => onSetProjectionOpen(false)}
                  aria-label="Close research projection"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-sans text-[11px] text-[#cbd5e1] hover:text-white bg-black/55 border border-white/15 cursor-pointer"
                >
                  <Minimize2 className="w-3 h-3" aria-hidden="true" />
                  <span className="hidden sm:inline">Close</span>
                </button>
              </div>
            </div>

            {/* Split Adaptive Projection: Topic-Specific Visual Lab + Clean Research Synthesis */}
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-3 overflow-hidden">
              {/* Dynamic Topic Visual Instrument */}
              <aside
                className="hidden lg:flex flex-col justify-between gap-3 rounded-2xl bg-[#0e0608]/68 backdrop-blur-xl border p-4 overflow-hidden"
                style={{
                  borderColor: `${profile.accentHex}55`,
                  boxShadow: `0 16px 40px rgba(0,0,0,0.42), inset 0 -16px 32px ${profile.glowRgba}`,
                }}
              >
                <div className="flex flex-col gap-2">
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: profile.accentSoft }}>
                    Live Simulation
                  </div>
                  <div className="rounded-xl bg-black/35 border border-white/8 p-2 flex items-center justify-center min-h-[150px] overflow-hidden">
                    {renderAdaptiveVisual()}
                  </div>
                </div>

                {/* Adaptive Variables */}
                <div className="flex flex-col gap-2">
                  {profile.variables.map((v) => (
                    <div
                      key={v.label}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/8 font-sans text-xs"
                    >
                      <span className="text-[#94a3b8]">{v.label}</span>
                      <span className="font-semibold text-white tabular-nums">{v.value}</span>
                    </div>
                  ))}
                </div>

                {/* Stage Progression */}
                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/10">
                  {profile.stages.map((st, idx) => (
                    <div
                      key={st}
                      className="px-2 py-1 rounded-lg bg-white/5 font-mono text-[9px] text-[#e2e8f0] truncate"
                      style={idx === 0 || !isThinking ? { borderLeft: `2px solid ${profile.accentHex}` } : undefined}
                    >
                      {st}
                    </div>
                  ))}
                </div>
              </aside>

              {/* Main Clean Research Output */}
              <div className="relative flex-1 min-h-0 overflow-hidden">{children}</div>
            </div>
          </div>
        )}

        {/* Pedestal Beam Glow */}
        <div
          aria-hidden="true"
          className={`pointer-events-none select-none relative z-0 w-full max-w-[740px] shrink-0 flex items-end justify-center transition-all duration-300 ${
            projectionOpen ? 'h-12 -mt-1' : 'h-10 opacity-75'
          }`}
        >
          <div
            className="absolute inset-x-0 top-0 bottom-0"
            style={{
              background: `linear-gradient(to top, ${profile.glowRgba} 0%, transparent 100%)`,
              clipPath: 'polygon(0% 0%, 100% 0%, 60% 100%, 40% 100%)',
            }}
          />
          <div
            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-36 h-3.5 rounded-full blur-[2px]"
            style={{
              background: `radial-gradient(ellipse at center, rgba(255,255,255,0.85) 0%, ${profile.accentHex} 45%, transparent 100%)`,
            }}
          />
        </div>
      </main>

      {/* Clean Bottom Floating Research Bar */}
      <footer className="relative z-20 shrink-0 px-3 sm:px-6 pb-4 pt-1 flex justify-center">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-[720px] flex items-center gap-2 px-3 py-2 rounded-full bg-[#100608]/82 backdrop-blur-xl border border-white/15 shadow-[0_10px_36px_rgba(0,0,0,0.52)]"
        >
          <button
            type="button"
            onClick={onToggleListen}
            aria-label={isListening ? 'Stop microphone' : 'Start microphone'}
            className={`p-2 rounded-full shrink-0 transition-colors cursor-pointer ${
              isListening
                ? 'bg-[#14532d]/60 text-[#4ade80]'
                : 'text-[#fca5a5] hover:text-white hover:bg-white/10'
            }`}
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask a research question or speak…"
            aria-label="Research question"
            className="flex-1 min-w-0 bg-transparent font-sans text-sm text-white placeholder:text-[#94a3b8] focus:outline-none"
          />

          <button
            type="submit"
            disabled={!draft.trim() || isThinking}
            aria-label="Run research projection"
            className="p-2 rounded-full disabled:opacity-35 text-white cursor-pointer shrink-0 transition-colors"
            style={{ backgroundColor: profile.accentHex }}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </footer>
    </div>
  );
}
