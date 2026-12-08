import { describe, expect, it } from 'vitest';
import type { SheetSlot } from '../../types/monthlySheet';
import { calculateAbsenceFine, weeksToAutoMark } from '../absences';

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

  it('charges nothing to an exempt examinee', () => {
    const summary = calculateAbsenceFine([{ slot: 'week_1', excused: false }], false);
    expect(summary.fine).toBe(0);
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
