import { RefreshCw, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authedFetch } from '../lib/firebase';

interface DiagResult {
  ok: boolean;
  keyStatus: string;
  keyDetail: string;
  chat: { status: string; model?: string; latencyMs?: number; detail: string };
  decision: { status: string; model?: string; latencyMs?: number; detail: string };
}

interface NetworkStatusPanelProps {
  elevenLabsConfigured: boolean;
  onClose: () => void;
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'working' || status === 'valid') {
    return <CheckCircle2 className="w-4 h-4 text-[#4ade80] shrink-0" aria-hidden="true" />;
  }
  if (status === 'degraded' || status === 'skipped') {
    return <AlertTriangle className="w-4 h-4 text-[#fbbf24] shrink-0" aria-hidden="true" />;
  }
  return <XCircle className="w-4 h-4 text-[#f87171] shrink-0" aria-hidden="true" />;
}

export function NetworkStatusPanel({ elevenLabsConfigured, onClose }: NetworkStatusPanelProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DiagResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runTest = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch('/api/test-nvidia');
      const data = (await res.json()) as DiagResult & { error?: string };
      if (!res.ok) {
        setError(data.error || `API check failed (${res.status}).`);
        return;
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run API check.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runTest();
  }, []);

  return (
    <div className="hud-terminal hud-corner-brackets flex flex-col h-full min-h-0 p-4 gap-3 overflow-y-auto">
      <div className="flex items-center justify-between gap-2 border-b border-[#ef4444]/35 pb-2">
        <span className="font-mono text-[11px] tracking-[0.1em] text-[#ff6b6b] font-semibold">
          [ NETWORK // API DIAGNOSTICS ]
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void runTest()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] tracking-wider text-[#f8fafc] bg-[#ef4444]/20 hover:bg-[#ef4444]/30 border border-[#ef4444]/55 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {loading ? 'TESTING' : 'RETEST'}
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

      {error && (
        <div className="font-mono text-xs text-[#fca5a5] border border-[#ef4444]/40 bg-[#ef4444]/10 p-2.5">
          {error}
        </div>
      )}

      {loading && !result && (
        <div className="font-mono text-xs text-[#cbd5e1] py-6 text-center">
          &gt; Probing NVIDIA Nemotron endpoints...
        </div>
      )}

      <div className="flex flex-col gap-2.5 font-mono text-xs">
        <div className="border border-[#334155]/60 bg-[#090c12] p-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <StatusIcon status={result ? result.keyStatus : 'skipped'} />
            <div>
              <div className="text-[#f8fafc] font-semibold">NVIDIA API Key</div>
              <div className="text-[11px] text-[#94a3b8] mt-0.5">
                {result ? result.keyDetail : 'Waiting for check...'}
              </div>
            </div>
          </div>
          <span className="text-[10px] uppercase text-[#cbd5e1]">{result?.keyStatus || '—'}</span>
        </div>

        <div className="border border-[#334155]/60 bg-[#090c12] p-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <StatusIcon status={result ? result.chat.status : 'skipped'} />
            <div>
              <div className="text-[#f8fafc] font-semibold">Chat Completions</div>
              <div className="text-[11px] text-[#94a3b8] mt-0.5">
                {result?.chat.model || 'nvidia/nemotron-3.5-super-vl-120b-a12b'}
              </div>
              <div className="text-[11px] text-[#cbd5e1] mt-1">
                {result ? result.chat.detail : 'Waiting for check...'}
              </div>
            </div>
          </div>
        </div>

        <div className="border border-[#334155]/60 bg-[#090c12] p-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <StatusIcon status={result ? result.decision.status : 'skipped'} />
            <div>
              <div className="text-[#f8fafc] font-semibold">Decision 8B Endpoint</div>
              <div className="text-[11px] text-[#94a3b8] mt-0.5">nvidia/nemotron-3.5-decision-8b</div>
              <div className="text-[11px] text-[#cbd5e1] mt-1">
                {result ? result.decision.detail : 'Waiting for check...'}
              </div>
            </div>
          </div>
        </div>

        <div className="border border-[#334155]/60 bg-[#090c12] p-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <StatusIcon status={elevenLabsConfigured ? 'working' : 'error'} />
            <div>
              <div className="text-[#f8fafc] font-semibold">ElevenLabs Voice TTS</div>
              <div className="text-[11px] text-[#94a3b8] mt-0.5">
                {elevenLabsConfigured
                  ? 'Configured · Called strictly on-demand when you click Listen'
                  : 'ELEVENLABS_API_KEY missing in Secrets (browser voice disabled)'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
