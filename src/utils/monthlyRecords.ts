import { WEEK_SLOTS } from '../types/monthlySheet';
import { amountForTotal, getScoreRules } from './scoreRules';
import type { ScoreRules } from './scoreRules';
import type {
  MonthlyScoreFields,
  SheetSlot,
} from '../types/monthlySheet';

type ScoreInput = Partial<MonthlyScoreFields>;

function recordedWeekValues(record: ScoreInput): number[] {
  return WEEK_SLOTS.map((slot) => record[slot]).filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
}

/**
 * Monthly total rule:
 *   sum(recorded weeks) - highest(recorded weeks) + monthly_exam
 *
 * The highest weekly mistake count (the worst week) is dropped. If no week has
 * been recorded, the weekly contribution is zero. A missing monthly exam is
 * treated as zero.
 */
export function calculateTotalMistakes(
  record: ScoreInput,
  rules: ScoreRules = getScoreRules(),
): number {
  const weeks = recordedWeekValues(record);
  const weeklySum = weeks.reduce((sum, value) => sum + value, 0);
  const droppedWeek = rules.dropHighestWeek && weeks.length > 0 ? Math.max(...weeks) : 0;
  const monthlyExam = record.monthly_exam ?? 0;

  // Scores may be fractional; avoid floating-point artefacts in the total.
  return Math.round((weeklySum - droppedWeek + monthlyExam) * 100) / 100;
}

/**
 * Automatic monthly amount (reward/penalty) derived from the total mistakes:
 *   0         → +500
 *   0 < n ≤ 1 → +200
 *   1 < n < 3 → 0
 *   3 ≤ n < 4 → -100
 *   4 ≤ n < 5 → -150
 *   5 ≤ n < 6 → -250
 *   n ≥ 6     → -(n × 100)
 *
 * If the examinee is exempt from accountability (isAccountable = false),
 * the amount is always 0.
 *
 * These are the default tiers; the ones in use come from the settings
 * (ScoreRules.tiers), which the database trigger reads too.
 */
export function calculateMonthlyAmount(
  totalMistakes: number,
  isAccountable: boolean = true,
  rules: ScoreRules = getScoreRules(),
): number {
  if (!isAccountable) return 0;
  return amountForTotal(totalMistakes, rules);
}

/** True when the record has at least one score (a week or the monthly exam). */
export function hasRecordedScore(record: ScoreInput): boolean {
  return [...WEEK_SLOTS, 'monthly_exam' as const].some((slot) => {
    const value = record[slot];
    return typeof value === 'number' && Number.isFinite(value);
  });
}

/**
 * Score amount of one monthly record. A month without any recorded score
 * (absent every time, or nothing entered yet) earns no reward and no penalty:
 * an empty total of 0 must not count as "no mistakes" (+500).
 *
 * An unexcused test absence in the month cancels the reward (+500 / +200);
 * penalties still apply. Excused absences do not cancel it.
 */
export function calculateRecordAmount(
  record: ScoreInput,
  isAccountable: boolean = true,
  hasUnexcusedAbsence: boolean = false,
): number {
  if (!hasRecordedScore(record)) return 0;
  const amount = calculateMonthlyAmount(calculateTotalMistakes(record), isAccountable);
  return hasUnexcusedAbsence && amount > 0 ? 0 : amount;
}

/** The reward an unexcused absence cancelled (0 when nothing was cancelled). */
export function cancelledReward(
  record: ScoreInput,
  isAccountable: boolean,
  hasUnexcusedAbsence: boolean,
): number {
  if (!hasUnexcusedAbsence) return 0;
  return calculateRecordAmount(record, isAccountable) - calculateRecordAmount(record, isAccountable, true);
}

/** Returns the weekly score that the rule drops, or null when no week is recorded. */
export function getDroppedWeek(
  record: ScoreInput,
  rules: ScoreRules = getScoreRules(),
): number | null {
  if (!rules.dropHighestWeek) return null;
  const weeks = recordedWeekValues(record);
  return weeks.length > 0 ? Math.max(...weeks) : null;
}

/** Slots that currently contain a recorded score. */
export function getRecordedSlots(record: ScoreInput): SheetSlot[] {
  return WEEK_SLOTS.filter((slot) => {
    const value = record[slot];
    return typeof value === 'number' && Number.isFinite(value);
  });
}
