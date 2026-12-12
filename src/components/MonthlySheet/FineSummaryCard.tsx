import { ReceiptText } from 'lucide-react';
import type { SheetSlot } from '../../types/monthlySheet';
import { SHEET_SLOT_LABELS } from '../../types/monthlySheet';
import type { AbsenceFineSummary } from '../../utils/absences';
import { cn, formatNumber } from '../../utils/helpers';

export interface FineLine {
  source: 'test' | 'recitation';
  slot: SheetSlot;
  excused: boolean;
  reason: string;
  autoMarked: boolean;
}

interface FineSummaryCardProps {
  sheetTitle: string;
  lines: FineLine[];
  test: AbsenceFineSummary;
  recitation: AbsenceFineSummary;
  isAccountable: boolean;
  rulesText: string;
  /** Opens the details page of a week. */
  onOpenSlot?: (slot: SheetSlot) => void;
}

function formatFine(fine: number): string {
  return fine < 0 ? `−${formatNumber(Math.abs(fine))}` : formatNumber(0);
}

/** The signed-in examinee's absences and fines for the shown month. */
export function FineSummaryCard({
  sheetTitle,
  lines,
  test,
  recitation,
  isAccountable,
  rulesText,
  onOpenSlot,
}: FineSummaryCardProps) {
  const total = test.fine + recitation.fine;
  const fineOf = (line: FineLine) =>
    (line.source === 'test' ? test : recitation).bySlot[line.slot] ?? 0;

  return (
    <section className="rounded-xl border border-stone-300/70 bg-[#fbf7ee] p-4 shadow-[0_18px_40px_-34px_rgba(24,37,31,0.45)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-rose-100 text-rose-700">
            <ReceiptText className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-stone-900">غياباتك وغراماتها</h3>
            <p className="text-[11px] text-stone-500">{sheetTitle}</p>
          </div>
        </div>
        <div className="text-center">
          <p className="text-[10px] font-semibold text-stone-500">إجمالي الغرامة</p>
          <p
            dir="ltr"
            className={cn(
              'text-xl font-extrabold tabular-nums',
              total < 0 ? 'text-rose-700' : 'text-emerald-700',
            )}
          >
            {formatFine(total)}
          </p>
        </div>
      </div>

      {lines.length === 0 ? (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
          لا يوجد غياب مسجّل في هذا الشهر.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-stone-200 overflow-hidden rounded-lg border border-stone-200 bg-white">
          {lines.map((line) => {
            const fine = fineOf(line);
            const content = (
              <>
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-stone-900">
                    {line.source === 'test' ? 'الاختبار' : 'السرد'} • {SHEET_SLOT_LABELS[line.slot]}
                  </span>
                  <span className="block text-[11px] text-stone-500">
                    {line.excused ? 'غياب بعذر' : 'غياب بدون عذر'}
                    {line.reason ? ` — ${line.reason}` : ''}
                    {line.autoMarked ? ' — سُجّل تلقائيًا' : ''}
                  </span>
                </span>
                <span
                  dir="ltr"
                  className={cn(
                    'shrink-0 text-sm font-extrabold tabular-nums',
                    fine < 0 ? 'text-rose-700' : 'text-emerald-700',
                  )}
                >
                  {fine < 0 ? formatFine(fine) : 'مجانًا'}
                </span>
              </>
            );
            return (
              <li key={`${line.source}:${line.slot}`}>
                {onOpenSlot ? (
                  <button
                    type="button"
                    onClick={() => onOpenSlot(line.slot)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2 text-right transition hover:bg-stone-50"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-3 px-3 py-2">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-2 text-[10px] leading-5 text-stone-500">
        {rulesText}.
        {isAccountable ? '' : ' أنت معفي من مكافأة وغرامة الدرجات، لكن غرامة الغياب تُطبّق على الجميع.'}
      </p>
    </section>
  );
}
