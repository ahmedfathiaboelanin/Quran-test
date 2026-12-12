import { describe, expect, it } from 'vitest';
import type { SheetSlot } from '../../types/monthlySheet';
import {
  DEFAULT_FINE_RULES,
  calculateAbsenceFine,
  normalizeFineRules,
  weeksToAutoMark,
} from '../absences';

describe('calculateAbsenceFine', () => {
  it('fines every unexcused absence 200', () => {
    const summary = calculateAbsenceFine([
      { slot: 'week_1', excused: false },
      { slot: 'week_3', excused: false },
    ]);
    expect(summary.fine).toBe(-400);
    expect(summary.unexcused).toBe(2);
  });

  it('lets the first excused absence go free and fines the rest 50', () => {
    const summary = calculateAbsenceFine([
      { slot: 'week_4', excused: true },
      { slot: 'week_1', excused: true },
      { slot: 'week_2', excused: true },
    ]);
    expect(summary.fine).toBe(-100);
    expect(summary.freeExcused).toBe(1);
    expect(summary.bySlot).toEqual({ week_1: 0, week_2: -50, week_4: -50 });
  });

  it('mixes excused and unexcused absences', () => {
    const summary = calculateAbsenceFine([
      { slot: 'week_1', excused: false },
      { slot: 'week_2', excused: true },
      { slot: 'monthly_exam', excused: true },
    ]);
    expect(summary.fine).toBe(-250);
  });

  it('does not take exemption into account (exempt examinees pay absence fines too)', () => {
    // calculateAbsenceFine has no exemption input: the same absences give the
    // same fine for every examinee.
    const summary = calculateAbsenceFine([{ slot: 'week_1', excused: false }]);
    expect(summary.fine).toBe(-200);
    expect(summary.unexcused).toBe(1);
  });

  it('is zero without absences', () => {
    expect(calculateAbsenceFine([]).fine).toBe(0);
  });
});

describe('weeksToAutoMark', () => {
  const set = (...slots: SheetSlot[]) => new Set<SheetSlot>(slots);

  it('marks the empty weeks before the latest recorded week', () => {
    expect(weeksToAutoMark(set('week_3'), set())).toEqual(['week_1', 'week_2']);
  });

  it('skips weeks that are recorded or already absent', () => {
    expect(weeksToAutoMark(set('week_2', 'week_4'), set('week_1'))).toEqual(['week_3']);
  });

  it('marks nothing for the first week or an empty record', () => {
    expect(weeksToAutoMark(set('week_1'), set())).toEqual([]);
    expect(weeksToAutoMark(set(), set())).toEqual([]);
  });

  it('ignores the monthly exam', () => {
    expect(weeksToAutoMark(set('monthly_exam'), set())).toEqual([]);
  });
});

describe('custom fine rules', () => {
  it('uses the configured amounts and free count', () => {
    const summary = calculateAbsenceFine(
      [
        { slot: 'week_1', excused: true },
        { slot: 'week_2', excused: true },
        { slot: 'week_3', excused: true },
        { slot: 'week_4', excused: false },
      ],
      { unexcusedFine: 300, excusedFine: 75, freeExcused: 2 },
    );
    expect(summary.fine).toBe(-375);
    expect(summary.freeExcused).toBe(2);
  });

  it('normalizes stored values and falls back to defaults', () => {
    expect(normalizeFineRules({ unexcusedFine: '250', excusedFine: -1, freeExcused: 2.7 })).toEqual({
      unexcusedFine: 250,
      excusedFine: 50,
      freeExcused: 2,
    });
    expect(normalizeFineRules(null)).toEqual(DEFAULT_FINE_RULES);
  });
});
