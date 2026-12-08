import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  const updates: Array<Record<string, unknown>> = [];
  const sessionDeletes: Array<Record<string, unknown>> = [];
  const absenceUpserts: Array<Record<string, unknown>> = [];
  const existingAbsences: Array<{ slot: string }> = [];
  const absenceDeletes: Array<Record<string, unknown>> = [];
  const row = {
    id: 'record-1',
    sheet_id: 'sheet-1',
    examinee_id: 'examinee-1',
    week_1: null,
    week_2: null,
    week_3: null,
    week_4: null,
    week_5: null,
    monthly_exam: null,
    amount: 500,
    total_mistakes: 0,
    updated_at: '2026-11-15T00:00:00.000Z',
  };

  const client = {
    from(table: string) {
      if (table === 'test_absences') {
        return {
          select() {
            return {
              eq() {
                return {
                  async eq() {
                    return { data: existingAbsences, error: null };
                  },
                };
              },
            };
          },
          async upsert(rows: Array<Record<string, unknown>>) {
            absenceUpserts.push(...rows);
            return { error: null };
          },
          delete() {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq(column: string, value: unknown) {
                filters[column] = value;
                return chain;
              },
              async in(column: string, values: unknown[]) {
                filters[column] = values;
                absenceDeletes.push(filters);
                return { error: null };
              },
            };
            return chain;
          },
        };
      }
      if (table === 'test_sessions') {
        return {
          delete() {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq(column: string, value: unknown) {
                filters[column] = value;
                return chain;
              },
              async in(column: string, values: unknown[]) {
                filters[column] = values;
                sessionDeletes.push(filters);
                return { error: null };
              },
            };
            return chain;
          },
        };
      }
      if (table !== 'monthly_records') {
        throw new Error(`Unexpected table: ${table}`);
      }
      return {
        select() {
          return {
            eq() {
              return {
                eq() {
                  return {
                    async maybeSingle() {
                      return { data: row, error: null };
                    },
                  };
                },
              };
            },
          };
        },
        update(payload: Record<string, unknown>) {
          updates.push(payload);
          return {
            eq() {
              return {
                select() {
                  return {
                    async single() {
                      return { data: { ...row, ...payload }, error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  return {
    updates,
    sessionDeletes,
    absenceUpserts,
    existingAbsences,
    absenceDeletes,
    client,
    row,
  };
});

vi.mock('../../lib/supabase', () => ({
  getSupabaseClient: async () => state.client,
  isSupabaseConfigured: true,
}));

import { saveTestScore, updateMonthlyRecord } from '../monthlySheetService';

describe('updateMonthlyRecord', () => {
  it('updates only scores and derives the amount from the new total', async () => {
    state.updates.length = 0;

    const record = await updateMonthlyRecord('record-1', { monthly_exam: 3 });

    expect(state.updates).toEqual([{ monthly_exam: 3 }]);
    expect(record.total_mistakes).toBe(3);
    expect(record.amount).toBe(-100);
  });

  it('preserves fractional monthly scores', async () => {
    state.updates.length = 0;

    const record = await updateMonthlyRecord('record-1', { monthly_exam: 2.5 });

    expect(state.updates).toEqual([{ monthly_exam: 2.5 }]);
    expect(record.total_mistakes).toBe(2.5);
    expect(record.amount).toBe(0);
  });

  it('preserves fractional weekly scores', async () => {
    state.updates.length = 0;

    const record = await updateMonthlyRecord('record-1', {
      week_1: 1.5,
      week_2: 2.25,
    });

    expect(state.updates).toEqual([{ week_1: 1.5, week_2: 2.25 }]);
    expect(record.total_mistakes).toBe(1.5);
    expect(record.amount).toBe(0);
  });
});

describe('clearing a score cell', () => {
  it('deletes the saved test details of every cleared slot', async () => {
    state.updates.length = 0;
    state.sessionDeletes.length = 0;

    await updateMonthlyRecord('record-1', { week_2: null, monthly_exam: null });

    expect(state.sessionDeletes).toEqual([
      {
        sheet_id: 'sheet-1',
        examinee_id: 'examinee-1',
        slot: ['week_2', 'monthly_exam'],
      },
    ]);
  });

  it('keeps the details when a score is changed, not cleared', async () => {
    state.sessionDeletes.length = 0;

    await updateMonthlyRecord('record-1', { week_1: 2 });

    expect(state.sessionDeletes).toEqual([]);
  });
});

describe('saveTestScore', () => {
  it('stores a float test score like 1.75 without integer rounding', async () => {
    state.updates.length = 0;

    const record = await saveTestScore({
      sheetId: 'sheet-1',
      examineeId: 'examinee-1',
      slot: 'week_1',
      score: 1.75,
    });

    expect(state.updates).toEqual([{ week_1: 1.75 }]);
    expect(record.week_1).toBe(1.75);
  });
});

describe('automatic absences', () => {
  it('marks the empty weeks before a scored week absent without excuse', async () => {
    state.absenceUpserts.length = 0;
    state.existingAbsences.length = 0;

    await updateMonthlyRecord('record-1', { week_3: 2 });

    expect(state.absenceUpserts.map((row) => row.slot)).toEqual(['week_1', 'week_2']);
    expect(state.absenceUpserts[0]).toMatchObject({ excused: false, auto_marked: true });
  });

  it('keeps an absence already recorded and clears one that now has a score', async () => {
    state.absenceUpserts.length = 0;
    state.absenceDeletes.length = 0;
    state.existingAbsences.splice(0, state.existingAbsences.length, { slot: 'week_1' }, { slot: 'week_3' });

    await updateMonthlyRecord('record-1', { week_3: 2 });

    expect(state.absenceDeletes).toEqual([
      { sheet_id: 'sheet-1', examinee_id: 'examinee-1', slot: ['week_3'] },
    ]);
    expect(state.absenceUpserts.map((row) => row.slot)).toEqual(['week_2']);
    state.existingAbsences.length = 0;
  });

  it('does not mark anything for the monthly exam', async () => {
    state.absenceUpserts.length = 0;

    await updateMonthlyRecord('record-1', { monthly_exam: 1 });

    expect(state.absenceUpserts).toEqual([]);
  });
});
