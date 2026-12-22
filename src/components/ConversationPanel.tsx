import { Mic, MicOff, Send, Volume2, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../lib/nvidiaClient';

interface ConversationPanelProps {
  messages: ChatMessage[];
  streamingMessageId: string | null;
  streamingText: string;
  playingMessageId: string | null;
  isThinking: boolean;
  isListening: boolean;
  micNotice: string | null;
  error: string | null;
  onSendMessage: (text: string) => void;
  onToggleListen: () => void;
  onListenMessage: (message: ChatMessage) => void;
  onStopAudio: () => void;
}

const STARTER_PROMPTS = [
  'Hi! How are you?',
  'Check if overwriting the approved report is safe',
  'Give me one quick productivity tip',
];

export function ConversationPanel({
  messages,
  streamingMessageId,
  streamingText,
  playingMessageId,
  isThinking,
  isListening,
  micNotice,
  error,
  onSendMessage,
  onToggleListen,
  onListenMessage,
  onStopAudio,
}: ConversationPanelProps) {
  const [draft, setDraft] = useState('');
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, streamingText, isThinking]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = draft.trim();
    if (!text || isThinking) return;
    setDraft('');
    onSendMessage(text);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0d0a0c]">
      {/* Scrollable messages (top sub-header bar removed as requested) */}
      <div
        role="log"
        aria-live="polite"
        aria-label="Conversation history"
        className="flex-1 min-h-0 overflow-y-auto px-5 py-5 flex flex-col gap-5"
      >
        {messages.length === 0 ? (
          <div className="my-auto mx-auto w-full max-w-lg flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <h1 className="text-lg font-semibold text-[#f5ece4] tracking-tight">
                Talk naturally with Jarvis
              </h1>
              <p className="text-sm text-[#b6a69a] leading-relaxed">
                Replies stay short and appear word by word. Tap{' '}
                <strong className="font-medium text-[#e7d8cc]">Listen</strong> on any reply whenever
                you want to hear it spoken—no voice credits are spent automatically.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt)}
                  className="text-left px-3.5 py-2.5 text-sm text-[#e7d8cc] bg-[#141012] hover:bg-[#1e181b] border border-[#f4dbc6]/10 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882]"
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

            return (
              <article
                key={msg.id}
                className={`flex flex-col gap-1.5 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-[#9c8c80]">
                  <span>{msg.role === 'user' ? 'You' : 'Jarvis'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{msg.timestamp}</span>
                </div>

                <div
                  className={`max-w-[88%] px-4 py-3 rounded-lg text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#211a1d] text-[#fff4ea] border border-[#f4dbc6]/12'
                      : 'bg-[#141113] text-[#efe3d8] border border-[#f4dbc6]/8'
                  }`}
                >
                  <p className="whitespace-pre-wrap">
                    {visibleText}
                    {isStreaming && (
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[#f2a882] animate-pulse"
                      />
                    )}
                  </p>
                </div>

                {/* On-demand voice control only — notice/preview spans removed */}
                {msg.role === 'assistant' && !isStreaming && (
                  <div className="flex items-center gap-3 text-xs pt-0.5">
                    {isPlaying ? (
                      <button
                        type="button"
                        onClick={onStopAudio}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#ffd7c2] bg-[#f2a882]/18 border border-[#f2a882]/40 rounded-md hover:bg-[#f2a882]/26 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882]"
                      >
                        <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                        Stop
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onListenMessage(msg)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#d8c7ba] hover:text-[#fff4ea] bg-[#161214] hover:bg-[#221c20] border border-[#f4dbc6]/12 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882]"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-[#f2a882]" aria-hidden="true" />
                        Listen
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}

        {isThinking && (
          <div className="flex flex-col gap-1.5 items-start">
            <span className="text-xs text-[#9c8c80]">Jarvis</span>
            <div className="px-4 py-3 rounded-lg bg-[#141113] border border-[#f4dbc6]/8 text-sm text-[#c7b5a6]">
              Thinking…
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Inline notices */}
      {(error || micNotice) && (
        <div className="shrink-0 px-5 py-2 border-t border-[#f4dbc6]/10 bg-[#181113] text-xs text-[#fca5a5]">
          {error || micNotice}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-[#f4dbc6]/10 bg-[#0b090b] p-4 flex flex-col gap-2.5"
      >
        <label htmlFor="jarvis-chat-input" className="sr-only">
          Message Jarvis
        </label>
        <textarea
          id="jarvis-chat-input"
          ref={inputRef}
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={isListening ? 'Listening to your voice…' : 'Type or speak to Jarvis…'}
          className="w-full resize-none bg-[#151114] border border-[#f4dbc6]/14 focus:border-[#f2a882]/60 rounded-md px-3.5 py-2.5 text-sm text-[#f5ece4] placeholder:text-[#8d7d72] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#f2a882]"
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onToggleListen}
            aria-pressed={isListening}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882] ${
              isListening
                ? 'bg-[#f2a882]/20 text-[#ffd7c2] border-[#f2a882]/50'
                : 'bg-[#171315] text-[#e7d8cc] border-[#f4dbc6]/14 hover:bg-[#221c20]'
            }`}
          >
            {isListening ? (
              <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-[#f2a882]" aria-hidden="true" />
            )}
            {isListening ? 'Stop mic' : 'Speak'}
          </button>

          <button
            type="submit"
            disabled={!draft.trim() || isThinking}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#18110e] bg-[#f2a882] hover:bg-[#f6b896] disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5ece4]"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
