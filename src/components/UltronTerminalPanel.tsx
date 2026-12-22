import {
  Mic,
  MicOff,
  Volume2,
  Square,
  Play,
  Bug,
  Ban,
  History,
  Monitor,
  MonitorOff,
  MessageSquare,
  Camera,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AssistantMode } from '../lib/assistantMode';
import type { ChatMessage } from '../lib/nvidiaClient';

interface UltronTerminalPanelProps {
  messages: ChatMessage[];
  streamingMessageId: string | null;
  streamingText: string;
  playingMessageId: string | null;
  isThinking: boolean;
  isListening: boolean;
  assistantMode: AssistantMode;
  historyCount: number;
  isScreenSharing: boolean;
  screenPreviewUrl: string | null;
  screenPromptNeeded: boolean;
  screenNotice: string | null;
  micNotice: string | null;
  error: string | null;
  voiceNotice: string | null;
  onSendMessage: (text: string, options?: { forceScreen?: boolean }) => void;
  onToggleListen: () => void;
  onToggleMode: () => void;
  onOpenHistory: () => void;
  onToggleScreenShare: () => void;
  onAskAboutScreen: () => void;
  onListenMessage: (message: ChatMessage) => void;
  onStopAudio: () => void;
  onDebug: () => void;
  onTerminate: () => void;
  inputRefExternal?: React.MutableRefObject<HTMLInputElement | null>;
}

const STARTER_PROMPTS = [
  'Hi ULTRON, how are you?',
  'Talk mode — baat karo',
  'What is on my screen right now?',
];

const WAVE_BARS = [18, 34, 62, 42, 85, 96, 54, 72, 38, 60, 28, 46, 22, 32, 16];

export function UltronTerminalPanel({
  messages,
  streamingMessageId,
  streamingText,
  playingMessageId,
  isThinking,
  isListening,
  assistantMode,
  historyCount,
  isScreenSharing,
  screenPreviewUrl,
  screenPromptNeeded,
  screenNotice,
  micNotice,
  error,
  voiceNotice,
  onSendMessage,
  onToggleListen,
  onToggleMode,
  onOpenHistory,
  onToggleScreenShare,
  onAskAboutScreen,
  onListenMessage,
  onStopAudio,
  onDebug,
  onTerminate,
  inputRefExternal,
}: UltronTerminalPanelProps) {
  const [draft, setDraft] = useState('');
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRefExternal) {
      inputRefExternal.current = inputRef.current;
    }
  }, [inputRefExternal]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, streamingText, isThinking]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || isThinking) return;
    setDraft('');
    onSendMessage(cleaned);
    inputRef.current?.focus();
  };

  const statusLine = isThinking
    ? 'Processing neural query...'
    : isListening
      ? 'Voice channel open. Listening...'
      : playingMessageId
        ? 'Synthesizing ElevenLabs audio output.'
        : assistantMode === 'talk'
          ? 'Talk mode active. Replies speak automatically.'
          : 'Chat mode active. Text only until you say "talk mode".';

  return (
    <section
      aria-label="ULTRON Direct Comm Link"
      className="hud-terminal hud-corner-brackets flex flex-col h-full min-h-0 p-3.5 sm:p-4 gap-2.5 overflow-hidden"
    >
      {/* Top terminal header with Mode, Screen Vision, and Chat History controls */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#ef4444]/30 pb-2">
        <span className="font-mono text-[10px] font-semibold tracking-[0.06em] text-[#ff5a5a] whitespace-nowrap shrink-0">
          [ COMM LINK ]
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMode}
            aria-pressed={assistantMode === 'talk'}
            title={
              assistantMode === 'talk'
                ? 'Talk mode active (voice + text). Click or say "chat mode" for text only.'
                : 'Chat mode active (text only). Click or say "talk mode" to hear spoken replies.'
            }
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.06em] border transition-colors whitespace-nowrap cursor-pointer ${
              assistantMode === 'talk'
                ? 'text-white bg-[#ef4444]/32 border-[#ff5a5a]'
                : 'text-[#cbd5e1] hover:text-white bg-[#140c0f] border-[#475569]/70 hover:border-[#ef4444]/60'
            }`}
          >
            {assistantMode === 'talk' ? (
              <Volume2 className="w-3 h-3 text-[#ff8b8b]" aria-hidden="true" />
            ) : (
              <MessageSquare className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
            )}
            <span>{assistantMode === 'talk' ? 'TALK' : 'CHAT'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleScreenShare}
            aria-pressed={isScreenSharing}
            title={isScreenSharing ? 'Stop sharing screen' : 'Share screen so ULTRON can see and help'}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.06em] border transition-colors whitespace-nowrap cursor-pointer ${
              isScreenSharing
                ? 'text-[#bbf7d0] bg-[#14532d]/40 border-[#4ade80]/70'
                : 'text-[#cbd5e1] hover:text-white bg-[#140c0f] border-[#475569]/70 hover:border-[#ef4444]/60'
            }`}
          >
            {isScreenSharing ? (
              <MonitorOff className="w-3 h-3 text-[#4ade80]" aria-hidden="true" />
            ) : (
              <Monitor className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isScreenSharing ? 'LIVE' : 'SCREEN'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenHistory}
            title="View saved chat history"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[9px] tracking-[0.06em] text-[#fecaca] hover:text-white bg-[#1c0e11] hover:bg-[#ef4444]/26 border border-[#ef4444]/45 transition-colors whitespace-nowrap cursor-pointer"
          >
            <History className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
            <span className="hidden sm:inline">HISTORY</span>
            <span className="text-[#ff8b8b] tabular-nums">({historyCount})</span>
          </button>
        </div>
      </div>

      {/* Live Voice Call banner when Talk Mode is active */}
      {assistantMode === 'talk' && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#2a0c10]/95 border border-[#ff5a5a]/65">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isListening
                  ? 'bg-[#4ade80] animate-pulse'
                  : playingMessageId
                    ? 'bg-[#ff5a5a] animate-pulse'
                    : isThinking
                      ? 'bg-[#fbbf24] animate-pulse'
                      : 'bg-[#f87171]'
              }`}
              aria-hidden="true"
            />
            <span className="font-mono text-[10px] tracking-[0.06em] text-[#ffe4e6] truncate">
              {isListening
                ? 'LIVE CALL · LISTENING TO YOU'
                : playingMessageId
                  ? 'LIVE CALL · ULTRON SPEAKING'
                  : isThinking
                    ? 'LIVE CALL · THINKING...'
                    : 'LIVE CALL · READY (TAP VOICE)'}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMode}
            className="px-2 py-0.5 font-mono text-[9px] tracking-wider text-white bg-[#ef4444]/35 hover:bg-[#ef4444]/55 border border-[#ff5a5a] cursor-pointer shrink-0 whitespace-nowrap"
          >
            END CALL
          </button>
        </div>
      )}

      {/* Live screen preview bar when sharing is active */}
      {isScreenSharing && (
        <div className="shrink-0 flex items-center gap-2 px-2 py-1.5 bg-[#091510]/90 border border-[#4ade80]/45">
          {screenPreviewUrl ? (
            <img
              src={screenPreviewUrl}
              alt="Shared screen preview"
              className="w-14 h-9 object-cover border border-[#4ade80]/50 shrink-0"
            />
          ) : (
            <div className="w-14 h-9 bg-[#050b08] border border-[#4ade80]/40 flex items-center justify-center shrink-0">
              <Monitor className="w-3.5 h-3.5 text-[#4ade80]" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0 flex-1 font-mono text-[9px] text-[#bbf7d0] leading-tight">
            <div className="font-semibold tracking-wider">SCREEN VISION ACTIVE</div>
            <div className="text-[#86efac]/80 truncate">Ask &ldquo;what&apos;s on my screen?&rdquo; anytime</div>
          </div>
          <button
            type="button"
            onClick={onAskAboutScreen}
            disabled={isThinking}
            className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[9px] text-white bg-[#15803d]/55 hover:bg-[#16a34a]/65 border border-[#4ade80]/70 disabled:opacity-45 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Camera className="w-3 h-3" aria-hidden="true" />
            LOOK
          </button>
        </div>
      )}

      {/* Scrollable terminal transcript */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Conversation history"
        className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3 font-mono text-xs leading-relaxed"
      >
        <div className="text-[#f1f5f9]">
          <span className="text-[#ff5a5a] font-semibold">&gt; SYSTEM:</span>{' '}
          Say <span className="text-[#fca5a5]">&ldquo;talk mode&rdquo;</span> or{' '}
          <span className="text-[#fca5a5]">&ldquo;baat karo&rdquo;</span> to speak,{' '}
          <span className="text-[#fca5a5]">&ldquo;chat mode&rdquo;</span> for text only, or share your screen for live help.
        </div>

        {messages.length === 0 ? (
          <div className="flex flex-col gap-2 pt-1">
            <span className="text-[#94a3b8] text-[11px]">
              &gt; QUICK COMMANDS:
            </span>
            <div className="flex flex-col gap-1.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt)}
                  className="text-left px-3 py-2 text-[11px] text-[#e2e8f0] hover:text-white bg-[#1a0d10]/85 hover:bg-[#ef4444]/18 border border-[#ef4444]/28 hover:border-[#ef4444]/65 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ff4545]"
                >
                  <span className="text-[#ff5a5a] mr-1.5">&gt;</span>
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isStreaming = streamingMessageId === msg.id;
            const visibleText = isStreaming ? streamingText : msg.content;
            const isPlaying = playingMessageId === msg.id;
            const isUser = msg.role === 'user';

            return (
              <article key={msg.id} className="flex flex-col gap-1">
                <div className={isUser ? 'text-[#e2e8f0]' : 'text-[#fff1f2]'}>
                  <span className={isUser ? 'text-[#94a3b8] font-semibold' : 'text-[#ff5a5a] font-semibold'}>
                    &gt; {isUser ? 'USER' : 'ULTRON'}:
                  </span>{' '}
                  <span className="whitespace-pre-wrap">
                    {isUser ? `"${visibleText}"` : `"${visibleText}"`}
                    {isStreaming && (
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[#ff4545] animate-pulse"
                      />
                    )}
                  </span>
                </div>

                {!isUser && !isStreaming && (
                  <div className="flex items-center gap-2 pl-3">
                    {isPlaying ? (
                      <button
                        type="button"
                        onClick={onStopAudio}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono tracking-wider text-white bg-[#ef4444]/30 border border-[#ff5a5a]/70 hover:bg-[#ef4444]/40 transition-colors cursor-pointer"
                      >
                        <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                        Stop
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onListenMessage(msg)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono tracking-wider text-[#fecaca] hover:text-white bg-[#1f0e11] hover:bg-[#ef4444]/26 border border-[#ef4444]/40 hover:border-[#ff5a5a]/75 transition-colors cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
                        Listen
                      </button>
                    )}
                    <span className="text-[10px] text-[#64748b] tabular-nums">{msg.timestamp}</span>
                  </div>
                )}
              </article>
            );
          })
        )}

        {isThinking && (
          <div className="text-[#fca5a5]">
            <span className="text-[#ff5a5a] font-semibold">&gt; STATUS:</span> Processing…
          </div>
        )}

        <div className="text-[#94a3b8] text-[11px] pt-1">
          <span className="text-[#ff5a5a]/90">&gt; [ STATUS ]:</span> {statusLine}
        </div>

        <div ref={scrollEndRef} />
      </div>

      {/* Inline errors & one-click Share Screen action */}
      {(error || micNotice || voiceNotice || screenNotice || screenPromptNeeded) && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[10px] text-[#fecaca] bg-[#2a0d10]/85 border border-[#ef4444]/50">
          <span className="min-w-0 flex-1">
            {error ||
              voiceNotice ||
              screenNotice ||
              micNotice ||
              'Share your screen so ULTRON can see what is open and help you.'}
          </span>
          {screenPromptNeeded && !isScreenSharing && (
            <button
              type="button"
              onClick={onToggleScreenShare}
              className="inline-flex items-center gap-1 px-2 py-1 text-[9px] text-white bg-[#ef4444]/35 hover:bg-[#ef4444]/50 border border-[#ff5a5a] cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Monitor className="w-3 h-3" aria-hidden="true" />
              SHARE SCREEN
            </button>
          )}
        </div>
      )}

      {/* Command Input Box with Crimson Waveform & Mic */}
      <form onSubmit={handleSubmit} className="shrink-0 flex flex-col gap-2.5">
        <div className="border border-[#ef4444]/70 bg-[#0d0709]/95 px-3 py-2 flex flex-col gap-1.5 shadow-[inset_0_0_16px_rgba(239,68,68,0.12)]">
          <label htmlFor="ultron-command-input" className="font-mono text-[9px] sm:text-[10px] tracking-[0.1em] text-[#fca5a5]/85">
            [ ENTER COMMAND OR SPEAK TO THE CORE... ]
          </label>

          <div className="flex items-center gap-2">
            {/* Compact crimson live waveform indicator */}
            <div className="hidden sm:flex items-center gap-[2px] h-5 shrink-0" aria-hidden="true">
              {WAVE_BARS.slice(0, 11).map((pct, i) => (
                <span
                  key={i}
                  className="w-[2px] bg-[#ff4d4d] origin-center transition-opacity"
                  style={{
                    height: `${pct}%`,
                    opacity: isListening || playingMessageId || draft.length > 0 ? 0.95 : 0.48,
                    animation:
                      isListening || playingMessageId
                        ? `waveBar ${0.42 + (i % 4) * 0.14}s ease-in-out ${i * 0.05}s infinite`
                        : undefined,
                  }}
                />
              ))}
            </div>

            <input
              id="ultron-command-input"
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={isListening ? 'Listening...' : '] _'}
              className="flex-1 min-w-0 bg-transparent font-mono text-xs text-[#f8fafc] placeholder:text-[#ff6b6b]/70 focus:outline-none"
            />

            <button
              type="button"
              onClick={onToggleListen}
              aria-pressed={isListening}
              aria-label={isListening ? 'Stop microphone' : 'Start microphone'}
              className={`p-1.5 border transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ff4545] ${
                isListening
                  ? 'text-white bg-[#ef4444]/35 border-[#ff5a5a]'
                  : 'text-[#ff5a5a] hover:text-white bg-transparent border-transparent hover:border-[#ef4444]/50'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* 4 Bottom Terminal Action Buttons matching reference */}
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="submit"
            disabled={!draft.trim() || isThinking}
            className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 font-mono text-[9px] sm:text-[10px] tracking-[0.06em] text-[#ffe4e6] bg-[#2a0f12] hover:bg-[#ef4444]/32 disabled:opacity-45 disabled:cursor-not-allowed border border-[#ef4444]/55 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3 h-3 text-[#ff5a5a] shrink-0" aria-hidden="true" />
            <span>EXECUTE</span>
          </button>

          <button
            type="button"
            onClick={onToggleListen}
            aria-pressed={isListening}
            className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 font-mono text-[9px] sm:text-[10px] tracking-[0.06em] border transition-colors whitespace-nowrap cursor-pointer ${
              isListening
                ? 'text-white bg-[#ef4444]/38 border-[#ff5a5a]'
                : 'text-[#fecaca] bg-[#230e10] hover:bg-[#ef4444]/26 border-[#ef4444]/45'
            }`}
          >
            {isListening ? (
              <MicOff className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <Mic className="w-3 h-3 text-[#ff5a5a] shrink-0" aria-hidden="true" />
            )}
            <span>VOICE</span>
          </button>

          <button
            type="button"
            onClick={onDebug}
            className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 font-mono text-[9px] sm:text-[10px] tracking-[0.06em] text-[#fecaca] bg-[#1e0d10] hover:bg-[#ef4444]/24 border border-[#ef4444]/40 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Bug className="w-3 h-3 text-[#ff5a5a] shrink-0" aria-hidden="true" />
            <span>DEBUG</span>
          </button>

          <button
            type="button"
            onClick={onTerminate}
            className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 font-mono text-[9px] sm:text-[10px] tracking-[0.06em] text-[#cbd5e1] hover:text-white bg-[#170c0e] hover:bg-[#ef4444]/28 border border-[#ef4444]/35 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Ban className="w-3 h-3 text-[#ff5a5a] shrink-0" aria-hidden="true" />
            <span>STOP</span>
          </button>
        </div>
      </form>
    </section>
  );
}
