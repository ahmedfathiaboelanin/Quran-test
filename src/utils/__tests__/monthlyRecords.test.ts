import { describe, expect, it } from 'vitest';
import {
  calculateMonthlyAmount,
  calculateTotalMistakes,
  getDroppedWeek,
  getRecordedSlots,
  calculateRecordAmount,
  hasRecordedScore,
  cancelledReward,
} from '../monthlyRecords';

describe('calculateTotalMistakes', () => {
  it('drops the highest recorded week and adds the monthly exam', () => {
    expect(
      calculateTotalMistakes({
        week_1: 1,
        week_2: 2,
        week_3: 0,
        week_4: 0,
        week_5: 0,
        monthly_exam: 4,
      }),
    ).toBe(5);
  });

  it('matches the requested example without a monthly exam', () => {
    expect(
      calculateTotalMistakes({
        week_1: 1,
        week_2: 2,
        week_3: 0,
        week_4: 0,
        week_5: 0,
        monthly_exam: null,
      }),
    ).toBe(1);
  });

  it('ignores null weeks and drops the highest among recorded weeks only', () => {
    expect(
      calculateTotalMistakes({
        week_1: null,
        week_2: 3,
        week_3: null,
        week_4: 1,
        week_5: null,
        monthly_exam: null,
      }),
    ).toBe(1);
  });

  it('drops the only recorded week, leaving zero weekly mistakes', () => {
    expect(
      calculateTotalMistakes({
        week_1: null,
        week_2: 7,
        week_3: null,
        week_4: null,
        week_5: null,
        monthly_exam: 2,
      }),
    ).toBe(2);
  });

  it('includes the fifth week when it is recorded', () => {
    expect(
      calculateTotalMistakes({
        week_1: 2,
        week_2: null,
        week_3: 4,
        week_4: 1,
        week_5: 5,
        monthly_exam: 3,
      }),
    ).toBe(10);
  });

  it('returns the monthly exam when no weeks are recorded', () => {
    expect(
      calculateTotalMistakes({
        week_1: null,
        week_2: null,
        week_3: null,
        week_4: null,
        week_5: null,
        monthly_exam: 6,
      }),
    ).toBe(6);
  });

  it('returns zero for an empty record', () => {
    expect(calculateTotalMistakes({})).toBe(0);
  });

  it('handles recorded zeroes correctly', () => {
    expect(
      calculateTotalMistakes({
        week_1: 0,
        week_2: 0,
        week_3: 0,
        week_4: null,
        week_5: null,
        monthly_exam: null,
      }),
    ).toBe(0);
  });

  it('supports fractional weekly scores and avoids floating-point artefacts', () => {
    expect(
      calculateTotalMistakes({
        week_1: 0.1,
        week_2: 0.2,
        week_3: 0.3,
        week_4: null,
        week_5: null,
        monthly_exam: 0.4,
      }),
    ).toBe(0.7);
  });

  it('supports a fractional monthly review score', () => {
    expect(
      calculateTotalMistakes({
        week_1: null,
        week_2: null,
        week_3: null,
        week_4: null,
        week_5: null,
        monthly_exam: 1.25,
      }),
    ).toBe(1.25);
  });
});

describe('calculateMonthlyAmount', () => {
  it.each([
    [0, 500],
    [0.5, 200],
    [1, 200],
    [1.5, 0],
    [2, 0],
    [2.99, 0],
    [3, -100],
    [3.25, -100],
    [3.5, -100],
    [3.75, -100],
    [3.9, -100],
    [4, -150],
    [4.25, -150],
    [4.75, -150],
    [4.9, -150],
    [5, -250],
    [5.25, -250],
    [5.75, -250],
    [5.99, -250],
    [6, -600],
    [6.25, -625],
    [6.5, -650],
    [7.25, -725],
  ])('maps a total of %s to %s', (total, expected) => {
    expect(calculateMonthlyAmount(total)).toBe(expected);
  });

  it('treats invalid or negative totals as zero', () => {
    expect(calculateMonthlyAmount(Number.NaN)).toBe(500);
    expect(calculateMonthlyAmount(-2)).toBe(500);
  });

  it('returns 0 when isAccountable is false (exempt examinee)', () => {
    expect(calculateMonthlyAmount(0, false)).toBe(0);
    expect(calculateMonthlyAmount(1, false)).toBe(0);
    expect(calculateMonthlyAmount(4, false)).toBe(0);
    expect(calculateMonthlyAmount(7.25, false)).toBe(0);
  });
});

describe('weekly score helpers', () => {
  it('reports the dropped week and the recorded slots', () => {
    const record = {
      week_1: 1,
      week_2: 4,
      week_3: null,
      week_4: 2,
      week_5: null,
      monthly_exam: null,
    };

    expect(getDroppedWeek(record)).toBe(4);
    expect(getRecordedSlots(record)).toEqual(['week_1', 'week_2', 'week_4']);
  });

  it('returns null when no week is recorded', () => {
    expect(getDroppedWeek({ monthly_exam: 2 })).toBeNull();
  });
});

describe('calculateRecordAmount', () => {
  const empty = {
    week_1: null,
    week_2: null,
    week_3: null,
    week_4: null,
    week_5: null,
    monthly_exam: null,
  };

  it('gives no reward to a month without any recorded score', () => {
    expect(calculateRecordAmount(empty)).toBe(0);
    expect(hasRecordedScore(empty)).toBe(false);
  });

  it('rewards a perfect month once a score is recorded', () => {
    expect(calculateRecordAmount({ ...empty, week_1: 0 })).toBe(500);
    expect(calculateRecordAmount({ ...empty, monthly_exam: 0 })).toBe(500);
  });

  it('applies the usual penalties and exemption', () => {
    expect(calculateRecordAmount({ ...empty, week_1: 1, week_2: 2, week_3: 0, week_4: 1, monthly_exam: 1 })).toBe(-100);
    expect(calculateRecordAmount({ ...empty, week_1: 0 }, false)).toBe(0);
  });
});

describe('unexcused absence cancels the reward', () => {
  const base = { week_1: 0, week_2: null, week_3: 0, week_4: 0, week_5: null, monthly_exam: 0 };

  it('removes +500 when there is an unexcused absence', () => {
    expect(calculateRecordAmount(base, true, true)).toBe(0);
    expect(cancelledReward(base, true, true)).toBe(500);
  });

  it('keeps the reward without an unexcused absence', () => {
    expect(calculateRecordAmount(base, true, false)).toBe(500);
    expect(cancelledReward(base, true, false)).toBe(0);
  });

  it('keeps penalties', () => {
    expect(calculateRecordAmount({ ...base, week_1: 2, week_3: 2, monthly_exam: 3 }, true, true)).toBe(-250);
    expect(cancelledReward({ ...base, week_1: 2, week_3: 2, monthly_exam: 3 }, true, true)).toBe(0);
  });
});
