import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  Camera,
  CameraOff,
  Download,
  Hand,
  Maximize2,
  Minimize2,
  Settings2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HAND_AGENT_FILENAME, HAND_AGENT_PYTHON_SCRIPT } from '../lib/pcAgentTemplate';
import {
  HandGestureEngine,
  type GestureCommand,
  type GestureFrameState,
  type HandLandmark,
  type SwipeMode,
} from '../lib/handGestures';

const BRIDGE_URL_KEY = 'ultron_pc_bridge_url';
const BRIDGE_TOKEN_KEY = 'ultron_pc_bridge_token';
const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8787';

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

function normalizeBridgeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function playGestureBeep(kind: 'zoom' | 'swipe' | 'hold'): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const freq = kind === 'zoom' ? 620 : kind === 'swipe' ? 520 : 760;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.15, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.055, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    window.setTimeout(() => void ctx.close().catch(() => {}), 250);
  } catch {
    // Audio optional
  }
}

interface HandGesturePanelProps {
  open: boolean;
  bridgeStatus: 'offline' | 'online' | 'checking';
  onBridgeStatusChange: (status: 'offline' | 'online' | 'checking') => void;
  onOpenBridgeSetup: () => void;
  onClose: () => void;
}

export function HandGesturePanel({
  open,
  bridgeStatus,
  onBridgeStatusChange,
  onOpenBridgeSetup,
  onClose,
}: HandGesturePanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<HandGestureEngine>(new HandGestureEngine({ swipeMode: 'tabs' }));
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const sendQueueBusyRef = useRef(false);

  const [status, setStatus] = useState<'idle' | 'loading' | 'active' | 'error'>('idle');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [swipeMode, setSwipeMode] = useState<SwipeMode>('tabs');
  const [scrollEnabled, setScrollEnabled] = useState(true);
  const [controlPc, setControlPc] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [lastCmd, setLastCmd] = useState<GestureCommand | null>(null);
  const [pcFeedback, setPcFeedback] = useState<string | null>(null);
  const [liveHint, setLiveHint] = useState<string>('Show 1 or 2 hands to begin');
  const [hasToken, setHasToken] = useState(false);

  const controlPcRef = useRef(controlPc);
  const soundOnRef = useRef(soundOn);
  controlPcRef.current = controlPc;
  soundOnRef.current = soundOn;

  useEffect(() => {
    engineRef.current.setOptions({ swipeMode, scrollEnabled, mirrorX: true });
  }, [swipeMode, scrollEnabled]);

  useEffect(() => {
    if (!open) return;
    try {
      setHasToken(Boolean((sessionStorage.getItem(BRIDGE_TOKEN_KEY) || '').trim()));
    } catch {
      setHasToken(false);
    }
  }, [open, bridgeStatus]);

  const dispatchToBridge = useCallback(
    async (cmd: GestureCommand) => {
      if (!controlPcRef.current) {
        setPcFeedback('Preview only (PC Control OFF)');
        return;
      }
      let savedUrl = DEFAULT_BRIDGE_URL;
      let savedToken = '';
      try {
        savedUrl = sessionStorage.getItem(BRIDGE_URL_KEY) || DEFAULT_BRIDGE_URL;
        savedToken = (sessionStorage.getItem(BRIDGE_TOKEN_KEY) || '').trim();
      } catch {
        // ignore storage errors
      }
      if (!savedToken) {
        setHasToken(false);
        setPcFeedback('Pair PC Bridge token in Automation Hub to control Chrome');
        return;
      }
      const origin = normalizeBridgeOrigin(savedUrl);
      if (!origin) {
        setPcFeedback('Invalid PC Bridge URL');
        return;
      }
      if (sendQueueBusyRef.current) return;
      sendQueueBusyRef.current = true;
      try {
        const payload =
          cmd.type === 'minimize_window'
            ? { type: 'minimize_window', label: 'Minimize Window' }
            : cmd.bridgeAction;
        let res = await fetch(`${origin}/execute`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${savedToken}`,
          },
          body: JSON.stringify(payload),
        });
        let data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
        // Fallback for older ultron_pc_agent.py that doesn't have minimize_window yet
        if (!res.ok && cmd.type === 'minimize_window') {
          res = await fetch(`${origin}/execute`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${savedToken}`,
            },
            body: JSON.stringify({ type: 'hotkey', keys: ['win', 'down'], label: 'Shrink / Minimize' }),
          });
          data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
        }
        if (res.ok && data.ok) {
          onBridgeStatusChange('online');
          setPcFeedback(`Sent: ${cmd.detail}`);
        } else {
          setPcFeedback(data.error || data.message || `Bridge HTTP ${res.status}`);
        }
      } catch {
        onBridgeStatusChange('offline');
        setPcFeedback('PC Bridge offline (run py ultron_pc_agent.py)');
      } finally {
        sendQueueBusyRef.current = false;
      }
    },
    [onBridgeStatusChange]
  );

  const stopTracking = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (landmarkerRef.current) {
      try {
        landmarkerRef.current.close();
      } catch {
        // ignore
      }
      landmarkerRef.current = null;
    }
    engineRef.current.reset();
    lastVideoTimeRef.current = -1;
    setStatus('idle');
    setLiveHint('Camera stopped');
  }, []);

  const drawOverlay = useCallback((hands: HandLandmark[][], state: GestureFrameState) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    // Mirror coordinate helper (video is rendered mirrored via CSS scale-x-[-1]).
    const mx = (nx: number) => (1 - nx) * w;
    const my = (ny: number) => ny * h;

    // 1. Hand skeletons & glowing joints
    const connections = HandLandmarker.HAND_CONNECTIONS;
    for (const lm of hands) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 92, 92, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.shadowColor = 'rgba(239, 68, 68, 0.65)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (const conn of connections) {
        const a = lm[conn.start];
        const b = lm[conn.end];
        if (!a || !b) continue;
        ctx.moveTo(mx(a.x), my(a.y));
        ctx.lineTo(mx(b.x), my(b.y));
      }
      ctx.stroke();

      ctx.fillStyle = '#fff1f2';
      for (let i = 0; i < lm.length; i++) {
        const pt = lm[i];
        const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
        ctx.beginPath();
        ctx.arc(mx(pt.x), my(pt.y), isTip ? 4.2 : 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Two-hand Iron-Man zoom beam
    if (state.twoHandPoints && state.twoHandPoints.length === 2 && state.twoHandAnchor) {
      const [p1, p2] = state.twoHandPoints;
      const x1 = p1.x * w;
      const y1 = p1.y * h;
      const x2 = p2.x * w;
      const y2 = p2.y * h;
      const cx = state.twoHandAnchor.x * w;
      const cy = state.twoHandAnchor.y * h;
      const color =
        state.twoHandZoomDir === 'in'
          ? '#4ade80'
          : state.twoHandZoomDir === 'out'
            ? '#fbbf24'
            : '#ff6b6b';

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([8, 6]);
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(11,5,7,0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = 'bold 12px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        state.twoHandZoomDir === 'in' ? 'ZOOM +' : state.twoHandZoomDir === 'out' ? 'ZOOM -' : 'ZOOM',
        cx,
        cy
      );
      ctx.restore();
    }

    // 3. Swipe ribbon trail
    if (state.swipeTrail.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 107, 107, 0.9)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      state.swipeTrail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x * w, pt.y * h);
        else ctx.lineTo(pt.x * w, pt.y * h);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 4. Static pose hold ring around palm center
    if (hands.length === 1 && state.holdProgress > 0.02) {
      const wrist = hands[0][0];
      const midMcp = hands[0][9];
      const cx = mx((wrist.x + midMcp.x) / 2);
      const cy = my((wrist.y + midMcp.y) / 2);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = state.holdProgress >= 0.99 ? '#4ade80' : '#ff6b6b';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * state.holdProgress);
      ctx.stroke();
      ctx.restore();
    }
  }, []);

  const startTracking = useCallback(async () => {
    setErrorText(null);
    setStatus('loading');
    setLiveHint('Opening camera & loading hand tracker...');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        stopTracking();
        return;
      }
      video.srcObject = stream;
      await video.play();

      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      let landmarker: HandLandmarker;
      try {
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        // Fallback to CPU if WebGL delegate isn't available
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      landmarkerRef.current = landmarker;
      setStatus('active');
      setLiveHint('Show 1 or 2 hands in front of camera');

      const loop = () => {
        const vid = videoRef.current;
        const lm = landmarkerRef.current;
        if (!vid || !lm) return;

        if (vid.readyState >= 2 && vid.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = vid.currentTime;
          const now = performance.now();
          const result = lm.detectForVideo(vid, now);
          const hands: HandLandmark[][] = result.landmarks || [];
          const state = engineRef.current.update(hands, now);
          drawOverlay(hands, state);

          if (state.activePoseLabel) {
            setLiveHint(state.activePoseLabel);
          } else {
            setLiveHint(hands.length === 0 ? 'Show 1 or 2 hands' : `${hands.length} hand(s)`);
          }

          if (state.command) {
            setLastCmd(state.command);
            if (soundOnRef.current) {
              const kind =
                state.command.type === 'zoom_in' || state.command.type === 'zoom_out'
                  ? 'zoom'
                  : state.command.type.startsWith('swipe') || state.command.type.startsWith('scroll')
                    ? 'swipe'
                    : 'hold';
              playGestureBeep(kind);
            }
            void dispatchToBridge(state.command);
          }
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopTracking();
      setStatus('error');
      const message =
        err instanceof Error
          ? err.message
          : 'Could not start camera or hand tracking model.';
      setErrorText(message);
    }
  }, [dispatchToBridge, drawOverlay, stopTracking]);

  useEffect(() => {
    if (!open) {
      stopTracking();
      return;
    }
    void startTracking();
    return () => {
      stopTracking();
    };
  }, [open, startTracking, stopTracking]);

  if (!open) return null;

  return (
    <div
      className={`fixed z-50 transition-all duration-200 ${
        minimized
          ? 'bottom-4 left-4 w-[240px]'
          : 'bottom-4 left-4 sm:left-6 w-[calc(100vw-2rem)] sm:w-[390px] max-w-[94vw]'
      } rounded-2xl bg-[#0b0507]/94 backdrop-blur-xl border border-[#ef4444]/35 shadow-[0_18px_60px_rgba(0,0,0,0.75)] overflow-hidden flex flex-col`}
      role="dialog"
      aria-label="Hand Gesture Controller"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-white/10 bg-[#14070a]/80">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-[#ef4444]/20 border border-[#ef4444]/40 flex items-center justify-center shrink-0">
            <Hand className="w-3.5 h-3.5 text-[#ff6b6b]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-xs font-semibold tracking-wider text-white truncate">
              HAND CONTROL
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-mono text-[9px] shrink-0 ${
              bridgeStatus === 'online'
                ? 'bg-[#166534]/40 text-[#4ade80]'
                : 'bg-white/8 text-[#94a3b8]'
            }`}
          >
            {bridgeStatus === 'online' ? (
              <Wifi className="w-2.5 h-2.5" aria-hidden="true" />
            ) : (
              <WifiOff className="w-2.5 h-2.5" aria-hidden="true" />
            )}
            {bridgeStatus === 'online' ? 'PC LIVE' : 'PREVIEW'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            aria-label={minimized ? 'Expand hand control' : 'Minimize hand control'}
            title={minimized ? 'Expand' : 'Minimize'}
            className="p-1 rounded-lg text-[#94a3b8] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {minimized ? (
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              stopTracking();
              onClose();
            }}
            aria-label="Close hand control"
            className="p-1 rounded-lg text-[#94a3b8] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Live Mirrored Webcam + Skeleton Canvas */}
      <div className={`relative w-full bg-black ${minimized ? 'aspect-[4/3]' : 'aspect-[4/3]'}`}>
        <video
          ref={videoRef}
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover -scale-x-100 opacity-85"
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />

        {/* Subtle status pill overlay */}
        <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
          <span className="px-2 py-0.5 rounded-md bg-black/70 border border-white/12 font-mono text-[10px] text-[#f8fafc] truncate">
            {status === 'loading' ? 'Loading model...' : liveHint}
          </span>
          {lastCmd && (
            <span className="px-2 py-0.5 rounded-md bg-[#b91c1c]/90 border border-[#fca5a5]/40 font-mono text-[10px] text-white shrink-0">
              {lastCmd.label}
            </span>
          )}
        </div>

        {(status === 'idle' || status === 'error') && (
          <div className="absolute inset-0 bg-[#0b0507]/88 flex flex-col items-center justify-center p-4 text-center gap-2.5">
            <CameraOff className="w-7 h-7 text-[#ff6b6b]" aria-hidden="true" />
            <div className="font-sans text-xs text-[#e2e8f0] max-w-[260px]">
              {errorText || 'Camera paused. Click Start to resume hand tracking.'}
            </div>
            <button
              type="button"
              onClick={() => void startTracking()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#b91c1c] hover:bg-[#dc2626] text-xs font-sans font-medium text-white cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Start Camera
            </button>
          </div>
        )}
      </div>

      {/* Controls & Gesture Guide (hidden when minimized) */}
      {!minimized && (
        <div className="p-3 flex flex-col gap-2.5">
          {pcFeedback && (
            <div className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 font-mono text-[10px] text-[#cbd5e1] truncate">
              {pcFeedback}
            </div>
          )}

          {/* Quick toggles */}
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setControlPc((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border font-sans font-medium transition-colors cursor-pointer ${
                controlPc
                  ? 'bg-[#b91c1c]/35 border-[#ef4444]/50 text-white'
                  : 'bg-white/4 border-white/10 text-[#94a3b8]'
              }`}
            >
              Control PC: {controlPc ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setSwipeMode((m) => (m === 'tabs' ? 'arrows' : 'tabs'))}
              className="px-2.5 py-1.5 rounded-xl border bg-white/4 hover:bg-white/8 border-white/10 font-sans text-[#e2e8f0] cursor-pointer"
            >
              Swipe: {swipeMode === 'tabs' ? 'Tabs' : 'Arrows'}
            </button>
            <button
              type="button"
              onClick={() => setScrollEnabled((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border font-sans transition-colors cursor-pointer ${
                scrollEnabled
                  ? 'bg-white/8 border-white/15 text-white'
                  : 'bg-white/3 border-white/8 text-[#64748b]'
              }`}
            >
              Up/Down Scroll: {scrollEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl border font-sans transition-colors cursor-pointer ${
                soundOn
                  ? 'bg-white/8 border-white/15 text-white'
                  : 'bg-white/3 border-white/8 text-[#64748b]'
              }`}
            >
              Beep: {soundOn ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Crisp Gesture Guide */}
          <div className="rounded-xl bg-white/4 border border-white/10 p-2.5 grid grid-cols-1 gap-1.5 text-[11px] font-sans text-[#cbd5e1]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white">Dono haath door / paas</span>
              <span className="font-mono text-[10px] text-[#4ade80]">Zoom In / Out</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white">4–5 ungli Right / Left</span>
              <span className="font-mono text-[10px] text-[#ff8b8b]">
                {swipeMode === 'tabs' ? 'Next / Prev Tab' : 'Right / Left Arrow'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white">4–5 ungli Up / Down</span>
              <span className="font-mono text-[10px] text-[#cbd5e1]">Scroll Page</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white">2 ungli (hold)</span>
              <span className="font-mono text-[10px] text-[#93c5fd]">New Tab (Ctrl+T)</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white">3 ungli (hold)</span>
              <span className="font-mono text-[10px] text-[#fcd34d]">Reset Zoom (100%)</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white">Fist / Mutthi (hold)</span>
              <span className="font-mono text-[10px] text-[#fca5a5]">Shrink Chrome</span>
            </div>
            <div className="pt-1 border-t border-white/8 text-[10px] text-[#94a3b8]">
              100% local camera. Specific tab ke liye bolo: <span className="text-white">"tab 2" / "tab 3" / "last tab"</span>.
            </div>
          </div>

          {/* True System-Wide All-Tabs Desktop Hand Controller */}
          <div className="rounded-xl bg-[#b91c1c]/12 border border-[#ef4444]/30 p-2.5 flex flex-col gap-1.5">
            <div className="font-sans text-[11px] font-medium text-white">
              Desktop Hand Mouse &amp; Scroll (All Apps)
            </div>
            <div className="font-sans text-[10px] text-[#cbd5e1] leading-snug">
              1 ungli = Cursor + Scroll UP, 2 ungli = Scroll DOWN, 5 ungli = Click, Fist = Minimize. YouTube, Chrome, Files, Gallery sab mein chalega:
            </div>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([HAND_AGENT_PYTHON_SCRIPT], { type: 'text/x-python' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = HAND_AGENT_FILENAME;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#b91c1c] hover:bg-[#dc2626] text-[11px] font-sans font-medium text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download {HAND_AGENT_FILENAME}
            </button>
            <code className="block px-2 py-1 rounded-md bg-black/55 font-mono text-[9.5px] text-[#fca5a5] select-all overflow-x-auto whitespace-nowrap">
              py -m pip install opencv-python mediapipe pyautogui
            </code>
          </div>

          {!hasToken && (
            <button
              type="button"
              onClick={onOpenBridgeSetup}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl bg-[#b91c1c]/85 hover:bg-[#dc2626] text-[11px] font-sans font-medium text-white cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              Pair PC Bridge Token (for Chrome control)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
