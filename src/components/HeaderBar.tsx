export type ActiveTab = 'conversation' | 'decision';

interface HeaderBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onNewChat: () => void;
}

export function HeaderBar({ activeTab, onSelectTab, onNewChat }: HeaderBarProps) {
  return (
    <header className="h-14 shrink-0 flex items-center justify-between gap-2 sm:gap-6 px-3 sm:px-5 border-b border-[#f4dbc6]/10 bg-[#0b090b]">
      {/* Zone 1: Single-line brand wordmark */}
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('conversation');
        }}
        className="text-sm sm:text-base font-semibold tracking-tight text-[#f5ece4] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882] rounded"
      >
        Jarvis
      </a>

      {/* Zone 2: Clean view tabs */}
      <nav aria-label="Workspace views" className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 bg-[#141012] rounded-lg border border-[#f4dbc6]/8">
        <button
          type="button"
          onClick={() => onSelectTab('conversation')}
          aria-pressed={activeTab === 'conversation'}
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882] ${
            activeTab === 'conversation'
              ? 'bg-[#241d20] text-[#fff4ea]'
              : 'text-[#b6a69a] hover:text-[#f5ece4]'
          }`}
        >
          <span className="sm:hidden">Chat</span>
          <span className="hidden sm:inline">Conversation</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectTab('decision')}
          aria-pressed={activeTab === 'decision'}
          className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2a882] ${
            activeTab === 'decision'
              ? 'bg-[#241d20] text-[#fff4ea]'
              : 'text-[#b6a69a] hover:text-[#f5ece4]'
          }`}
        >
          Decision Guard
        </button>
      </nav>

      {/* Zone 3: Single primary action */}
      <button
        type="button"
        onClick={onNewChat}
        className="px-2.5 sm:px-3.5 py-1.5 text-xs font-medium text-[#18110e] bg-[#f2a882] hover:bg-[#f6b896] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5ece4]"
      >
        <span className="sm:hidden">New</span>
        <span className="hidden sm:inline">New Chat</span>
      </button>
    </header>
  );
}
