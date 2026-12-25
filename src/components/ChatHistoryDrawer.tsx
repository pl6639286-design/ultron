import { MessageSquare, Plus, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ConversationSummary } from '../lib/memoryEngine';
import { groupConversationsByDate } from '../lib/researchTopic';

interface ChatHistoryDrawerProps {
  open: boolean;
  conversations: ConversationSummary[];
  activeConversationId: string;
  onSelectConversation: (convId: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (convId: string) => void;
  onClose: () => void;
}

export function ChatHistoryDrawer({
  open,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  onClose,
}: ChatHistoryDrawerProps) {
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? conversations.filter(
          (c) => c.title.toLowerCase().includes(q) || c.lastMessagePreview.toLowerCase().includes(q)
        )
      : conversations;
    return groupConversationsByDate(filtered);
  }, [conversations, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Chat history">
      <button
        type="button"
        aria-label="Close history"
        onClick={onClose}
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px] cursor-default"
      />

      <aside className="relative z-10 h-full w-[290px] sm:w-[320px] max-w-[88vw] bg-[#0b0507]/94 backdrop-blur-xl border-r border-white/12 shadow-[12px_0_48px_rgba(0,0,0,0.65)] flex flex-col p-3.5 gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-sans text-sm font-semibold text-white tracking-tight">Chats</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat history"
            className="p-1.5 rounded-full text-[#94a3b8] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onNewChat();
            onClose();
          }}
          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#b91c1c]/85 hover:bg-[#dc2626] border border-[#ff7a7a]/45 text-white font-sans text-xs font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          New Chat
        </button>

        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 focus-within:border-[#ff6b6b]/55">
          <Search className="w-3.5 h-3.5 text-[#94a3b8] shrink-0" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search past chats..."
            className="flex-1 min-w-0 bg-transparent font-sans text-xs text-white placeholder:text-[#64748b] focus:outline-none"
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 flex flex-col gap-4">
          {grouped.length === 0 ? (
            <div className="py-10 text-center font-sans text-xs text-[#94a3b8]">
              {conversations.length === 0
                ? 'Your previous chats will appear here.'
                : 'No matching chats found.'}
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.label} className="flex flex-col gap-1">
                <div className="px-2 pb-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[#94a3b8]">
                  {group.label}
                </div>
                {group.items.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center gap-1.5 px-2.5 py-2 rounded-xl transition-colors ${
                        isActive
                          ? 'bg-[#ef4444]/20 border border-[#ff6b6b]/40'
                          : 'border border-transparent hover:bg-white/6'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          onClose();
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                      >
                        <MessageSquare
                          className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#ff7a7a]' : 'text-[#64748b]'}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-sans text-xs text-[#f1f5f9] truncate">{conv.title}</div>
                          {conv.lastMessagePreview && (
                            <div className="font-sans text-[10px] text-[#94a3b8] truncate">
                              {conv.lastMessagePreview}
                            </div>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteConversation(conv.id)}
                        aria-label={`Delete ${conv.title}`}
                        className="p-1 rounded-lg text-[#64748b] hover:text-[#fca5a5] hover:bg-white/10 opacity-70 group-hover:opacity-100 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
