/** Domain types for the Supabase-backed monthly tracking dashboard. */

export type SheetSlot =
  | 'week_1'
  | 'week_2'
  | 'week_3'
  | 'week_4'
  | 'week_5'
  | 'monthly_exam';

export const SHEET_SLOTS: readonly SheetSlot[] = [
  'week_1',
  'week_2',
  'week_3',
  'week_4',
  'week_5',
  'monthly_exam',
];

export const WEEK_SLOTS: readonly SheetSlot[] = [
  'week_1',
  'week_2',
  'week_3',
  'week_4',
  'week_5',
];

export const SHEET_SLOT_LABELS: Record<SheetSlot, string> = {
  week_1: 'الأسبوع الأول',
  week_2: 'الأسبوع الثاني',
  week_3: 'الأسبوع الثالث',
  week_4: 'الأسبوع الرابع',
  week_5: 'الأسبوع الخامس',
  monthly_exam: 'المراجعة الشهرية',
};

export const SHEET_SLOT_SHORT_LABELS: Record<SheetSlot, string> = {
  week_1: 'الأسبوع ١',
  week_2: 'الأسبوع ٢',
  week_3: 'الأسبوع ٣',
  week_4: 'الأسبوع ٤',
  week_5: 'الأسبوع ٥',
  monthly_exam: 'الشهري',
};

export interface Examinee {
  id: string;
  name: string;
  default_amount: number;
  is_active: boolean;
  is_accountable?: boolean;
  created_at: string;
}

export interface ExamineeInput {
  name: string;
  default_amount?: number;
  is_active?: boolean;
  is_accountable?: boolean;
  username?: string;
  password?: string;
}

export type ExamineePatch = Partial<ExamineeInput>;

export interface MonthlySheet {
  id: string;
  title: string;
  has_fifth_week: boolean;
  created_at: string;
}

export interface MonthlySheetInput {
  title: string;
  has_fifth_week?: boolean;
}

/** A row exactly as returned by PostgreSQL, including its generated total. */
export interface MonthlyRecord {
  id: string;
  sheet_id: string;
  examinee_id: string;
  week_1: number | null;
  week_2: number | null;
  week_3: number | null;
  week_4: number | null;
  week_5: number | null;
  monthly_exam: number | null;
  amount: number;
  total_mistakes: number;
  updated_at: string;
}

/** Score fields accepted by calculateTotalMistakes and inline cell updates. */
export interface MonthlyScoreFields {
  week_1: number | null;
  week_2: number | null;
  week_3: number | null;
  week_4: number | null;
  week_5: number | null;
  monthly_exam: number | null;
}

export type MonthlyRecordPatch = Partial<MonthlyScoreFields>;

/** A record joined with its examinee for the dashboard table. */
export interface MonthlyRecordRow extends MonthlyRecord {
  examinee: Examinee;
}

export interface SaveTestTarget {
  sheetId: string;
  examineeId: string;
  slot: SheetSlot;
  /** Weighted test score (e.g. 1.75), not the integer mistake count. */
  score: number;
}

/**
 * A score save that may be queued offline. Identifiers are optional so a
 * result can be saved with only the examinee name; they are resolved against
 * Supabase when the queue is flushed.
 */
export interface QueuedTestTarget {
  slot: SheetSlot;
  /** Weighted test score (e.g. 1.75), not the integer mistake count. */
  score: number;
  sheetId?: string;
  sheetTitle?: string;
  examineeId?: string;
  examineeName?: string;
  /** Question-level snapshot shown when the monthly cell is opened. */
  details?: TestSessionDetails;
}

/** One question of a saved test, as shown in the cell details page. */
export interface TestSessionQuestion {
  /** One-based position in the test order. */
  order: number;
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  page: number;
  juz: number;
  /** Start ayah text shown to the examinee. */
  text: string;
  /** Weighted points, or null when the question was skipped. */
  points: number | null;
  responseMistakes: number;
  promptMistakes: number;
  hesitations: number;
  note: string;
}

/** Serializable snapshot of a finished test, stored with the monthly cell. */
export interface TestSessionDetails {
  takenAt: string;
  totalPoints: number;
  totalQuestions: number;
  responseMistakes: number;
  promptMistakes: number;
  hesitations: number;
  cleanQuestions: number;
  questions: TestSessionQuestion[];
}

export interface TestSession {
  id: string;
  sheet_id: string;
  examinee_id: string;
  slot: SheetSlot;
  taken_at: string;
  score: number;
  details: TestSessionDetails;
}

export type RecitationSlot = Exclude<SheetSlot, 'monthly_exam'>;

/** Weekly recitation (السرد) for one examinee. */
export interface RecitationRecord {
  id: string;
  sheet_id: string;
  examinee_id: string;
  slot: RecitationSlot;
  /** ISO date (yyyy-mm-dd) or null. */
  recited_on: string | null;
  portion: string;
  attended: boolean;
  /** For an absent recitation: whether the absence had an excuse. */
  excused: boolean;
  /** True when the app marked the week absent on its own. */
  auto_marked: boolean;
  response_mistakes: number;
  prompt_mistakes: number;
  hesitations: number;
  /** Weighted mistakes; null when absent. */
  score: number | null;
  notes: string;
  updated_at: string;
}

export interface RecitationInput {
  sheetId: string;
  examineeId: string;
  slot: RecitationSlot;
  recited_on: string | null;
  portion: string;
  attended: boolean;
  /** Only meaningful when absent. Defaults to false. */
  excused?: boolean;
  response_mistakes: number;
  prompt_mistakes: number;
  hesitations: number;
  notes: string;
}

/** An examinee missed one monthly test cell (a week or the monthly exam). */
export interface TestAbsence {
  id: string;
  sheet_id: string;
  examinee_id: string;
  slot: SheetSlot;
  excused: boolean;
  reason: string;
  /** True when the app marked it because a later week was scored first. */
  auto_marked: boolean;
  updated_at: string;
}

export interface TestAbsenceInput {
  sheetId: string;
  examineeId: string;
  slot: SheetSlot;
  excused: boolean;
  reason: string;
}
