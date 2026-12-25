export type ResearchVisualKind = 'neural' | 'quantum' | 'biotech' | 'metrics' | 'systems';

export interface ResearchProfile {
  kind: ResearchVisualKind;
  label: string;
  subtitle: string;
  accentHex: string;
  accentSoft: string;
  glowRgba: string;
  variables: Array<{ label: string; value: string }>;
  stages: string[];
}

const PROFILES: Record<ResearchVisualKind, ResearchProfile> = {
  neural: {
    kind: 'neural',
    label: 'Neural Synthesis',
    subtitle: 'Deep model graph & synaptic attention',
    accentHex: '#ff5a5a',
    accentSoft: '#fecaca',
    glowRgba: 'rgba(255, 74, 74, 0.28)',
    variables: [
      { label: 'Attention Heads', value: '32' },
      { label: 'Context Depth', value: 'High' },
      { label: 'Coherence', value: '98%' },
    ],
    stages: ['Token Map', 'Weight Analysis', 'Hypothesis', 'Synthesis'],
  },
  quantum: {
    kind: 'quantum',
    label: 'Quantum Field',
    subtitle: 'Particle convergence & wave interference',
    accentHex: '#38bdf8',
    accentSoft: '#bae6fd',
    glowRgba: 'rgba(56, 189, 248, 0.26)',
    variables: [
      { label: 'Field Variance', value: '0.14' },
      { label: 'Phase Lock', value: '94%' },
      { label: 'Harmonics', value: '6' },
    ],
    stages: ['State Init', 'Superposition', 'Interference', 'Collapse'],
  },
  biotech: {
    kind: 'biotech',
    label: 'Bio-Helix Lab',
    subtitle: 'Molecular sequence & physiological dynamics',
    accentHex: '#4ade80',
    accentSoft: '#bbf7d0',
    glowRgba: 'rgba(74, 222, 128, 0.25)',
    variables: [
      { label: 'Sequence Integrity', value: '99.2%' },
      { label: 'Binding Fit', value: 'Optimal' },
      { label: 'Markers', value: '14' },
    ],
    stages: ['Sequence Scan', 'Fold Check', 'Pathway Map', 'Validation'],
  },
  metrics: {
    kind: 'metrics',
    label: 'Quantitative Spectrum',
    subtitle: 'Comparative signals, trends & risk distribution',
    accentHex: '#fbbf24',
    accentSoft: '#fde68a',
    glowRgba: 'rgba(251, 191, 36, 0.25)',
    variables: [
      { label: 'Signal Confidence', value: '91%' },
      { label: 'Volatility', value: 'Moderate' },
      { label: 'Factors', value: '12' },
    ],
    stages: ['Ingest', 'Normalize', 'Compare', 'Forecast'],
  },
  systems: {
    kind: 'systems',
    label: 'Systems Topology',
    subtitle: 'Architecture surface, dependencies & trade-offs',
    accentHex: '#a78bfa',
    accentSoft: '#ddd6fe',
    glowRgba: 'rgba(167, 139, 250, 0.25)',
    variables: [
      { label: 'Reliability', value: '99.9%' },
      { label: 'Coupling', value: 'Low' },
      { label: 'Layers', value: '4' },
    ],
    stages: ['Blueprint', 'Trade-offs', 'Edge Cases', 'Rollout'],
  },
};

export function classifyResearchTopic(text: string): ResearchProfile {
  const q = text.toLowerCase();

  if (
    /\b(dna|gene|genome|bio|biotech|cell|protein|virus|medicine|medical|health|heart|brain|neuro|clinic|disease|drug|vaccine|दवा|स्वास्थ्य|दिमाग|बायो)\b/.test(
      q
    )
  ) {
    return PROFILES.biotech;
  }

  if (
    /\b(quantum|physics|atom|particle|electron|gravity|relativity|space|galaxy|black hole|orbit|molecule|chemistry|energy|laser|क्वांटम|अंतरिक्ष|भौतिक)\b/.test(
      q
    )
  ) {
    return PROFILES.quantum;
  }

  if (
    /\b(stock|market|finance|revenue|profit|price|crypto|gdp|growth|chart|metric|data|stats|statistics|compare|comparison|survey|roi|budget|economics|बाजार|डेटा|मार्केट|बजट)\b/.test(
      q
    )
  ) {
    return PROFILES.metrics;
  }

  if (
    /\b(code|coding|api|server|database|sql|cloud|docker|vercel|deploy|architecture|system|security|bug|debug|frontend|backend|react|python|typescript|app|website|vs code|कोड|सर्वर|ऐप)\b/.test(
      q
    )
  ) {
    return PROFILES.systems;
  }

  return PROFILES.neural;
}

export function getResearchProfile(kind: ResearchVisualKind): ResearchProfile {
  return PROFILES[kind];
}

export function groupConversationsByDate<T extends { updatedAtMs: number }>(
  items: T[],
  nowMs = Date.now()
): Array<{ label: string; items: T[] }> {
  const todayStart = new Date(nowMs);
  todayStart.setHours(0, 0, 0, 0);
  const t0 = todayStart.getTime();
  const oneDay = 86_400_000;

  const groups: Record<string, T[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  for (const item of items) {
    const ts = item.updatedAtMs || 0;
    if (ts >= t0) {
      groups.Today.push(item);
    } else if (ts >= t0 - oneDay) {
      groups.Yesterday.push(item);
    } else if (ts >= t0 - 7 * oneDay) {
      groups['Previous 7 Days'].push(item);
    } else {
      groups.Older.push(item);
    }
  }

  return Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({ label, items: list }));
}
