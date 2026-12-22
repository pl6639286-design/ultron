import { Brain, Cloud, History, LogOut, Plus, Search, Trash2, MessageSquare } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ConversationSummary, MemoryCategory, MemoryRecord } from '../lib/memoryEngine';

interface MemoryHistoryPanelProps {
  conversations: ConversationSummary[];
  activeConversationId: string;
  memories: MemoryRecord[];
  userEmail: string | null;
  cloudReady: boolean;
  authBusy: boolean;
  syncNotice: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSelectConversation: (convId: string) => void;
  onDeleteConversation: (convId: string) => void;
  onNewConversation: () => void;
  onAddMemory: (category: MemoryCategory, content: string) => void;
  onDeleteMemory: (memoryId: string) => void;
  onClose: () => void;
  initialTab?: 'history' | 'memory';
}

const CATEGORIES: Array<{ value: MemoryCategory; label: string }> = [
  { value: 'profile', label: 'Profile' },
  { value: 'preference', label: 'Preference' },
  { value: 'project', label: 'Project' },
  { value: 'instruction', label: 'Instruction' },
  { value: 'fact', label: 'Fact' },
];

function formatIstShort(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(new Date(ms))
      .toUpperCase();
  } catch {
    return '';
  }
}

export function MemoryHistoryPanel({
  conversations,
  activeConversationId,
  memories,
  userEmail,
  cloudReady,
  authBusy,
  syncNotice,
  onSignIn,
  onSignOut,
  onSelectConversation,
  onDeleteConversation,
  onNewConversation,
  onAddMemory,
  onDeleteMemory,
  onClose,
  initialTab = 'history',
}: MemoryHistoryPanelProps) {
  const [subTab, setSubTab] = useState<'history' | 'memory'>(initialTab);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<MemoryCategory>('fact');

  const filteredConvs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) => c.title.toLowerCase().includes(q) || c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [conversations, search]);

  const filteredMemories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return memories;
    return memories.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.key.toLowerCase().includes(q)
    );
  }, [memories, search]);

  const handleSaveMemory = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newMemoryText.trim();
    if (!cleaned) return;
    onAddMemory(newMemoryCat, cleaned);
    setNewMemoryText('');
  };

  return (
    <section
      aria-label="Chat history and long-term memory"
      className="hud-terminal hud-corner-brackets flex flex-col h-full min-h-0 p-3.5 sm:p-4 gap-3 overflow-hidden"
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#ef4444]/35 pb-2">
        <span className="font-mono text-[10px] font-semibold tracking-[0.08em] text-[#ff5a5a] truncate">
          [ MEMORY &amp; CHAT HISTORY ]
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onNewConversation}
            className="inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] text-white bg-[#ef4444]/25 hover:bg-[#ef4444]/35 border border-[#ef4444]/60 cursor-pointer"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            NEW
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 font-mono text-[10px] text-[#cbd5e1] hover:text-white border border-[#475569]/60 cursor-pointer"
          >
            CHAT
          </button>
        </div>
      </div>

      {/* Cloud Sync Row */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-2.5 py-2 border border-[#334155]/60 bg-[#080a0f] font-mono text-[10px]">
        <div className="flex items-center gap-1.5 min-w-0 text-[#cbd5e1]">
          <Cloud className={`w-3.5 h-3.5 shrink-0 ${cloudReady ? 'text-[#4ade80]' : 'text-[#fbbf24]'}`} aria-hidden="true" />
          <span className="truncate">
            {userEmail ? `Synced: ${userEmail}` : 'Local mode · Sign in to sync cloud'}
          </span>
        </div>
        {userEmail ? (
          <button
            type="button"
            onClick={onSignOut}
            disabled={authBusy}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] text-[#fecaca] hover:text-white border border-[#ef4444]/40 cursor-pointer shrink-0"
          >
            <LogOut className="w-2.5 h-2.5" aria-hidden="true" />
            SIGN OUT
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authBusy}
            className="px-2 py-0.5 text-[9px] text-white bg-[#ef4444]/25 hover:bg-[#ef4444]/35 border border-[#ef4444]/60 cursor-pointer shrink-0 disabled:opacity-50"
          >
            {authBusy ? 'OPENING...' : 'GOOGLE SYNC'}
          </button>
        )}
      </div>

      {syncNotice && (
        <div className="shrink-0 px-2.5 py-1.5 font-mono text-[10px] text-[#fde68a] bg-[#241a0b] border border-[#f59e0b]/40">
          {syncNotice}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="shrink-0 grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 font-mono text-[10px] tracking-wider border transition-colors cursor-pointer ${
            subTab === 'history'
              ? 'text-white bg-[#ef4444]/26 border-[#ff5a5a]/75'
              : 'text-[#cbd5e1] bg-[#0e1118] border-[#334155]/60 hover:border-[#ef4444]/45'
          }`}
        >
          <History className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
          HISTORY ({conversations.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('memory')}
          className={`inline-flex items-center justify-center gap-1.5 py-1.5 font-mono text-[10px] tracking-wider border transition-colors cursor-pointer ${
            subTab === 'memory'
              ? 'text-white bg-[#ef4444]/26 border-[#ff5a5a]/75'
              : 'text-[#cbd5e1] bg-[#0e1118] border-[#334155]/60 hover:border-[#ef4444]/45'
          }`}
        >
          <Brain className="w-3 h-3 text-[#ff5a5a]" aria-hidden="true" />
          MEMORY ({memories.length})
        </button>
      </div>

      {/* Search */}
      <div className="shrink-0 flex items-center gap-2 px-2.5 py-1.5 bg-[#06080c] border border-[#334155]/70">
        <Search className="w-3.5 h-3.5 text-[#94a3b8] shrink-0" aria-hidden="true" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={subTab === 'history' ? 'Search saved chats...' : 'Search saved memories...'}
          className="flex-1 min-w-0 bg-transparent font-mono text-[11px] text-[#f1f5f9] placeholder:text-[#64748b] focus:outline-none"
        />
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 flex flex-col gap-2">
        {subTab === 'history' ? (
          filteredConvs.length === 0 ? (
            <div className="py-8 text-center font-mono text-[11px] text-[#94a3b8]">
              No saved chats yet. Send a message to start building your history.
            </div>
          ) : (
            filteredConvs.map((conv) => {
              const isActive = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  className={`flex items-start justify-between gap-2 p-2.5 border transition-colors ${
                    isActive
                      ? 'bg-[#2a0f12]/90 border-[#ff5a5a]/75'
                      : 'bg-[#090c12] border-[#334155]/55 hover:border-[#ef4444]/45'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#f8fafc] truncate">
                      <MessageSquare className="w-3 h-3 text-[#ff5a5a] shrink-0" aria-hidden="true" />
                      <span className="truncate">{conv.title}</span>
                    </div>
                    {conv.lastMessagePreview && (
                      <p className="text-[10px] text-[#94a3b8] line-clamp-1 mt-0.5">
                        {conv.lastMessagePreview}
                      </p>
                    )}
                    <div className="font-mono text-[9px] text-[#64748b] mt-1 tabular-nums">
                      {conv.messageCount} msgs · {formatIstShort(conv.updatedAtMs)} IST
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteConversation(conv.id)}
                    aria-label={`Delete ${conv.title}`}
                    className="p-1 text-[#94a3b8] hover:text-[#fca5a5] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )
        ) : (
          <>
            {/* Add memory form */}
            <form onSubmit={handleSaveMemory} className="flex flex-col gap-1.5 p-2.5 border border-[#ef4444]/35 bg-[#120a0d]">
              <div className="flex items-center gap-1.5">
                <select
                  value={newMemoryCat}
                  onChange={(e) => setNewMemoryCat(e.target.value as MemoryCategory)}
                  aria-label="Memory category"
                  className="bg-[#06080c] border border-[#475569]/70 text-[#e2e8f0] font-mono text-[10px] px-2 py-1 focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newMemoryText}
                  onChange={(e) => setNewMemoryText(e.target.value)}
                  maxLength={350}
                  placeholder="Add something ULTRON should always remember..."
                  className="flex-1 min-w-0 bg-[#06080c] border border-[#475569]/70 px-2 py-1 font-mono text-[11px] text-[#f1f5f9] placeholder:text-[#64748b] focus:outline-none focus:border-[#ff4545]"
                />
                <button
                  type="submit"
                  disabled={!newMemoryText.trim()}
                  className="px-2.5 py-1 font-mono text-[10px] text-white bg-[#ef4444]/30 hover:bg-[#ef4444]/45 border border-[#ff5a5a]/70 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  SAVE
                </button>
              </div>
            </form>

            {filteredMemories.length === 0 ? (
              <div className="py-6 text-center font-mono text-[11px] text-[#94a3b8]">
                No memories yet. Share your name, city, preferences, or say &ldquo;Remember that...&rdquo; in chat.
              </div>
            ) : (
              filteredMemories.map((mem) => (
                <div
                  key={mem.id}
                  className="flex items-start justify-between gap-2 p-2.5 border border-[#334155]/55 bg-[#090c12]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[9px] text-[#ff6b6b] uppercase tracking-wider">
                      {mem.category} · {mem.source === 'auto' ? 'AUTO-LEARNED' : 'MANUAL'}
                    </div>
                    <p className="text-[11px] text-[#f1f5f9] mt-0.5 leading-snug">{mem.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMemory(mem.id)}
                    aria-label="Delete memory"
                    className="p-1 text-[#94a3b8] hover:text-[#fca5a5] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </section>
  );
}
