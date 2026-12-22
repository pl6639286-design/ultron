import { Download } from 'lucide-react';
import type { ChatMessage } from '../lib/nvidiaClient';

interface SessionLogsPanelProps {
  messages: ChatMessage[];
  onExport: () => void;
  onClose: () => void;
}

export function SessionLogsPanel({ messages, onExport, onClose }: SessionLogsPanelProps) {
  return (
    <div className="hud-terminal hud-corner-brackets flex flex-col h-full min-h-0 p-4 gap-3 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#ef4444]/35 pb-2">
        <span className="font-mono text-[11px] tracking-[0.1em] text-[#ff6b6b] font-semibold">
          [ SESSION LOGS // {messages.length} ENTRIES ]
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onExport}
            disabled={messages.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] tracking-wider text-[#f8fafc] bg-[#ef4444]/20 hover:bg-[#ef4444]/30 border border-[#ef4444]/55 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            EXPORT
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 font-mono text-[10px] tracking-wider text-[#cbd5e1] hover:text-white border border-[#475569]/60 cursor-pointer"
          >
            CHAT
          </button>
        </div>
      </div>

      <pre className="flex-1 min-h-0 overflow-auto bg-[#06080c] border border-[#334155]/55 p-3 font-mono text-[11px] text-[#e2e8f0] leading-relaxed">
        {messages.length === 0
          ? '// No messages recorded yet in this session.'
          : JSON.stringify(
              messages.map((m) => ({
                role: m.role,
                timestamp: m.timestamp,
                model: m.modelUsed || undefined,
                mode: m.mode || undefined,
                content: m.content,
              })),
              null,
              2
            )}
      </pre>
    </div>
  );
}
