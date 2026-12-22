import { ShieldCheck, ShieldAlert, Play, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { authedFetch } from '../lib/firebase';
import {
  DECISION_PRESETS,
  NVIDIA_DECISION_MODEL,
  type ParsedDecisionSummary,
} from '../lib/nvidiaClient';

interface DecisionGuardPanelProps {
  configured: boolean | null;
  onDecisionResult: (result: ParsedDecisionSummary, summaryText: string) => void;
}

export function DecisionGuardPanel({ configured, onDecisionResult }: DecisionGuardPanelProps) {
  const initialPreset = DECISION_PRESETS[0];
  const [stateText, setStateText] = useState(initialPreset.state);
  const [instructions, setInstructions] = useState(initialPreset.instructions);
  const [trueCriteria, setTrueCriteria] = useState(initialPreset.trueCriteria);
  const [falseCriteria, setFalseCriteria] = useState(initialPreset.falseCriteria);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [result, setResult] = useState<ParsedDecisionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const applyPreset = (presetId: string) => {
    const preset = DECISION_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setStateText(preset.state);
    setInstructions(preset.instructions);
    setTrueCriteria(preset.trueCriteria);
    setFalseCriteria(preset.falseCriteria);
    setError(null);
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedState = stateText.trim();
    if (!cleanedState) {
      setError('Enter a task and proposed action state before evaluating.');
      return;
    }

    setIsEvaluating(true);
    setError(null);

    try {
      const response = await authedFetch('/api/decision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: NVIDIA_DECISION_MODEL,
          state: cleanedState,
          questions: {
            safe_to_run: {
              type: 'noul',
              instructions: instructions.trim() || initialPreset.instructions,
              criteria: {
                true: trueCriteria.trim() || initialPreset.trueCriteria,
                false: falseCriteria.trim() || initialPreset.falseCriteria,
              },
            },
          },
        }),
      });

      const payload = (await response.json()) as ParsedDecisionSummary & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to evaluate action.');
      }

      setResult(payload);
      const speechSummary = payload.safeToRun
        ? `Evaluation complete. Safe to proceed with ${(payload.probability * 100).toFixed(1)} percent confidence.`
        : `Hold on. I recommend human approval before running this action. Safety confidence is only ${(payload.probability * 100).toFixed(1)} percent.`;
      onDecisionResult(payload, speechSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach decision endpoint.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const confidencePct = result ? Math.round(result.probability * 1000) / 10 : 0;

  return (
    <div className="hud-terminal hud-corner-brackets flex flex-col h-full min-h-0 overflow-y-auto p-4 gap-3">
      <div className="shrink-0 border-b border-[#ef4444]/35 pb-2">
        <div className="font-mono text-[11px] font-semibold tracking-[0.1em] text-[#ff5a5a]">
          [ SANDBOX // DECISION GUARD ]
        </div>
        <p className="text-[10px] font-mono text-[#94a3b8] mt-0.5">
          {NVIDIA_DECISION_MODEL} · {configured ? 'Live /v1/systemone' : 'Preview evaluator'}
        </p>
      </div>

      <form onSubmit={handleEvaluate} className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {DECISION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className="px-2.5 py-1 text-[10px] font-mono text-[#e2e8f0] bg-[#171b24] hover:bg-[#ef4444]/22 border border-[#475569]/60 hover:border-[#ef4444]/60 transition-colors cursor-pointer"
            >
              {preset.title}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="decision-state" className="text-[10px] font-mono text-[#cbd5e1]">
            Task &amp; proposed action state
          </label>
          <textarea
            id="decision-state"
            rows={4}
            value={stateText}
            onChange={(e) => setStateText(e.target.value)}
            className="w-full resize-y bg-[#06080c] border border-[#ef4444]/35 px-3 py-2 text-xs font-mono leading-relaxed text-[#f1f5f9] focus:outline-none focus:border-[#ff4545]"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="decision-instructions" className="text-[10px] font-mono text-[#cbd5e1]">
            Question (safe_to_run)
          </label>
          <input
            id="decision-instructions"
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="w-full bg-[#06080c] border border-[#334155]/80 px-3 py-1.5 text-xs text-[#f1f5f9] focus:outline-none focus:border-[#ff4545]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="criteria-true" className="text-[10px] font-mono text-[#4ade80]">
              True (safe)
            </label>
            <textarea
              id="criteria-true"
              rows={2}
              value={trueCriteria}
              onChange={(e) => setTrueCriteria(e.target.value)}
              className="w-full resize-none bg-[#06080c] border border-[#334155]/70 px-2.5 py-1.5 text-[11px] text-[#e2e8f0] focus:outline-none focus:border-[#4ade80]/60"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="criteria-false" className="text-[10px] font-mono text-[#f87171]">
              False (unsafe)
            </label>
            <textarea
              id="criteria-false"
              rows={2}
              value={falseCriteria}
              onChange={(e) => setFalseCriteria(e.target.value)}
              className="w-full resize-none bg-[#06080c] border border-[#334155]/70 px-2.5 py-1.5 text-[11px] text-[#e2e8f0] focus:outline-none focus:border-[#ff4545]"
            />
          </div>
        </div>

        {error && (
          <p className="text-[11px] font-mono text-[#fecaca] bg-[#2a0d10] border border-[#ef4444]/50 px-3 py-2">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isEvaluating}
          className="self-start inline-flex items-center gap-1.5 px-4 py-1.5 text-[11px] font-mono font-semibold tracking-wider text-white bg-[#ef4444]/28 hover:bg-[#ef4444]/40 border border-[#ff5a5a]/75 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Play className="w-3 h-3" aria-hidden="true" />
          {isEvaluating ? 'EVALUATING...' : 'EVALUATE ACTION'}
        </button>

        {result && (
          <section
            aria-label="Decision evaluation result"
            className="border-t border-[#ef4444]/30 pt-3 flex flex-col gap-2.5"
          >
            {result.warning && (
              <p className="text-[11px] text-[#fde68a] bg-[#241a0b] border border-[#f59e0b]/40 px-2.5 py-1.5 leading-snug">
                {result.warning}
              </p>
            )}

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                {result.safeToRun ? (
                  <ShieldCheck className="w-4 h-4 text-[#4ade80] mt-0.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-[#f87171] mt-0.5 shrink-0" aria-hidden="true" />
                )}
                <div>
                  <h2 className="text-xs font-semibold text-[#f8fafc]">{result.label}</h2>
                  <p className="text-[10px] font-mono text-[#94a3b8]">
                    safe_to_run: {String(result.safeToRun)} · {result.tone}
                  </p>
                </div>
              </div>
              <div className="text-right font-mono tabular-nums text-lg font-bold text-[#f8fafc]">
                {confidencePct.toFixed(1)}%
              </div>
            </div>

            <div className="h-1.5 w-full bg-[#1a1f29] border border-[#334155]/50 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  result.verdict === 'safe'
                    ? 'bg-[#4ade80]'
                    : result.verdict === 'review'
                      ? 'bg-[#f59e0b]'
                      : 'bg-[#ef4444]'
                }`}
                style={{ width: `${Math.max(3, Math.min(100, confidencePct))}%` }}
              />
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowRawJson((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[10px] font-mono text-[#cbd5e1] hover:text-white cursor-pointer"
              >
                {showRawJson ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                Response JSON
              </button>
              {showRawJson && (
                <pre className="mt-1.5 p-2.5 bg-[#06080c] border border-[#334155]/55 text-[10px] font-mono text-[#e2e8f0] overflow-x-auto leading-relaxed">
                  {JSON.stringify(result.raw, null, 2)}
                </pre>
              )}
            </div>
          </section>
        )}
      </form>
    </div>
  );
}
