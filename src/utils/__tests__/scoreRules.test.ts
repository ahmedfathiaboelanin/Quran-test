import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCORE_RULES,
  amountForTotal,
  normalizeScoreRules,
  validateTiers,
} from '../scoreRules';
import type { ScoreRules } from '../scoreRules';
import { calculateTotalMistakes, getDroppedWeek } from '../monthlyRecords';
import { computeEvaluationPoints } from '../scoring';

describe('amountForTotal with the default rules', () => {
  it.each([
    [0, 500], [0.25, 200], [1, 200], [1.25, 0], [2.75, 0], [3, -100],
    [3.8, -100], [4, -150], [5, -250], [5.75, -250], [6, -600], [7.25, -725],
  ])('total %s → %s', (total, expected) => {
    expect(amountForTotal(total, DEFAULT_SCORE_RULES)).toBe(expected);
  });
});

describe('custom rules', () => {
  const rules: ScoreRules = {
    ...DEFAULT_SCORE_RULES,
    perfectAmount: 1000,
    tiers: [{ op: 'lt', limit: 2, amount: 100 }],
    perMistakePenalty: 50,
    dropHighestWeek: false,
  };

  it('uses the custom tiers and penalty', () => {
    expect(amountForTotal(0, rules)).toBe(1000);
    expect(amountForTotal(1.75, rules)).toBe(100);
    expect(amountForTotal(2, rules)).toBe(-100);
  });

  it('keeps every week when dropping is off', () => {
    const record = { week_1: 1, week_2: 3, monthly_exam: 2 };
    expect(calculateTotalMistakes(record, rules)).toBe(6);
    expect(calculateTotalMistakes(record, DEFAULT_SCORE_RULES)).toBe(3);
    expect(getDroppedWeek(record, rules)).toBeNull();
  });

  it('applies custom mistake weights', () => {
    const weights = { response: 2, prompt: 1, hesitation: 0.5 };
    expect(computeEvaluationPoints({ responseMistakes: 1, promptMistakes: 1, hesitations: 1 }, weights)).toBe(3.5);
  });
});

describe('validateTiers', () => {
  it('accepts the defaults and rejects a descending order', () => {
    expect(validateTiers(DEFAULT_SCORE_RULES.tiers)).toBeNull();
    expect(validateTiers([{ op: 'lt', limit: 4, amount: 0 }, { op: 'lt', limit: 3, amount: 0 }])).not.toBeNull();
    expect(validateTiers([{ op: 'lt', limit: 3, amount: 0 }, { op: 'lte', limit: 3, amount: 0 }])).toBeNull();
  });
});

describe('normalizeScoreRules', () => {
  it('falls back to defaults for bad values', () => {
    expect(normalizeScoreRules(null)).toEqual(DEFAULT_SCORE_RULES);
    const parsed = normalizeScoreRules({
      weights: { response: -1, prompt: '0.75' },
      tiers: [{ op: 'x', limit: 2, amount: 50 }, { limit: 'bad', amount: 1 }],
    });
    expect(parsed.weights).toEqual({ response: 1, prompt: 0.75, hesitation: 0.25 });
    expect(parsed.tiers).toEqual([{ op: 'lte', limit: 2, amount: 50 }]);
  });
});
