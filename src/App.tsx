import type { User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AutomationPanel } from './components/AutomationPanel';
import { ChatHistoryDrawer } from './components/ChatHistoryDrawer';
import { DynamicIslandHUD, type IslandTab } from './components/DynamicIslandHUD';
import {
  type AiProviderPref,
  type WorkspacePanelMode,
} from './components/CognitiveCoreView';
import { DecisionGuardPanel } from './components/DecisionGuardPanel';
import { HandGesturePanel } from './components/HandGesturePanel';
import {
  DEFAULT_OLLAMA_URL,
  chatWithLocalOllama,
  pickPreferredLlamaModel,
  probeLocalOllama,
} from './lib/llamaClient';
import { MemoryHistoryPanel } from './components/MemoryHistoryPanel';
import { NetworkStatusPanel } from './components/NetworkStatusPanel';
import { PortraitStage } from './components/PortraitStage';
import { ResearchModeView, type ThinkingLevel } from './components/ResearchModeView';
import { SessionLogsPanel } from './components/SessionLogsPanel';
import { SystemSideDrawer } from './components/SystemSideDrawer';
import { UltronTerminalPanel } from './components/UltronTerminalPanel';
import {
  buildModeConfirmationReply,
  buildResearchModeReply,
  buildScreenNotSharedReply,
  detectModeCommand,
  detectResearchModeCommand,
  isScreenQuery,
  type AssistantMode,
} from './lib/assistantMode';
import {
  DEFAULT_LOCAL_BRIDGE_URL,
  normalizeBridgeUrl,
  parseAutomationCommand,
  type AutomationPlan,
} from './lib/automation';
import type { AvatarMood, AvatarPhase } from './lib/faceRig';
import { auth, authedFetch, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  extractMemoriesFromMessage,
  makeConversationTitle,
  mergeExtractedMemories,
  normalizeMemoryKey,
  selectRelevantMemories,
  type ConversationSummary,
  type MemoryCategory,
  type MemoryRecord,
} from './lib/memoryEngine';
import {
  deleteCloudConversation,
  deleteCloudMemory,
  deleteLocalConversation,
  listCloudConversations,
  listCloudMemories,
  loadCloudMessages,
  loadLocalConversationMessages,
  loadLocalConversations,
  loadLocalMemories,
  persistMessageTurnCloud,
  saveLocalConversationMessages,
  saveLocalConversations,
  saveLocalMemories,
  upsertCloudMemory,
} from './lib/memoryStore';
import {
  DEFAULT_CHAT_MODEL,
  type ChatMessage,
  type ParsedDecisionSummary,
} from './lib/nvidiaClient';

const STORAGE_KEY = 'jarvis_live_messages_v1';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((event: {
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & {
            isFinal?: boolean;
          }
        >;
      }) => void)
    | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function formatClock(date: Date): string {
  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .toUpperCase()} IST`;
}

export default function App() {
  const [uiMode, setUiMode] = useState<'core' | 'research'>('core');
  const [terminalMode, setTerminalMode] = useState<WorkspacePanelMode>('chat');
  const [memoryPanelTab, setMemoryPanelTab] = useState<'history' | 'memory'>('history');
  const [projectionOn, setProjectionOn] = useState(true);
  const [projectionOpen, setProjectionOpen] = useState(false);
  const [projectionBurstKey, setProjectionBurstKey] = useState(0);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [systemDrawerOpen, setSystemDrawerOpen] = useState(false);
  const [handControlOpen, setHandControlOpen] = useState(false);
  const [islandExpanded, setIslandExpanded] = useState(false);
  const [islandTab, setIslandTab] = useState<IslandTab>('chat');
  const [useLocalLlama, setUseLocalLlama] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('ultron_use_local_llama') === '1';
    } catch {
      return false;
    }
  });
  const [ollamaUrl, setOllamaUrl] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ultron_ollama_url') || DEFAULT_OLLAMA_URL;
    } catch {
      return DEFAULT_OLLAMA_URL;
    }
  });
  const [localLlamaModel, setLocalLlamaModel] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ultron_local_llama_model') || '';
    } catch {
      return '';
    }
  });
  const [providerPref, setProviderPref] = useState<AiProviderPref>('auto');
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>('low');
  const [bridgeStatus, setBridgeStatus] = useState<'offline' | 'online' | 'checking'>('offline');
  const [activePlan, setActivePlan] = useState<AutomationPlan | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady] = useState(true);
  const [accessAllowed, setAccessAllowed] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>(() =>
    loadLocalConversations()
  );
  // Always start on a fresh New Chat when reopening the app (like ChatGPT); past chats stay in History Drawer
  const [activeConversationId, setActiveConversationId] = useState<string>(
    () => `conv-${Date.now()}`
  );
  const [memories, setMemories] = useState<MemoryRecord[]>(() => loadLocalMemories());

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [phase, setPhase] = useState<AvatarPhase>('idle');
  const [mood, setMood] = useState<AvatarMood>('warm');
  const [speakingText, setSpeakingText] = useState('');
  const [subtitle, setSubtitle] = useState('');
  // Chat Mode (text-only) by default; switch to Talk Mode by voice/text ("talk mode" / "baat karo") or button
  const [assistantMode, setAssistantMode] = useState<AssistantMode>('chat');
  const voiceEnabled = assistantMode === 'talk';
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenPreviewUrl, setScreenPreviewUrl] = useState<string | null>(null);
  const [screenPromptNeeded, setScreenPromptNeeded] = useState(false);
  const [screenNotice, setScreenNotice] = useState<string | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [nvidiaConfigured, setNvidiaConfigured] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [elevenLabsConfigured, setElevenLabsConfigured] = useState(false);
  const [voiceOptions, setVoiceOptions] = useState<
    Array<{ id: string; name: string; category?: string; accent?: string; gender?: string }>
  >([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState('');
  const [activeModel, setActiveModel] = useState<string>(DEFAULT_CHAT_MODEL);
  const [latestDecision, setLatestDecision] = useState<ParsedDecisionSummary | null>(null);
  const [decisionHistory, setDecisionHistory] = useState<number[]>([86, 84, 88, 86]);
  const [latencyHistory, setLatencyHistory] = useState<number[]>([]);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [cacheSize, setCacheSize] = useState(0);
  const [sessionStartMs] = useState(() => Date.now());

  // Word-by-word reveal state
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);

  const boundaryPulseRef = useRef(0);
  const audioLevelRef = useRef(0);
  const audioPlayingRef = useRef(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const meterRafRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const revealTimerRef = useRef<number>(0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenPreviewTimerRef = useRef<number>(0);
  const talkLoopActiveRef = useRef(false);
  const wakeWordActiveRef = useRef(false);
  const wakeRecognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const wakeRestartTimerRef = useRef<number>(0);
  const isListeningRef = useRef(false);
  const isThinkingRef = useRef(false);
  const autoMicTimerRef = useRef<number>(0);
  const silenceRetriesRef = useRef(0);
  const lastVoiceRef = useRef<{ text: string; atMs: number }>({ text: '', atMs: 0 });
  const startMicRef = useRef<() => void>(() => undefined);
  const sendMessageRef = useRef<(text: string, options?: { forceScreen?: boolean }) => Promise<void>>(
    async () => undefined
  );

  // Firebase authentication gate removed per user request — open straight into local workspace.
  // Past chats and long-term memories persist automatically in browser localStorage.

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-40)));
      if (activeConversationId && messages.length > 0) {
        saveLocalConversationMessages(activeConversationId, messages);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [activeConversationId, messages]);

  useEffect(() => {
    saveLocalConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveLocalMemories(memories);
  }, [memories]);

  useEffect(() => {
    try {
      window.localStorage.setItem('ultron_use_local_llama', useLocalLlama ? '1' : '0');
      window.localStorage.setItem('ultron_ollama_url', ollamaUrl);
      window.localStorage.setItem('ultron_local_llama_model', localLlamaModel);
    } catch {
      // ignore storage errors
    }
  }, [localLlamaModel, ollamaUrl, useLocalLlama]);

  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => res.json())
      .then(
        (data: {
          configured?: boolean;
          nvidiaConfigured?: boolean;
          geminiConfigured?: boolean;
          elevenLabsConfigured?: boolean;
          chatModel?: string;
        }) => {
          if (!active) return;
          setConfigured(Boolean(data.configured));
          setNvidiaConfigured(Boolean(data.nvidiaConfigured));
          setGeminiConfigured(Boolean(data.geminiConfigured));
          if (data.chatModel) setActiveModel(data.chatModel);
          setElevenLabsConfigured(Boolean(data.elevenLabsConfigured));
        }
      )
      .catch(() => {
        if (active) setConfigured(false);
      });
    return () => {
      active = false;
    };
  }, [accessAllowed]);

  // Load ElevenLabs voice options only after user sign-in & allowlist check pass
  useEffect(() => {
    if (!accessAllowed || !elevenLabsConfigured) return;
    let active = true;
    authedFetch('/api/voices')
      .then((vr) => (vr.ok ? vr.json() : null))
      .then(
        (
          vd: {
            voices?: Array<{ id: string; name: string; category?: string; accent?: string; gender?: string }>;
          } | null
        ) => {
          if (!active || !vd || !Array.isArray(vd.voices) || vd.voices.length === 0) return;
          setVoiceOptions(vd.voices);
          const preferred =
            vd.voices.find((v) => /sarah|rachel|aria|bella|female/i.test(`${v.name} ${v.gender || ''}`)) ||
            vd.voices[0];
          setSelectedVoiceId(preferred.id);
        }
      )
      .catch(() => {
        // Keep default voice id on server
      });
    return () => {
      active = false;
    };
  }, [accessAllowed, elevenLabsConfigured]);

  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      if (revealTimerRef.current) window.clearTimeout(revealTimerRef.current);
      if (autoMicTimerRef.current) window.clearTimeout(autoMicTimerRef.current);
      if (screenPreviewTimerRef.current) window.clearInterval(screenPreviewTimerRef.current);
      if (ttsAbortRef.current) ttsAbortRef.current.abort();
      if (screenStreamRef.current) {
        for (const track of screenStreamRef.current.getTracks()) track.stop();
        screenStreamRef.current = null;
      }
      for (const url of cache.values()) URL.revokeObjectURL(url);
      cache.clear();
    };
  }, []);

  const captureScreenFrame = useCallback((maxWidth = 1024, quality = 0.72): string | null => {
    const video = screenVideoRef.current;
    if (!video || !screenStreamRef.current || video.readyState < 2 || !video.videoWidth) {
      return null;
    }
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    try {
      return canvas.toDataURL('image/jpeg', quality);
    } catch {
      return null;
    }
  }, []);

  const stopScreenShare = useCallback(() => {
    if (screenPreviewTimerRef.current) {
      window.clearInterval(screenPreviewTimerRef.current);
      screenPreviewTimerRef.current = 0;
    }
    if (screenStreamRef.current) {
      for (const track of screenStreamRef.current.getTracks()) {
        track.stop();
      }
      screenStreamRef.current = null;
    }
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = null;
    }
    setIsScreenSharing(false);
    setScreenPreviewUrl(null);
  }, []);

  const handleToggleScreenShare = useCallback(async () => {
    setScreenNotice(null);
    if (isScreenSharing) {
      stopScreenShare();
      return;
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setScreenNotice('Screen sharing is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 5, max: 10 } },
        audio: false,
      });
      screenStreamRef.current = stream;
      const video = screenVideoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }

      const [track] = stream.getVideoTracks();
      if (track) {
        track.addEventListener('ended', () => {
          stopScreenShare();
        });
      }

      setIsScreenSharing(true);
      setScreenPromptNeeded(false);

      const updateThumb = () => {
        const frame = captureScreenFrame(320, 0.55);
        if (frame) setScreenPreviewUrl(frame);
      };
      window.setTimeout(updateThumb, 260);
      screenPreviewTimerRef.current = window.setInterval(updateThumb, 2500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setScreenNotice(
        /denied|cancel|abort/i.test(msg)
          ? 'Screen share cancelled. Click SCREEN anytime to share.'
          : 'Could not start screen sharing in this browser.'
      );
      stopScreenShare();
    }
  }, [captureScreenFrame, isScreenSharing, stopScreenShare]);

  const stopReveal = useCallback(() => {
    if (revealTimerRef.current) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = 0;
    }
    setStreamingMessageId(null);
    setStreamingText('');
  }, []);

  const stopSpeech = useCallback(() => {
    if (autoMicTimerRef.current) {
      window.clearTimeout(autoMicTimerRef.current);
      autoMicTimerRef.current = 0;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = 0;
    }
    audioPlayingRef.current = false;
    audioLevelRef.current = 0;
    setPlayingMessageId(null);

    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {
        // Ignore cleanup errors
      }
      activeAudioRef.current = null;
    }
    setPhase((prev) => (prev === 'speaking' ? 'idle' : prev));
  }, []);

  const playAudioUrl = useCallback(
    async (url: string, text: string, messageId?: string) => {
      const audio = new Audio(url);
      activeAudioRef.current = audio;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      let analyser: AnalyserNode | null = null;
      let timeData: Uint8Array<ArrayBuffer> | null = null;
      if (AudioCtx) {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => undefined);
        }
        const source = ctx.createMediaElementSource(audio);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        timeData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      }

      const tickLevel = () => {
        if (!audioPlayingRef.current) return;
        if (analyser && timeData) {
          analyser.getByteTimeDomainData(timeData);
          let sum = 0;
          for (let i = 0; i < timeData.length; i += 1) {
            const centered = (timeData[i] - 128) / 128;
            sum += centered * centered;
          }
          const rms = Math.sqrt(sum / timeData.length);
          audioLevelRef.current = Math.min(1, rms * 3.8);
        }
        meterRafRef.current = requestAnimationFrame(tickLevel);
      };

      audio.onplay = () => {
        if (messageId) setPlayingMessageId(messageId);
        setPhase('speaking');
        setSpeakingText(text);
        setSubtitle(text);
        if (analyser) {
          audioPlayingRef.current = true;
          meterRafRef.current = requestAnimationFrame(tickLevel);
        }
      };
      audio.onended = () => {
        stopSpeech();
        // Hands-free real-time call loop: automatically reopen mic after ULTRON finishes speaking
        if (talkLoopActiveRef.current) {
          silenceRetriesRef.current = 0;
          if (autoMicTimerRef.current) window.clearTimeout(autoMicTimerRef.current);
          autoMicTimerRef.current = window.setTimeout(() => {
            autoMicTimerRef.current = 0;
            if (talkLoopActiveRef.current) {
              startMicRef.current();
            }
          }, 300);
        }
      };
      audio.onerror = () => {
        stopSpeech();
        setVoiceNotice('ElevenLabs audio playback failed. No browser voice fallback is used.');
      };

      await audio.play();
    },
    [stopSpeech]
  );

  // ElevenLabs-only on-demand voice playback (browser SpeechSynthesis completely removed)
  const speakOnDemand = useCallback(
    (text: string, nextMood: AvatarMood = 'warm', messageId?: string) => {
      stopSpeech();
      setVoiceNotice(null);
      setMood(nextMood);
      setSubtitle(text);
      setSpeakingText(text);

      const cacheKey = messageId ? `${messageId}:${selectedVoiceId || 'default'}` : '';
      if (cacheKey && audioCacheRef.current.has(cacheKey)) {
        const cachedUrl = audioCacheRef.current.get(cacheKey)!;
        void playAudioUrl(cachedUrl, text, messageId).catch(() => {
          stopSpeech();
          setVoiceNotice('Could not play cached ElevenLabs audio.');
        });
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      if (messageId) setPlayingMessageId(messageId);
      setPhase('speaking');
      boundaryPulseRef.current = 0.6;

      void (async () => {
        try {
          const response = await authedFetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text,
              voiceId: selectedVoiceId || undefined,
            }),
            signal: controller.signal,
          });

          if (controller.signal.aborted) return;

          if (!response.ok) {
            let errMsg = `ElevenLabs TTS unavailable (${response.status}).`;
            try {
              const errData = (await response.json()) as { error?: string };
              if (errData.error) errMsg = errData.error;
            } catch {
              // keep default message
            }
            stopSpeech();
            setVoiceNotice(errMsg);
            return;
          }

          const blob = await response.blob();
          if (controller.signal.aborted) return;

          const url = URL.createObjectURL(blob);
          if (cacheKey) {
            audioCacheRef.current.set(cacheKey, url);
            setCacheSize(audioCacheRef.current.size);
          }

          await playAudioUrl(url, text, messageId);
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
          stopSpeech();
          setVoiceNotice('Unable to reach ElevenLabs voice API.');
        }
      })();
    },
    [playAudioUrl, selectedVoiceId, stopSpeech]
  );

  // Smooth word-by-word text reveal (in Talk Mode, audio starts IMMEDIATELY alongside text!)
  const revealReplyWordByWord = useCallback(
    (msg: ChatMessage, speakImmediately: boolean) => {
      stopReveal();
      const fullText = msg.content.trim();
      const tokens = fullText.match(/\r?\n|\S+/g) ?? [];
      const nextMood = msg.decision?.tone ?? 'warm';
      setMood(nextMood);

      if (tokens.length === 0) {
        setPhase('idle');
        return;
      }

      setStreamingMessageId(msg.id);
      setStreamingText('');
      setSpeakingText(fullText);
      setPhase('speaking');

      // In live Talk Mode, fire ElevenLabs voice immediately with ZERO delay before speaking
      if (speakImmediately) {
        speakOnDemand(fullText, nextMood, msg.id);
      }

      let index = 0;

      const buildPartial = (slice: string[]) => {
        let out = '';
        for (const tok of slice) {
          if (tok === '\n' || tok === '\r\n') {
            out += '\n';
          } else {
            if (out && !out.endsWith('\n')) out += ' ';
            out += tok;
          }
        }
        return out;
      };

      const step = () => {
        const isNewline = tokens[index] === '\n' || tokens[index] === '\r\n';
        const burst = isNewline ? 1 : (tokens[index]?.length ?? 0) <= 3 && tokens[index + 1] !== '\n' && tokens[index + 1] !== '\r\n' ? 2 : 1;
        index = Math.min(tokens.length, index + burst);
        const partial = buildPartial(tokens.slice(0, index));
        setStreamingText(partial);
        setSubtitle(partial.replace(/\n+/g, ' '));
        boundaryPulseRef.current = 0.85;

        if (index >= tokens.length) {
          revealTimerRef.current = 0;
          setStreamingMessageId(null);
          setStreamingText('');
          if (!speakImmediately && !audioPlayingRef.current && !ttsAbortRef.current) {
            setPhase('idle');
          }
          return;
        }

        const lastToken = tokens[index - 1] || '';
        const delayMs =
          lastToken === '\n' || lastToken === '\r\n'
            ? 140
            : /[.!?]$/.test(lastToken)
              ? 200
              : /[,;:—]$/.test(lastToken)
                ? 135
                : 80;

        revealTimerRef.current = window.setTimeout(step, delayMs);
      };

      revealTimerRef.current = window.setTimeout(step, 50);
    },
    [speakOnDemand, stopReveal]
  );

  const handleSendMessage = useCallback(
    async (text: string, options?: { forceScreen?: boolean }) => {
      const cleaned = text.trim();
      if (!cleaned) return;

      setTerminalMode('chat');
      setProjectionOpen(true);
      setProjectionBurstKey((k) => k + 1);
      stopSpeech();
      stopReveal();
      setError(null);
      setMicNotice(null);
      setVoiceNotice(null);
      setScreenNotice(null);

      // Detect Chat Mode / Talk Mode voice or text commands
      const modeCmd = detectModeCommand(cleaned);
      const effectiveMode: AssistantMode = modeCmd.targetMode ?? assistantMode;
      const shouldSpeakReply = effectiveMode === 'talk';
      if (modeCmd.targetMode && modeCmd.targetMode !== assistantMode) {
        setAssistantMode(modeCmd.targetMode);
      }
      talkLoopActiveRef.current = effectiveMode === 'talk';
      if (effectiveMode === 'chat') {
        silenceRetriesRef.current = 0;
        if (autoMicTimerRef.current) {
          window.clearTimeout(autoMicTimerRef.current);
          autoMicTimerRef.current = 0;
        }
      }

      const convId = activeConversationId || `conv-${Date.now()}`;
      if (!activeConversationId) setActiveConversationId(convId);

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: cleaned,
        timestamp: formatClock(new Date()),
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      const firstUserText = nextHistory.find((m) => m.role === 'user')?.content || cleaned;

      // Update local conversation index immediately
      setConversations((prev) => {
        const exists = prev.find((c) => c.id === convId);
        const updated: ConversationSummary = {
          id: convId,
          title: exists?.title || makeConversationTitle(firstUserText),
          lastMessagePreview: cleaned.slice(0, 180),
          messageCount: nextHistory.length,
          updatedAtMs: Date.now(),
        };
        return [updated, ...prev.filter((c) => c.id !== convId)].slice(0, 50);
      });

      if (user?.emailVerified) {
        void persistMessageTurnCloud(
          user.uid,
          convId,
          firstUserText,
          userMsg,
          nextHistory.length
        ).catch(() => undefined);
      }

      const appendInstantReply = (replyText: string) => {
        const assistantMsg: ChatMessage = {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          content: replyText,
          timestamp: formatClock(new Date()),
          mode: 'live',
          modelUsed: activeModel,
        };
        const finalCount = nextHistory.length + 1;
        setMessages((prev) => [...prev, assistantMsg]);
        setConversations((prev) => {
          const exists = prev.find((c) => c.id === convId);
          const updated: ConversationSummary = {
            id: convId,
            title: exists?.title || makeConversationTitle(firstUserText),
            lastMessagePreview: replyText.slice(0, 180),
            messageCount: finalCount,
            updatedAtMs: Date.now(),
          };
          return [updated, ...prev.filter((c) => c.id !== convId)].slice(0, 50);
        });
        if (user?.emailVerified) {
          void persistMessageTurnCloud(
            user.uid,
            convId,
            firstUserText,
            assistantMsg,
            finalCount
          ).catch(() => undefined);
        }
        revealReplyWordByWord(assistantMsg, shouldSpeakReply);
      };

      // Detect Hand Gesture Control voice/chat commands ("hand control on", "gesture mode", "hath se control")
      const lowerClean = cleaned.toLowerCase();
      if (/\b(hand\s*control|hand\s*gesture|gesture\s*(?:mode|control)|hand\s*sign|hath\s*se\s*control)\b/i.test(lowerClean)) {
        const wantsOff = /\b(off|stop|band|close|disable|hatao)\b/i.test(lowerClean);
        setHandControlOpen(!wantsOff);
        appendInstantReply(
          wantsOff
            ? 'Hand Control band kar diya.'
            : 'Hand Gesture Control ON ho gaya! Dono haath door/paas karke Chrome zoom karein, 4–5 ungli right/left se tab badlein, 2 ungli hold se New Tab, aur mutthi hold se Chrome chhota karein.'
        );
        return;
      }

      // Detect Research Mode / Normal Core Mode voice or text commands ("research mode on karo", "normal mode")
      const researchCmd = detectResearchModeCommand(cleaned);
      if (researchCmd.targetUiMode) {
        setUiMode(researchCmd.targetUiMode);
        setProjectionOpen(true);
        setProjectionBurstKey((k) => k + 1);
        if (researchCmd.isPureSwitch) {
          appendInstantReply(buildResearchModeReply(researchCmd.targetUiMode, cleaned));
          return;
        }
      }

      // Pure mode switch command -> confirm instantly without spending chat tokens
      if (modeCmd.targetMode && modeCmd.isPureSwitch) {
        appendInstantReply(buildModeConfirmationReply(modeCmd.targetMode, cleaned));
        return;
      }

      const promptToSend = modeCmd.targetMode
        ? modeCmd.remainder || cleaned
        : researchCmd.targetUiMode
          ? researchCmd.remainder || cleaned
          : cleaned;
      const wantsScreen = Boolean(options?.forceScreen || isScreenQuery(promptToSend));

      // Detect direct desktop/file/app automation intents ("Chrome open karo", "youtube open kro", "click 640, 360", etc.)
      const autoPlan = parseAutomationCommand(promptToSend);
      const isPureScreenshotRequest =
        autoPlan.intentDetected &&
        autoPlan.actions.length > 0 &&
        autoPlan.actions.every((a) => a.type === 'screenshot');
      let hasPairedBridge = false;
      try {
        hasPairedBridge = Boolean(
          (window.sessionStorage.getItem('ultron_pc_bridge_token') || '').trim() &&
            normalizeBridgeUrl(window.sessionStorage.getItem('ultron_pc_bridge_url') || DEFAULT_LOCAL_BRIDGE_URL)
        );
      } catch {
        hasPairedBridge = false;
      }
      const isYouTubeSearchOnly =
        autoPlan.intentDetected &&
        autoPlan.actions.length === 1 &&
        autoPlan.actions[0].type === 'open_url' &&
        Boolean(autoPlan.actions[0].url?.includes('youtube.com/results'));

      if (
        autoPlan.intentDetected &&
        autoPlan.actions.length > 0 &&
        !(isPureScreenshotRequest && wantsScreen) &&
        !(isYouTubeSearchOnly && hasPairedBridge)
      ) {
        setActivePlan(autoPlan);

        let savedToken = '';
        let savedUrl = DEFAULT_LOCAL_BRIDGE_URL;
        try {
          savedToken = (window.sessionStorage.getItem('ultron_pc_bridge_token') || '').trim();
          savedUrl = (window.sessionStorage.getItem('ultron_pc_bridge_url') || DEFAULT_LOCAL_BRIDGE_URL).trim();
        } catch {
          // ignore storage access issues
        }
        const safeOrigin = normalizeBridgeUrl(savedUrl);

        if (savedToken && safeOrigin) {
          const executableActions = autoPlan.actions.filter(
            (a) => a.type !== 'screenshot' && !(a.type === 'open_file' && !a.target)
          );
          if (executableActions.length > 0) {
            const needsTerminalConfirm = executableActions.some(
              (a) =>
                a.type === 'click' ||
                a.type === 'type' ||
                a.type === 'hotkey' ||
                (a.type === 'open_file' && Boolean(a.target))
            );
            setIsThinking(true);
            setPhase('thinking');
            setSubtitle(
              needsTerminalConfirm
                ? 'Executing on local PC bridge (sensitive actions prompt in PowerShell)...'
                : 'Executing on local PC bridge...'
            );
            const results: string[] = [];
            let anyFailure = false;
            try {
              for (let i = 0; i < executableActions.length; i++) {
                const action = executableActions[i];
                if (i > 0 && executableActions[i - 1].type === 'open_app' && action.type === 'type') {
                  await new Promise((resolve) => window.setTimeout(resolve, 2400));
                } else if (i > 0 && executableActions[i - 1].type === 'focus_app') {
                  await new Promise((resolve) => window.setTimeout(resolve, 220));
                }
                const res = await fetch(`${safeOrigin}/execute`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${savedToken}`,
                  },
                  body: JSON.stringify(action),
                });
                const data = (await res.json().catch(() => ({}))) as {
                  ok?: boolean;
                  message?: string;
                  error?: string;
                };
                if (res.ok && data.ok) {
                  setBridgeStatus('online');
                  results.push(data.message || `Executed: ${action.label}`);
                } else {
                  anyFailure = true;
                  results.push(data.error || data.message || `Failed: ${action.label}`);
                }
              }
            } catch {
              anyFailure = true;
              setBridgeStatus('offline');
              results.push(
                'Could not reach local PC bridge (127.0.0.1:8787). Make sure ultron_pc_agent.py is running.'
              );
            } finally {
              setIsThinking(false);
              setPhase('idle');
            }

            if (anyFailure) {
              setTerminalMode('automation');
              setProjectionOpen(true);
              setProjectionBurstKey((k) => k + 1);
            }
            appendInstantReply(
              `${anyFailure ? 'PC Bridge issue:' : 'Done on your PC:'}\n${results.join('\n')}`
            );
            return;
          }
        }

        setTerminalMode('automation');
        setProjectionOpen(true);
        setProjectionBurstKey((k) => k + 1);
        const note = autoPlan.needsFilePicker
          ? 'Automation Hub opened with this action! Click "Pick Local File" to choose a file safely.'
          : savedToken
            ? 'Automation Hub opened with this action ready — click "Run on PC" or "Open in Browser".'
            : 'Automation Hub opened with this action ready! For direct PC launch/mouse/keyboard, click "PC Bridge Setup", paste your Session Token, and click "Run on PC" (or click "Open in Browser" for web apps like YouTube).';
        appendInstantReply(`${autoPlan.summary}\n${note}`);
        return;
      }

      // Live Computer-Use Vision Agent loop for natural UI tasks (reuses open tabs, clicks buttons/videos, plays songs, saves files)
      const isNaturalQuestion =
        /\b(?:kya|kyu|kyun|kaise|kahan|kha|where|what|why|how|who|which|explain|batao|dikhao|samjhao)\b/i.test(
          promptToSend
        ) && !/\b(?:play|chala|chalao|click|dabao|save|type|write|search|scroll|move|pause)\b/i.test(promptToSend);
      const isVisualControlIntent =
        !wantsScreen &&
        !isNaturalQuestion &&
        /\b(?:play|chala|chalao|song|gana|gaana|video|click|tap|dabao|press|save|ctrl|enter|pause|resume|mute|fullscreen|next|search|button|link|tab|close|minimize|maximize|notepad|youtube|chrome|mouse|cursor|type|write|likho|scroll)\b/i.test(
          promptToSend
        );

      if (isVisualControlIntent) {
        let savedToken = '';
        let savedUrl = DEFAULT_LOCAL_BRIDGE_URL;
        try {
          savedToken = (window.sessionStorage.getItem('ultron_pc_bridge_token') || '').trim();
          savedUrl = (window.sessionStorage.getItem('ultron_pc_bridge_url') || DEFAULT_LOCAL_BRIDGE_URL).trim();
        } catch {
          // ignore
        }
        const safeOrigin = normalizeBridgeUrl(savedUrl);
        if (savedToken && safeOrigin) {
          setIsThinking(true);
          setPhase('thinking');
          setSubtitle('Inspecting your screen & executing PC actions...');
          const executedLog: string[] = [];
          let finalSay = '';
          let pausedForAuth = false;
          let agentError = '';
          const recentContext = nextHistory
            .slice(-5, -1)
            .map((m) => `${m.role === 'user' ? 'User' : 'ULTRON'}: ${m.content.slice(0, 180)}`);

          try {
            for (let step = 0; step < 3; step++) {
              // 1. Capture live Windows screenshot from PC bridge
              const shotRes = await fetch(`${safeOrigin}/screenshot`, {
                headers: { Authorization: `Bearer ${savedToken}` },
                cache: 'no-store',
              });
              const shotData = (await shotRes.json().catch(() => ({}))) as {
                ok?: boolean;
                image?: string;
                width?: number;
                height?: number;
                error?: string;
              };
              if (!shotRes.ok || !shotData.ok || !shotData.image) {
                agentError = shotData.error || 'Could not capture PC screenshot from ultron_pc_agent.py.';
                break;
              }
              setBridgeStatus('online');
              setScreenPreviewUrl(shotData.image);

              // 2. Ask NVIDIA Nemotron 3 Nano Omni Vision what exact clicks/keys to run next
              const planRes = await authedFetch('/api/pc-agent/step', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  command: promptToSend,
                  screenImage: shotData.image,
                  screenWidth: shotData.width || 1920,
                  screenHeight: shotData.height || 1080,
                  history: executedLog,
                  recentContext,
                }),
              });
              const planData = (await planRes.json().catch(() => ({}))) as {
                ok?: boolean;
                say?: string;
                sensitive?: boolean;
                sensitiveReason?: string;
                done?: boolean;
                error?: string;
                actions?: Array<Record<string, unknown>>;
              };
              if (!planRes.ok || !planData.ok) {
                agentError = planData.error || `Vision action planner returned HTTP ${planRes.status}.`;
                break;
              }
              if (planData.say) finalSay = planData.say;

              const stepActions = Array.isArray(planData.actions) ? planData.actions : [];
              if (stepActions.length === 0) break;

              // 3. Pause immediately if the action looks private/sensitive/destructive
              if (planData.sensitive) {
                pausedForAuth = true;
                finalSay = `Security Check: ${planData.sensitiveReason || 'This action looks private/sensitive.'}\nPlanned: ${stepActions.map((a) => String(a.label || a.type)).join(' → ')}\nPlease confirm directly in your PowerShell terminal or perform it manually if private.`;
                break;
              }

              // 4. Execute safe UI actions directly on the PC bridge
              for (const act of stepActions) {
                const execRes = await fetch(`${safeOrigin}/execute`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${savedToken}`,
                  },
                  body: JSON.stringify(act),
                });
                const execData = (await execRes.json().catch(() => ({}))) as {
                  ok?: boolean;
                  message?: string;
                };
                if (execRes.ok && execData.ok) {
                  executedLog.push(execData.message || String(act.label || act.type));
                } else {
                  executedLog.push(`Stopped: ${execData.message || String(act.label || act.type)}`);
                  break;
                }
              }

              if (planData.done) break;
              await new Promise((resolve) => window.setTimeout(resolve, 1400));
            }
          } catch (err) {
            agentError = err instanceof Error ? err.message : 'Live PC agent connection failed.';
          } finally {
            setIsThinking(false);
            setPhase('idle');
          }

          if (pausedForAuth || executedLog.length > 0) {
            appendInstantReply(
              pausedForAuth
                ? finalSay
                : `${finalSay || 'Done on your PC!'}\n${executedLog.map((line) => `• ${line}`).join('\n')}`
            );
            return;
          }
          if (agentError) {
            const isBridgeIssue = /screenshot|404|not found|failed to fetch|network/i.test(agentError);
            appendInstantReply(
              isBridgeIssue
                ? `Could not capture PC screenshot: ${agentError}\nMake sure the latest ultron_pc_agent.py is running with Pillow installed (py -m pip install pillow).`
                : `Screenshot captured OK, par NVIDIA Vision API abhi slow/busy hai: ${agentError}\n10 second baad dobara try karein.`
            );
            return;
          }
        }
      }

      let screenImage: string | undefined;
      if (wantsScreen && isScreenSharing) {
        setScreenPromptNeeded(false);
        const frame = captureScreenFrame(1024, 0.72);
        if (frame) {
          screenImage = frame;
          setScreenPreviewUrl(frame);
        }
      } else if (wantsScreen && !isScreenSharing) {
        // Automatically grab an instant desktop screenshot via the paired local PC bridge (Snip & Sketch style)
        let savedToken = '';
        let savedUrl = DEFAULT_LOCAL_BRIDGE_URL;
        try {
          savedToken = (window.sessionStorage.getItem('ultron_pc_bridge_token') || '').trim();
          savedUrl = (window.sessionStorage.getItem('ultron_pc_bridge_url') || DEFAULT_LOCAL_BRIDGE_URL).trim();
        } catch {
          // ignore
        }
        const safeOrigin = normalizeBridgeUrl(savedUrl);
        if (savedToken && safeOrigin) {
          try {
            setSubtitle('Capturing live Windows screenshot via PC Bridge...');
            const shotRes = await fetch(`${safeOrigin}/screenshot`, {
              headers: { Authorization: `Bearer ${savedToken}` },
              cache: 'no-store',
            });
            const shotData = (await shotRes.json().catch(() => ({}))) as {
              ok?: boolean;
              image?: string;
            };
            if (shotRes.ok && shotData.ok && typeof shotData.image === 'string') {
              screenImage = shotData.image;
              setScreenPreviewUrl(shotData.image);
              setScreenPromptNeeded(false);
              setBridgeStatus('online');
            }
          } catch {
            // Fall through to Share Screen prompt if PC bridge is offline or outdated
          }
        }
        if (!screenImage) {
          setScreenPromptNeeded(true);
          appendInstantReply(buildScreenNotSharedReply(promptToSend));
          return;
        }
      }

      // Auto-extract durable long-term memories (name, city, language, preferences, "remember...")
      const extracted = extractMemoriesFromMessage(cleaned);
      const { next: mergedMemories, changed: changedMemories } = mergeExtractedMemories(
        memories,
        extracted
      );
      if (changedMemories.length > 0) {
        setMemories(mergedMemories);
        if (user?.emailVerified) {
          for (const rec of changedMemories) {
            void upsertCloudMemory(user.uid, rec).catch(() => undefined);
          }
        }
      }

      const relevantMemories = selectRelevantMemories(mergedMemories, promptToSend, 10, 1100).map(
        (m) => m.content
      );

      setIsThinking(true);
      setPhase('thinking');
      setSubtitle(screenImage ? 'Analyzing your screen...' : 'Processing neural response...');

      const startMs = performance.now();
      try {
        const apiMessages = nextHistory.slice(-20).map((m, idx, arr) => ({
          role: m.role,
          content: idx === arr.length - 1 && m.role === 'user' ? promptToSend : m.content,
        }));

        let payload: {
          reply?: string;
          decision?: ParsedDecisionSummary;
          mode?: 'live' | 'demo';
          model?: string;
          error?: string;
        };

        if (useLocalLlama && !screenImage) {
          let chosenModel = localLlamaModel;
          if (!chosenModel) {
            const probed = await probeLocalOllama(ollamaUrl);
            if (!probed.ok || probed.models.length === 0) {
              throw new Error(
                probed.error ||
                  'Local Ollama model nahi mila. Island ke Llama tab mein Detect dabao ya Cloud mode use karo.'
              );
            }
            chosenModel = pickPreferredLlamaModel(probed.models);
            setLocalLlamaModel(chosenModel);
          }
          const localRes = await chatWithLocalOllama({
            url: ollamaUrl,
            model: chosenModel,
            messages: apiMessages,
            talkMode: shouldSpeakReply,
            memories: relevantMemories,
          });
          payload = { reply: localRes.reply, mode: 'live', model: localRes.model };
        } else {
          const res = await authedFetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: activeModel,
              messages: apiMessages,
              memories: relevantMemories,
              talkMode: shouldSpeakReply,
              researchMode: uiMode === 'research',
              thinkingLevel,
              provider: providerPref,
              ...(screenImage ? { screenImage } : {}),
            }),
          });

          payload = (await res.json()) as {
            reply?: string;
            decision?: ParsedDecisionSummary;
            mode?: 'live' | 'demo';
            model?: string;
            error?: string;
          };

          if (!res.ok || !payload.reply) {
            throw new Error(payload.error || 'Unable to generate a response right now.');
          }
        }

        const elapsedMs = performance.now() - startMs;
        setLastLatencyMs(elapsedMs);
        setLatencyHistory((prev) => [...prev.slice(-17), elapsedMs / 1000]);

        if (!payload.reply) {
          throw new Error('Unable to generate a response right now.');
        }

        if (payload.model) setActiveModel(payload.model);

        const assistantMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: payload.reply,
          timestamp: formatClock(new Date()),
          decision: payload.decision,
          mode: payload.mode,
          modelUsed: payload.model,
        };

        const finalCount = nextHistory.length + 1;
        setMessages((prev) => [...prev, assistantMsg]);
        setConversations((prev) => {
          const exists = prev.find((c) => c.id === convId);
          const updated: ConversationSummary = {
            id: convId,
            title: exists?.title || makeConversationTitle(firstUserText),
            lastMessagePreview: payload.reply!.slice(0, 180),
            messageCount: finalCount,
            updatedAtMs: Date.now(),
          };
          return [updated, ...prev.filter((c) => c.id !== convId)].slice(0, 50);
        });

        if (user?.emailVerified) {
          void persistMessageTurnCloud(
            user.uid,
            convId,
            firstUserText,
            assistantMsg,
            finalCount
          ).catch(() => undefined);
        }

        if (payload.decision) {
          setLatestDecision(payload.decision);
          setDecisionHistory((prev) => [...prev.slice(-13), Math.round(payload.decision!.probability * 100)]);
        }
        revealReplyWordByWord(assistantMsg, shouldSpeakReply);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Something went wrong.';
        setError(msg);
        setPhase('idle');
        setSubtitle(msg);
      } finally {
        setIsThinking(false);
      }
    },
    [
      activeConversationId,
      activeModel,
      assistantMode,
      captureScreenFrame,
      isScreenSharing,
      localLlamaModel,
      memories,
      messages,
      ollamaUrl,
      providerPref,
      revealReplyWordByWord,
      stopReveal,
      stopSpeech,
      thinkingLevel,
      uiMode,
      useLocalLlama,
      user,
    ]
  );

  sendMessageRef.current = handleSendMessage;

  const startMicrophone = useCallback(() => {
    setMicNotice(null);
    setVoiceNotice(null);

    const SpeechRecCtor =
      (window as unknown as Record<string, new () => SpeechRecognitionInstance>).SpeechRecognition ||
      (window as unknown as Record<string, new () => SpeechRecognitionInstance>)
        .webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      talkLoopActiveRef.current = false;
      setMicNotice('Voice input is not supported in this browser. Type your command below.');
      return;
    }

    if (recognitionRef.current) {
      try {
        (recognitionRef.current as SpeechRecognitionInstance & { abort?: () => void }).abort?.();
        recognitionRef.current.stop();
      } catch {
        // ignore stale instance
      }
      recognitionRef.current = null;
    }

    try {
      stopSpeech();
      stopReveal();
      const rec = new SpeechRecCtor();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.continuous = false;
      let submitted = false;
      let pendingTranscript = '';
      let flushTimer = 0;

      const clearFlushTimer = () => {
        if (flushTimer) {
          window.clearTimeout(flushTimer);
          flushTimer = 0;
        }
      };

      const submitPending = () => {
        clearFlushTimer();
        if (submitted) return;
        const transcript = pendingTranscript.replace(/\s+/g, ' ').trim();
        pendingTranscript = '';
        if (!transcript) return;

        const nowMs = Date.now();
        const normalized = transcript.toLowerCase();
        if (
          normalized === lastVoiceRef.current.text &&
          nowMs - lastVoiceRef.current.atMs < 3500
        ) {
          return;
        }

        submitted = true;
        lastVoiceRef.current = { text: normalized, atMs: nowMs };
        silenceRetriesRef.current = 0;
        audioLevelRef.current = 0;
        setIsListening(false);
        recognitionRef.current = null;
        try {
          rec.stop();
        } catch {
          // ignore
        }
        void sendMessageRef.current(transcript);
      };

      rec.onresult = (event) => {
        if (submitted) return;
        const results = event.results;
        if (!results || results.length === 0) return;

        // Build best transcript from final results (mobile Chrome may fire cumulative chunks)
        const parts: string[] = [];
        let hasFinal = false;
        for (let i = 0; i < results.length; i += 1) {
          const item = results[i];
          const piece = item?.[0]?.transcript?.trim();
          if (!piece) continue;
          if (item?.isFinal !== false) {
            hasFinal = true;
            // On Android Chrome, later results often contain the full cumulative phrase
            if (parts.length > 0 && piece.toLowerCase().startsWith(parts[parts.length - 1].toLowerCase())) {
              parts[parts.length - 1] = piece;
            } else if (!parts.some((p) => p.toLowerCase() === piece.toLowerCase())) {
              parts.push(piece);
            }
          }
        }
        if (!hasFinal || parts.length === 0) return;

        const nextText = parts.join(' ').replace(/\s+/g, ' ').trim();
        if (!nextText) return;
        if (
          !pendingTranscript ||
          nextText.length >= pendingTranscript.length ||
          !pendingTranscript.toLowerCase().startsWith(nextText.toLowerCase())
        ) {
          pendingTranscript = nextText;
        }
        setSubtitle(`Heard: "${pendingTranscript}"`);
        clearFlushTimer();
        flushTimer = window.setTimeout(submitPending, 850);
      };
      rec.onerror = (event) => {
        clearFlushTimer();
        setIsListening(false);
        recognitionRef.current = null;
        if (submitted) return;
        if (pendingTranscript.trim()) {
          submitPending();
          return;
        }
        if (event.error === 'no-speech' && talkLoopActiveRef.current && silenceRetriesRef.current < 3) {
          silenceRetriesRef.current += 1;
          autoMicTimerRef.current = window.setTimeout(() => {
            autoMicTimerRef.current = 0;
            if (talkLoopActiveRef.current) startMicRef.current();
          }, 250);
          return;
        }
        setPhase('idle');
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          talkLoopActiveRef.current = false;
          setMicNotice('Microphone permission blocked. Click the lock icon in Chrome address bar → Allow Microphone.');
        } else if (event.error === 'audio-capture') {
          talkLoopActiveRef.current = false;
          setMicNotice('No microphone detected or another app is using it. Check Windows Sound input settings.');
        } else if (event.error === 'network') {
          setMicNotice('Browser speech service unreachable (network error). Try Chrome on localhost:3000 or check internet/VPN.');
        } else if (event.error === 'language-not-supported') {
          try {
            rec.lang = 'en-US';
            rec.start();
            setIsListening(true);
            setPhase('listening');
            return;
          } catch {
            setMicNotice('Voice language en-IN is unavailable. Try typing or use Chrome.');
          }
        } else if (event.error === 'no-speech') {
          setMicNotice('Mic paused after silence. Tap VOICE or speak to continue.');
        } else if (event.error !== 'aborted') {
          setMicNotice(`Voice capture error (${event.error || 'unknown'}). Check mic permissions or use Chrome.`);
        }
      };
      rec.onend = () => {
        if (!submitted && pendingTranscript.trim()) {
          submitPending();
          return;
        }
        clearFlushTimer();
        setIsListening(false);
        audioLevelRef.current = 0;
        recognitionRef.current = null;
        setPhase((prev) => (prev === 'listening' ? 'idle' : prev));
      };

      recognitionRef.current = rec;
      wakeWordActiveRef.current = true;
      audioLevelRef.current = 0.55;
      setIsListening(true);
      setPhase('listening');
      setSubtitle(talkLoopActiveRef.current ? 'Live talk on… bolo.' : 'Listening…');
      rec.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setMicNotice('Microphone could not be started in this environment.');
    }
  }, [stopReveal, stopSpeech]);

  startMicRef.current = startMicrophone;

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    isThinkingRef.current = isThinking;
  }, [isThinking]);

  // Always-on hands-free Wake Word engine ("Ultra" / "Ultron" / "Hey Ultron")
  // Arms automatically after the first voice interaction and auto-restarts gently when idle.
  useEffect(() => {
    const SpeechRecCtor =
      (window as unknown as Record<string, new () => SpeechRecognitionInstance>).SpeechRecognition ||
      (window as unknown as Record<string, new () => SpeechRecognitionInstance>)
        .webkitSpeechRecognition;
    if (!SpeechRecCtor) return;

    const WAKE_RE = /\b(?:hey\s+|hello\s+|ok\s+|okay\s+|hi\s+|sun\s+)?(?:ultron|ultra|altron|altman|all\s*tron)\b[,.:!?]?\s*(.*)/i;

    const playWakeChime = () => {
      try {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return;
        const ctx = audioCtxRef.current || new AudioCtor();
        audioCtxRef.current = ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.11);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.2);
      } catch {
        // ignore audio errors
      }
    };

    const stopWake = () => {
      if (wakeRestartTimerRef.current) {
        window.clearTimeout(wakeRestartTimerRef.current);
        wakeRestartTimerRef.current = 0;
      }
      if (wakeRecognitionRef.current) {
        const old = wakeRecognitionRef.current;
        wakeRecognitionRef.current = null;
        try {
          (old as SpeechRecognitionInstance & { abort?: () => void }).abort?.();
          old.stop();
        } catch {
          // ignore
        }
      }
    };

    const startWake = () => {
      if (
        !wakeWordActiveRef.current ||
        isListeningRef.current ||
        isThinkingRef.current ||
        recognitionRef.current ||
        wakeRecognitionRef.current
      ) {
        return;
      }
      try {
        const rec = new SpeechRecCtor();
        rec.lang = 'en-IN';
        rec.continuous = true;
        rec.interimResults = true;
        let triggered = false;

        rec.onresult = (event) => {
          if (triggered || isListeningRef.current) return;
          const results = event.results;
          if (!results || results.length === 0) return;
          const idx = results.length - 1;
          const piece = results[idx]?.[0]?.transcript?.trim() || '';
          if (!piece) return;
          const match = piece.match(WAKE_RE);
          if (!match) return;
          const isFinal = results[idx]?.isFinal !== false;
          const commandAfter = (match[1] || '').trim();
          // If the user said a command right after "Ultra", wait for final result so we capture the full phrase
          if (commandAfter && !isFinal && commandAfter.length < 18) return;

          triggered = true;
          stopWake();
          stopSpeech();
          stopReveal();
          playWakeChime();

          if (commandAfter.length >= 2) {
            setSubtitle(`Wake word heard: "${commandAfter}"`);
            void sendMessageRef.current(commandAfter);
          } else {
            setSubtitle('Haan? Listening…');
            window.setTimeout(() => startMicRef.current(), 120);
          }
        };

        rec.onerror = (event) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            wakeWordActiveRef.current = false;
          }
        };

        rec.onend = () => {
          wakeRecognitionRef.current = null;
          if (wakeWordActiveRef.current && !isListeningRef.current && !isThinkingRef.current && !recognitionRef.current) {
            wakeRestartTimerRef.current = window.setTimeout(startWake, 650);
          }
        };

        wakeRecognitionRef.current = rec;
        rec.start();
      } catch {
        wakeRecognitionRef.current = null;
      }
    };

    if (!isListening && !isThinking && wakeWordActiveRef.current) {
      wakeRestartTimerRef.current = window.setTimeout(startWake, 550);
    } else if (isListening || isThinking) {
      stopWake();
    }

    return () => stopWake();
  }, [isListening, isThinking, stopReveal, stopSpeech]);

  const handleToggleListen = () => {
    if (isListening && recognitionRef.current) {
      if (autoMicTimerRef.current) {
        window.clearTimeout(autoMicTimerRef.current);
        autoMicTimerRef.current = 0;
      }
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsListening(false);
      setPhase('idle');
      return;
    }
    silenceRetriesRef.current = 0;
    startMicrophone();
  };

  const handleNewChat = () => {
    stopSpeech();
    stopReveal();
    if (recognitionRef.current && isListening) recognitionRef.current.stop();
    setActiveConversationId(`conv-${Date.now()}`);
    setMessages([]);
    setLatestDecision(null);
    setError(null);
    setMicNotice(null);
    setVoiceNotice(null);
    setIsListening(false);
    setIsThinking(false);
    setPhase('idle');
    setMood('warm');
    setSpeakingText('');
    setSubtitle('');
    setTerminalMode('chat');
    setProjectionOpen(false);
  };

  const handleSelectConversation = async (convId: string) => {
    stopSpeech();
    stopReveal();
    setActiveConversationId(convId);
    setTerminalMode('chat');
    setIslandTab('chat');
    setIslandExpanded(true);
    setProjectionOpen(true);
    setProjectionBurstKey((k) => k + 1);
    if (user?.emailVerified) {
      try {
        const cloudMsgs = await loadCloudMessages(user.uid, convId);
        if (cloudMsgs.length > 0) {
          setMessages(cloudMsgs);
          return;
        }
      } catch {
        // fallback to local cache
      }
    }
    setMessages(loadLocalConversationMessages(convId));
  };

  const handleDeleteConversation = (convId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    deleteLocalConversation(convId);
    if (user?.emailVerified) {
      void deleteCloudConversation(user.uid, convId).catch(() => undefined);
    }
    if (convId === activeConversationId) {
      setActiveConversationId(`conv-${Date.now()}`);
      setMessages([]);
    }
  };

  const handleAddMemory = (category: MemoryCategory, content: string) => {
    const clean = content.trim().slice(0, 400);
    if (!clean) return;
    const key = normalizeMemoryKey(`${category}_${clean.slice(0, 28)}`);
    const record: MemoryRecord = {
      id: `mem-${Date.now()}`,
      category,
      key,
      content: clean,
      source: 'manual',
      updatedAtMs: Date.now(),
    };
    setMemories((prev) => [record, ...prev].slice(0, 60));
    if (user?.emailVerified) {
      void upsertCloudMemory(user.uid, record).catch(() => {
        setSyncNotice('Could not save memory to cloud right now. Saved locally.');
      });
    }
  };

  const handleDeleteMemory = (memoryId: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== memoryId));
    if (user?.emailVerified) {
      void deleteCloudMemory(user.uid, memoryId).catch(() => undefined);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setSyncNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      const host = window.location.hostname || 'this domain';
      const friendly = /unauthorized-domain/i.test(msg)
        ? `Domain not authorized in Firebase Auth: add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
        : /popup-closed-by-user/i.test(msg)
          ? 'Sign-in popup was closed before completing login.'
          : msg;
      setSyncNotice(friendly);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    talkLoopActiveRef.current = false;
    silenceRetriesRef.current = 0;
    if (autoMicTimerRef.current) {
      window.clearTimeout(autoMicTimerRef.current);
      autoMicTimerRef.current = 0;
    }
    stopSpeech();
    stopReveal();
    stopScreenShare();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setAssistantMode('chat');
    setVoiceOptions([]);
    setSelectedVoiceId('');
    setAccessAllowed(true);
    try {
      await signOutUser();
      setSyncNotice(null);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleTerminate = () => {
    talkLoopActiveRef.current = false;
    silenceRetriesRef.current = 0;
    if (autoMicTimerRef.current) {
      window.clearTimeout(autoMicTimerRef.current);
      autoMicTimerRef.current = 0;
    }
    stopSpeech();
    stopReveal();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setAssistantMode('chat');
    setIsListening(false);
    setVoiceNotice(null);
    setMicNotice(null);
    setPhase('idle');
  };

  const handleTestSpeech = () => {
    if (playingMessageId === 'test-speech') {
      stopSpeech();
      return;
    }
    speakOnDemand(
      "System online. Tap Listen on any reply whenever you want to hear ElevenLabs voice.",
      'warm',
      'test-speech'
    );
  };

  const handleToggleVoice = () => {
    if (assistantMode === 'talk') {
      handleTerminate();
      return;
    }
    // Entering Talk Mode via button: immediately show Live Voice Core + side transcript, greet aloud, and open hands-free loop
    setTerminalMode('chat');
    setProjectionOpen(true);
    setProjectionBurstKey((k) => k + 1);
    setAssistantMode('talk');
    talkLoopActiveRef.current = true;
    silenceRetriesRef.current = 0;
    setError(null);
    setMicNotice(null);
    setVoiceNotice(null);

    const greeting = buildModeConfirmationReply('talk', 'baat karo');
    const convId = activeConversationId || `conv-${Date.now()}`;
    if (!activeConversationId) setActiveConversationId(convId);

    const greetMsg: ChatMessage = {
      id: `a-greet-${Date.now()}`,
      role: 'assistant',
      content: greeting,
      timestamp: formatClock(new Date()),
      mode: 'live',
      modelUsed: activeModel,
    };

    const nextCount = messages.length + 1;
    setMessages((prev) => [...prev, greetMsg]);
    setConversations((prev) => {
      const exists = prev.find((c) => c.id === convId);
      const updated: ConversationSummary = {
        id: convId,
        title: exists?.title || 'Live voice session',
        lastMessagePreview: greeting.slice(0, 180),
        messageCount: nextCount,
        updatedAtMs: Date.now(),
      };
      return [updated, ...prev.filter((c) => c.id !== convId)].slice(0, 50);
    });
    if (user?.emailVerified) {
      void persistMessageTurnCloud(
        user.uid,
        convId,
        messages.find((m) => m.role === 'user')?.content || 'Live voice session',
        greetMsg,
        nextCount
      ).catch(() => undefined);
    }
    revealReplyWordByWord(greetMsg, true);
  };

  const handleDecisionResult = (result: ParsedDecisionSummary, speechSummary: string) => {
    setLatestDecision(result);
    setDecisionHistory((prev) => [...prev.slice(-13), Math.round(result.probability * 100)]);
    setMood(result.tone);
    setSubtitle(speechSummary);
    setSpeakingText(speechSummary);
    if (voiceEnabled) {
      speakOnDemand(speechSummary, result.tone, `dec-${Date.now()}`);
    }
  };

  const handleExportLogs = () => {
    const blob = new Blob([JSON.stringify(messages, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ultron-session-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Direct workspace access — no Firebase login screen required.

  const activePanelContent = (
    <div className="w-full h-full min-h-0">
      {terminalMode === 'chat' && (
        <UltronTerminalPanel
          messages={messages}
          streamingMessageId={streamingMessageId}
          streamingText={streamingText}
          playingMessageId={playingMessageId}
          isThinking={isThinking}
          isListening={isListening}
          assistantMode={assistantMode}
          historyCount={conversations.length}
          isScreenSharing={isScreenSharing}
          screenPreviewUrl={screenPreviewUrl}
          screenPromptNeeded={screenPromptNeeded}
          screenNotice={screenNotice}
          micNotice={micNotice}
          error={error}
          voiceNotice={voiceNotice}
          onSendMessage={(text, options) => void handleSendMessage(text, options)}
          onToggleListen={handleToggleListen}
          onToggleMode={handleToggleVoice}
          onOpenHistory={() => setHistoryDrawerOpen(true)}
          onToggleScreenShare={() => void handleToggleScreenShare()}
          onAskAboutScreen={() =>
            void handleSendMessage('What is on my screen right now? Help me if needed.', {
              forceScreen: true,
            })
          }
          onListenMessage={(msg) =>
            speakOnDemand(msg.content, msg.decision?.tone ?? 'warm', msg.id)
          }
          onStopAudio={stopSpeech}
          onDebug={() => setTerminalMode('network')}
          onTerminate={handleTerminate}
          inputRefExternal={commandInputRef}
        />
      )}

      {terminalMode === 'automation' && (
        <AutomationPanel
          geminiConfigured={geminiConfigured}
          isScreenSharing={isScreenSharing}
          captureScreenFrame={captureScreenFrame}
          bridgeStatus={bridgeStatus}
          initialPlan={activePlan}
          onBridgeStatusChange={setBridgeStatus}
          onPlannedActions={(plan) => setActivePlan(plan)}
          onClose={() => setTerminalMode('chat')}
        />
      )}

      {terminalMode === 'sandbox' && (
        <DecisionGuardPanel
          configured={configured}
          onDecisionResult={handleDecisionResult}
        />
      )}

      {terminalMode === 'network' && (
        <NetworkStatusPanel
          elevenLabsConfigured={elevenLabsConfigured}
          onClose={() => setTerminalMode('chat')}
        />
      )}

      {terminalMode === 'memory' && (
        <MemoryHistoryPanel
          conversations={conversations}
          activeConversationId={activeConversationId}
          memories={memories}
          userEmail={user?.emailVerified ? user.email : null}
          cloudReady={Boolean(authReady && user?.emailVerified)}
          authBusy={authBusy}
          syncNotice={syncNotice}
          initialTab={memoryPanelTab}
          onSignIn={() => void handleGoogleSignIn()}
          onSignOut={() => void handleGoogleSignOut()}
          onSelectConversation={(id) => void handleSelectConversation(id)}
          onDeleteConversation={handleDeleteConversation}
          onNewConversation={handleNewChat}
          onAddMemory={handleAddMemory}
          onDeleteMemory={handleDeleteMemory}
          onClose={() => setTerminalMode('chat')}
        />
      )}

      {terminalMode === 'logs' && (
        <SessionLogsPanel
          messages={messages}
          onExport={handleExportLogs}
          onClose={() => setTerminalMode('chat')}
        />
      )}
    </div>
  );

  const agentLogs = messages.slice(-6).map((m) => ({
    timestamp: m.timestamp,
    summary: `${m.role === 'user' ? 'Q:' : 'A:'} ${m.content.replace(/\s+/g, ' ').slice(0, 42)}`,
  }));

  return (
    <div id="top" className="h-screen w-screen overflow-hidden">
      {/* Hidden video element used to capture frames during active screen sharing */}
      <video ref={screenVideoRef} muted playsInline className="hidden" aria-hidden="true" />

      {uiMode === 'core' ? (
        <DynamicIslandHUD
          phase={phase}
          assistantMode={assistantMode}
          isListening={isListening}
          isThinking={isThinking}
          isSpeaking={phase === 'speaking'}
          playingMessageId={playingMessageId}
          isScreenSharing={isScreenSharing}
          handControlOpen={handControlOpen}
          expanded={islandExpanded}
          activeTab={islandTab}
          subtitle={subtitle}
          alertText={error || voiceNotice || screenNotice || micNotice}
          messages={messages}
          streamingMessageId={streamingMessageId}
          streamingText={streamingText}
          useLocalLlama={useLocalLlama}
          onToggleLocalLlama={(enabled) => setUseLocalLlama(enabled)}
          ollamaUrl={ollamaUrl}
          onChangeOllamaUrl={setOllamaUrl}
          localLlamaModel={localLlamaModel}
          onSelectLocalLlamaModel={setLocalLlamaModel}
          onSetExpanded={setIslandExpanded}
          onSetActiveTab={setIslandTab}
          onToggleListen={handleToggleListen}
          onToggleHandControl={() => setHandControlOpen((v) => !v)}
          onToggleScreenShare={() => void handleToggleScreenShare()}
          onOpenHistory={() => setHistoryDrawerOpen(true)}
          onOpenSettings={() => setSystemDrawerOpen(true)}
          onOpenAutomation={() => {
            setTerminalMode('automation');
            setIslandTab('tool');
            setIslandExpanded(true);
          }}
          onSendCommand={(text) => void handleSendMessage(text)}
          onListenMessage={(msg) =>
            speakOnDemand(msg.content, msg.decision?.tone ?? 'warm', msg.id)
          }
          onStopAudio={stopSpeech}
          onNewChat={handleNewChat}
          toolContent={activePanelContent}
        />
      ) : (
        <ResearchModeView
          phase={phase}
          isThinking={isThinking}
          isListening={isListening}
          playingMessageId={playingMessageId}
          isScreenSharing={isScreenSharing}
          geminiConfigured={geminiConfigured}
          nvidiaConfigured={nvidiaConfigured}
          latencyHistory={latencyHistory}
          decisionHistory={decisionHistory}
          messageCount={messages.length}
          memoryCount={memories.length}
          activeModel={activeModel}
          latestQuery={[...messages].reverse().find((m) => m.role === 'user')?.content || ''}
          projectionOpen={projectionOpen}
          onSetProjectionOpen={(open) => {
            setProjectionOpen(open);
            if (open) setProjectionBurstKey((k) => k + 1);
          }}
          projectionBurstKey={projectionBurstKey}
          providerPref={providerPref}
          onChangeProviderPref={setProviderPref}
          thinkingLevel={thinkingLevel}
          onChangeThinkingLevel={setThinkingLevel}
          panelMode={terminalMode}
          onSelectPanelMode={(mode) => {
            if (mode === 'memory') setMemoryPanelTab('memory');
            setTerminalMode(mode);
            setProjectionOpen(true);
            setProjectionBurstKey((k) => k + 1);
          }}
          onSwitchToCore={() => {
            setUiMode('core');
            setProjectionOpen(messages.length > 0);
          }}
          onSendCommand={(text) => void handleSendMessage(text)}
          onToggleListen={handleToggleListen}
          onToggleScreenShare={() => void handleToggleScreenShare()}
          onOpenHistoryDrawer={() => setHistoryDrawerOpen(true)}
          onOpenSystemDrawer={() => setSystemDrawerOpen(true)}
          onNewChat={handleNewChat}
          onExportLogs={handleExportLogs}
          onSignOut={() => void handleGoogleSignOut()}
          agentLogs={agentLogs}
        >
          {activePanelContent}
        </ResearchModeView>
      )}

      {/* ChatGPT-style Left Slide-over History Drawer */}
      <ChatHistoryDrawer
        open={historyDrawerOpen}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onClose={() => setHistoryDrawerOpen(false)}
      />

      {/* Dedicated Separate Right Side Drawer for Logo, Memory & Network */}
      <SystemSideDrawer
        open={systemDrawerOpen}
        userEmail={user?.emailVerified ? user.email : null}
        geminiConfigured={geminiConfigured}
        nvidiaConfigured={nvidiaConfigured}
        elevenLabsConfigured={elevenLabsConfigured}
        isScreenSharing={isScreenSharing}
        bridgeStatus={bridgeStatus}
        lastLatencyMs={lastLatencyMs}
        cacheSize={cacheSize}
        providerPref={providerPref}
        onChangeProviderPref={setProviderPref}
        memories={memories}
        onAddMemory={handleAddMemory}
        onDeleteMemory={handleDeleteMemory}
        voiceOptions={voiceOptions}
        selectedVoiceId={selectedVoiceId}
        onSelectVoice={setSelectedVoiceId}
        onToggleScreenShare={() => void handleToggleScreenShare()}
        handControlOpen={handControlOpen}
        onToggleHandControl={() => setHandControlOpen((v) => !v)}
        onOpenTool={(mode) => {
          setTerminalMode(mode);
          setProjectionOpen(true);
          setProjectionBurstKey((k) => k + 1);
        }}
        onSignOut={() => void handleGoogleSignOut()}
        onClose={() => setSystemDrawerOpen(false)}
      />

      {/* Real-time Local Hand Gesture Controller (MediaPipe, 0 API calls) */}
      <HandGesturePanel
        open={handControlOpen}
        bridgeStatus={bridgeStatus}
        onBridgeStatusChange={setBridgeStatus}
        onOpenBridgeSetup={() => {
          setTerminalMode('automation');
          setProjectionOpen(true);
          setProjectionBurstKey((k) => k + 1);
        }}
        onClose={() => setHandControlOpen(false)}
      />
    </div>
  );
}
