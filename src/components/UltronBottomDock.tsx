import { Volume2, VolumeX, Eye, Box, Network, FileText, Brain, Maximize2, RotateCcw } from 'lucide-react';
import type { VoiceOption } from './PortraitStage';

export type TerminalMode = 'chat' | 'sandbox' | 'network' | 'logs' | 'memory';
export type CoreViewMode = 'core' | 'portrait';

interface UltronBottomDockProps {
  terminalMode: TerminalMode;
  onSelectTerminalMode: (mode: TerminalMode) => void;
  coreView: CoreViewMode;
  onToggleCoreView: () => void;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  audioPopoverOpen: boolean;
  onToggleAudioPopover: () => void;
  voiceOptions: VoiceOption[];
  selectedVoiceId: string;
  onSelectVoice: (id: string) => void;
  elevenLabsConfigured: boolean;
  onNewChat: () => void;
}

export function UltronBottomDock({
  terminalMode,
  onSelectTerminalMode,
  coreView,
  onToggleCoreView,
  voiceEnabled,
  onToggleVoice,
  audioPopoverOpen,
  onToggleAudioPopover,
  voiceOptions,
  selectedVoiceId,
  onSelectVoice,
  elevenLabsConfigured,
  onNewChat,
}: UltronBottomDockProps) {
  const handleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  };

  const dockItems: Array<{
    id: string;
    label: string;
    icon: typeof Volume2;
    active: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'audio',
      label: 'AUDIO',
      icon: voiceEnabled ? Volume2 : VolumeX,
      active: audioPopoverOpen || voiceEnabled,
      onClick: onToggleAudioPopover,
    },
    {
      id: 'vision',
      label: 'VISION',
      icon: Eye,
      active: coreView === 'portrait',
      onClick: onToggleCoreView,
    },
    {
      id: 'sandbox',
      label: 'SANDBOX',
      icon: Box,
      active: terminalMode === 'sandbox',
      onClick: () => onSelectTerminalMode(terminalMode === 'sandbox' ? 'chat' : 'sandbox'),
    },
    {
      id: 'network',
      label: 'NETWORK',
      icon: Network,
      active: terminalMode === 'network',
      onClick: () => onSelectTerminalMode(terminalMode === 'network' ? 'chat' : 'network'),
    },
    {
      id: 'memory',
      label: 'MEMORY',
      icon: Brain,
      active: terminalMode === 'memory',
      onClick: () => onSelectTerminalMode(terminalMode === 'memory' ? 'chat' : 'memory'),
    },
    {
      id: 'logs',
      label: 'LOGS',
      icon: FileText,
      active: terminalMode === 'logs',
      onClick: () => onSelectTerminalMode(terminalMode === 'logs' ? 'chat' : 'logs'),
    },
  ];

  return (
    <footer className="hud-bottom-bar shrink-0 relative z-20 px-3 sm:px-5 h-[48px] flex items-center justify-between gap-2">
      {/* Left quiet label */}
      <div className="hidden lg:flex items-center gap-2 font-mono text-[10px] tracking-[0.08em] text-[#94a3b8] whitespace-nowrap shrink-0">
        <span>SYSTEM LOG // SYNAPSE COGNITIVE WORKSTATION</span>
      </div>

      {/* Center beveled dock */}
      <div className="relative mx-auto lg:mx-0 flex items-center gap-1 sm:gap-1.5 border border-[#334155]/70 bg-[#0d1118] px-1.5 sm:px-3 py-1">
        {/* Audio popover for manual ElevenLabs voice selection */}
        {audioPopoverOpen && (
          <div className="absolute bottom-[46px] left-0 w-[260px] hud-panel p-3 flex flex-col gap-2.5 z-40">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] font-bold tracking-[0.1em] text-[#f1f5f9] uppercase">
                ElevenLabs Audio
              </span>
              <span className="font-mono text-[9px] text-[#94a3b8]">
                {elevenLabsConfigured ? 'READY' : 'NOT SET'}
              </span>
            </div>

            <p className="text-[11px] text-[#94a3b8] leading-snug">
              Browser voice is disabled. Audio plays only via ElevenLabs when you tap <strong className="text-[#f8fafc]">Listen</strong> or enable auto-voice.
            </p>

            {voiceOptions.length > 0 && (
              <label className="flex flex-col gap-1 text-[10px] text-[#cbd5e1]">
                <span className="font-mono uppercase tracking-wider text-[#94a3b8]">Voice</span>
                <select
                  value={selectedVoiceId}
                  onChange={(e) => onSelectVoice(e.target.value)}
                  aria-label="ElevenLabs voice"
                  className="bg-[#06080c] border border-[#475569]/70 text-[#f1f5f9] text-xs px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ff4545]"
                >
                  {voiceOptions.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={voiceEnabled}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-mono tracking-wider border transition-colors cursor-pointer ${
                voiceEnabled
                  ? 'bg-[#ef4444]/22 text-[#fecaca] border-[#ef4444]/60'
                  : 'bg-[#11151d] text-[#cbd5e1] border-[#334155] hover:border-[#ef4444]/50'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" aria-hidden="true" /> : <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />}
              {voiceEnabled ? 'AUTO-VOICE ON' : 'AUTO-VOICE OFF'}
            </button>
          </div>
        )}

        {dockItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-pressed={item.active}
              className={`inline-flex items-center gap-1.5 px-2 sm:px-3 py-1.5 font-mono text-[10px] sm:text-[11px] tracking-[0.08em] border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ff4545] ${
                item.active
                  ? 'text-white bg-[#ef4444]/22 border-[#ef4444]/70'
                  : 'text-[#cbd5e1] hover:text-white bg-transparent border-transparent hover:bg-[#1e2430]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[#ff5757]" aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right utility actions */}
      <div className="hidden sm:flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onNewChat}
          title="New session"
          aria-label="New session"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[10px] tracking-wider text-[#cbd5e1] hover:text-white border border-[#334155]/60 hover:border-[#ef4444]/60 bg-[#0d1118] transition-colors whitespace-nowrap cursor-pointer"
        >
          <RotateCcw className="w-3 h-3 text-[#ff5757]" aria-hidden="true" />
          <span className="hidden xl:inline">RESET</span>
        </button>
        <button
          type="button"
          onClick={handleFullscreen}
          title="Toggle fullscreen"
          aria-label="Toggle fullscreen"
          className="inline-flex items-center justify-center p-1.5 text-[#cbd5e1] hover:text-white border border-[#334155]/60 hover:border-[#ef4444]/60 bg-[#0d1118] transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}
