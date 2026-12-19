import { getSupabaseClient } from '../lib/supabase';
import type {
  MonthlyRecord,
  SheetSlot,
  TestAbsence,
  TestAbsenceInput,
} from '../types/monthlySheet';
import { SHEET_SLOTS, WEEK_SLOTS } from '../types/monthlySheet';
import { weeksToAutoMark } from '../utils/absences';
import { MonthlySheetServiceError } from './monthlySheetService';

type DbRow = Record<string, unknown>;

function raise(message: string, cause: unknown): never {
  throw new MonthlySheetServiceError(message, cause);
}

function mapAbsence(row: DbRow): TestAbsence {
  return {
    id: String(row.id),
    sheet_id: String(row.sheet_id),
    examinee_id: String(row.examinee_id),
    slot: String(row.slot) as SheetSlot,
    excused: Boolean(row.excused),
    reason: String(row.reason ?? ''),
    auto_marked: Boolean(row.auto_marked),
    updated_at: String(row.updated_at ?? ''),
  };
}

/** Every test absence recorded in one monthly sheet. */
export async function fetchTestAbsences(sheetId: string): Promise<TestAbsence[]> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('test_absences')
    .select('*')
    .eq('sheet_id', sheetId);

  if (error) raise('تعذّر تحميل الغياب.', error);
  return ((data ?? []) as DbRow[]).map(mapAbsence);
}

/** Records (or updates) one absence. The examiner's choice is never "auto". */
export async function saveTestAbsence(input: TestAbsenceInput): Promise<TestAbsence> {
  if (!SHEET_SLOTS.includes(input.slot)) {
    throw new MonthlySheetServiceError('خانة الاختبار غير معروفة.');
  }
  if (input.excused && !input.reason.trim()) {
    throw new MonthlySheetServiceError('اكتب العذر: الغياب بعذر يحتاج سببًا.');
  }
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('test_absences')
    .upsert(
      {
        sheet_id: input.sheetId,
        examinee_id: input.examineeId,
        slot: input.slot,
        excused: input.excused,
        reason: input.excused ? input.reason.trim() : '',
        auto_marked: false,
      },
      { onConflict: 'sheet_id,examinee_id,slot' },
    )
    .select('*')
    .single();

  if (error) raise('تعذّر حفظ الغياب.', error);
  return mapAbsence(data as DbRow);
}

export async function deleteTestAbsence(
  sheetId: string,
  examineeId: string,
  slots: SheetSlot[],
): Promise<void> {
  if (slots.length === 0) return;
  const client = await getSupabaseClient();
  const { error } = await client
    .from('test_absences')
    .delete()
    .eq('sheet_id', sheetId)
    .eq('examinee_id', examineeId)
    .in('slot', slots);

  if (error) raise('تعذّر حذف الغياب.', error);
}

/**
 * Keeps absences in step with a saved monthly record:
 * - a slot that now has a score is no longer an absence;
 * - empty weeks before the latest scored week become unexcused absences
 *   (auto-marked) until the examiner adds an excuse or removes them.
 */
export async function syncTestAbsences(record: MonthlyRecord): Promise<void> {
  const scored = new Set<SheetSlot>(
    SHEET_SLOTS.filter((slot) => typeof record[slot] === 'number'),
  );
  const scoredWeeks = new Set<SheetSlot>(WEEK_SLOTS.filter((slot) => scored.has(slot)));

  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('test_absences')
    .select('slot')
    .eq('sheet_id', record.sheet_id)
    .eq('examinee_id', record.examinee_id);
  if (error) raise('تعذّر تحميل الغياب.', error);

  const absent = new Set<SheetSlot>(
    ((data ?? []) as DbRow[]).map((row) => String(row.slot) as SheetSlot),
  );

  const nowPresent = [...absent].filter((slot) => scored.has(slot));
  if (nowPresent.length > 0) {
    await deleteTestAbsence(record.sheet_id, record.examinee_id, nowPresent);
    nowPresent.forEach((slot) => absent.delete(slot));
  }

  const missing = weeksToAutoMark(scoredWeeks, absent);
  if (missing.length === 0) return;

  const { error: insertError } = await client.from('test_absences').upsert(
    missing.map((slot) => ({
      sheet_id: record.sheet_id,
      examinee_id: record.examinee_id,
      slot,
      excused: false,
      reason: '',
      auto_marked: true,
    })),
    { onConflict: 'sheet_id,examinee_id,slot', ignoreDuplicates: true },
  );
  if (insertError) raise('تعذّر تسجيل الغياب التلقائي.', insertError);
}
