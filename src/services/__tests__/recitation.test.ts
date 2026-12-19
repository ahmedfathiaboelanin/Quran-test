import { describe, expect, it } from 'vitest';
import { autoAbsentRows, recitationRow, recitationScore } from '../testSessionService';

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

describe('automatic recitation absences', () => {
  const saved = (slot: 'week_1' | 'week_2' | 'week_3' | 'week_4', attended = true) => ({
    sheet_id: 'sheet-1',
    examinee_id: 'examinee-1',
    slot,
    attended,
  });

  it('marks the empty weeks before a recited week as unexcused absences', () => {
    const rows = autoAbsentRows([saved('week_3')], []);
    expect(rows.map((row) => row.slot)).toEqual(['week_1', 'week_2']);
    expect(rows[0]).toMatchObject({ attended: false, excused: false, auto_marked: true });
  });

  it('keeps weeks that already have a record', () => {
    const rows = autoAbsentRows([saved('week_3')], [{ examinee_id: 'examinee-1', slot: 'week_1' }]);
    expect(rows.map((row) => row.slot)).toEqual(['week_2']);
  });

  it('does nothing when the saved week is an absence', () => {
    expect(autoAbsentRows([saved('week_3', false)], [])).toEqual([]);
  });

  it('stores the excuse only for an absent recitation', () => {
    expect(recitationRow({ ...base, attended: false, excused: true, notes: 'مرض' })).toMatchObject({ excused: true });
    expect(recitationRow({ ...base, excused: true })).toMatchObject({ excused: false });
  });

  it('requires a reason for an excused absence', () => {
    expect(() => recitationRow({ ...base, attended: false, excused: true, notes: '  ' })).toThrow();
    expect(recitationRow({ ...base, attended: false, excused: false })).toMatchObject({ excused: false });
  });
});
