import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  ListChecks,
  LoaderCircle,
  MoveHorizontal,
  UserX,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useMonthlyData } from '../../hooks/useMonthlyData';
import { useRowOrder } from '../../hooks/useRowOrder';
import {
  deleteRecitation,
  fetchRecitations,
  isMissingTableError,
  saveRecitations,
} from '../../services/testSessionService';
import type {
  MonthlyRecordRow,
  RecitationInput,
  RecitationRecord,
  RecitationSlot,
} from '../../types/monthlySheet';
import {
  SHEET_SLOT_LABELS,
  SHEET_SLOT_SHORT_LABELS,
} from '../../types/monthlySheet';
import { calculateAbsenceFine, describeFineRules } from '../../utils/absences';
import type { FineRules } from '../../utils/absences';
import { cn, formatNumber } from '../../utils/helpers';
import { formatPoints } from '../../utils/scoring';
import { Button } from '../ui/Button';
import { DragHandle, useSortableRows } from '../ui/SortableRows';
import { Toast } from '../ui/Toast';
import { BulkRecitationDialog } from './BulkRecitationDialog';
import { RecitationDialog } from './RecitationDialog';
import type { RecitationTarget } from './RecitationDialog';

const ALL_RECITATION_SLOTS: RecitationSlot[] = [
  'week_1',
  'week_2',
  'week_3',
  'week_4',
  'week_5',
];

const cellKey = (examineeId: string, slot: RecitationSlot) => `${examineeId}:${slot}`;

/** Absence fines of one examinee from their absent recitation weeks. */
function recitationFine(examineeRecords: RecitationRecord[], rules: FineRules) {
  return calculateAbsenceFine(
    examineeRecords
      .filter((record) => !record.attended)
      .map((record) => ({ slot: record.slot, excused: record.excused })),
    rules,
  );
}

function formatFine(fine: number): string {
  return fine < 0 ? `−${formatNumber(Math.abs(fine))}` : formatNumber(0);
}

function RecitationCell({
  record,
  label,
  fine,
  onOpen,
}: {
  record: RecitationRecord | undefined;
  label: string;
  fine: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`سرد ${label}`}
      title={record?.portion || 'اضغط لعرض أو تسجيل السرد'}
      className={cn(
        'flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
        !record && 'text-stone-300 hover:bg-stone-100',
        record && !record.attended && !record.excused && 'bg-rose-50 text-rose-700 hover:bg-rose-100',
        record && !record.attended && record.excused && 'bg-amber-50 text-amber-800 hover:bg-amber-100',
        record?.attended && 'hover:bg-teal-50',
      )}
    >
      {!record ? (
        <span className="text-sm">—</span>
      ) : !record.attended ? (
        <>
          <span
            className="inline-flex items-center gap-1 text-[11px] font-bold"
            title={record.auto_marked ? 'سُجّل تلقائيًا لأن أسبوعًا لاحقًا سُجّل قبله' : undefined}
          >
            <UserX className="h-3.5 w-3.5" />
            {record.excused ? 'بعذر' : 'غائب'}
            {record.auto_marked ? '*' : ''}
          </span>
          <span className="text-[9px] font-semibold tabular-nums opacity-80" dir="ltr">
            {formatFine(fine)}
          </span>
        </>
      ) : (
        <>
          <span
            className={cn(
              'text-sm font-extrabold tabular-nums',
              record.score === 0 ? 'text-emerald-700' : 'text-stone-900',
            )}
          >
            {formatPoints(record.score ?? 0)}
          </span>
          {record.portion ? (
            <span className="line-clamp-1 max-w-full text-[9px] leading-3 text-stone-500">
              {record.portion}
            </span>
          ) : null}
        </>
      )}
    </button>
  );
}

export function RecitationView() {
  const data = useMonthlyData();
  const { user, isAdmin } = useAuth();
  const [records, setRecords] = useState<RecitationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingTable, setMissingTable] = useState(false);
  const [target, setTarget] = useState<RecitationTarget | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const recitationOrder = useRowOrder('recitation', data.rows, setOrderError);
  const orderedRows = recitationOrder.orderedRows;
  const canReorder = isAdmin && orderedRows.length > 1;
  const sortable = useSortableRows(
    orderedRows.map((row) => row.examinee_id),
    canReorder ? recitationOrder.reorder : undefined,
  );
  const rowByExaminee = new Map(orderedRows.map((row) => [row.examinee_id, row]));
  const shownRows = sortable.displayIds.flatMap((id) => {
    const row = rowByExaminee.get(id);
    return row ? [row] : [];
  });

  const sheet = data.selectedSheet;

  useEffect(() => {
    if (!sheet) {
      setRecords([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchRecitations(sheet.id)
      .then((next) => {
        if (cancelled) return;
        setRecords(next);
        setMissingTable(false);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setRecords([]);
        if (isMissingTableError(loadError)) setMissingTable(true);
        else setError(loadError instanceof Error ? loadError.message : 'تعذّر تحميل السرد.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sheet]);

  const byCell = useMemo(
    () => new Map(records.map((record) => [cellKey(record.examinee_id, record.slot), record])),
    [records],
  );

  const slots = sheet?.has_fifth_week
    ? ALL_RECITATION_SLOTS
    : ALL_RECITATION_SLOTS.slice(0, 4);

  const finesByExaminee = useMemo(() => {
    const result = new Map<string, ReturnType<typeof recitationFine>>();
    for (const row of data.rows) {
      result.set(
        row.examinee_id,
        recitationFine(
          records.filter((record) => record.examinee_id === row.examinee_id),
          data.fineRules,
        ),
      );
    }
    return result;
  }, [data.fineRules, data.rows, records]);

  const openCell = useCallback(
    (row: MonthlyRecordRow, slot: RecitationSlot) => {
      if (!sheet) return;
      setTarget({
        sheetId: sheet.id,
        sheetTitle: sheet.title,
        examineeId: row.examinee_id,
        examineeName: row.examinee.name,
        slot,
        record: byCell.get(cellKey(row.examinee_id, slot)) ?? null,
        fine: finesByExaminee.get(row.examinee_id)?.bySlot[slot] ?? 0,
        isAccountable: row.examinee.is_accountable !== false,
      });
    },
    [byCell, finesByExaminee, sheet],
  );

  const mergeSaved = (saved: RecitationRecord[]) => {
    const savedKeys = new Set(saved.map((item) => cellKey(item.examinee_id, item.slot)));
    setRecords((current) => [
      ...current.filter((item) => !savedKeys.has(cellKey(item.examinee_id, item.slot))),
      ...saved,
    ]);
    return saved.filter((item) => item.auto_marked).length;
  };

  const autoNote = (count: number) =>
    count > 0 ? ` وسُجّل غياب ${formatNumber(count)} أسبوع سابق تلقائيًا.` : '';

  const handleSave = async (input: RecitationInput) => {
    // saveRecitations also returns the weeks it marked absent automatically.
    const auto = mergeSaved(await saveRecitations([input]));
    setToast(`تم حفظ السرد.${autoNote(auto)}`);
  };

  const recordFor = useCallback(
    (examineeId: string, slot: RecitationSlot) => byCell.get(cellKey(examineeId, slot)),
    [byCell],
  );

  const handleBulkSave = async (inputs: RecitationInput[]) => {
    const auto = mergeSaved(await saveRecitations(inputs));
    setToast(`تم حفظ سرد ${formatNumber(inputs.length)} مختبَرين.${autoNote(auto)}`);
  };

  const handleDelete = async (record: RecitationRecord) => {
    await deleteRecitation(record.id);
    setRecords((current) => current.filter((item) => item.id !== record.id));
    setToast('تم حذف السرد.');
  };

  const closeTarget = useCallback(() => setTarget(null), []);
  const closeToast = useCallback(() => setToast(null), []);

  const attendanceSummary = useMemo(() => {
    const present = records.filter((record) => record.attended).length;
    const fines = [...finesByExaminee.values()].reduce((sum, item) => sum + item.fine, 0);
    return { present, absent: records.length - present, fines };
  }, [finesByExaminee, records]);

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl border border-amber-400/25 bg-[#10251e] p-5 text-white shadow-[0_26px_60px_-32px_rgba(9,20,16,0.65)] sm:p-7">
        <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_10%_10%,#fef3c7_0,transparent_28%),radial-gradient(circle_at_90%_90%,#5eead4_0,transparent_30%)]" />
        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-teal-100 ring-1 ring-white/15">
            <BookOpenCheck className="h-3.5 w-3.5 text-amber-300" />
            السرد
          </span>
          <h2 className="mt-2 text-2xl font-bold sm:text-3xl">دفتر السرد الأسبوعي</h2>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-teal-100/80 sm:text-sm">
            سجّل يوم السرد لكل مختبَر في الأسبوع: المقدار المسرود، الحضور والأخطاء.
            {describeFineRules(data.fineRules, formatNumber)}.
            اضغط أي خانة لعرض التفاصيل{isAdmin ? ' أو تعديلها، واسحب الصف من علامة ⋮⋮ بجوار الاسم لتغيير ترتيبه' : ''}.
          </p>
          {sheet ? (
            <div className="mt-5 grid max-w-xl grid-cols-3 gap-2">
              <div className="rounded-lg border border-amber-300/20 bg-white/[0.06] px-3.5 py-2.5">
                <p className="text-[10px] font-semibold text-teal-100/80">مرات الحضور</p>
                <p className="text-lg font-extrabold tabular-nums">{formatNumber(attendanceSummary.present)}</p>
              </div>
              <div className="rounded-lg border border-amber-300/20 bg-white/[0.06] px-3.5 py-2.5">
                <p className="text-[10px] font-semibold text-teal-100/80">مرات الغياب</p>
                <p className="text-lg font-extrabold tabular-nums">{formatNumber(attendanceSummary.absent)}</p>
              </div>
              <div className="rounded-lg border border-amber-300/20 bg-white/[0.06] px-3.5 py-2.5">
                <p className="text-[10px] font-semibold text-teal-100/80">غرامات الغياب</p>
                <p className="text-lg font-extrabold tabular-nums" dir="ltr">
                  {formatFine(attendanceSummary.fines)}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {!data.configured ? (
        <p className="rounded-xl border border-amber-300/60 bg-[#fbf7ee] px-4 py-3 text-sm text-stone-700">
          السرد يحتاج ربط Supabase. راجع خطوات الإعداد في تبويب «المتابعة الشهرية».
        </p>
      ) : null}

      {missingTable ? (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm leading-7 text-amber-900">
          جدول السرد غير موجود بعد. طبّق ملف الترحيل{' '}
          <code dir="ltr" className="text-xs font-bold">
            supabase/migrations/20261204000000_test_details_and_recitation.sql
          </code>{' '}
          ثم أعد تحميل الصفحة.
        </div>
      ) : null}

      {error || data.error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error ?? data.error}
        </div>
      ) : null}

      {data.configured && data.sheets.length > 0 ? (
        <section className="flex flex-col gap-1.5 rounded-xl border border-stone-300/70 bg-[#fbf7ee] p-4 sm:flex-row sm:items-center sm:gap-3">
          <label htmlFor="recitation-sheet-selector" className="shrink-0 text-xs font-bold text-stone-700">
            الشهر المعروض
          </label>
          <select
            id="recitation-sheet-selector"
            value={data.selectedSheetId ?? ''}
            onChange={(event) => data.selectSheet(event.target.value)}
            className="h-10 min-w-0 rounded-xl border border-stone-300 bg-white px-3.5 text-sm font-semibold text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 sm:min-w-64"
          >
            {data.sheets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
          {loading || data.rowsLoading ? (
            <LoaderCircle className="h-4 w-4 animate-spin text-teal-600" />
          ) : null}
          {isAdmin && sheet && !missingTable && data.rows.length > 0 ? (
            <Button className="sm:ms-auto" onClick={() => setBulkOpen(true)}>
              <ListChecks className="h-4 w-4" />
              سجّل سرد الأسبوع للكل
            </Button>
          ) : null}
        </section>
      ) : null}

      {data.configured && !data.loading && data.sheets.length === 0 ? (
        <p className="rounded-xl border border-dashed border-stone-300 bg-[#fbf7ee] px-5 py-10 text-center text-sm text-stone-500">
          أنشئ شهرًا من تبويب «المتابعة الشهرية» أولًا، ثم سجّل السرد هنا.
        </p>
      ) : null}

      {sheet && data.rows.length > 0 && !missingTable ? (
        <div className="overflow-hidden rounded-xl border border-stone-300/70 bg-[#fbf7ee] shadow-[0_18px_40px_-34px_rgba(24,37,31,0.45)]">
          <div className="flex items-center gap-1.5 border-b border-stone-300/70 bg-[#f2ecdf]/70 px-3 py-1.5 text-[10px] font-semibold text-stone-500 sm:hidden">
            <MoveHorizontal className="h-3.5 w-3.5 shrink-0 text-teal-600" />
            اسحب الجدول أفقيًا لعرض باقي الأسابيع
          </div>
          <div className="overflow-x-auto overscroll-x-contain">
            <table
              className={cn(
                'w-full table-fixed border-collapse text-right',
                canReorder ? 'min-w-[600px]' : 'min-w-[580px]',
                sortable.draggingId && 'select-none',
              )}
            >
              <caption className="sr-only">جدول السرد الأسبوعي</caption>
              <colgroup>
                <col className={canReorder ? 'w-[132px] sm:w-60' : 'w-[112px] sm:w-52'} />
                {slots.map((slot) => (
                  <col key={slot} />
                ))}
                <col className="w-16 sm:w-20" />
                <col className="w-16 sm:w-20" />
              </colgroup>
              <thead>
                <tr className="border-b border-stone-300/70 bg-[#f2ecdf] text-[10px] font-bold text-stone-600 sm:text-[11px]">
                  <th scope="col" className="sticky start-0 z-20 bg-[#f2ecdf] px-2 py-2.5 sm:px-4 sm:py-3">
                    الاسم
                  </th>
                  {slots.map((slot) => (
                    <th key={slot} scope="col" className="px-1 py-2.5 text-center sm:py-3">
                      <span className="sm:hidden">{SHEET_SLOT_SHORT_LABELS[slot]}</span>
                      <span className="hidden sm:inline">{SHEET_SLOT_LABELS[slot]}</span>
                    </th>
                  ))}
                  <th scope="col" className="px-1 py-2.5 text-center sm:py-3">
                    المجموع
                  </th>
                  <th scope="col" className="px-1 py-2.5 text-center sm:py-3">
                    الغرامة
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map((row) => {
                  const total = slots.reduce(
                    (sum, slot) => sum + (byCell.get(cellKey(row.examinee_id, slot))?.score ?? 0),
                    0,
                  );
                  const isMine = user?.examineeId === row.examinee_id;
                  const fines = finesByExaminee.get(row.examinee_id);
                  const isDragging = sortable.draggingId === row.examinee_id;
                  return (
                    <tr
                      key={row.id}
                      ref={sortable.registerRow(row.examinee_id)}
                      className={cn(
                        'group border-b border-stone-100 last:border-b-0 hover:bg-stone-50/70',
                        isMine && 'bg-teal-50/40',
                        isDragging && 'relative z-30 bg-teal-50 shadow-[0_8px_24px_-12px_rgba(15,118,110,0.6)] ring-2 ring-teal-400',
                      )}
                    >
                      <td
                        className={cn(
                          'sticky start-0 z-10 px-2 py-2 sm:px-4',
                          isDragging
                            ? 'bg-teal-50'
                            : isMine ? 'bg-teal-50/80' : 'bg-[#fbf7ee] group-hover:bg-stone-50',
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          {canReorder ? (
                            <DragHandle
                              active={isDragging}
                              {...sortable.handleProps(row.examinee_id, row.examinee.name)}
                            />
                          ) : null}
                          <p className="min-w-0 truncate text-xs font-bold text-stone-900 sm:text-sm" title={row.examinee.name}>
                            {row.examinee.name}
                          </p>
                        </div>
                      </td>
                      {slots.map((slot) => (
                        <td key={slot} className="px-0.5 py-1 sm:px-1.5">
                          <RecitationCell
                            record={byCell.get(cellKey(row.examinee_id, slot))}
                            label={`${row.examinee.name} — ${SHEET_SLOT_LABELS[slot]}`}
                            fine={fines?.bySlot[slot] ?? 0}
                            onOpen={() => openCell(row, slot)}
                          />
                        </td>
                      ))}
                      <td className="px-0.5 py-1 text-center">
                        <span className="inline-flex min-w-10 justify-center rounded-full bg-teal-50 px-2 py-0.5 text-xs font-extrabold tabular-nums text-teal-800 ring-1 ring-teal-200">
                          {formatPoints(total)}
                        </span>
                      </td>
                      <td className="px-0.5 py-1 text-center">
                        <span
                            dir="ltr"
                            title={
                              fines && fines.unexcused + fines.excused > 0
                                ? `غياب بدون عذر: ${formatNumber(fines.unexcused)} • بعذر: ${formatNumber(fines.excused)} (المجاني منها ${formatNumber(fines.freeExcused)})`
                                : 'لا غياب'
                            }
                            className={cn(
                              'inline-flex min-w-10 justify-center rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ring-1',
                              (fines?.fine ?? 0) < 0
                                ? 'bg-rose-50 text-rose-800 ring-rose-200'
                                : 'bg-stone-100 text-stone-500 ring-stone-200',
                            )}
                          >
                            {formatFine(fines?.fine ?? 0)}
                          </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {sheet ? (
        <BulkRecitationDialog
          open={bulkOpen}
          sheetId={sheet.id}
          sheetTitle={sheet.title}
          slots={slots}
          examinees={orderedRows}
          recordFor={recordFor}
          onClose={() => setBulkOpen(false)}
          onSave={handleBulkSave}
        />
      ) : null}

      <RecitationDialog
        target={target}
        fineRules={data.fineRules}
        canEdit={isAdmin}
        onClose={closeTarget}
        onSave={handleSave}
        onDelete={handleDelete}
      />

      {toast ? <Toast message={toast} tone="success" onClose={closeToast} duration={2400} /> : null}
      {orderError ? (
        <Toast message={orderError} tone="error" onClose={() => setOrderError(null)} />
      ) : null}
    </div>
  );
}
