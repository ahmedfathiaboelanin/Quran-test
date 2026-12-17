import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  calculateRecordAmount,
  calculateTotalMistakes,
} from '../utils/monthlyRecords';
import {
  createExaminee,
  createMonthlySheet,
  deleteExaminee,
  fetchExaminees,
  fetchMonthlySheets,
  fetchSheetRows,
  updateExaminee,
  updateMonthlyRecord,
  updateMonthlySheet,
} from '../services/monthlySheetService';
import {
  deleteTestAbsence,
  fetchTestAbsences,
  saveTestAbsence,
} from '../services/absenceService';
import {
  fetchRecitations,
  isMissingTableError,
} from '../services/testSessionService';
import {
  fetchFineRules,
  getCachedFineRules,
  saveFineRules as persistFineRules,
  fetchMemorizationHold,
  getCachedMemorizationHold,
  saveMemorizationHold as persistMemorizationHold,
  fetchScoreRules,
  saveScoreRules as persistScoreRules,
} from '../services/settingsService';
import { getScoreRules, subscribeScoreRules } from '../utils/scoreRules';
import type { ScoreRules } from '../utils/scoreRules';
import type { FineRules } from '../utils/absences';
import type { MemorizationHoldRule } from '../utils/memorizationHold';
import {
  deleteExamineeAccount,
  registerExamineeAccount,
  updateExamineeAccount,
} from '../services/authService';
import type {
  Examinee,
  ExamineeInput,
  ExamineePatch,
  MonthlyRecord,
  MonthlyRecordPatch,
  MonthlyRecordRow,
  MonthlySheet,
  MonthlySheetInput,
  RecitationRecord,
  SheetSlot,
  TestAbsence,
  TestAbsenceInput,
} from '../types/monthlySheet';

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'حدث خطأ غير متوقع أثناء الاتصال بقاعدة البيانات.';
}

export interface MonthlyDataState {
  configured: boolean;
  examinees: Examinee[];
  sheets: MonthlySheet[];
  selectedSheetId: string | null;
  selectedSheet: MonthlySheet | null;
  rows: MonthlyRecordRow[];
  /** Test absences of the selected sheet. */
  absences: TestAbsence[];
  /** False when the absences migration is not applied yet. */
  absencesAvailable: boolean;
  /** Recitations of the selected sheet (only with `withRecitations`). */
  recitations: RecitationRecord[];
  /** Absence fine rules from the settings (defaults until changed). */
  fineRules: FineRules;
  /** False when the settings migration is not applied yet. */
  fineRulesAvailable: boolean;
  saveFineRules: (rules: FineRules) => Promise<FineRules>;
  /** Stop-new-memorization rule from the settings. */
  memorizationHold: MemorizationHoldRule;
  saveMemorizationHold: (rule: MemorizationHoldRule) => Promise<MemorizationHoldRule>;
  /** Mistake weights, reward/penalty tiers and the dropped-week rule. */
  scoreRules: ScoreRules;
  saveScoreRules: (rules: ScoreRules) => Promise<ScoreRules>;
  loading: boolean;
  rowsLoading: boolean;
  error: string | null;
  clearError: () => void;
  refresh: () => Promise<void>;
  selectSheet: (sheetId: string) => void;
  addExaminee: (input: ExamineeInput) => Promise<Examinee>;
  editExaminee: (examineeId: string, patch: ExamineePatch) => Promise<Examinee>;
  removeExaminee: (examineeId: string) => Promise<void>;
  addSheet: (input: MonthlySheetInput) => Promise<MonthlySheet>;
  editSheet: (
    sheetId: string,
    patch: Partial<MonthlySheetInput>,
  ) => Promise<MonthlySheet>;
  saveRecord: (
    recordId: string,
    patch: MonthlyRecordPatch,
  ) => Promise<MonthlyRecord>;
  /** Marks a cell absent; a score already in the cell is cleared. */
  markAbsence: (row: MonthlyRecordRow, input: Omit<TestAbsenceInput, 'sheetId' | 'examineeId'>) => Promise<void>;
  /** Removes an absence (the examinee was present after all). */
  clearAbsence: (row: MonthlyRecordRow, slot: SheetSlot) => Promise<void>;
}

export function useMonthlyData(
  options: { withRecitations?: boolean } = {},
): MonthlyDataState {
  const withRecitations = options.withRecitations ?? false;
  const [examinees, setExaminees] = useState<Examinee[]>([]);
  const [sheets, setSheets] = useState<MonthlySheet[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null);
  const [rows, setRows] = useState<MonthlyRecordRow[]>([]);
  const [absences, setAbsences] = useState<TestAbsence[]>([]);
  const [absencesAvailable, setAbsencesAvailable] = useState(true);
  const [recitations, setRecitations] = useState<RecitationRecord[]>([]);
  const [fineRules, setFineRules] = useState<FineRules>(getCachedFineRules);
  const [fineRulesAvailable, setFineRulesAvailable] = useState(true);
  const [memorizationHold, setMemorizationHold] =
    useState<MemorizationHoldRule>(getCachedMemorizationHold);
  const [scoreRules, setScoreRulesState] = useState<ScoreRules>(getScoreRules);
  // Totals and amounts read the rules in use, so re-render when they change.
  useEffect(() => subscribeScoreRules(setScoreRulesState), []);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedSheetRef = useRef<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const absenceRequestRef = useRef(0);
  const loadAbsences = useCallback(async (sheetId: string) => {
    // Only the latest request may write, so a slow older load never wins.
    const request = ++absenceRequestRef.current;
    const isStale = () =>
      selectedSheetRef.current !== sheetId || request !== absenceRequestRef.current;
    try {
      const next = await fetchTestAbsences(sheetId);
      if (isStale()) return;
      setAbsences(next);
      setAbsencesAvailable(true);
    } catch (loadError) {
      if (isStale()) return;
      setAbsences([]);
      if (isMissingTableError(loadError)) setAbsencesAvailable(false);
      else setError(errorMessage(loadError));
    }
  }, []);

  const loadRecitations = useCallback(
    async (sheetId: string) => {
      if (!withRecitations) return;
      try {
        const next = await fetchRecitations(sheetId);
        if (selectedSheetRef.current === sheetId) setRecitations(next);
      } catch {
        // Recitation is optional here (details and fine summary only).
        if (selectedSheetRef.current === sheetId) setRecitations([]);
      }
    },
    [withRecitations],
  );

  const loadRows = useCallback(async (sheetId: string) => {
    void loadAbsences(sheetId);
    void loadRecitations(sheetId);
    setRowsLoading(true);
    try {
      const nextRows = await fetchSheetRows(sheetId);
      if (selectedSheetRef.current !== sheetId) return;
      setRows(nextRows);
    } catch (loadError) {
      if (selectedSheetRef.current !== sheetId) return;
      setRows([]);
      setError(errorMessage(loadError));
    } finally {
      if (selectedSheetRef.current === sheetId) {
        setRowsLoading(false);
      }
    }
  }, [loadAbsences, loadRecitations]);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    fetchFineRules()
      .then((result) => {
        setFineRules(result.rules);
        setFineRulesAvailable(result.available);
      })
      .catch(() => {
        // Keep the cached rules; fines still show with the last known values.
      });
    fetchScoreRules().catch(() => {
      // Keep the cached rules.
    });
    fetchMemorizationHold()
      .then(setMemorizationHold)
      .catch(() => {
        // Keep the cached rule.
      });
    try {
      const [nextExaminees, nextSheets] = await Promise.all([
        fetchExaminees(),
        fetchMonthlySheets(),
      ]);
      setExaminees(nextExaminees);
      setSheets(nextSheets);
      setSelectedSheetId((current) => {
        if (current && nextSheets.some((sheet) => sheet.id === current)) {
          return current;
        }
        return nextSheets[0]?.id ?? null;
      });
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    selectedSheetRef.current = selectedSheetId;

    if (!selectedSheetId) {
      setRows([]);
      setAbsences([]);
      setRecitations([]);
      return;
    }

    setRows([]);
    setAbsences([]);
    setRecitations([]);
    void loadRows(selectedSheetId);
  }, [loadRows, selectedSheetId]);

  const addExaminee = useCallback(
    async (input: ExamineeInput) => {
      setError(null);
      try {
        const examinee = await createExaminee({
          name: input.name,
          default_amount: input.default_amount,
          is_active: input.is_active,
          is_accountable: input.is_accountable,
        });

        if (input.username && input.password) {
          try {
            await registerExamineeAccount(examinee.id, examinee.name, {
              username: input.username,
              password: input.password,
            });
          } catch {
            // Non-critical, credentials still cached locally if remote fails
          }
        }

        setExaminees((current) => [...current, examinee]);
        if (selectedSheetId) {
          await loadRows(selectedSheetId);
        }
        return examinee;
      } catch (createError) {
        setError(errorMessage(createError));
        throw createError;
      }
    },
    [loadRows, selectedSheetId],
  );

  const editExaminee = useCallback(
    async (examineeId: string, patch: ExamineePatch) => {
      setError(null);
      try {
        const examinee = await updateExaminee(examineeId, {
          name: patch.name,
          default_amount: patch.default_amount,
          is_active: patch.is_active,
          is_accountable: patch.is_accountable,
        });

        if (patch.username !== undefined || patch.password !== undefined) {
          try {
            await updateExamineeAccount(examineeId, examinee.name, {
              username: patch.username,
              password: patch.password,
            });
          } catch {
            // Non-critical
          }
        }

        setExaminees((current) =>
          current.map((item) => (item.id === examinee.id ? examinee : item)),
        );
        setRows((current) =>
          current.map((row) => {
            if (row.examinee_id !== examinee.id) return row;
            const isAccountable = examinee.is_accountable !== false;
            const total = calculateTotalMistakes(row);
            const amount = calculateRecordAmount(row, isAccountable);
            return { ...row, examinee, amount, total_mistakes: total };
          }),
        );
        return examinee;
      } catch (updateError) {
        setError(errorMessage(updateError));
        throw updateError;
      }
    },
    [],
  );

  const removeExaminee = useCallback(async (examineeId: string) => {
    setError(null);
    try {
      await deleteExaminee(examineeId);
      try {
        await deleteExamineeAccount(examineeId);
      } catch {
        // Non-critical
      }
      setExaminees((current) =>
        current.filter((examinee) => examinee.id !== examineeId),
      );
      setRows((current) =>
        current.filter((row) => row.examinee_id !== examineeId),
      );
    } catch (deleteError) {
      setError(errorMessage(deleteError));
      throw deleteError;
    }
  }, []);

  const addSheet = useCallback(async (input: MonthlySheetInput) => {
    setError(null);
    try {
      const sheet = await createMonthlySheet(input);
      setSheets((current) => [sheet, ...current]);
      setSelectedSheetId(sheet.id);
      return sheet;
    } catch (createError) {
      setError(errorMessage(createError));
      throw createError;
    }
  }, []);

  const editSheet = useCallback(
    async (sheetId: string, patch: Partial<MonthlySheetInput>) => {
      setError(null);
      try {
        const sheet = await updateMonthlySheet(sheetId, patch);
        setSheets((current) =>
          current.map((item) => (item.id === sheet.id ? sheet : item)),
        );
        return sheet;
      } catch (updateError) {
        setError(errorMessage(updateError));
        throw updateError;
      }
    },
    [],
  );

  const saveRecord = useCallback(
    async (recordId: string, patch: MonthlyRecordPatch) => {
      setError(null);
      try {
        const record = await updateMonthlyRecord(recordId, patch);
        setRows((current) =>
          current.map((row) => {
            if (row.id !== record.id) return row;
            const isAccountable = row.examinee?.is_accountable !== false;
            const updatedScores = { ...row, ...patch };
            const total = calculateTotalMistakes(updatedScores);
            const amount = calculateRecordAmount(updatedScores, isAccountable);
            return {
              ...row,
              ...record,
              total_mistakes: total,
              amount,
            };
          }),
        );
        // Saving a later week may mark earlier weeks absent automatically.
        void loadAbsences(record.sheet_id);
        return record;
      } catch (updateError) {
        setError(errorMessage(updateError));
        throw updateError;
      }
    },
    [loadAbsences],
  );

  const markAbsence = useCallback(
    async (
      row: MonthlyRecordRow,
      input: Omit<TestAbsenceInput, 'sheetId' | 'examineeId'>,
    ) => {
      setError(null);
      try {
        if (row[input.slot] !== null) {
          await saveRecord(row.id, { [input.slot]: null });
        }
        await saveTestAbsence({
          ...input,
          sheetId: row.sheet_id,
          examineeId: row.examinee_id,
        });
        await loadAbsences(row.sheet_id);
      } catch (absenceError) {
        setError(errorMessage(absenceError));
        throw absenceError;
      }
    },
    [loadAbsences, saveRecord],
  );

  const clearAbsence = useCallback(async (row: MonthlyRecordRow, slot: SheetSlot) => {
    setError(null);
    try {
      await deleteTestAbsence(row.sheet_id, row.examinee_id, [slot]);
      await loadAbsences(row.sheet_id);
    } catch (absenceError) {
      setError(errorMessage(absenceError));
      throw absenceError;
    }
  }, [loadAbsences]);

  const saveFineRules = useCallback(async (next: FineRules) => {
    const saved = await persistFineRules(next);
    setFineRules(saved);
    setFineRulesAvailable(true);
    return saved;
  }, []);

  const saveMemorizationHold = useCallback(async (next: MemorizationHoldRule) => {
    const saved = await persistMemorizationHold(next);
    setMemorizationHold(saved);
    return saved;
  }, []);

  const saveScoreRules = useCallback((next: ScoreRules) => persistScoreRules(next), []);

  const refresh = useCallback(async () => {
    await load();
    if (selectedSheetId) {
      await loadRows(selectedSheetId);
    }
  }, [load, loadRows, selectedSheetId]);

  return {
    configured: isSupabaseConfigured,
    examinees,
    sheets,
    selectedSheetId,
    selectedSheet: sheets.find((sheet) => sheet.id === selectedSheetId) ?? null,
    rows,
    absences,
    absencesAvailable,
    recitations,
    fineRules,
    fineRulesAvailable,
    saveFineRules,
    memorizationHold,
    saveMemorizationHold,
    scoreRules,
    saveScoreRules,
    loading,
    rowsLoading,
    error,
    clearError,
    refresh,
    selectSheet: setSelectedSheetId,
    addExaminee,
    editExaminee,
    removeExaminee,
    addSheet,
    editSheet,
    saveRecord,
    markAbsence,
    clearAbsence,
  };
}
