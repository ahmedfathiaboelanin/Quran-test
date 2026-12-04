import { getSupabaseClient } from '../lib/supabase';
import type {
  RecitationInput,
  RecitationRecord,
  RecitationSlot,
  SheetSlot,
  TestSession,
  TestSessionDetails,
} from '../types/monthlySheet';
import { computeEvaluationPoints } from '../utils/scoring';
import { MonthlySheetServiceError } from './monthlySheetService';

type DbRow = Record<string, unknown>;

const RECITATION_SLOTS: readonly RecitationSlot[] = [
  'week_1',
  'week_2',
  'week_3',
  'week_4',
  'week_5',
];

function asNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asCount(value: unknown): number {
  return Math.max(0, Math.trunc(asNumber(value)));
}

/**
 * PostgREST reports a missing table with code 42P01 / PGRST205. The migration
 * may not be applied yet, so callers can show a setup hint instead of failing.
 */
export function isMissingTableError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && current; depth += 1) {
    if (typeof current === 'object' && current !== null) {
      const candidate = current as { code?: unknown; message?: unknown; cause?: unknown };
      if (candidate.code === '42P01' || candidate.code === 'PGRST205') return true;
      if (
        typeof candidate.message === 'string' &&
        /relation .* does not exist|could not find the table/i.test(candidate.message)
      ) {
        return true;
      }
      current = candidate.cause;
    } else {
      break;
    }
  }
  return false;
}

function raise(message: string, cause: unknown): never {
  throw new MonthlySheetServiceError(message, cause);
}

function mapTestSession(row: DbRow): TestSession {
  return {
    id: String(row.id),
    sheet_id: String(row.sheet_id),
    examinee_id: String(row.examinee_id),
    slot: String(row.slot) as SheetSlot,
    taken_at: String(row.taken_at ?? ''),
    score: asNumber(row.score),
    details: (row.details ?? { questions: [] }) as TestSessionDetails,
  };
}

function mapRecitation(row: DbRow): RecitationRecord {
  const score = row.score;
  return {
    id: String(row.id),
    sheet_id: String(row.sheet_id),
    examinee_id: String(row.examinee_id),
    slot: String(row.slot) as RecitationSlot,
    recited_on: row.recited_on ? String(row.recited_on) : null,
    portion: String(row.portion ?? ''),
    attended: row.attended === undefined ? true : Boolean(row.attended),
    response_mistakes: asCount(row.response_mistakes),
    prompt_mistakes: asCount(row.prompt_mistakes),
    hesitations: asCount(row.hesitations),
    score: score === null || score === undefined ? null : asNumber(score),
    notes: String(row.notes ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

// ---------------------------------------------------------------------------
// Test sessions (details behind each monthly cell)
// ---------------------------------------------------------------------------

export interface SaveTestSessionInput {
  sheetId: string;
  examineeId: string;
  slot: SheetSlot;
  score: number;
  details: TestSessionDetails;
}

/** Stores (or replaces) the question-level details of one monthly cell. */
export async function saveTestSession(input: SaveTestSessionInput): Promise<void> {
  const client = await getSupabaseClient();
  const { error } = await client.from('test_sessions').upsert(
    {
      sheet_id: input.sheetId,
      examinee_id: input.examineeId,
      slot: input.slot,
      taken_at: input.details.takenAt,
      score: Math.round(input.score * 100) / 100,
      details: input.details,
    },
    { onConflict: 'sheet_id,examinee_id,slot' },
  );

  if (error) raise('تعذّر حفظ تفاصيل الاختبار.', error);
}

/**
 * Removes the saved details of monthly cells whose score was cleared, so a
 * cleared cell never shows the questions of an old test.
 */
export async function deleteTestSessions(
  sheetId: string,
  examineeId: string,
  slots: SheetSlot[],
): Promise<void> {
  if (slots.length === 0) return;
  const client = await getSupabaseClient();
  const { error } = await client
    .from('test_sessions')
    .delete()
    .eq('sheet_id', sheetId)
    .eq('examinee_id', examineeId)
    .in('slot', slots);

  if (error) raise('تعذّر حذف تفاصيل الاختبار.', error);
}

/** Returns the details saved for one monthly cell, or null when none exist. */
export async function fetchTestSession(
  sheetId: string,
  examineeId: string,
  slot: SheetSlot,
): Promise<TestSession | null> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('test_sessions')
    .select('*')
    .eq('sheet_id', sheetId)
    .eq('examinee_id', examineeId)
    .eq('slot', slot)
    .maybeSingle();

  if (error) raise('تعذّر تحميل تفاصيل الاختبار.', error);
  return data ? mapTestSession(data as DbRow) : null;
}

// ---------------------------------------------------------------------------
// Recitation (السرد)
// ---------------------------------------------------------------------------

export async function fetchRecitations(sheetId: string): Promise<RecitationRecord[]> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('recitation_records')
    .select('*')
    .eq('sheet_id', sheetId);

  if (error) raise('تعذّر تحميل سجلات السرد.', error);
  return ((data ?? []) as DbRow[]).map(mapRecitation);
}

/** Weighted recitation score; an absent examinee has no score. */
export function recitationScore(
  input: Pick<
    RecitationInput,
    'attended' | 'response_mistakes' | 'prompt_mistakes' | 'hesitations'
  >,
): number | null {
  if (!input.attended) return null;
  return computeEvaluationPoints({
    responseMistakes: input.response_mistakes,
    promptMistakes: input.prompt_mistakes,
    hesitations: input.hesitations,
  });
}

/** Database row for one recitation; absent examinees get no mistakes or score. */
export function recitationRow(input: RecitationInput): DbRow {
  if (!RECITATION_SLOTS.includes(input.slot)) {
    throw new MonthlySheetServiceError('أسبوع السرد غير معروف.');
  }

  const attended = input.attended;
  const counts = attended
    ? {
        response_mistakes: asCount(input.response_mistakes),
        prompt_mistakes: asCount(input.prompt_mistakes),
        hesitations: asCount(input.hesitations),
      }
    : { response_mistakes: 0, prompt_mistakes: 0, hesitations: 0 };

  return {
    sheet_id: input.sheetId,
    examinee_id: input.examineeId,
    slot: input.slot,
    recited_on: input.recited_on || null,
    portion: input.portion.trim(),
    attended,
    ...counts,
    score: recitationScore({ attended, ...counts }),
    notes: input.notes.trim(),
  };
}

export async function saveRecitation(input: RecitationInput): Promise<RecitationRecord> {
  const [saved] = await saveRecitations([input]);
  return saved;
}

/** Saves several recitations at once, e.g. a whole week for every examinee. */
export async function saveRecitations(
  inputs: RecitationInput[],
): Promise<RecitationRecord[]> {
  if (inputs.length === 0) return [];
  const rows = inputs.map(recitationRow);

  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('recitation_records')
    .upsert(rows, { onConflict: 'sheet_id,examinee_id,slot' })
    .select('*');

  if (error) raise('تعذّر حفظ السرد.', error);
  return ((data ?? []) as DbRow[]).map(mapRecitation);
}

export async function deleteRecitation(recordId: string): Promise<void> {
  const client = await getSupabaseClient();
  const { error } = await client.from('recitation_records').delete().eq('id', recordId);
  if (error) raise('تعذّر حذف السرد.', error);
}
