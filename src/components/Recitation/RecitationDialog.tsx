import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import {
  CalendarDays,
  CircleCheck,
  CircleX,
  LoaderCircle,
  Minus,
  NotebookPen,
  Plus,
  Trash2,
} from 'lucide-react';
import surahsMetadata from '../../data/quran/surahs.json';
import { recitationScore } from '../../services/testSessionService';
import type {
  RecitationInput,
  RecitationRecord,
  RecitationSlot,
} from '../../types/monthlySheet';
import { SHEET_SLOT_LABELS } from '../../types/monthlySheet';
import { cn, formatNumber } from '../../utils/helpers';
import { formatPoints, weightLabel } from '../../utils/scoring';
import { DEFAULT_FINE_RULES } from '../../utils/absences';
import type { FineRules } from '../../utils/absences';
import { Button } from '../ui/Button';
import {
  DetailPanel,
  ScoreBadge,
  StatTile,
  formatSessionDate,
} from '../MonthlySheet/DetailPanel';
import { getScoreRules } from '../../utils/scoreRules';

export interface RecitationTarget {
  sheetId: string;
  sheetTitle: string;
  examineeId: string;
  examineeName: string;
  slot: RecitationSlot;
  record: RecitationRecord | null;
  /** Fine of this week's absence (negative, or 0). */
  fine?: number;
  isAccountable?: boolean;
}

interface RecitationDialogProps {
  target: RecitationTarget | null;
  canEdit: boolean;
  fineRules?: FineRules;
  onClose: () => void;
  onSave: (input: RecitationInput) => Promise<void>;
  onDelete: (record: RecitationRecord) => Promise<void>;
}

const stripMarks = (value: string) =>
  value.replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '').replace(/ٱ/g, 'ا');

export const PORTION_SUGGESTIONS: string[] = [
  ...Array.from({ length: 30 }, (_, index) => `الجزء ${formatNumber(index + 1)}`),
  ...(surahsMetadata as Array<{ name: string }>).map((surah) => stripMarks(surah.name)),
];

export function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

interface Draft {
  recited_on: string;
  portion: string;
  attended: boolean;
  excused: boolean;
  response_mistakes: number;
  prompt_mistakes: number;
  hesitations: number;
  notes: string;
}

function draftFrom(record: RecitationRecord | null): Draft {
  return {
    recited_on: record?.recited_on ?? todayIso(),
    portion: record?.portion ?? '',
    attended: record?.attended ?? true,
    excused: record?.excused ?? false,
    response_mistakes: record?.response_mistakes ?? 0,
    prompt_mistakes: record?.prompt_mistakes ?? 0,
    hesitations: record?.hesitations ?? 0,
    notes: record?.notes ?? '',
  };
}

function Stepper({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2">
      <div>
        <p className="text-sm font-bold text-stone-900">{label}</p>
        <p className="text-[10px] text-stone-500">{hint}</p>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={`إنقاص ${label}`}
          disabled={disabled || value <= 0}
          onClick={() => onChange(Math.max(0, value - 1))}
          className="grid h-9 w-9 place-items-center rounded-lg border border-stone-300 text-stone-600 transition hover:bg-stone-100 disabled:opacity-40"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-8 text-center text-lg font-extrabold tabular-nums text-stone-900" aria-live="polite">
          {formatNumber(value)}
        </span>
        <button
          type="button"
          aria-label={`زيادة ${label}`}
          disabled={disabled}
          onClick={() => onChange(value + 1)}
          className="grid h-9 w-9 place-items-center rounded-lg border border-stone-300 text-stone-600 transition hover:bg-stone-100 disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function RecitationDialog({
  target,
  canEdit,
  fineRules = DEFAULT_FINE_RULES,
  onClose,
  onSave,
  onDelete,
}: RecitationDialogProps) {
  const ids = useId();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setDraft(draftFrom(target.record));
    setError(null);
    setSaving(false);
  }, [target]);

  const record = target?.record ?? null;
  const liveScore = recitationScore(draft);
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!target || saving) return;
    if (draft.attended && !draft.portion.trim()) {
      setError('اكتب المقدار الذي سرده المختبَر.');
      return;
    }
    if (!draft.attended && draft.excused && !draft.notes.trim()) {
      setError('اكتب العذر: الغياب بعذر يحتاج سببًا.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        sheetId: target.sheetId,
        examineeId: target.examineeId,
        slot: target.slot,
        ...draft,
      });
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذّر حفظ السرد.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!record || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete(record);
      onClose();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'تعذّر حذف السرد.');
    } finally {
      setSaving(false);
    }
  };

  const formId = `${ids}-form`;

  return (
    <DetailPanel
      open={target !== null}
      onClose={onClose}
      labelId={`${ids}-title`}
      eyebrow={target ? `السرد • ${target.sheetTitle} • ${SHEET_SLOT_LABELS[target.slot]}` : null}
      title={target?.examineeName ?? ''}
      subtitle={
        record?.recited_on ? (
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-amber-300" />
            {formatSessionDate(record.recited_on)}
          </span>
        ) : null
      }
      aside={
        <ScoreBadge
          label="الدرجة"
          value={
            canEdit
              ? liveScore === null
                ? 'غائب'
                : formatPoints(liveScore)
              : record === null
                ? '—'
                : record.score === null
                  ? 'غائب'
                  : formatPoints(record.score)
          }
        />
      }
      footer={
        canEdit ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {record ? (
              <Button variant="ghost" size="sm" onClick={() => void handleDelete()} disabled={saving}>
                <Trash2 className="h-3.5 w-3.5" />
                حذف السرد
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose} disabled={saving}>
                إلغاء
              </Button>
              <Button type="submit" form={formId} disabled={saving}>
                {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                حفظ السرد
              </Button>
            </div>
          </div>
        ) : null
      }
    >
      {!canEdit ? (
        record === null ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white/60 px-5 py-12 text-center text-sm text-stone-500">
            لم يُسجَّل سرد في هذا الأسبوع.
          </p>
        ) : (
          <div className="space-y-4">
            <div
              className={cn(
                'flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold',
                record.attended
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800',
              )}
            >
              {record.attended ? <CircleCheck className="h-4 w-4" /> : <CircleX className="h-4 w-4" />}
              {record.attended ? 'حاضر' : record.excused ? 'غائب بعذر' : 'غائب بدون عذر'}
              {record.auto_marked ? (
                <span className="text-[11px] font-semibold opacity-80">(سُجّل تلقائيًا)</span>
              ) : null}
              {!record.attended ? (
                <span className="ms-auto text-xs font-extrabold tabular-nums" dir="ltr">
                  {(target?.fine ?? 0) < 0
                      ? `−${formatNumber(Math.abs(target?.fine ?? 0))}`
                      : 'بدون غرامة'}
                </span>
              ) : null}
            </div>
            <div className="rounded-xl border border-stone-200 bg-white px-4 py-3">
              <p className="text-[11px] font-semibold text-stone-500">المقدار</p>
              <p className="mt-0.5 text-base font-bold text-stone-900">{record.portion || '—'}</p>
            </div>
            {record.attended ? (
              <div className="grid grid-cols-3 gap-2">
                <StatTile label="ردود خاطئة" value={formatNumber(record.response_mistakes)} tone="rose" />
                <StatTile label="تنبيهات" value={formatNumber(record.prompt_mistakes)} tone="amber" />
                <StatTile label="تردد" value={formatNumber(record.hesitations)} />
              </div>
            ) : null}
            {record.notes ? (
              <p className="flex items-start gap-1.5 rounded-xl bg-amber-50/70 px-3 py-2.5 text-sm leading-6 text-amber-900">
                <NotebookPen className="mt-1 h-4 w-4 shrink-0" />
                {record.notes}
              </p>
            ) : null}
          </div>
        )
      ) : (
        <form id={formId} onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="الحضور">
            {(
              [
                [true, 'حاضر', CircleCheck, 'border-emerald-400 bg-emerald-50 text-emerald-800'],
                [false, 'غائب', CircleX, 'border-rose-400 bg-rose-50 text-rose-800'],
              ] as const
            ).map(([value, label, Icon, activeClass]) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={draft.attended === value}
                onClick={() => update('attended', value)}
                className={cn(
                  'flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 text-sm font-bold transition',
                  draft.attended === value
                    ? activeClass
                    : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-50',
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          {!draft.attended ? (
            <div className="space-y-2">
              {record?.auto_marked ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
                  سُجّل هذا الغياب تلقائيًا لأن سرد أسبوع لاحق سُجّل قبله. اختر «حاضر»
                  إن كان حضر، أو أضف العذر إن وُجد.
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع الغياب">
                {(
                  [
                    [false, 'بدون عذر', `غرامة ${formatNumber(fineRules.unexcusedFine)}`, 'border-rose-400 bg-rose-50 text-rose-800'],
                    [
                      true,
                      'بعذر',
                      fineRules.freeExcused > 0
                        ? `أول ${fineRules.freeExcused === 1 ? 'مرة' : `${formatNumber(fineRules.freeExcused)} مرات`} في الشهر مجانًا، ثم ${formatNumber(fineRules.excusedFine)}`
                        : `غرامة ${formatNumber(fineRules.excusedFine)}`,
                      'border-amber-400 bg-amber-50 text-amber-900',
                    ],
                  ] as const
                ).map(([value, label, hint, activeClass]) => (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={draft.excused === value}
                    onClick={() => update('excused', value)}
                    className={cn(
                      'flex min-h-14 flex-col items-center justify-center rounded-xl border-2 px-2 text-center transition',
                      draft.excused === value
                        ? activeClass
                        : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-50',
                    )}
                  >
                    <span className="text-sm font-bold">{label}</span>
                    <span className="text-[10px] opacity-80">{hint}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <label className="block">
              <span className="text-xs font-bold text-stone-700">المقدار المسرود</span>
              <input
                type="text"
                list={`${ids}-portions`}
                value={draft.portion}
                onChange={(event) => update('portion', event.target.value)}
                placeholder="مثال: الجزء الأول من سورة البقرة"
                className="mt-1 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
              <datalist id={`${ids}-portions`}>
                {PORTION_SUGGESTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </label>
            <label className="block">
              <span className="text-xs font-bold text-stone-700">يوم السرد</span>
              <input
                type="date"
                value={draft.recited_on}
                onChange={(event) => update('recited_on', event.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </label>
          </div>

          <fieldset className={cn('space-y-2', !draft.attended && 'opacity-50')} disabled={!draft.attended}>
            <legend className="mb-1 text-xs font-bold text-stone-700">الأخطاء</legend>
            <Stepper
              label="رد خاطئ"
              hint={`${weightLabel(getScoreRules().weights.response)} لكل رد`}
              value={draft.response_mistakes}
              onChange={(value) => update('response_mistakes', value)}
              disabled={!draft.attended}
            />
            <Stepper
              label="تنبيه"
              hint={`${weightLabel(getScoreRules().weights.prompt)} لكل تنبيه`}
              value={draft.prompt_mistakes}
              onChange={(value) => update('prompt_mistakes', value)}
              disabled={!draft.attended}
            />
            <Stepper
              label="تردد"
              hint={`${weightLabel(getScoreRules().weights.hesitation)} لكل تردد`}
              value={draft.hesitations}
              onChange={(value) => update('hesitations', value)}
              disabled={!draft.attended}
            />
          </fieldset>

          <label className="block">
            <span className="text-xs font-bold text-stone-700">
              {!draft.attended && draft.excused ? (
                <>
                  العذر <span className="text-rose-600" aria-hidden="true">*</span>
                </>
              ) : (
                'ملاحظات'
              )}
            </span>
            <textarea
              value={draft.notes}
              onChange={(event) => {
                update('notes', event.target.value);
                if (error) setError(null);
              }}
              rows={3}
              aria-required={!draft.attended && draft.excused}
              aria-invalid={Boolean(error) && !draft.attended && draft.excused && !draft.notes.trim()}
              placeholder={
                draft.attended
                  ? 'مواضع الأخطاء أو أي ملاحظة على السرد'
                  : draft.excused
                    ? 'سبب الغياب (إجباري) — مثال: سفر، مرض'
                    : 'سبب الغياب (اختياري)'
              }
              className="mt-1 w-full rounded-xl border border-stone-300 bg-white aria-[invalid=true]:border-rose-400 px-3 py-2 text-sm leading-6 text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </label>

          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </DetailPanel>
  );
}
