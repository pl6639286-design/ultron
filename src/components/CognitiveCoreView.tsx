import {
  BrainCircuit,
  Hand,
  Menu,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PanelRightOpen,
  Plus,
  Send,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import chamberBg from '../assets/images/ultron_core_chamber_1798215486635.jpg';
import holoHeadImg from '../assets/images/ultron_holo_head_1798215488230.jpg';
import type { AssistantMode } from '../lib/assistantMode';
import type { AutomationPlan } from '../lib/automation';
import type { AvatarPhase } from '../lib/faceRig';
import { UltronLiveVoiceOrb } from './UltronLiveVoiceOrb';

export type WorkspacePanelMode =
  | 'chat'
  | 'automation'
  | 'sandbox'
  | 'memory'
  | 'network'
  | 'logs';

export type AiProviderPref = 'auto' | 'gemini' | 'nvidia';

interface CognitiveCoreViewProps {
  userEmail: string | null;
  phase: AvatarPhase;
  assistantMode: AssistantMode;
  isThinking: boolean;
  isListening: boolean;
  playingMessageId: string | null;
  isScreenSharing: boolean;
  geminiConfigured: boolean;
  nvidiaConfigured: boolean;
  elevenLabsConfigured: boolean;
  bridgeStatus: 'offline' | 'online' | 'checking';
  providerPref: AiProviderPref;
  onChangeProviderPref: (pref: AiProviderPref) => void;
  lastLatencyMs: number | null;
  messageCount: number;
  memoryCount: number;
  cacheSize: number;
  safetyScore: number;
  activePlan: AutomationPlan | null;
  panelMode: WorkspacePanelMode;
  onSelectPanelMode: (mode: WorkspacePanelMode) => void;
  projectionOn: boolean;
  onToggleProjection: () => void;
  projectionOpen: boolean;
  onSetProjectionOpen: (open: boolean) => void;
  projectionBurstKey: number;
  audioLevelRef: React.MutableRefObject<number>;
  subtitle: string;
  onTapVoiceOrb: () => void;
  onSwitchToResearch: () => void;
  onToggleVoiceMode: () => void;
  onToggleListen: () => void;
  onToggleScreenShare: () => void;
  handControlOpen?: boolean;
  onToggleHandControl?: () => void;
  onSendCommand: (text: string) => void;
  onTerminate: () => void;
  onSignOut: () => void;
  onOpenHistoryDrawer: () => void;
  onOpenSystemDrawer: () => void;
  alertText: string | null;
  voiceOptions: Array<{ id: string; name: string }>;
  selectedVoiceId: string;
  onSelectVoice: (id: string) => void;
  onNewChat: () => void;
  children: ReactNode;
  coreReplacement?: ReactNode;
}

const QUICK_CHIPS = [
  'Talk mode — baat karo',
  'Research mode on karo',
  'Chrome open karo',
  'What is on my screen?',
];

export function CognitiveCoreView({
  phase,
  assistantMode,
  isThinking,
  isListening,
  playingMessageId,
  isScreenSharing,
  panelMode,
  onSelectPanelMode,
  projectionOn,
  projectionOpen,
  onSetProjectionOpen,
  projectionBurstKey,
  audioLevelRef,
  subtitle,
  onTapVoiceOrb,
  onSwitchToResearch,
  onToggleVoiceMode,
  onToggleListen,
  onToggleScreenShare,
  handControlOpen = false,
  onToggleHandControl,
  onSendCommand,
  onOpenHistoryDrawer,
  onOpenSystemDrawer,
  onNewChat,
  children,
}: CognitiveCoreViewProps) {
  const [draft, setDraft] = useState('');
  const [projectionSize, setProjectionSize] = useState<'compact' | 'medium' | 'wide'>('medium');

  const handleDockSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || isThinking) return;
    setDraft('');
    onSendCommand(cleaned);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#050507] text-[#f4f6f9] flex flex-col">
      {/* Clean Unobstructed Chamber Backdrop */}
      <img
        src={chamberBg}
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-bottom opacity-85"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(239,68,68,0.08)_0%,rgba(5,5,7,0.34)_58%,rgba(5,5,7,0.82)_100%)]"
      />

      {/* Minimal Floating Top Bar */}
      <header className="relative z-20 shrink-0 h-14 px-3 sm:px-5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenHistoryDrawer}
            aria-label="Open chat history"
            title="Past chats"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md text-[#e2e8f0] hover:text-white font-sans text-xs transition-colors cursor-pointer"
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Chats</span>
          </button>

          <button
            type="button"
            onClick={onNewChat}
            aria-label="Start new chat"
            title="New chat"
            className="p-2 rounded-full bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md text-[#e2e8f0] hover:text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Center Clean Mode Pill Switcher */}
        <nav
          aria-label="Workspace mode"
          className="inline-flex items-center gap-1 p-1 rounded-full bg-black/50 border border-white/12 backdrop-blur-md"
        >
          <button
            type="button"
            aria-pressed={true}
            className="px-3.5 py-1 rounded-full font-sans text-xs font-medium text-white bg-[#b91c1c] cursor-default whitespace-nowrap"
          >
            Core
          </button>
          <button
            type="button"
            onClick={onSwitchToResearch}
            aria-pressed={false}
            className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full font-sans text-xs font-medium text-[#cbd5e1] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <BrainCircuit className="w-3.5 h-3.5" aria-hidden="true" />
            Research
          </button>
        </nav>

        {/* Right Separate Side Panel Trigger (Logo + Memory + Network) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleHandControl && (
            <button
              type="button"
              onClick={onToggleHandControl}
              aria-label={handControlOpen ? 'Close hand gesture control' : 'Open hand gesture control'}
              aria-pressed={handControlOpen}
              title={handControlOpen ? 'Hand Control Active' : 'Hand Gesture Control'}
              className={`p-2 rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
                handControlOpen
                  ? 'bg-[#b91c1c]/70 border-[#ff6b6b]/80 text-white'
                  : 'bg-black/45 hover:bg-black/65 border-white/12 text-[#e2e8f0] hover:text-white'
              }`}
            >
              <Hand className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleScreenShare}
            aria-label={isScreenSharing ? 'Stop screen sharing' : 'Share screen for NVIDIA vision'}
            title={isScreenSharing ? 'Screen Vision Live' : 'Share Screen'}
            className={`p-2 rounded-full border backdrop-blur-md transition-colors cursor-pointer ${
              isScreenSharing
                ? 'bg-[#14532d]/60 border-[#4ade80]/70 text-[#bbf7d0]'
                : 'bg-black/45 hover:bg-black/65 border-white/12 text-[#e2e8f0] hover:text-white'
            }`}
          >
            {isScreenSharing ? (
              <MonitorOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Monitor className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSystemDrawer}
            aria-label="Open Logo, Memory and Network panel"
            title="Logo, Memory & Network"
            className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md text-[#e2e8f0] hover:text-white transition-colors cursor-pointer"
          >
            <img
              src={holoHeadImg}
              alt=""
              className="w-6 h-6 object-contain rounded-full mix-blend-screen [mask-image:radial-gradient(circle,black_46%,transparent_75%)] [-webkit-mask-image:radial-gradient(circle,black_46%,transparent_75%)]"
            />
            <PanelRightOpen className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* FULL-BREATHING CENTER STAGE */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-end overflow-hidden px-3 sm:px-6 pb-2">
        <section className="relative w-full max-w-[1040px] flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="hidden" aria-hidden="true" />
          <div
            className={`relative flex-1 min-h-0 flex flex-col items-center justify-end overflow-hidden pb-1 ${
              projectionOn ? 'holo-projector-stage' : ''
            }`}
          >
            {assistantMode === 'talk' ? (
              /* REAL-TIME LIVE VOICE SPLIT STAGE */
              <div className="relative z-10 w-full flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[minmax(260px,0.92fr)_minmax(290px,1.08fr)] gap-4 items-center">
                <div className="flex flex-col items-center justify-center min-h-0">
                  <UltronLiveVoiceOrb
                    phase={phase}
                    isListening={isListening}
                    isThinking={isThinking}
                    isSpeaking={Boolean(playingMessageId)}
                    audioLevelRef={audioLevelRef}
                    subtitle={subtitle}
                    onTapOrb={onTapVoiceOrb}
                    onEndCall={onToggleVoiceMode}
                  />
                </div>

                {projectionOpen && (
                  <div
                    key={`voice-side-${projectionBurstKey}`}
                    className="hidden md:flex flex-col min-h-0 h-[82%] max-h-[540px] w-full holo-projected-shell-side holo-variant-voice"
                  >
                    <div className="shrink-0 flex items-center justify-end pb-1.5 px-1">
                      <button
                        type="button"
                        onClick={() => onSetProjectionOpen(false)}
                        aria-label="Hide transcript"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-sans text-[11px] text-[#cbd5e1] hover:text-white bg-black/50 border border-white/15 cursor-pointer"
                      >
                        <Minimize2 className="w-3 h-3" aria-hidden="true" />
                        Hide
                      </button>
                    </div>
                    <div className="relative flex-1 min-h-0 w-full overflow-hidden">
                      {children}
                      {projectionOn && (
                        <div
                          aria-hidden="true"
                          className="holo-scanlines pointer-events-none absolute inset-0 z-20"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : !projectionOpen ? (
              /* CLEAN OPEN CHAMBER AT REST — No panel projected until user speaks/texts/clicks */
              <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-5 px-4">
                <UltronLiveVoiceOrb
                  phase={phase}
                  isListening={isListening}
                  isThinking={isThinking}
                  isSpeaking={Boolean(playingMessageId)}
                  audioLevelRef={audioLevelRef}
                  subtitle={subtitle || 'Tap orb to talk live, or type below'}
                  compact
                  onTapOrb={onToggleVoiceMode}
                />

                <div className="flex flex-wrap items-center justify-center gap-2 max-w-lg">
                  {QUICK_CHIPS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onSendCommand(prompt)}
                      className="px-3.5 py-1.5 rounded-full font-sans text-xs text-[#f1f5f9] bg-black/42 hover:bg-[#ef4444]/28 border border-white/14 hover:border-[#ff7a7a]/55 backdrop-blur-md transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* ON-DEMAND COMFORTABLE ROUNDED UPWARD PROJECTION */
              <div
                className={`relative z-10 w-full flex-1 min-h-0 flex flex-col items-center justify-end gap-1.5 ${
                  projectionSize === 'compact'
                    ? 'max-w-[540px]'
                    : projectionSize === 'wide'
                      ? 'max-w-[860px]'
                      : 'max-w-[700px]'
                } transition-[max-width] duration-300`}
              >
                <div className="shrink-0 w-full flex items-center justify-end gap-1.5 px-1">
                  <div
                    role="group"
                    aria-label="Projection size"
                    className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-black/55 border border-white/12 backdrop-blur-md"
                  >
                    {([
                      { id: 'compact', label: 'S' },
                      { id: 'medium', label: 'M' },
                      { id: 'wide', label: 'L' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setProjectionSize(opt.id)}
                        aria-pressed={projectionSize === opt.id}
                        className={`px-2 py-0.5 rounded-full font-mono text-[9px] cursor-pointer transition-colors ${
                          projectionSize === opt.id
                            ? 'bg-[#dc2626] text-white'
                            : 'text-[#cbd5e1] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectPanelMode('chat');
                      onSetProjectionOpen(false);
                    }}
                    aria-label="Minimize projection"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-sans text-[11px] text-[#cbd5e1] hover:text-white bg-black/55 border border-white/12 cursor-pointer"
                  >
                    <Minimize2 className="w-3 h-3" aria-hidden="true" />
                    <span className="hidden sm:inline">Close</span>
                  </button>
                </div>

                <div
                  key={`${panelMode}-${projectionBurstKey}`}
                  className={`relative w-full overflow-hidden ${
                    projectionSize === 'compact'
                      ? 'h-[72%] max-h-[390px]'
                      : projectionSize === 'wide'
                        ? 'flex-1 min-h-0 max-h-[590px]'
                        : 'h-[86%] max-h-[500px]'
                  } ${
                    projectionOn ? 'holo-projected-shell' : ''
                  } ${
                    panelMode === 'automation' ? 'holo-variant-automation' : ''
                  }`}
                >
                  <div className="w-full h-full min-h-0">{children}</div>
                  {projectionOn && (
                    <div
                      aria-hidden="true"
                      className="holo-scanlines pointer-events-none absolute inset-0 z-20"
                    />
                  )}
                </div>
              </div>
            )}

            {/* Soft Pedestal Projector Light Cone */}
            {projectionOn && (
              <div
                aria-hidden="true"
                className={`pointer-events-none select-none relative z-0 w-full max-w-[740px] shrink-0 flex items-end justify-center transition-all duration-300 ${
                  projectionOpen && assistantMode !== 'talk' ? 'h-14 sm:h-16 -mt-2' : 'h-10 -mt-1 opacity-70'
                }`}
              >
                <div className="holo-projector-beam absolute inset-x-0 top-0 bottom-0" />
                <div className="holo-emitter-base absolute bottom-0 left-1/2 -translate-x-1/2 w-36 h-4 rounded-full blur-[2px]" />
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Clean Minimal Bottom Floating Input Bar */}
      <footer className="relative z-20 shrink-0 px-3 sm:px-6 pb-4 pt-1 flex justify-center">
        <form
          onSubmit={handleDockSubmit}
          className="w-full max-w-[700px] flex items-center gap-2 px-3 py-2 rounded-full bg-[#100608]/80 backdrop-blur-xl border border-white/15 focus-within:border-[#ff6b6b]/65 shadow-[0_10px_36px_rgba(0,0,0,0.5)] transition-colors"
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
            {isListening ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4" aria-hidden="true" />}
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={isListening ? 'Listening…' : 'Message ULTRON…'}
            aria-label="Message ULTRON"
            className="flex-1 min-w-0 bg-transparent font-sans text-sm text-white placeholder:text-[#94a3b8] focus:outline-none"
          />

          <button
            type="submit"
            disabled={!draft.trim() || isThinking}
            aria-label="Send message"
            className="p-2 rounded-full bg-[#b91c1c] hover:bg-[#dc2626] disabled:opacity-35 text-white cursor-pointer shrink-0 transition-colors"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
      </footer>
    </div>
  );
}
