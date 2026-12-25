import {
  Volume2,
  Square,
  History,
  Monitor,
  MonitorOff,
  MessageSquare,
  Camera,
  Send,
  Mic,
  MicOff,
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
  onDebug?: () => void;
  onTerminate?: () => void;
  inputRefExternal?: React.MutableRefObject<HTMLInputElement | null>;
}

const STARTER_PROMPTS = [
  'Voice mode — baat karo',
  'Research mode on karo',
  'Chrome open karo',
  'What is on my screen?',
];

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

  return (
    <section
      aria-label="ULTRON Conversation"
      className="rounded-2xl border border-[#ef4444]/35 bg-[#120609]/68 backdrop-blur-md flex flex-col h-full min-h-0 p-3.5 sm:p-4 gap-3 overflow-hidden"
    >
      {/* Minimal clean action bar — no cluttered title text */}
      <div className="shrink-0 flex items-center justify-end gap-1.5 border-b border-white/8 pb-2">
        <button
          type="button"
          onClick={onToggleMode}
          aria-pressed={assistantMode === 'talk'}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-sans text-[11px] border transition-colors cursor-pointer whitespace-nowrap ${
            assistantMode === 'talk'
              ? 'text-[#bbf7d0] bg-[#14532d]/45 border-[#4ade80]/70'
              : 'text-[#e2e8f0] hover:text-white bg-white/5 border-white/12 hover:border-[#ff6b6b]/55'
          }`}
        >
          {assistantMode === 'talk' ? (
            <Volume2 className="w-3 h-3 text-[#4ade80]" aria-hidden="true" />
          ) : (
            <MessageSquare className="w-3 h-3 text-[#ff6b6b]" aria-hidden="true" />
          )}
          <span>{assistantMode === 'talk' ? 'Live Voice' : 'Voice'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleScreenShare}
          aria-pressed={isScreenSharing}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-sans text-[11px] border transition-colors cursor-pointer whitespace-nowrap ${
            isScreenSharing
              ? 'text-[#bbf7d0] bg-[#14532d]/45 border-[#4ade80]/70'
              : 'text-[#e2e8f0] hover:text-white bg-white/5 border-white/12 hover:border-[#ff6b6b]/55'
          }`}
        >
          {isScreenSharing ? (
            <MonitorOff className="w-3 h-3 text-[#4ade80]" aria-hidden="true" />
          ) : (
            <Monitor className="w-3 h-3 text-[#ff6b6b]" aria-hidden="true" />
          )}
          <span>{isScreenSharing ? 'Sharing' : 'Screen'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenHistory}
          title="Past chats"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-sans text-[11px] text-[#e2e8f0] hover:text-white bg-white/5 border border-white/12 hover:border-[#ff6b6b]/55 transition-colors cursor-pointer whitespace-nowrap"
        >
          <History className="w-3 h-3 text-[#ff6b6b]" aria-hidden="true" />
          <span className="tabular-nums">{historyCount}</span>
        </button>
      </div>

      {/* Live screen preview bar */}
      {isScreenSharing && (
        <div className="shrink-0 flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[#0b1f13]/85 border border-[#4ade80]/40">
          {screenPreviewUrl ? (
            <img
              src={screenPreviewUrl}
              alt="Shared screen preview"
              className="w-12 h-8 object-cover rounded border border-[#4ade80]/50 shrink-0"
            />
          ) : (
            <div className="w-12 h-8 rounded bg-[#050b08] border border-[#4ade80]/40 flex items-center justify-center shrink-0">
              <Monitor className="w-3.5 h-3.5 text-[#4ade80]" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0 flex-1 font-sans text-[11px] text-[#bbf7d0] leading-tight">
            <div className="font-semibold">Screen Vision Live</div>
            <div className="text-[#86efac]/80 truncate text-[10px]">Ask anything about your screen</div>
          </div>
          <button
            type="button"
            onClick={onAskAboutScreen}
            disabled={isThinking}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-mono text-[9px] text-white bg-[#15803d]/65 hover:bg-[#16a34a]/75 border border-[#4ade80]/60 disabled:opacity-45 cursor-pointer shrink-0"
          >
            <Camera className="w-3 h-3" aria-hidden="true" />
            LOOK
          </button>
        </div>
      )}

      {/* Clean Modern Conversational Bubbles */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Conversation messages"
        className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center gap-3 py-6 px-3">
            <p className="font-sans text-xs text-[#e2e8f0]/85 max-w-xs leading-relaxed">
              Ready, boss. Ask anything, say <span className="text-[#fca5a5]">&ldquo;voice mode&rdquo;</span> for live call, or <span className="text-[#fca5a5]">&ldquo;research mode on karo&rdquo;</span>.
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt)}
                  className="px-3 py-1.5 rounded-full font-sans text-[11px] text-[#ffe4e6] bg-[#ef4444]/16 hover:bg-[#ef4444]/30 border border-[#ff7a7a]/35 transition-colors cursor-pointer"
                >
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

            if (isUser) {
              return (
                <article key={msg.id} className="flex flex-col items-end gap-1">
                  <div className="max-w-[85%] px-3.5 py-2 rounded-2xl rounded-tr-sm bg-white/12 border border-white/18 text-[13px] font-sans text-white leading-relaxed whitespace-pre-wrap">
                    {visibleText}
                  </div>
                  <span className="font-mono text-[9px] text-[#94a3b8] px-1 tabular-nums">{msg.timestamp}</span>
                </article>
              );
            }

            return (
              <article key={msg.id} className="flex flex-col items-start gap-1.5">
                <div className="max-w-[92%] pl-3.5 pr-3 py-2.5 rounded-2xl rounded-tl-sm bg-[#240a0e]/72 border border-[#ef4444]/30 border-l-2 border-l-[#ff5a5a] text-[13px] font-sans text-[#f8fafc] leading-relaxed whitespace-pre-wrap">
                  {visibleText}
                  {isStreaming && (
                    <span
                      aria-hidden="true"
                      className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[#ff5a5a] animate-pulse"
                    />
                  )}
                </div>

                {!isStreaming && (
                  <div className="flex items-center gap-2 pl-1">
                    {isPlaying ? (
                      <button
                        type="button"
                        onClick={onStopAudio}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono text-white bg-[#ef4444]/40 border border-[#ff6b6b] cursor-pointer"
                      >
                        <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                        Stop
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onListenMessage(msg)}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono text-[#fecaca] hover:text-white bg-white/5 hover:bg-[#ef4444]/25 border border-white/15 cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3 text-[#ff6b6b]" aria-hidden="true" />
                        Listen
                      </button>
                    )}
                    <span className="font-mono text-[9px] text-[#94a3b8] tabular-nums">{msg.timestamp}</span>
                  </div>
                )}
              </article>
            );
          })
        )}

        {isThinking && (
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#240a0e]/60 border border-[#ef4444]/25 w-fit">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff5a5a] animate-bounce" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff5a5a] animate-bounce [animation-delay:120ms]" />
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff5a5a] animate-bounce [animation-delay:240ms]" />
            <span className="font-sans text-xs text-[#fca5a5]">Thinking...</span>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Inline Notices */}
      {(error || micNotice || voiceNotice || screenNotice || screenPromptNeeded) && (
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl font-sans text-[11px] text-[#fecaca] bg-[#2a0d10]/88 border border-[#ef4444]/50">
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-mono text-white bg-[#dc2626] border border-[#ff8b8b] cursor-pointer shrink-0"
            >
              <Monitor className="w-3 h-3" aria-hidden="true" />
              SHARE
            </button>
          )}
        </div>
      )}

      {/* Sleek Minimal Inline Reply Input */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/45 border border-white/15 focus-within:border-[#ff6b6b]/70 transition-colors"
      >
        <button
          type="button"
          onClick={onToggleListen}
          aria-label={isListening ? 'Stop microphone' : 'Start microphone'}
          className={`p-1 rounded-full cursor-pointer shrink-0 ${
            isListening ? 'text-[#4ade80]' : 'text-[#fca5a5] hover:text-white'
          }`}
        >
          {isListening ? <MicOff className="w-4 h-4" aria-hidden="true" /> : <Mic className="w-4 h-4" aria-hidden="true" />}
        </button>

        <input
          id="ultron-command-input"
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={isListening ? 'Listening...' : 'Type a follow-up message...'}
          className="flex-1 min-w-0 bg-transparent font-sans text-xs text-white placeholder:text-[#94a3b8] focus:outline-none"
        />

        <button
          type="submit"
          disabled={!draft.trim() || isThinking}
          aria-label="Send message"
          className="p-1.5 rounded-full bg-[#b91c1c] hover:bg-[#dc2626] disabled:opacity-35 text-white cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
