import { formatNumber } from './helpers';

/**
 * Editable scoring rules, stored in the `app_settings` table under
 * `score_rules`. The database trigger reads the same JSON (see the migration
 * 20261217000000_score_rules.sql), so both always agree.
 */

export interface MistakeWeights {
  /** Points of each wrong response. */
  response: number;
  /** Points of each prompt from the examiner. */
  prompt: number;
  /** Points of each hesitation. */
  hesitation: number;
}

export type TierOperator = 'lte' | 'lt';

/** "If the total is ≤ / < limit, the amount is `amount`." */
export interface AmountTier {
  op: TierOperator;
  limit: number;
  amount: number;
}

export interface ScoreRules {
  weights: MistakeWeights;
  /** Drop the highest (worst) week when adding up the month. */
  dropHighestWeek: boolean;
  /** Amount for a month with a total of exactly 0. */
  perfectAmount: number;
  /** Checked in order after the perfect case; the first match wins. */
  tiers: AmountTier[];
  /** Past every tier: the amount is −(total × this). */
  perMistakePenalty: number;
}

export const DEFAULT_SCORE_RULES: ScoreRules = {
  weights: { response: 1, prompt: 0.5, hesitation: 0.25 },
  dropHighestWeek: true,
  perfectAmount: 500,
  tiers: [
    { op: 'lte', limit: 1, amount: 200 },
    { op: 'lt', limit: 3, amount: 0 },
    { op: 'lt', limit: 4, amount: -100 },
    { op: 'lt', limit: 5, amount: -150 },
    { op: 'lt', limit: 6, amount: -250 },
  ],
  perMistakePenalty: 100,
};

export const MAX_TIERS = 12;

const round2 = (value: number) => Math.round(value * 100) / 100;

function num(value: unknown, fallback: number, { min }: { min?: number } = {}): number {
  const raw = typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
  if (!Number.isFinite(raw)) return fallback;
  if (min !== undefined && raw < min) return fallback;
  return round2(raw);
}

/** Accepts any stored value and returns valid rules, using defaults for gaps. */
export function normalizeScoreRules(value: unknown): ScoreRules {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const weightsSource = (
    typeof source.weights === 'object' && source.weights !== null ? source.weights : {}
  ) as Record<string, unknown>;
  const d = DEFAULT_SCORE_RULES;

  let tiers = d.tiers;
  if (Array.isArray(source.tiers)) {
    const parsed: AmountTier[] = [];
    for (const item of source.tiers.slice(0, MAX_TIERS)) {
      if (typeof item !== 'object' || item === null) continue;
      const tier = item as Record<string, unknown>;
      const limit = num(tier.limit, Number.NaN, { min: 0 });
      const amount = num(tier.amount, Number.NaN);
      if (!Number.isFinite(limit) || !Number.isFinite(amount)) continue;
      parsed.push({ op: tier.op === 'lt' ? 'lt' : 'lte', limit, amount });
    }
    tiers = parsed;
  }

  return {
    weights: {
      response: num(weightsSource.response, d.weights.response, { min: 0 }),
      prompt: num(weightsSource.prompt, d.weights.prompt, { min: 0 }),
      hesitation: num(weightsSource.hesitation, d.weights.hesitation, { min: 0 }),
    },
    dropHighestWeek:
      typeof source.dropHighestWeek === 'boolean' ? source.dropHighestWeek : d.dropHighestWeek,
    perfectAmount: num(source.perfectAmount, d.perfectAmount),
    tiers,
    perMistakePenalty: num(source.perMistakePenalty, d.perMistakePenalty, { min: 0 }),
  };
}

/** Returns an error message, or null when the tiers are in a usable order. */
export function validateTiers(tiers: readonly AmountTier[]): string | null {
  for (let i = 1; i < tiers.length; i += 1) {
    const prev = tiers[i - 1];
    const cur = tiers[i];
    if (cur.limit < prev.limit || (cur.limit === prev.limit && !(prev.op === 'lt' && cur.op === 'lte'))) {
      return `حدود الشرائح يجب أن تكون تصاعدية (الشريحة ${formatNumber(i + 1)} لا تأتي بعد ${formatNumber(i)}).`;
    }
  }
  return null;
}

/** Amount (reward or penalty) for a monthly total under these rules. */
export function amountForTotal(total: number, rules: ScoreRules): number {
  const safe = Number.isFinite(total) ? Math.max(0, total) : 0;
  if (safe === 0) return rules.perfectAmount;
  for (const tier of rules.tiers) {
    if (tier.op === 'lte' ? safe <= tier.limit : safe < tier.limit) return tier.amount;
  }
  return -round2(safe * rules.perMistakePenalty);
}

// ---------------------------------------------------------------------------
// Rules in use. Calculations read them by default so every screen agrees; the
// settings service updates them (cache first, then the saved value).
// ---------------------------------------------------------------------------

const CACHE_KEY = 'quran_cached_score_rules_v1';

function readCache(): ScoreRules {
  if (typeof window === 'undefined') return DEFAULT_SCORE_RULES;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? normalizeScoreRules(JSON.parse(raw)) : DEFAULT_SCORE_RULES;
  } catch {
    return DEFAULT_SCORE_RULES;
  }
}

let activeRules: ScoreRules = readCache();
const listeners = new Set<(rules: ScoreRules) => void>();

export function getScoreRules(): ScoreRules {
  return activeRules;
}

export function setScoreRules(rules: ScoreRules): void {
  activeRules = rules;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(rules));
    } catch {
      // The cache is only an offline convenience.
    }
  }
  listeners.forEach((listener) => listener(rules));
}

export function subscribeScoreRules(listener: (rules: ScoreRules) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
