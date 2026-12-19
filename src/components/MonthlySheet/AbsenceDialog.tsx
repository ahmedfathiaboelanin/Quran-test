import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, LoaderCircle, UserX, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { SheetSlot, TestAbsence } from '../../types/monthlySheet';
import { SHEET_SLOT_LABELS } from '../../types/monthlySheet';
import type { FineRules } from '../../utils/absences';
import { cn, formatNumber } from '../../utils/helpers';
import { Button } from '../ui/Button';

export interface AbsenceTarget {
  examineeName: string;
  slot: SheetSlot;
  /** Score currently in the cell; marking absent clears it. */
  score: number | null;
  absence: TestAbsence | null;
}

interface AbsenceDialogProps {
  target: AbsenceTarget | null;
  rules: FineRules;
  onClose: () => void;
  onSave: (input: { excused: boolean; reason: string }) => Promise<void>;
  /** Removes the absence: the examinee was present. */
  onClear: () => Promise<void>;
}

/** Marks one monthly cell absent, with or without an excuse. */
export function AbsenceDialog({ target, rules, onClose, onSave, onClear }: AbsenceDialogProps) {
  const ids = useId();
  const open = target !== null;
  const containerRef = useDialogFocus(open, onClose);
  const [excused, setExcused] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setExcused(target.absence?.excused ?? false);
    setReason(target.absence?.reason ?? '');
    setSaving(false);
    setError(null);
  }, [target]);

  if (!target) return null;

  const run = async (action: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await action();
      onClose();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'تعذّر الحفظ.');
      setSaving(false);
    }
  };

  const options = [
    {
      value: false,
      label: 'بدون عذر',
      hint: `غرامة ${formatNumber(rules.unexcusedFine)}`,
      active: 'border-rose-400 bg-rose-50 text-rose-800',
    },
    {
      value: true,
      label: 'بعذر',
      hint:
        rules.freeExcused > 0
          ? `أول ${rules.freeExcused === 1 ? 'مرة' : `${formatNumber(rules.freeExcused)} مرات`} في الشهر مجانًا، ثم ${formatNumber(rules.excusedFine)}`
          : `غرامة ${formatNumber(rules.excusedFine)}`,
      active: 'border-amber-400 bg-amber-50 text-amber-900',
    },
  ] as const;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center sm:p-6 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${ids}-title`}
      dir="rtl"
    >
      <button
        type="button"
        aria-label="إغلاق"
        onClick={onClose}
        className="overlay-enter absolute inset-0 h-full w-full cursor-default bg-stone-950/50 backdrop-blur-sm"
      />
      <div
        ref={containerRef}
        className="dialog-enter relative w-full max-w-md overflow-hidden rounded-xl border border-stone-300/80 bg-[#fbf7ee] shadow-2xl shadow-stone-950/25"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-xl text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
        >
          <X className="h-4 w-4" />
        </button>

        <form
          className="p-5 sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (excused && !reason.trim()) {
              setError('اكتب العذر: الغياب بعذر يحتاج سببًا.');
              return;
            }
            void run(() => onSave({ excused, reason }));
          }}
        >
          <span className="grid h-11 w-11 place-items-center rounded-lg bg-rose-100 text-rose-700">
            <UserX className="h-5 w-5" />
          </span>
          <h2 id={`${ids}-title`} className="mt-3 pe-10 text-lg font-bold text-stone-900">
            غياب {target.examineeName}
          </h2>
          <p className="text-xs text-stone-500">{SHEET_SLOT_LABELS[target.slot]}</p>

          {target.absence?.auto_marked ? (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
              سُجّل هذا الغياب تلقائيًا لأن درجة أسبوع لاحق سُجّلت قبله. أضف العذر إن
              وُجد، أو احذف الغياب إن كان حاضرًا.
            </p>
          ) : null}

          {target.score !== null ? (
            <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs leading-6 text-rose-800">
              في الخانة درجة ({formatNumber(target.score)}). تسجيل الغياب يمسحها.
            </p>
          ) : null}

          <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع الغياب">
            {options.map((option) => (
              <button
                key={option.label}
                type="button"
                role="radio"
                aria-checked={excused === option.value}
                onClick={() => setExcused(option.value)}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-2 text-center transition',
                  excused === option.value
                    ? option.active
                    : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-50',
                )}
              >
                <span className="text-sm font-bold">{option.label}</span>
                <span className="text-[10px] leading-4 opacity-80">{option.hint}</span>
              </button>
            ))}
          </div>

          {excused ? (
            <label className="mt-3 block">
              <span className="text-xs font-bold text-stone-700">
                العذر <span className="text-rose-600" aria-hidden="true">*</span>
              </span>
              <input
                type="text"
                aria-required="true"
                autoFocus={!reason}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="مثال: سفر، مرض"
                aria-invalid={Boolean(error) && !reason.trim()}
                className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white aria-[invalid=true]:border-rose-400 px-3 text-sm text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </label>
          ) : null}

          {error ? (
            <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800" role="alert">
              {error}
            </p>
          ) : null}

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            {target.absence ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={saving}
                onClick={() => void run(onClear)}
                className="sm:me-auto"
              >
                <CircleCheck className="h-3.5 w-3.5 text-emerald-600" />
                حذف الغياب (كان حاضرًا)
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={onClose} disabled={saving} className="sm:me-auto">
                إلغاء
              </Button>
            )}
            <Button type="submit" disabled={saving}>
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              حفظ الغياب
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
