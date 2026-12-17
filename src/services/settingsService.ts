import { getSupabaseClient } from '../lib/supabase';
import {
  DEFAULT_FINE_RULES,
  normalizeFineRules,
} from '../utils/absences';
import type { FineRules } from '../utils/absences';
import {
  DEFAULT_MEMORIZATION_HOLD,
  normalizeMemorizationHold,
} from '../utils/memorizationHold';
import type { MemorizationHoldRule } from '../utils/memorizationHold';
import {
  getScoreRules,
  normalizeScoreRules,
  setScoreRules,
} from '../utils/scoreRules';
import type { ScoreRules } from '../utils/scoreRules';
import { normalizeRowOrder } from '../utils/rowOrder';
import type { RowOrderTable } from '../utils/rowOrder';
import { MonthlySheetServiceError } from './monthlySheetService';
import { isMissingTableError } from './testSessionService';

const FINE_RULES_KEY = 'absence_fines';
const FINE_RULES_CACHE_KEY = 'quran_cached_fine_rules_v1';

/** Last known rules, so fines show correctly while offline. */
export function getCachedFineRules(): FineRules {
  if (typeof window === 'undefined') return DEFAULT_FINE_RULES;
  try {
    const raw = window.localStorage.getItem(FINE_RULES_CACHE_KEY);
    return raw ? normalizeFineRules(JSON.parse(raw)) : DEFAULT_FINE_RULES;
  } catch {
    return DEFAULT_FINE_RULES;
  }
}

function cacheFineRules(rules: FineRules): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FINE_RULES_CACHE_KEY, JSON.stringify(rules));
  } catch {
    // The cache is only an offline convenience.
  }
}

export interface FineRulesResult {
  rules: FineRules;
  /** False when the settings table does not exist yet (migration not applied). */
  available: boolean;
}

/** Loads the fine rules; defaults are used until the examiner changes them. */
export async function fetchFineRules(): Promise<FineRulesResult> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('app_settings')
    .select('value')
    .eq('key', FINE_RULES_KEY)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { rules: DEFAULT_FINE_RULES, available: false };
    }
    throw new MonthlySheetServiceError('تعذّر تحميل إعدادات الغرامات.', error);
  }

  const rules = data ? normalizeFineRules((data as { value: unknown }).value) : DEFAULT_FINE_RULES;
  cacheFineRules(rules);
  return { rules, available: true };
}

export async function saveFineRules(input: FineRules): Promise<FineRules> {
  const rules = normalizeFineRules(input);
  const client = await getSupabaseClient();
  const { error } = await client
    .from('app_settings')
    .upsert({ key: FINE_RULES_KEY, value: rules }, { onConflict: 'key' });

  if (error) {
    if (isMissingTableError(error)) {
      throw new MonthlySheetServiceError(
        'حفظ الإعدادات يحتاج تطبيق ملف الترحيل 20261210000000_app_settings_fines.sql.',
        error,
      );
    }
    throw new MonthlySheetServiceError('تعذّر حفظ إعدادات الغرامات.', error);
  }
  cacheFineRules(rules);
  return rules;
}

// ---------------------------------------------------------------------------
// Memorization hold (stop new memorization above a monthly total)
// ---------------------------------------------------------------------------

const HOLD_KEY = 'memorization_hold';
const HOLD_CACHE_KEY = 'quran_cached_memorization_hold_v1';

export function getCachedMemorizationHold(): MemorizationHoldRule {
  if (typeof window === 'undefined') return DEFAULT_MEMORIZATION_HOLD;
  try {
    const raw = window.localStorage.getItem(HOLD_CACHE_KEY);
    return raw ? normalizeMemorizationHold(JSON.parse(raw)) : DEFAULT_MEMORIZATION_HOLD;
  } catch {
    return DEFAULT_MEMORIZATION_HOLD;
  }
}

function cacheMemorizationHold(rule: MemorizationHoldRule): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HOLD_CACHE_KEY, JSON.stringify(rule));
  } catch {
    // The cache is only an offline convenience.
  }
}

export async function fetchMemorizationHold(): Promise<MemorizationHoldRule> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('app_settings')
    .select('value')
    .eq('key', HOLD_KEY)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) return getCachedMemorizationHold();
    throw new MonthlySheetServiceError('تعذّر تحميل إعداد إيقاف الحفظ الجديد.', error);
  }
  const rule = data
    ? normalizeMemorizationHold((data as { value: unknown }).value)
    : DEFAULT_MEMORIZATION_HOLD;
  cacheMemorizationHold(rule);
  return rule;
}

export async function saveMemorizationHold(
  input: MemorizationHoldRule,
): Promise<MemorizationHoldRule> {
  const rule = normalizeMemorizationHold(input);
  const client = await getSupabaseClient();
  const { error } = await client
    .from('app_settings')
    .upsert({ key: HOLD_KEY, value: rule }, { onConflict: 'key' });

  if (error) {
    if (isMissingTableError(error)) {
      throw new MonthlySheetServiceError(
        'حفظ الإعدادات يحتاج تطبيق ملف الترحيل 20261210000000_app_settings_fines.sql.',
        error,
      );
    }
    throw new MonthlySheetServiceError('تعذّر حفظ إعداد إيقاف الحفظ الجديد.', error);
  }
  cacheMemorizationHold(rule);
  return rule;
}

// ---------------------------------------------------------------------------
// Scoring rules (mistake weights, reward/penalty tiers, dropping a week)
// ---------------------------------------------------------------------------

const SCORE_RULES_KEY = 'score_rules';

/** Loads the saved rules and makes them the rules in use. */
export async function fetchScoreRules(): Promise<ScoreRules> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('app_settings')
    .select('value')
    .eq('key', SCORE_RULES_KEY)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) return getScoreRules();
    throw new MonthlySheetServiceError('تعذّر تحميل قواعد الدرجات.', error);
  }
  const rules = normalizeScoreRules(data ? (data as { value: unknown }).value : null);
  setScoreRules(rules);
  return rules;
}

export async function saveScoreRules(input: ScoreRules): Promise<ScoreRules> {
  const rules = normalizeScoreRules(input);
  const client = await getSupabaseClient();
  const { error } = await client
    .from('app_settings')
    .upsert({ key: SCORE_RULES_KEY, value: rules }, { onConflict: 'key' });

  if (error) {
    if (isMissingTableError(error)) {
      throw new MonthlySheetServiceError(
        'حفظ الإعدادات يحتاج تطبيق ملف الترحيل 20261210000000_app_settings_fines.sql.',
        error,
      );
    }
    throw new MonthlySheetServiceError('تعذّر حفظ قواعد الدرجات.', error);
  }
  setScoreRules(rules);
  return rules;
}

// ---------------------------------------------------------------------------
// Row order of the monthly and recitation tables (examinee ids, top first)
// ---------------------------------------------------------------------------

const rowOrderKey = (table: RowOrderTable) => `row_order_${table}`;
const rowOrderCacheKey = (table: RowOrderTable) => `quran_cached_row_order_${table}_v1`;

/** Last known order, so the table keeps its order offline and on first paint. */
export function getCachedRowOrder(table: RowOrderTable): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(rowOrderCacheKey(table));
    return raw ? normalizeRowOrder(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function cacheRowOrder(table: RowOrderTable, order: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(rowOrderCacheKey(table), JSON.stringify(order));
  } catch {
    // The cache is only an offline convenience.
  }
}

/** Loads the saved order; an empty list means the default order. */
export async function fetchRowOrder(table: RowOrderTable): Promise<string[]> {
  const client = await getSupabaseClient();
  const { data, error } = await client
    .from('app_settings')
    .select('value')
    .eq('key', rowOrderKey(table))
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) return getCachedRowOrder(table);
    throw new MonthlySheetServiceError('تعذّر تحميل ترتيب الصفوف.', error);
  }
  const order = data ? normalizeRowOrder((data as { value: unknown }).value) : [];
  cacheRowOrder(table, order);
  return order;
}

/** Saves the order for everyone; it is kept on this device even if saving fails. */
export async function saveRowOrder(table: RowOrderTable, input: string[]): Promise<string[]> {
  const order = normalizeRowOrder(input);
  cacheRowOrder(table, order);
  const client = await getSupabaseClient();
  const { error } = await client
    .from('app_settings')
    .upsert({ key: rowOrderKey(table), value: order }, { onConflict: 'key' });

  if (error) {
    if (isMissingTableError(error)) {
      throw new MonthlySheetServiceError(
        'حُفظ الترتيب على هذا الجهاز فقط. لحفظه للجميع طبّق ملف الترحيل 20261210000000_app_settings_fines.sql.',
        error,
      );
    }
    throw new MonthlySheetServiceError('تعذّر حفظ ترتيب الصفوف.', error);
  }
  return order;
}
