import { SHEET_SLOTS, WEEK_SLOTS } from '../types/monthlySheet';
import type { SheetSlot } from '../types/monthlySheet';

/** Editable fine rules; stored in the `app_settings` table. */
export interface FineRules {
  /** Fine for an absence without an excuse. */
  unexcusedFine: number;
  /** Fine for each excused absence after the free ones. */
  excusedFine: number;
  /** Excused absences per month that carry no fine. */
  freeExcused: number;
}

export const DEFAULT_FINE_RULES: FineRules = {
  unexcusedFine: 200,
  excusedFine: 50,
  freeExcused: 1,
};

/** Accepts any stored value and returns valid rules, using defaults for gaps. */
export function normalizeFineRules(value: unknown): FineRules {
  const source = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  const pick = (key: keyof FineRules, integer = false) => {
    const raw = Number(source[key]);
    if (!Number.isFinite(raw) || raw < 0) return DEFAULT_FINE_RULES[key];
    return integer ? Math.trunc(raw) : Math.round(raw * 100) / 100;
  };
  return {
    unexcusedFine: pick('unexcusedFine'),
    excusedFine: pick('excusedFine'),
    freeExcused: pick('freeExcused', true),
  };
}

export interface AbsenceLike {
  slot: SheetSlot;
  excused: boolean;
}

export interface AbsenceFineSummary {
  unexcused: number;
  excused: number;
  /** Excused absences that were free. */
  freeExcused: number;
  /** Total fine as a negative amount (or 0). */
  fine: number;
  /** Fine of each absent slot, as a negative amount (or 0). */
  bySlot: Partial<Record<SheetSlot, number>>;
}

const slotOrder = (slot: SheetSlot) => SHEET_SLOTS.indexOf(slot);

/**
 * Absence fines of one examinee in one month (defaults shown):
 *   unexcused absence          → −200
 *   first excused absence      → free
 *   every later excused one    → −50
 * Excused absences are taken in week order, so the earliest ones are the free
 * ones. Absence fines apply to every examinee, exempt ones included: being
 * exempt only cancels the score reward/penalty (see calculateMonthlyAmount).
 */
export function calculateAbsenceFine(
  absences: readonly AbsenceLike[],
  rules: FineRules = DEFAULT_FINE_RULES,
): AbsenceFineSummary {
  const sorted = [...absences].sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
  const bySlot: Partial<Record<SheetSlot, number>> = {};
  let unexcused = 0;
  let excused = 0;
  let freeExcused = 0;

  for (const absence of sorted) {
    let fine: number;
    if (!absence.excused) {
      unexcused += 1;
      fine = rules.unexcusedFine;
    } else {
      excused += 1;
      if (freeExcused < rules.freeExcused) {
        freeExcused += 1;
        fine = 0;
      } else {
        fine = rules.excusedFine;
      }
    }
    bySlot[absence.slot] = fine > 0 ? -fine : 0;
  }

  const fine = Object.values(bySlot).reduce((sum, value) => sum + (value ?? 0), 0);
  return { unexcused, excused, freeExcused, fine: fine === 0 ? 0 : fine, bySlot };
}

/**
 * Weeks to mark absent automatically: every week before the latest recorded
 * week that has neither a record nor an absence. The monthly exam never
 * triggers or receives an automatic absence.
 */
export function weeksToAutoMark(
  recordedWeeks: ReadonlySet<SheetSlot>,
  absentSlots: ReadonlySet<SheetSlot>,
): SheetSlot[] {
  let latest = -1;
  WEEK_SLOTS.forEach((slot, index) => {
    if (recordedWeeks.has(slot)) latest = index;
  });
  return WEEK_SLOTS.slice(0, Math.max(0, latest)).filter(
    (slot) => !recordedWeeks.has(slot) && !absentSlots.has(slot),
  );
}

/** Short Arabic description of the rules, e.g. for hints and help text. */
export function describeFineRules(rules: FineRules, format: (value: number) => string): string {
  const free =
    rules.freeExcused === 0
      ? `الغياب بعذر غرامته ${format(rules.excusedFine)}`
      : rules.freeExcused === 1
        ? `الغياب بعذر أول مرة في الشهر بدون غرامة ثم ${format(rules.excusedFine)}`
        : `الغياب بعذر أول ${format(rules.freeExcused)} مرات في الشهر بدون غرامة ثم ${format(rules.excusedFine)}`;
  return `الغياب بدون عذر غرامته ${format(rules.unexcusedFine)}، و${free}`;
}
