import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from '../lib/supabase';
import type {
  Examinee,
  ExamineeInput,
  ExamineePatch,
  MonthlyRecord,
  MonthlyRecordPatch,
  MonthlyRecordRow,
  MonthlySheet,
  MonthlySheetInput,
  QueuedTestTarget,
  SaveTestTarget,
  SheetSlot,
} from '../types/monthlySheet';
import { SHEET_SLOTS, WEEK_SLOTS } from '../types/monthlySheet';
import { syncTestAbsences } from './absenceService';
import {
  deleteTestSessions,
  isMissingTableError,
  saveTestSession,
} from './testSessionService';
import {
  calculateMonthlyAmount,
  calculateRecordAmount,
  calculateTotalMistakes,
} from '../utils/monthlyRecords';

export class MonthlySheetServiceError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'MonthlySheetServiceError';
    this.cause = cause;
  }
}

type DbRow = Record<string, unknown>;

const EXAMINEES_CACHE_KEY = 'quran_cached_examinees_v1';
const SHEETS_CACHE_KEY = 'quran_cached_monthly_sheets_v1';

function readCache<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeCache<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors; the cache is only an offline convenience.
  }
}

/** Cached examinees let the examiner pick a monthly target while offline. */
export function getCachedExaminees(): Examinee[] {
  return readCache<Examinee>(EXAMINEES_CACHE_KEY);
}

/** Cached monthly sheets let the examiner pick a target while offline. */
export function getCachedMonthlySheets(): MonthlySheet[] {
  return readCache<MonthlySheet>(SHEETS_CACHE_KEY);
}

let lastPickerCacheWarm = 0;

/**
 * Refreshes the offline picker cache used by the results screen. Failures are
 * ignored so a flaky connection never blocks the app.
 */
export async function cacheMonthlyPickerData(minIntervalMs = 60_000): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (Date.now() - lastPickerCacheWarm < minIntervalMs) return;

  try {
    await Promise.all([fetchExaminees({ activeOnly: true }), fetchMonthlySheets()]);
    lastPickerCacheWarm = Date.now();
  } catch {
    // Keep the previous cache when the network is unavailable and retry later.
  }
}


function asNumber(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mapExaminee(row: DbRow): Examinee {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    default_amount: asNumber(row.default_amount),
    is_active: Boolean(row.is_active),
    is_accountable:
      row.is_accountable === undefined ? true : Boolean(row.is_accountable),
    created_at: String(row.created_at ?? ''),
  };
}

function mapMonthlySheet(row: DbRow): MonthlySheet {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    has_fifth_week: Boolean(row.has_fifth_week),
    created_at: String(row.created_at ?? ''),
  };
}

function mapMonthlyRecord(row: DbRow): MonthlyRecord {
  const record: MonthlyRecord = {
    id: String(row.id),
    sheet_id: String(row.sheet_id),
    examinee_id: String(row.examinee_id),
    week_1: asNullableNumber(row.week_1),
    week_2: asNullableNumber(row.week_2),
    week_3: asNullableNumber(row.week_3),
    week_4: asNullableNumber(row.week_4),
    week_5: asNullableNumber(row.week_5),
    monthly_exam: asNullableNumber(row.monthly_exam),
    amount: asNumber(row.amount),
    total_mistakes: asNumber(row.total_mistakes),
    updated_at: String(row.updated_at ?? ''),
  };

  const totalMistakes = calculateTotalMistakes(record);

  return {
    ...record,
    total_mistakes: totalMistakes,
    amount: calculateRecordAmount(record),
  };
}

function normalizeName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new MonthlySheetServiceError('الاسم مطلوب.');
  }
  return trimmed;
}

/** Case/whitespace-insensitive key for matching names after an offline save. */
function normalizeLookupName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ar');
}

function normalizeAmount(amount: number): number {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new MonthlySheetServiceError('المبلغ يجب أن يكون رقمًا غير سالب.');
  }
  return Math.round(amount * 100) / 100;
}

/**
 * Amount written while inserting a record.
 *
 * Some deployed databases still have the legacy `amount >= 0` check. Keeping
 * this value non-negative lets the row be created there, while the database
 * trigger from the latest migration overwrites it with the exact signed
 * amount. The dashboard also derives the displayed amount from the scores, so
 * it is always correct even on an older schema.
 */
function persistedAmount(totalMistakes: number): number {
  return Math.max(0, calculateMonthlyAmount(totalMistakes));
}

function normalizeScore(value: number | null, label: string): number | null {
  if (value === null) return null;
  if (!Number.isFinite(value) || value < 0) {
    throw new MonthlySheetServiceError(`${label} يجب أن يكون رقمًا غير سالب.`);
  }
  // Monthly scores may be fractional; keep two decimal places.
  return Math.round(value * 100) / 100;
}

function ensureSlot(slot: SheetSlot): SheetSlot {
  if (!SHEET_SLOTS.includes(slot)) {
    throw new MonthlySheetServiceError('خانة الاختبار غير معروفة.');
  }
  return slot;
}

function raise(message: string, cause: unknown): never {
  throw new MonthlySheetServiceError(message, cause);
}

async function fetchAllExaminees(client: SupabaseClient): Promise<Examinee[]> {
  const { data, error } = await client
    .from('examinees')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) raise('تعذّر تحميل المختبَرين.', error);
  const examinees = ((data ?? []) as DbRow[]).map(mapExaminee);
  writeCache(EXAMINEES_CACHE_KEY, examinees);
  return examinees;
}

async function addExamineeToAllSheets(
  client: SupabaseClient,
  examineeId: string,
): Promise<void> {
  const { data: sheets, error } = await client.from('monthly_sheets').select('id');
  if (error) raise('تعذّر تجهيز صفوف الشهور الجديدة.', error);

  const sheetIds = ((sheets ?? []) as Array<{ id: string }>).map((sheet) => sheet.id);
  if (sheetIds.length === 0) return;

  const { error: insertError } = await client.from('monthly_records').upsert(
    sheetIds.map((sheetId) => ({
      sheet_id: sheetId,
      examinee_id: examineeId,
      amount: persistedAmount(0),
    })),
    { onConflict: 'sheet_id,examinee_id', ignoreDuplicates: true },
  );

  if (insertError) raise('تعذّر إضافة المختبَر إلى الشهور الحالية.', insertError);
}

// ---------------------------------------------------------------------------
// Examinees
// ---------------------------------------------------------------------------

export async function fetchExaminees(options: { activeOnly?: boolean } = {}): Promise<
  Examinee[]
> {
  const client = await getSupabaseClient();
  let query = client
    .from('examinees')
    .select('*')
    .order('created_at', { ascending: true });

  if (options.activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) raise('تعذّر تحميل المختبَرين.', error);
  const examinees = ((data ?? []) as DbRow[]).map(mapExaminee);
  writeCache(EXAMINEES_CACHE_KEY, examinees);
  return examinees;
}

export async function createExaminee(input: ExamineeInput): Promise<Examinee> {
  const client = await getSupabaseClient();
  const name = normalizeName(input.name);
  const defaultAmount = normalizeAmount(input.default_amount ?? 0);
  const isActive = input.is_active ?? true;
  const isAccountable = input.is_accountable ?? true;

  const payload: Record<string, string | number | boolean> = {
    name,
    default_amount: defaultAmount,
    is_active: isActive,
    is_accountable: isAccountable,
  };

  let { data, error } = await client
    .from('examinees')
    .insert(payload)
    .select('*')
    .single();

  if (
    error &&
    (error.message?.includes('is_accountable') ||
      error.details?.includes('is_accountable'))
  ) {
    delete payload.is_accountable;
    const retry = await client
      .from('examinees')
      .insert(payload)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
    if (data && typeof data === 'object') {
      (data as DbRow).is_accountable = isAccountable;
    }
  }

  if (error) raise('تعذّر إضافة المختبَر.', error);

  const examinee = mapExaminee(data as DbRow);
  if (examinee.is_active) {
    await addExamineeToAllSheets(client, examinee.id);
  }
  return examinee;
}

export async function deleteExaminee(examineeId: string): Promise<void> {
  const client = await getSupabaseClient();
  const { error } = await client
    .from('examinees')
    .delete()
    .eq('id', examineeId);

  if (error) raise('تعذّر حذف المختبَر.', error);
}

export async function updateExaminee(
  examineeId: string,
  patch: ExamineePatch,
): Promise<Examinee> {
  const client = await getSupabaseClient();
  const update: Record<string, string | number | boolean> = {};

  if (patch.name !== undefined) update.name = normalizeName(patch.name);
  if (patch.default_amount !== undefined) {
    update.default_amount = normalizeAmount(patch.default_amount);
  }
  if (patch.is_active !== undefined) update.is_active = patch.is_active;
  if (patch.is_accountable !== undefined) {
    update.is_accountable = patch.is_accountable;
  }

  if (Object.keys(update).length === 0) {
    throw new MonthlySheetServiceError('لا توجد تغييرات لحفظها.');
  }

  let { data, error } = await client
    .from('examinees')
    .update(update)
    .eq('id', examineeId)
    .select('*')
    .single();

  if (
    error &&
    (error.message?.includes('is_accountable') ||
      error.details?.includes('is_accountable'))
  ) {
    const desiredAccountable = update.is_accountable;
    delete update.is_accountable;
    if (Object.keys(update).length === 0) {
      const { data: currData, error: currErr } = await client
        .from('examinees')
        .select('*')
        .eq('id', examineeId)
        .single();
      if (currErr) raise('تعذّر تحديث المختبَر.', currErr);
      return mapExaminee({
        ...(currData as DbRow),
        is_accountable: desiredAccountable,
      });
    }
    const retry = await client
      .from('examinees')
      .update(update)
      .eq('id', examineeId)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
    if (data && typeof data === 'object') {
      (data as DbRow).is_accountable = desiredAccountable;
    }
  }

  if (error) raise('تعذّر تحديث المختبَر.', error);

  const examinee = mapExaminee(data as DbRow);
  if (examinee.is_active && patch.is_active === true) {
    await addExamineeToAllSheets(client, examinee.id);
  }
  return examinee;
}

// ---------------------------------------------------------------------------
// Monthly sheets
// ---------------------------------------------------------------------------

export async function fetchMonthlySheets(): Promise<MonthlySheet[]> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('monthly_sheets')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) raise('تعذّر تحميل الشهور.', error);
  const sheets = ((data ?? []) as DbRow[]).map(mapMonthlySheet);
  writeCache(SHEETS_CACHE_KEY, sheets);
  return sheets;
}

export async function createMonthlySheet(
  input: MonthlySheetInput,
): Promise<MonthlySheet> {
  const client = await getSupabaseClient();
  const title = normalizeName(input.title);
  const hasFifthWeek = input.has_fifth_week ?? false;

  const { data, error } = await client
    .from('monthly_sheets')
    .insert({ title, has_fifth_week: hasFifthWeek })
    .select('*')
    .single();

  if (error) raise('تعذّر إنشاء الشهر.', error);

  const sheet = mapMonthlySheet(data as DbRow);
  const activeExaminees = (await fetchAllExaminees(client)).filter(
    (examinee) => examinee.is_active,
  );

  if (activeExaminees.length > 0) {
    const { error: recordsError } = await client.from('monthly_records').insert(
      activeExaminees.map((examinee) => ({
        sheet_id: sheet.id,
        examinee_id: examinee.id,
        amount: persistedAmount(0),
      })),
    );

    if (recordsError) {
      await client.from('monthly_sheets').delete().eq('id', sheet.id);
      raise('تعذّر تجهيز صفوف الشهر الجديد.', recordsError);
    }
  }

  return sheet;
}

export async function updateMonthlySheet(
  sheetId: string,
  patch: Partial<MonthlySheetInput>,
): Promise<MonthlySheet> {
  const client = await getSupabaseClient();
  const update: Record<string, string | boolean> = {};

  if (patch.title !== undefined) update.title = normalizeName(patch.title);
  if (patch.has_fifth_week !== undefined) {
    update.has_fifth_week = patch.has_fifth_week;
  }

  if (Object.keys(update).length === 0) {
    throw new MonthlySheetServiceError('لا توجد تغييرات لحفظها.');
  }

  const { data, error } = await client
    .from('monthly_sheets')
    .update(update)
    .eq('id', sheetId)
    .select('*')
    .single();

  if (error) raise('تعذّر تحديث الشهر.', error);
  return mapMonthlySheet(data as DbRow);
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

async function loadRecords(
  client: SupabaseClient,
  sheetId: string,
): Promise<MonthlyRecord[]> {
  const { data, error } = await client
    .from('monthly_records')
    .select('*')
    .eq('sheet_id', sheetId);

  if (error) raise('تعذّر تحميل سجلات الشهر.', error);
  return ((data ?? []) as DbRow[]).map(mapMonthlyRecord);
}

/** Loads a sheet's records, creating missing rows for currently active examinees. */
export async function fetchSheetRows(sheetId: string): Promise<MonthlyRecordRow[]> {
  const client = await getSupabaseClient();
  const allExaminees = await fetchAllExaminees(client);
  let records = await loadRecords(client, sheetId);

  const existingExamineeIds = new Set(records.map((record) => record.examinee_id));
  const missingExaminees = allExaminees.filter(
    (examinee) => examinee.is_active && !existingExamineeIds.has(examinee.id),
  );

  if (missingExaminees.length > 0) {
    const { error } = await client.from('monthly_records').upsert(
      missingExaminees.map((examinee) => ({
        sheet_id: sheetId,
        examinee_id: examinee.id,
        amount: persistedAmount(0),
      })),
      { onConflict: 'sheet_id,examinee_id', ignoreDuplicates: true },
    );

    if (error) raise('تعذّر تجهيز صفوف المختبَرين.', error);
    records = await loadRecords(client, sheetId);
  }

  const examineeMap = new Map(allExaminees.map((examinee) => [examinee.id, examinee]));

  return records
    .flatMap((record) => {
      const examinee = examineeMap.get(record.examinee_id);
      if (!examinee) return [];
      const isAccountable = examinee.is_accountable !== false;
      const totalMistakes = calculateTotalMistakes(record);
      const amount = calculateRecordAmount(record, isAccountable);
      return [{ ...record, total_mistakes: totalMistakes, amount, examinee }];
    })
    .sort((a, b) => {
      if (a.examinee.is_active !== b.examinee.is_active) {
        return a.examinee.is_active ? -1 : 1;
      }
      return a.examinee.name.localeCompare(b.examinee.name, 'ar');
    });
}

export async function fetchMonthlyRecord(
  sheetId: string,
  examineeId: string,
): Promise<MonthlyRecord | null> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('monthly_records')
    .select('*')
    .eq('sheet_id', sheetId)
    .eq('examinee_id', examineeId)
    .maybeSingle();

  if (error) raise('تعذّر تحميل سجل المختبَر.', error);
  return data ? mapMonthlyRecord(data as DbRow) : null;
}

export async function updateMonthlyRecord(
  recordId: string,
  patch: MonthlyRecordPatch,
): Promise<MonthlyRecord> {
  const client = await getSupabaseClient();
  const update: Record<string, number | null> = {};

  for (const slot of WEEK_SLOTS) {
    if (patch[slot] !== undefined) {
      update[slot] = normalizeScore(patch[slot] ?? null, `درجة ${slot}`);
    }
  }
  if (patch.monthly_exam !== undefined) {
    update.monthly_exam = normalizeScore(patch.monthly_exam, 'درجة المراجعة الشهرية');
  }

  if (Object.keys(update).length === 0) {
    throw new MonthlySheetServiceError('لا توجد تغييرات لحفظها.');
  }

  // The amount is derived from the scores and is maintained by the database
  // trigger. It is intentionally not written here: older databases still have
  // an `amount >= 0` check that would reject penalty values.
  const { data, error } = await client
    .from('monthly_records')
    .update(update)
    .eq('id', recordId)
    .select('*')
    .single();

  if (error) raise('تعذّر حفظ السجل. تحقق من القيم وأعد المحاولة.', error);
  const record = mapMonthlyRecord(data as DbRow);

  // A cleared score cell must not keep the details of the old test.
  const clearedSlots = SHEET_SLOTS.filter(
    (slot) => slot in update && update[slot] === null,
  );
  if (clearedSlots.length > 0) {
    try {
      await deleteTestSessions(record.sheet_id, record.examinee_id, clearedSlots);
    } catch (detailsError) {
      if (!isMissingTableError(detailsError)) {
        console.warn('Failed to delete test details of cleared cells', detailsError);
      }
    }
  }

  await syncAbsencesQuietly(record);
  return record;
}

/**
 * Marks skipped weeks absent and clears absences of scored cells. The score is
 * already saved, so a failure here (e.g. the absences migration is not
 * applied yet) only logs; the next save retries the sync.
 */
async function syncAbsencesQuietly(record: MonthlyRecord): Promise<void> {
  try {
    await syncTestAbsences(record);
  } catch (absenceError) {
    if (!isMissingTableError(absenceError)) {
      console.warn('Failed to sync absences', absenceError);
    }
  }
}

/**
 * Saves a finished test's weighted score into one slot of a monthly record.
 * A missing record is created with a non-negative initial amount; the database
 * trigger then stores the exact signed amount derived from the resulting total.
 */
export async function saveTestScore(
  target: SaveTestTarget,
): Promise<MonthlyRecord> {
  const slot = ensureSlot(target.slot);
  const score = normalizeScore(target.score, 'درجة الاختبار');
  if (score === null) {
    throw new MonthlySheetServiceError('درجة الاختبار مطلوبة.');
  }

  const existing = await fetchMonthlyRecord(target.sheetId, target.examineeId);
  if (existing) {
    return updateMonthlyRecord(existing.id, { [slot]: score });
  }

  const client = await getSupabaseClient();
  const examinee = (await fetchAllExaminees(client)).find(
    (item) => item.id === target.examineeId,
  );
  if (!examinee) {
    throw new MonthlySheetServiceError('المختبَر غير موجود.');
  }

  const nextTotal = calculateTotalMistakes({ [slot]: score });

  const { data, error } = await client
    .from('monthly_records')
    .insert({
      sheet_id: target.sheetId,
      examinee_id: target.examineeId,
      amount: persistedAmount(nextTotal),
      [slot]: score,
    })
    .select('*')
    .single();

  if (error) raise('تعذّر إنشاء سجل الشهر لهذا المختبَر.', error);
  const record = mapMonthlyRecord(data as DbRow);
  await syncAbsencesQuietly(record);
  return record;
}

async function resolveExamineeForSave(
  target: QueuedTestTarget,
  examinees: Examinee[],
): Promise<Examinee> {
  if (target.examineeId) {
    const byId = examinees.find((item) => item.id === target.examineeId);
    if (byId) return byId;
  }

  const name = target.examineeName?.trim();
  if (!name) {
    throw new MonthlySheetServiceError(
      'تعذّر تحديد المختبَر. اختر مختبَرًا أو أدخل اسمه قبل حفظ النتيجة.',
    );
  }

  const wanted = normalizeLookupName(name);
  const byName = examinees.find(
    (item) => normalizeLookupName(item.name) === wanted,
  );
  if (byName) return byName;

  // The examinee may have been typed while offline; create them on sync.
  return createExaminee({ name });
}

function resolveSheetForSave(
  target: QueuedTestTarget,
  sheets: MonthlySheet[],
): MonthlySheet {
  if (target.sheetId) {
    const byId = sheets.find((sheet) => sheet.id === target.sheetId);
    if (byId) return byId;
  }

  const title = target.sheetTitle?.trim();
  if (title) {
    const wanted = normalizeLookupName(title);
    const byTitle = sheets.find(
      (sheet) => normalizeLookupName(sheet.title) === wanted,
    );
    if (byTitle) return byTitle;
  }

  // Sheets are ordered newest first, so this is the current month.
  if (sheets[0]) return sheets[0];

  throw new MonthlySheetServiceError(
    'لا يوجد شهر متابعة لحفظ النتيجة فيه. أنشئ شهرًا ثم أعد المحاولة.',
  );
}

/**
 * Saves a queued offline result. Missing examinee or sheet identifiers are
 * resolved from the live database, creating the examinee if needed.
 */
export async function saveResolvedTestScore(
  target: QueuedTestTarget,
): Promise<MonthlyRecord> {
  const client = await getSupabaseClient();
  const [examinees, sheets] = await Promise.all([
    fetchAllExaminees(client),
    fetchMonthlySheets(),
  ]);

  const examinee = await resolveExamineeForSave(target, examinees);
  const sheet = resolveSheetForSave(target, sheets);

  const record = await saveTestScore({
    sheetId: sheet.id,
    examineeId: examinee.id,
    slot: target.slot,
    score: target.score,
  });

  if (target.details) {
    try {
      await saveTestSession({
        sheetId: sheet.id,
        examineeId: examinee.id,
        slot: target.slot,
        score: target.score,
        details: target.details,
      });
    } catch (detailsError) {
      // The score is already saved. A missing `test_sessions` table (migration
      // not applied yet) must not block it; network failures are rethrown so
      // the offline queue retries the whole, idempotent save.
      if (isMissingTableError(detailsError)) {
        console.warn('test_sessions table is missing; details were not saved.');
      } else if (isLikelyNetworkError(detailsError)) {
        throw detailsError;
      } else {
        console.warn('Failed to save test details', detailsError);
      }
    }
  }

  return record;
}

function isLikelyNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if (current instanceof TypeError) return true;
    if (current instanceof Error) {
      if (/failed to fetch|network/i.test(current.message)) return true;
      current = (current as Error & { cause?: unknown }).cause;
      continue;
    }
    break;
  }
  return false;
}
