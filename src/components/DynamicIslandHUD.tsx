import {
  ChevronDown,
  ChevronUp,
  Cpu,
  History,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Send,
  Settings2,
  Square,
  Volume2,
  Wrench,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AssistantMode } from '../lib/assistantMode';
import type { AvatarPhase } from '../lib/faceRig';
import { getIslandMotionProfile } from '../lib/islandMotion';
import type { ChatMessage } from '../lib/nvidiaClient';
import { LlamaSetupCard } from './LlamaSetupCard';

export type IslandTab = 'chat' | 'llama' | 'tool';

interface DynamicIslandHUDProps {
  phase: AvatarPhase;
  assistantMode: AssistantMode;
  isListening: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  playingMessageId: string | null;
  isScreenSharing: boolean;
  handControlOpen?: boolean;
  expanded: boolean;
  activeTab: IslandTab;
  subtitle: string;
  alertText: string | null;
  messages: ChatMessage[];
  streamingMessageId: string | null;
  streamingText: string;
  useLocalLlama: boolean;
  onToggleLocalLlama: (enabled: boolean) => void;
  ollamaUrl: string;
  onChangeOllamaUrl: (url: string) => void;
  localLlamaModel: string;
  onSelectLocalLlamaModel: (model: string) => void;
  onSetExpanded: (open: boolean) => void;
  onSetActiveTab: (tab: IslandTab) => void;
  onToggleListen: () => void;
  onToggleHandControl?: () => void;
  onToggleScreenShare: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onOpenAutomation: () => void;
  onSendCommand: (text: string) => void;
  onListenMessage: (msg: ChatMessage) => void;
  onStopAudio: () => void;
  onNewChat: () => void;
  toolContent?: ReactNode;
}

function formatCleanAlert(raw: string | null): string | null {
  if (!raw) return null;
  if (/quota_exceeded/i.test(raw)) {
    return 'ElevenLabs credits khatam — text reply chal raha hai';
  }
  if (/ElevenLabs.*401/i.test(raw)) {
    return 'Voice key/credit check karo — text mode ready hai';
  }
  const jsonStart = raw.indexOf('{');
  if (jsonStart > 0) {
    return raw.slice(0, jsonStart).replace(/[:\s-]+$/, '').trim() || 'Voice temporarily unavailable';
  }
  return raw.length > 96 ? `${raw.slice(0, 93)}…` : raw;
}

export function DynamicIslandHUD({
  phase,
  assistantMode,
  isListening,
  isThinking,
  isSpeaking,
  playingMessageId,
  isScreenSharing,
  expanded,
  activeTab,
  subtitle,
  alertText,
  messages,
  streamingMessageId,
  streamingText,
  useLocalLlama,
  onToggleLocalLlama,
  ollamaUrl,
  onChangeOllamaUrl,
  localLlamaModel,
  onSelectLocalLlamaModel,
  onSetExpanded,
  onSetActiveTab,
  onToggleListen,
  onToggleScreenShare,
  onOpenHistory,
  onOpenSettings,
  onOpenAutomation,
  onSendCommand,
  onListenMessage,
  onStopAudio,
  onNewChat,
  toolContent,
}: DynamicIslandHUDProps) {
  const [draft, setDraft] = useState('');
  const listEndRef = useRef<HTMLDivElement | null>(null);

  const cleanAlert = formatCleanAlert(alertText);
  const lastAssistantText =
    streamingText || [...messages].reverse().find((m) => m.role === 'assistant')?.content || '';

  const motion = getIslandMotionProfile({
    phase,
    isListening,
    isThinking,
    isSpeaking: isSpeaking || Boolean(playingMessageId),
    hasError: Boolean(cleanAlert),
    text: subtitle || lastAssistantText,
  });

  useEffect(() => {
    if (expanded && activeTab === 'chat') {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeTab, expanded, messages.length, streamingText]);

  const compactLabel = cleanAlert
    ? cleanAlert
    : isListening
      ? subtitle || 'Sun raha hoon…'
      : isThinking
        ? 'Soch raha hoon…'
        : isSpeaking || playingMessageId
          ? subtitle || lastAssistantText || 'Bol raha hoon…'
          : assistantMode === 'talk'
            ? subtitle || 'Talk mode active'
            : subtitle || 'ULTRON';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || isThinking) return;
    setDraft('');
    onSetActiveTab('chat');
    onSetExpanded(true);
    onSendCommand(cleaned);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#060608] text-[#f4f4f5] flex flex-col items-center">
      {/* Subtle quiet ambient glow strictly behind top Dynamic Island */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed top-0 left-1/2 -translate-x-1/2 w-[560px] h-[200px] opacity-35 blur-3xl transition-opacity duration-500"
        style={{
          background: `radial-gradient(ellipse at 50% 0%, ${motion.accentSoft}, transparent 70%)`,
        }}
      />

      {/* Floating Dynamic Island (Skydive-style compact top-center capsule) */}
      <header
        aria-label="Dynamic Island assistant"
        className="fixed top-4 sm:top-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.5rem)] max-w-[540px] flex flex-col items-center"
      >
        {/* Main Capsule */}
        <div
          className={`w-full rounded-[28px] bg-[#0e0f13]/94 backdrop-blur-2xl border border-white/10 shadow-[0_16px_48px_rgba(0,0,0,0.72)] transition-transform duration-200 ${motion.animationClass}`}
          style={{
            transform: `scale(${expanded ? 1 : motion.islandScale})`,
            maxWidth: expanded ? '540px' : '420px',
          }}
        >
          <div className="flex items-center gap-2.5 px-3 py-2 min-h-[52px]">
            {/* Expressive 5-bar Emotion Waveform */}
            <button
              type="button"
              onClick={() => onSetExpanded(!expanded)}
              aria-label={expanded ? 'Collapse assistant panel' : 'Expand assistant panel'}
              className="flex items-center justify-center gap-[3px] w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.11] shrink-0 transition-colors cursor-pointer"
            >
              {motion.barMultipliers.map((mult, idx) => (
                <span
                  key={idx}
                  className="island-bar block w-[3px] rounded-full origin-center"
                  style={{
                    height: `${Math.round(8 + mult * 14)}px`,
                    backgroundColor: motion.accentHex,
                    animationDuration: `${motion.barSpeedMs}ms`,
                    animationDelay: `${idx * 90}ms`,
                  }}
                />
              ))}
            </button>

            {/* Single-line dynamic caption */}
            <button
              type="button"
              onClick={() => onSetExpanded(!expanded)}
              className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40 rounded-md px-1"
            >
              <div className="text-[13px] font-medium text-white truncate leading-tight">
                {compactLabel}
              </div>
              <div className="text-[10.5px] text-[#a1a1aa] truncate leading-tight flex items-center gap-1.5">
                <span>{assistantMode === 'talk' ? 'Talk mode' : motion.label === 'Ready' ? 'Voice ready' : motion.label}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {assistantMode === 'talk' ? motion.label : 'Say talk mode'}
                </span>
                {useLocalLlama && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Llama</span>
                  </>
                )}
              </div>
            </button>

            {/* Minimal Right Action Icons inside Island */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleListen}
                aria-label={isListening ? 'Stop microphone' : 'Start microphone'}
                title={isListening ? 'Stop mic' : 'Speak'}
                className={`w-9 h-9 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-[#14532d]/80 text-[#4ade80]'
                    : 'text-[#e4e4e7] hover:bg-white/10 hover:text-white'
                }`}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onSetExpanded(!expanded)}
                aria-label={expanded ? 'Collapse island' : 'Expand island'}
                aria-expanded={expanded}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#a1a1aa] hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                {expanded ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Smooth Expandable Drop-Down Body */}
          {expanded && (
            <div className="island-drawer-enter border-t border-white/8 px-3.5 pt-2.5 pb-3.5 flex flex-col gap-3">
              {/* Quiet single-line utility bar */}
              <div className="flex items-center justify-between gap-2 overflow-x-auto">
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSetActiveTab('chat')}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === 'chat'
                        ? 'bg-white/14 text-white'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/6'
                    }`}
                  >
                    Talk
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetActiveTab('llama')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === 'llama'
                        ? 'bg-white/14 text-white'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/6'
                    }`}
                  >
                    <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                    Llama
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSetActiveTab('tool');
                      onOpenAutomation();
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      activeTab === 'tool'
                        ? 'bg-white/14 text-white'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/6'
                    }`}
                  >
                    <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                    PC Bridge
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onToggleScreenShare}
                    aria-label={isScreenSharing ? 'Stop screen share' : 'Share screen'}
                    title={isScreenSharing ? 'Stop screen share' : 'Share screen'}
                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
                      isScreenSharing
                        ? 'bg-[#14532d]/70 text-[#4ade80]'
                        : 'text-[#a1a1aa] hover:text-white hover:bg-white/8'
                    }`}
                  >
                    {isScreenSharing ? (
                      <MonitorOff className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenHistory}
                    aria-label="Past chats"
                    title="Past chats"
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#a1a1aa] hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    aria-label="Settings and voice"
                    title="Settings"
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#a1a1aa] hover:text-white hover:bg-white/8 transition-colors cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Active Tab Body */}
              {activeTab === 'chat' && (
                <>
                  <div className="max-h-[300px] overflow-y-auto flex flex-col gap-2.5 pr-1">
                    {messages.length === 0 ? (
                      <div className="py-5 px-2 text-center text-[12px] text-[#a1a1aa] leading-relaxed">
                        Sirf bolo — <span className="text-white">&ldquo;baat-chit karne ka samay aa gaya&rdquo;</span> ya{' '}
                        <span className="text-white">&ldquo;talk mode on karo&rdquo;</span>.
                      </div>
                    ) : (
                      messages.slice(-10).map((msg) => {
                        const isStream = msg.id === streamingMessageId;
                        const shownText = isStream ? streamingText : msg.content;
                        const isPlaying = playingMessageId === msg.id;

                        if (msg.role === 'user') {
                          return (
                            <div key={msg.id} className="flex justify-end">
                              <div className="max-w-[85%] px-3 py-1.5 rounded-2xl bg-white/10 text-[12.5px] text-white leading-snug">
                                {shownText}
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div key={msg.id} className="flex flex-col items-start gap-1">
                            <div className="max-w-[92%] text-[13px] text-[#e4e4e7] leading-relaxed whitespace-pre-wrap">
                              {shownText}
                            </div>
                            <button
                              type="button"
                              onClick={() => (isPlaying ? onStopAudio() : onListenMessage(msg))}
                              className="inline-flex items-center gap-1 text-[10.5px] text-[#a1a1aa] hover:text-white transition-colors cursor-pointer"
                            >
                              {isPlaying ? (
                                <>
                                  <Square className="w-2.5 h-2.5" aria-hidden="true" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3 h-3" aria-hidden="true" />
                                  Listen
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })
                    )}
                    <div ref={listEndRef} />
                  </div>

                  {cleanAlert && (
                    <div className="text-[11px] text-[#fb923c] leading-snug px-1">
                      {cleanAlert}
                    </div>
                  )}

                  {/* Slim single-line command input */}
                  <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={isListening ? 'Sun raha hoon…' : 'Bolo ya likho…'}
                      aria-label="Send message or voice command"
                      className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-white/[0.06] border border-white/10 text-[12.5px] text-white placeholder:text-[#71717a] focus:outline-none focus:border-white/28"
                    />
                    <button
                      type="submit"
                      disabled={!draft.trim() || isThinking}
                      aria-label="Send"
                      className="w-9 h-9 rounded-full bg-white text-[#09090b] hover:bg-[#e4e4e7] disabled:opacity-35 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </form>

                  {messages.length > 0 && (
                    <div className="flex items-center justify-end -mt-1">
                      <button
                        type="button"
                        onClick={onNewChat}
                        className="text-[10.5px] text-[#71717a] hover:text-[#e4e4e7] transition-colors cursor-pointer"
                      >
                        Clear chat
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeTab === 'llama' && (
                <LlamaSetupCard
                  useLocalLlama={useLocalLlama}
                  onToggleLocalLlama={onToggleLocalLlama}
                  ollamaUrl={ollamaUrl}
                  onChangeOllamaUrl={onChangeOllamaUrl}
                  selectedModel={localLlamaModel}
                  onSelectModel={onSelectLocalLlamaModel}
                />
              )}

              {activeTab === 'tool' && (
                <div className="max-h-[380px] overflow-y-auto rounded-xl overflow-hidden">
                  {toolContent}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Quiet minimal center hint when collapsed (no heavy UI chrome at all) */}
      {!expanded && (
        <main className="flex-1 w-full flex flex-col items-center justify-center px-6 select-none pointer-events-none">
          <p className="text-[12.5px] text-[#8a8a93] tracking-wide text-center max-w-sm">
            Bolo: &ldquo;talk mode on karo&rdquo; ya &ldquo;baat-chit karne ka samay aa gaya&rdquo;
          </p>
        </main>
      )}
    </div>
  );
}
