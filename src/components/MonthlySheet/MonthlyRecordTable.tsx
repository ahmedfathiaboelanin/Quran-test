import { Info, MoveHorizontal, PauseCircle, ScrollText, UserRound, UserX, UsersRound } from 'lucide-react';
import type {
  MonthlyRecordPatch,
  MonthlyRecordRow,
  SheetSlot,
  TestAbsence,
} from '../../types/monthlySheet';
import {
  SHEET_SLOT_LABELS,
  SHEET_SLOT_SHORT_LABELS,
  WEEK_SLOTS,
} from '../../types/monthlySheet';
import { cn, formatNumber } from '../../utils/helpers';
import {
  calculateRecordAmount,
  cancelledReward,
  calculateTotalMistakes,
  getDroppedWeek,
  hasRecordedScore,
} from '../../utils/monthlyRecords';
import { DEFAULT_FINE_RULES, calculateAbsenceFine, describeFineRules } from '../../utils/absences';
import type { FineRules } from '../../utils/absences';
import { DEFAULT_MEMORIZATION_HOLD, isMemorizationOnHold } from '../../utils/memorizationHold';
import type { MemorizationHoldRule } from '../../utils/memorizationHold';
import { Button } from '../ui/Button';
import { DragHandle, useSortableRows } from '../ui/SortableRows';
import { EditableNumberCell } from './EditableNumberCell';

interface MonthlyRecordTableProps {
  rows: MonthlyRecordRow[];
  hasFifthWeek: boolean;
  onSaveRecord: (
    recordId: string,
    patch: MonthlyRecordPatch,
  ) => Promise<unknown>;
  onManageExaminees: () => void;
  canEdit?: boolean;
  highlightExamineeId?: string | null;
  /** Opens the details page of one score cell. */
  onOpenCell?: (row: MonthlyRecordRow, slot: SheetSlot) => void;
  /** Test absences of this sheet. */
  absences?: TestAbsence[];
  /** Opens the absence editor of one cell (examiner only). */
  onOpenAbsence?: (row: MonthlyRecordRow, slot: SheetSlot) => void;
  fineRules?: FineRules;
  /** Stop-new-memorization rule (monthly total above the threshold). */
  memorizationHold?: MemorizationHoldRule;
  /** Examiner only: saves a new row order (examinee ids, top first). */
  onReorder?: (examineeIds: string[]) => void;
}

function AbsenceChip({
  absence,
  fine,
  label,
  onOpen,
}: {
  absence: TestAbsence;
  fine: number;
  label: string;
  onOpen?: () => void;
}) {
  const text = absence.excused ? 'بعذر' : 'غائب';
  const detail = [
    absence.excused ? 'غياب بعذر' : 'غياب بدون عذر',
    absence.reason ? `(${absence.reason})` : '',
    fine < 0 ? `— غرامة ${formatNumber(Math.abs(fine))}` : '— بدون غرامة',
    absence.auto_marked ? '— سُجّل تلقائيًا' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const className = cn(
    'flex h-9 w-full min-w-14 flex-col items-center justify-center rounded-lg text-center leading-3 transition',
    absence.excused
      ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
      : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
    onOpen && 'hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
  );
  const content = (
    <>
      <span className="text-[11px] font-bold">{text}{absence.auto_marked ? '*' : ''}</span>
      <span className="text-[9px] font-semibold tabular-nums opacity-80" dir="ltr">
        {fine < 0 ? `−${formatNumber(Math.abs(fine))}` : '٠'}
      </span>
    </>
  );
  if (!onOpen) {
    return (
      <div className={className} title={detail} aria-label={`${label}: ${detail}`}>
        {content}
      </div>
    );
  }
  return (
    <button type="button" onClick={onOpen} className={className} title={detail} aria-label={`${label}: ${detail}`}>
      {content}
    </button>
  );
}

function ScoreCell({
  row,
  slot,
  canEdit,
  onSaveRecord,
  onOpenCell,
  absence,
  fine = 0,
  onOpenAbsence,
  tone = 'stone',
}: {
  row: MonthlyRecordRow;
  slot: SheetSlot;
  canEdit: boolean;
  onSaveRecord: MonthlyRecordTableProps['onSaveRecord'];
  onOpenCell?: MonthlyRecordTableProps['onOpenCell'];
  absence?: TestAbsence;
  fine?: number;
  onOpenAbsence?: MonthlyRecordTableProps['onOpenAbsence'];
  tone?: 'stone' | 'amber';
}) {
  const value = row[slot];
  const label = `${row.examinee.name} — ${SHEET_SLOT_LABELS[slot]}`;
  const textTone = tone === 'amber' ? 'text-amber-900' : 'text-stone-800';

  if (absence && value === null) {
    return (
      <AbsenceChip
        absence={absence}
        fine={fine}
        label={label}
        onOpen={
          onOpenCell
            ? () => onOpenCell(row, slot)
            : canEdit && onOpenAbsence
              ? () => onOpenAbsence(row, slot)
              : undefined
        }
      />
    );
  }

  if (!canEdit) {
    const content =
      value === null ? (
        <span className="font-normal text-stone-300">—</span>
      ) : (
        formatNumber(value)
      );
    if (!onOpenCell) {
      return (
        <div className={cn('flex h-9 w-full min-w-14 items-center justify-center text-center text-sm font-bold tabular-nums', textTone)}>
          {content}
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => onOpenCell(row, slot)}
        aria-label={`تفاصيل ${label}`}
        title="عرض تفاصيل الاختبار"
        className={cn(
          'flex h-9 w-full min-w-14 items-center justify-center rounded-lg text-center text-sm font-bold tabular-nums underline-offset-4 transition hover:bg-teal-50 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
          textTone,
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div className="group/cell relative">
      <EditableNumberCell
        value={value}
        label={label}
        onSave={(next) => onSaveRecord(row.id, { [slot]: next })}
      />
      {onOpenCell ? (
        <button
          type="button"
          onClick={() => onOpenCell(row, slot)}
          aria-label={`تفاصيل ${label}`}
          title="عرض تفاصيل الاختبار"
          className="absolute -top-1 end-0 grid h-5 w-5 place-items-center rounded-md border border-stone-200 bg-white text-teal-700 shadow-sm transition hover:bg-teal-50 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:opacity-0 sm:group-hover/cell:opacity-100"
        >
          <ScrollText className="h-3 w-3" />
        </button>
      ) : null}
      {onOpenAbsence ? (
        <button
          type="button"
          onClick={() => onOpenAbsence(row, slot)}
          aria-label={`تسجيل غياب ${label}`}
          title="تسجيل غياب"
          className="absolute -top-1 start-0 grid h-5 w-5 place-items-center rounded-md border border-stone-200 bg-white text-rose-600 shadow-sm transition hover:bg-rose-50 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:opacity-0 sm:group-hover/cell:opacity-100"
        >
          <UserX className="h-3 w-3" />
        </button>
      ) : null}
    </div>
  );
}

function initialOf(name: string): string {
  return name.trim().charAt(0) || '؟';
}

function totalTone(total: number): string {
  if (total === 0) {
    return 'bg-emerald-50 text-emerald-800 ring-emerald-200';
  }
  return 'bg-teal-50 text-teal-800 ring-teal-200';
}

function amountTone(amount: number): string {
  if (amount > 0) {
    return 'bg-emerald-50 text-emerald-800 ring-emerald-200';
  }
  if (amount < 0) {
    return 'bg-rose-50 text-rose-800 ring-rose-200';
  }
  return 'bg-stone-100 text-stone-600 ring-stone-200';
}

function formatSignedAmount(amount: number): string {
  if (amount > 0) return `+${formatNumber(amount)}`;
  if (amount < 0) return `−${formatNumber(Math.abs(amount))}`;
  return formatNumber(0);
}

export function MonthlyRecordTable({
  rows,
  hasFifthWeek,
  onSaveRecord,
  onManageExaminees,
  canEdit = true,
  highlightExamineeId,
  onOpenCell,
  absences = [],
  onOpenAbsence,
  fineRules = DEFAULT_FINE_RULES,
  memorizationHold = DEFAULT_MEMORIZATION_HOLD,
  onReorder,
}: MonthlyRecordTableProps) {
  const canReorder = canEdit && Boolean(onReorder) && rows.length > 1;
  const sortable = useSortableRows(
    rows.map((row) => row.examinee_id),
    canReorder ? onReorder : undefined,
  );
  const rowByExaminee = new Map(rows.map((row) => [row.examinee_id, row]));
  const shownRows = sortable.displayIds.flatMap((id) => {
    const row = rowByExaminee.get(id);
    return row ? [row] : [];
  });

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-stone-300 bg-[#fbf7ee]/70 px-5 py-12 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-teal-100 text-teal-800">
          <UsersRound className="h-7 w-7" />
        </span>
        <h3 className="mt-4 text-lg font-bold text-stone-900">
          لا يوجد مختبَرون في هذا الشهر
        </h3>
        <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-stone-500">
          أضف مختبَرًا نشطًا وسيظهر صفه هنا تلقائيًا مع مبلغه المحسوب.
        </p>
        {canEdit ? (
          <Button className="mt-4" onClick={onManageExaminees}>
            <UserRound className="h-4 w-4" />
            إدارة المختبَرين
          </Button>
        ) : null}
      </div>
    );
  }

  const weekSlots = hasFifthWeek ? WEEK_SLOTS : WEEK_SLOTS.slice(0, 4);

  return (
    <div className="overflow-hidden rounded-xl border border-stone-300/70 bg-[#fbf7ee] shadow-[0_18px_40px_-34px_rgba(24,37,31,0.45)]">
      <div className="flex items-center gap-1.5 border-b border-stone-300/70 bg-[#f2ecdf]/70 px-3 py-1.5 text-[10px] font-semibold text-stone-500 sm:hidden">
        <MoveHorizontal className="h-3.5 w-3.5 shrink-0 text-teal-600" />
        اسحب الجدول أفقيًا لعرض باقي الأسابيع
      </div>

      <div className="overflow-x-auto overscroll-x-contain">
        <table
          className={cn(
            'w-full table-fixed border-collapse text-right',
            sortable.draggingId && 'select-none',
            hasFifthWeek ? 'min-w-[632px]' : 'min-w-[572px]',
          )}
        >
          <colgroup>
            <col className={canReorder ? 'w-[132px] sm:w-60' : 'w-[112px] sm:w-52'} />
            {weekSlots.map((slot) => (
              <col key={slot} className="w-[60px] sm:w-20" />
            ))}
            <col className="w-[72px] sm:w-24" />
            <col className="w-14 sm:w-20" />
            <col className="w-[72px] sm:w-24" />
          </colgroup>
          <caption className="sr-only">
            جدول المتابعة الشهرية: الأسابيع والمراجعة الشهرية والمجموع والمبلغ
          </caption>
          <thead>
            <tr className="border-b border-stone-300/70 bg-[#f2ecdf] text-[10px] font-bold text-stone-600 sm:text-[11px]">
              <th
                scope="col"
                className="sticky start-0 z-20 bg-[#f2ecdf] px-2 py-2.5 text-right sm:px-4 sm:py-3"
              >
                الاسم
              </th>
              {weekSlots.map((slot) => (
                <th
                  key={slot}
                  scope="col"
                  className="px-0.5 py-2.5 text-center leading-4 sm:px-2 sm:py-3"
                >
                  <span className="sm:hidden">{SHEET_SLOT_SHORT_LABELS[slot]}</span>
                  <span className="hidden sm:inline">{SHEET_SLOT_LABELS[slot]}</span>
                </th>
              ))}
              <th
                scope="col"
                className="bg-amber-50/50 px-0.5 py-2.5 text-center leading-4 text-amber-800 sm:px-2 sm:py-3"
              >
                <span className="sm:hidden">
                  {SHEET_SLOT_SHORT_LABELS.monthly_exam}
                </span>
                <span className="hidden sm:inline">
                  {SHEET_SLOT_LABELS.monthly_exam}
                </span>
              </th>
              <th
                scope="col"
                className="px-0.5 py-2.5 text-center leading-4 sm:px-2 sm:py-3"
              >
                المجموع
              </th>
              <th
                scope="col"
                className="px-0.5 py-2.5 text-center leading-4 sm:px-3 sm:py-3"
              >
                المبلغ
              </th>
            </tr>
          </thead>

          <tbody>
            {shownRows.map((row) => {
              const isAccountable = row.examinee?.is_accountable !== false;
              const total = calculateTotalMistakes(row);
              const dropped = getDroppedWeek(row);
              const onHold = isMemorizationOnHold(total, hasRecordedScore(row), memorizationHold);
              const holdTitle = `المجموع ${formatNumber(total)} تجاوز ${formatNumber(memorizationHold.threshold)} أخطاء — يتوقف الحفظ الجديد حتى تتحسن الدرجة`;
              const rowAbsences = absences.filter(
                (absence) => absence.examinee_id === row.examinee_id && row[absence.slot] === null,
              );
              const hasUnexcused = rowAbsences.some((absence) => !absence.excused);
              const scoreAmount = calculateRecordAmount(row, isAccountable, hasUnexcused);
              const lostReward = cancelledReward(row, isAccountable, hasUnexcused);
              const absenceBySlot = new Map(rowAbsences.map((absence) => [absence.slot, absence]));
              const fines = calculateAbsenceFine(rowAbsences, fineRules);
              const amount = scoreAmount + fines.fine;
              const cellProps = (slot: SheetSlot) => ({
                absence: absenceBySlot.get(slot),
                fine: fines.bySlot[slot] ?? 0,
                onOpenAbsence: canEdit ? onOpenAbsence : undefined,
              });

              const isHighlighted = highlightExamineeId && row.examinee_id === highlightExamineeId;
              const isDragging = sortable.draggingId === row.examinee_id;

              return (
                <tr
                  key={row.id}
                  ref={sortable.registerRow(row.examinee_id)}
                  className={cn(
                    'group border-b border-stone-100 transition-colors last:border-b-0 hover:bg-stone-50/70',
                    isHighlighted ? 'bg-teal-50/40' : '',
                    isDragging && 'relative z-30 bg-teal-50 shadow-[0_8px_24px_-12px_rgba(15,118,110,0.6)] ring-2 ring-teal-400',
                  )}
                >
                  <td className={cn(
                    'sticky start-0 z-10 px-2 py-2 transition-colors sm:px-4 sm:py-2.5',
                    isDragging
                      ? 'bg-teal-50'
                      : isHighlighted ? 'bg-teal-50/80 font-bold' : 'bg-[#fbf7ee] group-hover:bg-stone-50',
                  )}>
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      {canReorder ? (
                        <DragHandle
                          active={isDragging}
                          {...sortable.handleProps(row.examinee_id, row.examinee.name)}
                        />
                      ) : null}
                      <span
                        className={cn(
                          'hidden h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-bold sm:grid',
                          isHighlighted
                            ? 'bg-teal-600 text-white'
                            : row.examinee.is_active
                              ? 'bg-teal-100 text-teal-800'
                              : 'bg-stone-100 text-stone-400',
                        )}
                        aria-hidden="true"
                      >
                        {initialOf(row.examinee.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p
                            className="truncate text-xs font-bold leading-5 text-stone-900 sm:text-sm"
                            title={row.examinee.name}
                          >
                            {row.examinee.name}
                          </p>
                          {isHighlighted ? (
                            <span className="inline-flex rounded-md bg-teal-600 px-1.5 py-0.2 text-[9px] font-bold text-white">
                              صفك
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {!row.examinee.is_active ? (
                            <span className="mt-0.5 inline-flex rounded-full bg-stone-100 px-1.5 py-0.5 text-[8px] font-bold text-stone-500">
                              غير نشط
                            </span>
                          ) : null}
                          {!isAccountable ? (
                            <span className="mt-0.5 inline-flex rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[8px] font-bold text-amber-800">
                              معفي
                            </span>
                          ) : null}
                          {onHold ? (
                            <span
                              className="hold-badge mt-0.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold sm:text-[10px]"
                              title={holdTitle}
                            >
                              <PauseCircle className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" aria-hidden="true" />
                              موقوف عن الحفظ الجديد
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </td>

                  {weekSlots.map((slot) => (
                    <td key={slot} className="px-0.5 py-1.5 sm:px-1.5 sm:py-2">
                      <ScoreCell
                        row={row}
                        slot={slot}
                        canEdit={canEdit}
                        onSaveRecord={onSaveRecord}
                        onOpenCell={onOpenCell}
                        {...cellProps(slot)}
                      />
                    </td>
                  ))}

                  <td className="bg-amber-50/40 px-0.5 py-1.5 sm:px-1.5 sm:py-2">
                    <ScoreCell
                      row={row}
                      slot="monthly_exam"
                      canEdit={canEdit}
                      onSaveRecord={onSaveRecord}
                      onOpenCell={onOpenCell}
                      tone="amber"
                      {...cellProps('monthly_exam')}
                    />
                  </td>

                  <td className="px-0.5 py-1.5 text-center sm:px-2 sm:py-2">
                    <span className="relative inline-flex">
                    <span
                      className={cn(
                        'inline-flex min-w-10 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-extrabold ring-1 tabular-nums sm:min-w-12 sm:px-2.5 sm:py-1 sm:text-sm',
                        totalTone(total),
                      )}
                      title={
                        dropped === null
                          ? 'لم يُسجَّل أي أسبوع بعد'
                          : `يُسقط أعلى أسبوع: ${formatNumber(dropped)} خطأ`
                      }
                    >
                      {formatNumber(total)}
                    </span>
                    {onHold ? (
                      <span
                        className="hold-dot absolute -end-1.5 -top-1.5 grid h-4 w-4 place-items-center rounded-full"
                        title={holdTitle}
                        role="img"
                        aria-label={holdTitle}
                      >
                        <PauseCircle className="h-3 w-3" aria-hidden="true" />
                      </span>
                    ) : null}
                    </span>
                  </td>

                  <td className="px-0.5 py-1.5 sm:px-2 sm:py-2">
                    {isAccountable || fines.fine < 0 ? (
                      <span
                        dir="ltr"
                        className={cn(
                          'inline-flex min-w-12 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-extrabold ring-1 tabular-nums sm:min-w-14 sm:px-2.5 sm:py-1 sm:text-sm',
                          amountTone(amount),
                        )}
                        title={
                          !isAccountable
                            ? `معفي من مكافأة وغرامة الدرجات، وتُطبّق عليه غرامة الغياب ${formatSignedAmount(fines.fine)}`
                            : lostReward > 0
                              ? `أُلغيت مكافأة الدرجات (${formatSignedAmount(lostReward)}) بسبب الغياب بدون عذر، وغرامة الغياب ${formatSignedAmount(fines.fine)}`
                            : fines.fine < 0
                              ? `مبلغ الدرجات ${formatSignedAmount(scoreAmount)} + غرامة الغياب ${formatSignedAmount(fines.fine)}`
                              : `يُحسب المبلغ تلقائيًا من المجموع (${formatNumber(total)})`
                        }
                        aria-label={`${row.examinee.name} — المبلغ ${formatNumber(amount)}`}
                      >
                        {formatSignedAmount(amount)}
                      </span>
                    ) : (
                      <span
                        className="inline-flex min-w-12 items-center justify-center rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600 sm:min-w-14 sm:px-2.5 sm:py-1 sm:text-xs"
                        title="معفي من مكافأة وغرامة الدرجات (غرامة الغياب تُطبّق عليه إن غاب)"
                        aria-label={`${row.examinee.name} — معفي من مكافأة وغرامة الدرجات`}
                      >
                        معفي
                      </span>
                    )}
                    {fines.fine < 0 ? (
                      <span className="mt-0.5 block text-center text-[9px] font-bold text-rose-700" dir="rtl">
                        {isAccountable ? (
                          <>
                            {lostReward > 0 ? 'بلا مكافأة • ' : ''}منها غياب <span dir="ltr">{formatSignedAmount(fines.fine)}</span>
                          </>
                        ) : (
                          'معفي — غرامة غياب فقط'
                        )}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-start gap-2 border-t border-stone-200/80 bg-[#f2ecdf]/60 px-4 py-3 text-[11px] leading-5 text-stone-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
        <p>
          {canEdit
            ? `المجموع = مجموع الأسابيع المسجّلة − أعلى أسبوع + درجة المراجعة الشهرية. ويُحسب المبلغ تلقائيًا من المجموع (ولا مكافأة لمن ليس له أي درجة مسجّلة في الشهر أو غاب بدون عذر، والخصومات تبقى) ومنه غرامات الغياب (${describeFineRules(fineRules, formatNumber)}). اسحب الصف من علامة ⋮⋮ بجوار الاسم لتغيير ترتيبه. اضغط خانة الغياب لعرض تفاصيله.${memorizationHold.enabled ? ` من زاد مجموعه عن ${formatNumber(memorizationHold.threshold)} أخطاء تظهر بجواره علامة «موقوف عن الحفظ الجديد» حتى تتحسن درجته.` : ''} مرّر على الخانة واضغط أيقونة الغياب لتسجيله؛ وإذا سُجّلت درجة أسبوع وقبله أسابيع فارغة تُسجّل غيابًا بدون عذر تلقائيًا (تظهر بعلامة *). تقبل خانات الدرجات الكسور العشرية، وتُحفظ عند مغادرة الخانة أو الضغط على Enter. مرّر على الخانة واضغط أيقونة التفاصيل لعرض أسئلة الاختبار وأخطائه.`
            : `وضع استعراض النتائج: الدرجات والمبالغ معروضة للاطلاع فقط (المجموع = مجموع الأسابيع − أعلى أسبوع + المراجعة الشهرية، والمبلغ يشمل غرامات الغياب). اضغط أي درجة لعرض أسئلة الاختبار وأخطائه.${memorizationHold.enabled ? ` وعلامة «موقوف عن الحفظ الجديد» تعني أن المجموع زاد عن ${formatNumber(memorizationHold.threshold)} أخطاء.` : ''}`}
        </p>
      </div>
    </div>
  );
}
