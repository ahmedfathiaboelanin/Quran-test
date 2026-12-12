import { useCallback, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import { fetchRowOrder, getCachedRowOrder, saveRowOrder } from '../services/settingsService';
import type { MonthlyRecordRow } from '../types/monthlySheet';
import { applyRowOrder } from '../utils/rowOrder';
import type { RowOrderTable } from '../utils/rowOrder';

const keyOf = (row: MonthlyRecordRow) => row.examinee_id;

/**
 * The hand-arranged order of one table's rows. The order is a list of
 * examinee ids shared by every month, saved for everyone in `app_settings`
 * and cached on the device.
 */
export function useRowOrder(
  table: RowOrderTable,
  rows: MonthlyRecordRow[],
  onError?: (message: string) => void,
) {
  const [order, setOrder] = useState<string[]>(() => getCachedRowOrder(table));

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    fetchRowOrder(table)
      .then((next) => {
        if (!cancelled) setOrder(next);
      })
      .catch(() => {
        // Keep the cached order; the table still works in the default order.
      });
    return () => {
      cancelled = true;
    };
  }, [table]);

  const orderedRows = useMemo(() => applyRowOrder(rows, order, keyOf), [order, rows]);

  /** Saves a new order; `ids` are the examinee ids of the shown rows, top first. */
  const reorder = useCallback(
    (ids: string[]) => {
      // Keep examinees hidden from this month in their saved place at the end.
      const shown = new Set(ids);
      const next = [...ids, ...order.filter((id) => !shown.has(id))];
      setOrder(next);
      saveRowOrder(table, next).catch((error: unknown) => {
        onError?.(error instanceof Error ? error.message : 'تعذّر حفظ ترتيب الصفوف.');
      });
    },
    [onError, order, table],
  );

  return { orderedRows, reorder };
}
