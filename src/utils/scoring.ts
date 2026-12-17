import { formatNumber } from './helpers';
import { getScoreRules } from './scoreRules';
import type { MistakeWeights } from './scoreRules';

/** Default weights; the ones in use come from the settings (getScoreRules). */
export const HESITATION_POINTS = 0.25;
export const RESPONSE_MISTAKE_POINTS = 1;
export const PROMPT_POINTS = 0.5;

export interface MistakeCounts {
  responseMistakes: number;
  promptMistakes: number;
  hesitations: number;
}

export function computeEvaluationPoints(
  counts: MistakeCounts,
  weights: MistakeWeights = getScoreRules().weights,
): number {
  const total =
    counts.responseMistakes * weights.response +
    counts.promptMistakes * weights.prompt +
    counts.hesitations * weights.hesitation;
  return Math.round(total * 100) / 100;
}

/** Formats deduction points using Arabic digits, e.g. 0.25 → ٠٫٢٥. */
export function formatPoints(points: number): string {
  return formatNumber(Math.round(points * 100) / 100);
}

/** Arabic label of a weight, e.g. 1 → "درجة", 0.5 → "نصف درجة", 0.75 → "٠٫٧٥ درجة". */
export function weightLabel(points: number): string {
  if (points === 1) return 'درجة';
  if (points === 0.5) return 'نصف درجة';
  if (points === 0.25) return 'ربع درجة';
  if (points === 2) return 'درجتان';
  return `${formatPoints(points)} درجة`;
}
