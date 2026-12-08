import { SHEET_SLOTS, WEEK_SLOTS } from '../types/monthlySheet';
import type { SheetSlot } from '../types/monthlySheet';

/** Fine for an absence without an excuse. */
export const UNEXCUSED_ABSENCE_FINE = 200;
/** Fine for each excused absence after the free ones. */
export const EXCUSED_ABSENCE_FINE = 50;
/** Excused absences per month that carry no fine. */
export const FREE_EXCUSED_ABSENCES = 1;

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
 * Absence fines of one examinee in one month:
 *   unexcused absence          → −200
 *   first excused absence      → free
 *   every later excused one    → −50
 * Excused absences are taken in week order, so the earliest one is the free
 * one. Exempt examinees pay nothing.
 */
export function calculateAbsenceFine(
  absences: readonly AbsenceLike[],
  isAccountable = true,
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
      fine = UNEXCUSED_ABSENCE_FINE;
    } else {
      excused += 1;
      if (freeExcused < FREE_EXCUSED_ABSENCES) {
        freeExcused += 1;
        fine = 0;
      } else {
        fine = EXCUSED_ABSENCE_FINE;
      }
    }
    bySlot[absence.slot] = isAccountable && fine > 0 ? -fine : 0;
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

/** "−٢٠٠" style label for a fine, or "بدون غرامة". */
export function absenceFineLabel(fine: number, format: (value: number) => string): string {
  return fine < 0 ? `−${format(Math.abs(fine))}` : 'بدون غرامة';
}
