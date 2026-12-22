import { onAuthStateChanged, type User } from 'firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { DecisionGuardPanel } from './components/DecisionGuardPanel';
import { MemoryHistoryPanel } from './components/MemoryHistoryPanel';
import { NetworkStatusPanel } from './components/NetworkStatusPanel';
import { PortraitStage } from './components/PortraitStage';
import { SessionLogsPanel } from './components/SessionLogsPanel';
import { TelemetryLeftRail } from './components/TelemetryLeftRail';
import { TelemetryRightRail } from './components/TelemetryRightRail';
import {
  UltronBottomDock,
  type CoreViewMode,
  type TerminalMode,
} from './components/UltronBottomDock';
import { UltronCoreStage } from './components/UltronCoreStage';
import { UltronHeader } from './components/UltronHeader';
import { UltronTerminalPanel } from './components/UltronTerminalPanel';
import {
  buildModeConfirmationReply,
  buildScreenNotSharedReply,
  detectModeCommand,
  isScreenQuery,
  type AssistantMode,
} from './lib/assistantMode';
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

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-30) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [terminalMode, setTerminalMode] = useState<TerminalMode>('chat');
  const [memoryPanelTab, setMemoryPanelTab] = useState<'history' | 'memory'>('history');
  const [coreView, setCoreView] = useState<CoreViewMode>('core');
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authChecking, setAuthChecking] = useState(false);
  const [accessAllowed, setAccessAllowed] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>(() =>
    loadLocalConversations()
  );
  const [activeConversationId, setActiveConversationId] = useState<string>(() => {
    const saved = loadLocalConversations();
    return saved[0]?.id || `conv-${Date.now()}`;
  });
  const [memories, setMemories] = useState<MemoryRecord[]>(() => loadLocalMemories());

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const savedConvs = loadLocalConversations();
    if (savedConvs[0]) {
      const convMsgs = loadLocalConversationMessages(savedConvs[0].id);
      if (convMsgs.length > 0) return convMsgs;
    }
    return loadSavedMessages();
  });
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
  const autoMicTimerRef = useRef<number>(0);
  const silenceRetriesRef = useRef(0);
  const lastVoiceRef = useRef<{ text: string; atMs: number }>({ text: '', atMs: 0 });
  const startMicRef = useRef<() => void>(() => undefined);
  const sendMessageRef = useRef<(text: string, options?: { forceScreen?: boolean }) => Promise<void>>(
    async () => undefined
  );

  // Sync Firebase auth state, verify server allowlist, and hydrate cloud conversations + memories
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setAccessAllowed(false);
        setAuthChecking(false);
        return;
      }

      if (!nextUser.emailVerified) {
        setAccessAllowed(false);
        setAuthChecking(false);
        setAuthError('Access denied — please verify your Google email address before signing in.');
        void signOutUser().catch(() => undefined);
        return;
      }

      setAuthChecking(true);
      setAuthError(null);
      try {
        const authRes = await authedFetch('/api/auth/me', {}, nextUser);
        if (!active) return;
        if (!authRes.ok) {
          const emailLabel = nextUser.email || 'this account';
          const contentType = authRes.headers.get('content-type') || '';
          let message = `Access verification failed (HTTP ${authRes.status}) for ${emailLabel}.`;
          if (contentType.includes('application/json')) {
            try {
              const errBody = (await authRes.json()) as { error?: string };
              if (errBody.error) message = errBody.error;
            } catch {
              // keep status-based message
            }
          } else if (authRes.status === 404) {
            message = `Auth endpoint unavailable (HTTP 404) for ${emailLabel}. Refresh the app or redeploy so the latest backend is live.`;
          } else {
            message = `Auth check blocked by proxy/server (HTTP ${authRes.status}) for ${emailLabel}. Please refresh and try again.`;
          }
          setAccessAllowed(false);
          setAuthError(message);
          void signOutUser().catch(() => undefined);
          return;
        }
        setAccessAllowed(true);
      } catch {
        if (!active) return;
        setAccessAllowed(false);
        setAuthError('Unable to verify access with the server. Please try signing in again.');
        void signOutUser().catch(() => undefined);
        return;
      } finally {
        if (active) setAuthChecking(false);
      }

      try {
        const [cloudConvs, cloudMems] = await Promise.all([
          listCloudConversations(nextUser.uid),
          listCloudMemories(nextUser.uid),
        ]);
        if (!active) return;
        if (cloudConvs.length > 0) {
          setConversations(cloudConvs);
          saveLocalConversations(cloudConvs);
          const msgs = await loadCloudMessages(nextUser.uid, cloudConvs[0].id);
          if (!active) return;
          setActiveConversationId(cloudConvs[0].id);
          setMessages(msgs);
        }
        if (cloudMems.length > 0) {
          setMemories(cloudMems);
          saveLocalMemories(cloudMems);
        }
        setSyncNotice(null);
      } catch {
        if (active) {
          setSyncNotice('Cloud sync encountered a permission or network issue. Local history remains active.');
        }
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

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
    let active = true;
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: { configured?: boolean; elevenLabsConfigured?: boolean; chatModel?: string }) => {
        if (!active) return;
        setConfigured(Boolean(data.configured));
        if (data.chatModel) setActiveModel(data.chatModel);
        setElevenLabsConfigured(Boolean(data.elevenLabsConfigured));
      })
      .catch(() => {
        if (active) setConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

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

      if (!elevenLabsConfigured) {
        setVoiceNotice('ElevenLabs voice is not configured yet. Set ELEVENLABS_API_KEY in Secrets.');
        return;
      }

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
    [elevenLabsConfigured, playAudioUrl, selectedVoiceId, stopSpeech]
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
      setAudioPopoverOpen(false);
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

      // Pure mode switch command -> confirm instantly without spending chat tokens
      if (modeCmd.targetMode && modeCmd.isPureSwitch) {
        appendInstantReply(buildModeConfirmationReply(modeCmd.targetMode, cleaned));
        return;
      }

      const promptToSend = modeCmd.targetMode ? modeCmd.remainder || cleaned : cleaned;
      const wantsScreen = Boolean(options?.forceScreen || isScreenQuery(promptToSend));

      // If user asked about their screen while sharing isn't active, show one-click SHARE SCREEN button
      if (wantsScreen && !isScreenSharing) {
        setScreenPromptNeeded(true);
        appendInstantReply(buildScreenNotSharedReply(promptToSend));
        return;
      }

      let screenImage: string | undefined;
      if (wantsScreen && isScreenSharing) {
        setScreenPromptNeeded(false);
        const frame = captureScreenFrame(1024, 0.72);
        if (frame) {
          screenImage = frame;
          setScreenPreviewUrl(frame);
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

        const res = await authedFetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: activeModel,
            messages: apiMessages,
            memories: relevantMemories,
            talkMode: shouldSpeakReply,
            ...(screenImage ? { screenImage } : {}),
          }),
        });

        const payload = (await res.json()) as {
          reply?: string;
          decision?: ParsedDecisionSummary;
          mode?: 'live' | 'demo';
          model?: string;
          error?: string;
        };

        const elapsedMs = performance.now() - startMs;
        setLastLatencyMs(elapsedMs);
        setLatencyHistory((prev) => [...prev.slice(-17), elapsedMs / 1000]);

        if (!res.ok || !payload.reply) {
          throw new Error(payload.error || 'Unable to generate a response right now.');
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
      memories,
      messages,
      revealReplyWordByWord,
      stopReveal,
      stopSpeech,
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
        if (event.error === 'not-allowed') {
          talkLoopActiveRef.current = false;
          setMicNotice('Microphone access was blocked. Enable mic permission or type below.');
        } else if (event.error === 'no-speech') {
          setMicNotice('Mic paused after silence. Tap VOICE or speak to continue.');
        } else if (event.error !== 'aborted') {
          setMicNotice('Could not capture voice input. Try typing or tap VOICE again.');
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
      audioLevelRef.current = 0.55;
      setIsListening(true);
      setPhase('listening');
      setSubtitle(talkLoopActiveRef.current ? 'Live call active… speak naturally, boss.' : 'Listening… speak naturally now.');
      rec.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
      setMicNotice('Microphone could not be started in this environment.');
    }
  }, [stopReveal, stopSpeech]);

  startMicRef.current = startMicrophone;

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
    setAudioPopoverOpen(false);
  };

  const handleSelectConversation = async (convId: string) => {
    stopSpeech();
    stopReveal();
    setActiveConversationId(convId);
    setTerminalMode('chat');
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
    setAuthError(null);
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
      setAuthError(friendly);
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
    setAccessAllowed(false);
    setAuthError(null);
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
    // Entering Talk Mode via button: immediately greet warmly aloud ("Yes boss!") and open the live call loop
    setTerminalMode('chat');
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

  if (!authReady || authChecking || !user || !accessAllowed) {
    return (
      <AuthGate
        loading={!authReady || authChecking}
        busy={authBusy}
        error={authError}
        onSignIn={() => void handleGoogleSignIn()}
      />
    );
  }

  return (
    <div
      id="top"
      className="ultron-grid-bg flex flex-col h-screen w-screen overflow-hidden text-[#eef2f6]"
    >
      {/* Hidden video element used to capture frames during active screen sharing */}
      <video ref={screenVideoRef} muted playsInline className="hidden" aria-hidden="true" />

      {/* Top Telemetry Bar */}
      <UltronHeader
        latencyHistory={latencyHistory}
        lastLatencyMs={lastLatencyMs}
        configured={configured}
        elevenLabsConfigured={elevenLabsConfigured}
        isThinking={isThinking}
        modelName={activeModel}
        sessionStartMs={sessionStartMs}
        onSignOut={() => void handleGoogleSignOut()}
        authBusy={authBusy}
      />

      {/* Main 3-Column Workstation Grid matching reference exactly */}
      <main className="flex-1 min-h-0 p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)_260px] xl:grid-cols-[276px_minmax(0,1fr)_286px] gap-3 overflow-hidden">
        {/* Left Telemetry Rail (Desktop) */}
        <TelemetryLeftRail
          phase={phase}
          isThinking={isThinking}
          lastLatencyMs={lastLatencyMs}
          messageCount={messages.length}
          cacheSize={cacheSize}
          latestDecision={latestDecision}
          decisionHistory={decisionHistory}
        />

        {/* Center Stage: Crimson Core (or Portrait via VISION toggle) + Glowing Crimson Terminal */}
        <div className="min-h-0 h-full grid grid-cols-1 grid-rows-[250px_minmax(0,1fr)] md:grid-rows-1 md:grid-cols-[minmax(0,1.02fr)_minmax(340px,0.98fr)] gap-3 items-stretch overflow-hidden">
          {/* Center-Left Hero Core / Portrait */}
          <div className="min-h-0 h-full flex items-center justify-center overflow-hidden">
            {coreView === 'core' ? (
              <UltronCoreStage
                phase={phase}
                mood={mood}
                subtitle={subtitle}
                audioLevelRef={audioLevelRef}
                onPulseCore={() => {
                  boundaryPulseRef.current = 1;
                  setSubtitle(
                    phase === 'idle'
                      ? 'Core online. Enter a command or tap Speak.'
                      : subtitle
                  );
                }}
              />
            ) : (
              <div className="w-full h-full hud-panel overflow-hidden">
                <PortraitStage
                  phase={phase}
                  mood={mood}
                  speakingText={speakingText}
                  subtitle={subtitle}
                  voiceEnabled={voiceEnabled}
                  onToggleVoice={handleToggleVoice}
                  onTestSpeech={handleTestSpeech}
                  onSpeechComplete={() => {
                    if (!audioPlayingRef.current && !streamingMessageId) {
                      setPhase((prev) => (prev === 'speaking' ? 'idle' : prev));
                    }
                  }}
                  boundaryPulseRef={boundaryPulseRef}
                  audioLevelRef={audioLevelRef}
                  audioPlayingRef={audioPlayingRef}
                  voiceOptions={voiceOptions}
                  selectedVoiceId={selectedVoiceId}
                  onSelectVoice={setSelectedVoiceId}
                  voiceProviderLabel={elevenLabsConfigured ? 'Auto-voice' : undefined}
                  decisionSummary={
                    latestDecision
                      ? {
                          verdict: latestDecision.verdict,
                          label: latestDecision.label,
                          probability: latestDecision.probability,
                        }
                      : null
                  }
                />
              </div>
            )}
          </div>

          {/* Center-Right Terminal / Sandbox / Network / Logs */}
          <div className="min-h-0 h-full flex flex-col justify-center overflow-hidden py-0 md:py-5 lg:py-8">
            <div className="w-full h-full max-h-[580px] min-h-0">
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
                  onOpenHistory={() => {
                    setMemoryPanelTab('history');
                    setTerminalMode('memory');
                  }}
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
          </div>
        </div>

        {/* Right Telemetry Rail (Desktop) */}
        <TelemetryRightRail
          phase={phase}
          isThinking={isThinking}
          audioLevelRef={audioLevelRef}
          onActionTaskList={() => {
            setTerminalMode('chat');
            commandInputRef.current?.focus();
          }}
          onActionExportLogs={handleExportLogs}
          onActionSandbox={() => setTerminalMode('sandbox')}
          onActionNetwork={() => setTerminalMode('network')}
        />
      </main>

      {/* Bottom Dock Bar */}
      <UltronBottomDock
        terminalMode={terminalMode}
        onSelectTerminalMode={(mode) => {
          if (mode === 'memory') setMemoryPanelTab('memory');
          setTerminalMode(mode);
          setAudioPopoverOpen(false);
        }}
        coreView={coreView}
        onToggleCoreView={() => setCoreView((prev) => (prev === 'core' ? 'portrait' : 'core'))}
        voiceEnabled={voiceEnabled}
        onToggleVoice={handleToggleVoice}
        audioPopoverOpen={audioPopoverOpen}
        onToggleAudioPopover={() => setAudioPopoverOpen((prev) => !prev)}
        voiceOptions={voiceOptions}
        selectedVoiceId={selectedVoiceId}
        onSelectVoice={setSelectedVoiceId}
        elevenLabsConfigured={elevenLabsConfigured}
        onNewChat={handleNewChat}
      />
    </div>
  );
}
