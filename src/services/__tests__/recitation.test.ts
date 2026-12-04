import { describe, expect, it } from 'vitest';
import { recitationRow, recitationScore } from '../testSessionService';

const base = {
  sheetId: 'sheet-1',
  examineeId: 'examinee-1',
  slot: 'week_1' as const,
  recited_on: '2026-12-02',
  portion: '  الجزء الأول من البقرة ',
  attended: true,
  response_mistakes: 2,
  prompt_mistakes: 1,
  hesitations: 1,
  notes: '',
};

describe('recitation rows', () => {
  it('scores mistakes with the test weights', () => {
    expect(recitationScore(base)).toBe(2.75);
  });

  it('trims the portion and stores the score', () => {
    expect(recitationRow(base)).toMatchObject({
      portion: 'الجزء الأول من البقرة',
      score: 2.75,
      attended: true,
    });
  });

  it('drops mistakes and score for an absent examinee', () => {
    expect(recitationRow({ ...base, attended: false })).toMatchObject({
      attended: false,
      response_mistakes: 0,
      prompt_mistakes: 0,
      hesitations: 0,
      score: null,
    });
  });

  it('rejects the monthly exam slot', () => {
    expect(() =>
      recitationRow({ ...base, slot: 'monthly_exam' as never }),
    ).toThrow('أسبوع السرد غير معروف');
  });
});
