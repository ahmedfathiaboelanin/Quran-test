import { useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CircleCheck, CircleX, LoaderCircle, Minus, ShieldCheck } from 'lucide-react';
import { recitationScore } from '../../services/testSessionService';
import type {
  MonthlyRecordRow,
  RecitationInput,
  RecitationRecord,
  RecitationSlot,
} from '../../types/monthlySheet';
import { SHEET_SLOT_LABELS } from '../../types/monthlySheet';
import { cn, formatNumber } from '../../utils/helpers';
import { formatPoints } from '../../utils/scoring';
import { Button } from '../ui/Button';
import { DetailPanel } from '../MonthlySheet/DetailPanel';
import { PORTION_SUGGESTIONS, todayIso } from './RecitationDialog';

type Status = 'none' | 'present' | 'absent' | 'excused';

interface BulkRow {
  examineeId: string;
  name: string;
  status: Status;
  portion: string;
  response_mistakes: number;
  prompt_mistakes: number;
  hesitations: number;
  notes: string;
}

interface BulkRecitationDialogProps {
  open: boolean;
  sheetId: string;
  sheetTitle: string;
  slots: RecitationSlot[];
  examinees: MonthlyRecordRow[];
  /** Existing records, used to prefill the chosen week. */
  recordFor: (examineeId: string, slot: RecitationSlot) => RecitationRecord | undefined;
  onClose: () => void;
  onSave: (inputs: RecitationInput[]) => Promise<void>;
}

function rowsFor(
  examinees: MonthlyRecordRow[],
  slot: RecitationSlot,
  recordFor: BulkRecitationDialogProps['recordFor'],
): BulkRow[] {
  return examinees
    .filter((row) => row.examinee.is_active)
    .map((row) => {
      const record = recordFor(row.examinee_id, slot);
      return {
        examineeId: row.examinee_id,
        name: row.examinee.name,
        status: record
          ? record.attended
            ? 'present'
            : record.excused
              ? 'excused'
              : 'absent'
          : 'none',
        portion: record?.portion ?? '',
        response_mistakes: record?.response_mistakes ?? 0,
        prompt_mistakes: record?.prompt_mistakes ?? 0,
        hesitations: record?.hesitations ?? 0,
        notes: record?.notes ?? '',
      };
    });
}

function CountInput({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled: boolean;
}) {
  return (
    <label className="flex flex-col items-center gap-0.5">
      <span className="text-[9px] font-semibold text-stone-500">{label}</span>
      <input
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        dir="ltr"
        disabled={disabled}
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          const next = Math.max(0, Math.trunc(Number(event.target.value) || 0));
          onChange(next);
        }}
        className="h-9 w-12 rounded-lg border border-stone-300 bg-white text-center text-sm font-bold tabular-nums text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 disabled:opacity-40"
      />
    </label>
  );
}

/** Records one recitation week for every active examinee in a single form. */
export function BulkRecitationDialog({
  open,
  sheetId,
  sheetTitle,
  slots,
  examinees,
  recordFor,
  onClose,
  onSave,
}: BulkRecitationDialogProps) {
  const ids = useId();
  const [slot, setSlot] = useState<RecitationSlot>(slots[0] ?? 'week_1');
  const [date, setDate] = useState(todayIso);
  const [sharedPortion, setSharedPortion] = useState('');
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start on the first week that is not fully recorded yet.
  useEffect(() => {
    if (!open) return;
    const active = examinees.filter((row) => row.examinee.is_active);
    const firstOpen =
      slots.find((candidate) =>
        active.some((row) => !recordFor(row.examinee_id, candidate)),
      ) ?? slots[0] ?? 'week_1';
    setSlot(firstOpen);
    setDate(todayIso());
    setSharedPortion('');
    setError(null);
    setSaving(false);
    // Only when the dialog opens; week changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setRows(rowsFor(examinees, slot, recordFor));
  }, [open, slot, examinees, recordFor]);

  const updateRow = (examineeId: string, patch: Partial<BulkRow>) =>
    setRows((current) =>
      current.map((row) => (row.examineeId === examineeId ? { ...row, ...patch } : row)),
    );

  const setAll = (status: Status) =>
    setRows((current) => current.map((row) => ({ ...row, status })));

  const applySharedPortion = () => {
    const portion = sharedPortion.trim();
    if (!portion) return;
    setRows((current) =>
      current.map((row) => ({
        ...row,
        portion,
        status: row.status === 'none' ? 'present' : row.status,
      })),
    );
  };

  const counts = useMemo(
    () => ({
      present: rows.filter((row) => row.status === 'present').length,
      absent: rows.filter((row) => row.status === 'absent' || row.status === 'excused').length,
    }),
    [rows],
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const filled = rows.filter((row) => row.status !== 'none');
    if (filled.length === 0) {
      setError('حدّد حضور أو غياب مختبَر واحد على الأقل.');
      return;
    }
    const missingPortion = filled.find(
      (row) => row.status === 'present' && !row.portion.trim(),
    );
    if (missingPortion) {
      setError(`اكتب المقدار المسرود لـ ${missingPortion.name}.`);
      return;
    }
    const missingReason = filled.find(
      (row) => row.status === 'excused' && !row.notes.trim(),
    );
    if (missingReason) {
      setError(`اكتب عذر غياب ${missingReason.name}.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(
        filled.map((row) => ({
          sheetId,
          examineeId: row.examineeId,
          slot,
          recited_on: date || null,
          portion: row.portion,
          attended: row.status === 'present',
          excused: row.status === 'excused',
          response_mistakes: row.response_mistakes,
          prompt_mistakes: row.prompt_mistakes,
          hesitations: row.hesitations,
          notes: row.notes,
        })),
      );
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذّر حفظ السرد.');
    } finally {
      setSaving(false);
    }
  };

  const formId = `${ids}-form`;

  return (
    <DetailPanel
      open={open}
      onClose={onClose}
      labelId={`${ids}-title`}
      eyebrow={`السرد • ${sheetTitle}`}
      title="تسجيل سرد الأسبوع للكل"
      subtitle={`حاضر ${formatNumber(counts.present)} • غائب ${formatNumber(counts.absent)} • من ${formatNumber(rows.length)}`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-stone-500">
            يُحفظ فقط من حُدد حضوره أو غيابه. الباقي يبقى كما هو.
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              إلغاء
            </Button>
            <Button type="submit" form={formId} disabled={saving}>
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              حفظ الكل
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-bold text-stone-700">الأسبوع</span>
            <select
              value={slot}
              onChange={(event) => setSlot(event.target.value as RecitationSlot)}
              className="mt-1 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            >
              {slots.map((item) => (
                <option key={item} value={item}>
                  {SHEET_SLOT_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-bold text-stone-700">يوم السرد</span>
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </label>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-3">
          <label htmlFor={`${ids}-shared`} className="text-xs font-bold text-stone-700">
            مقدار واحد للجميع (اختياري)
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id={`${ids}-shared`}
              type="text"
              list={`${ids}-portions`}
              value={sharedPortion}
              onChange={(event) => setSharedPortion(event.target.value)}
              placeholder="مثال: الجزء الأول من سورة البقرة"
              className="h-10 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            <Button variant="secondary" onClick={applySharedPortion} disabled={!sharedPortion.trim()}>
              تطبيق على الكل
            </Button>
          </div>
          <datalist id={`${ids}-portions`}>
            {PORTION_SUGGESTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setAll('present')}>
              <CircleCheck className="h-3.5 w-3.5 text-emerald-600" />
              الكل حاضر
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAll('none')}>
              <Minus className="h-3.5 w-3.5" />
              مسح التحديد
            </Button>
          </div>
        </div>

        <ul className="space-y-2">
          {rows.map((row) => {
            const score =
              row.status === 'present'
                ? recitationScore({
                    attended: true,
                    response_mistakes: row.response_mistakes,
                    prompt_mistakes: row.prompt_mistakes,
                    hesitations: row.hesitations,
                  })
                : null;
            return (
              <li
                key={row.examineeId}
                className={cn(
                  'rounded-xl border bg-white p-3',
                  row.status === 'present' && 'border-emerald-200',
                  row.status === 'absent' && 'border-rose-200 bg-rose-50/40',
                  row.status === 'excused' && 'border-amber-200 bg-amber-50/40',
                  row.status === 'none' && 'border-stone-200',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-stone-900">{row.name}</p>
                  <div className="flex items-center gap-2">
                    {score !== null ? (
                      <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-extrabold tabular-nums text-teal-800 ring-1 ring-teal-200">
                        {formatPoints(score)}
                      </span>
                    ) : null}
                    <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5" role="radiogroup" aria-label={`حضور ${row.name}`}>
                      {(
                        [
                          ['present', 'حاضر', CircleCheck, 'bg-emerald-600 text-white'],
                          ['absent', 'غائب', CircleX, 'bg-rose-600 text-white'],
                          ['excused', 'بعذر', ShieldCheck, 'bg-amber-500 text-white'],
                        ] as const
                      ).map(([value, label, Icon, active]) => (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={row.status === value}
                          onClick={() =>
                            updateRow(row.examineeId, {
                              status: row.status === value ? 'none' : value,
                            })
                          }
                          className={cn(
                            'inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold transition',
                            row.status === value ? active : 'text-stone-500 hover:bg-stone-100',
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {row.status === 'present' ? (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <input
                      type="text"
                      list={`${ids}-portions`}
                      aria-label={`المقدار المسرود — ${row.name}`}
                      value={row.portion}
                      onChange={(event) => updateRow(row.examineeId, { portion: event.target.value })}
                      placeholder="المقدار المسرود"
                      className="h-9 min-w-40 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 text-sm font-semibold text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                    />
                    <CountInput
                      label="رد خاطئ"
                      value={row.response_mistakes}
                      onChange={(value) => updateRow(row.examineeId, { response_mistakes: value })}
                      disabled={false}
                    />
                    <CountInput
                      label="تنبيه"
                      value={row.prompt_mistakes}
                      onChange={(value) => updateRow(row.examineeId, { prompt_mistakes: value })}
                      disabled={false}
                    />
                    <CountInput
                      label="تردد"
                      value={row.hesitations}
                      onChange={(value) => updateRow(row.examineeId, { hesitations: value })}
                      disabled={false}
                    />
                  </div>
                ) : null}

                {row.status === 'excused' ? (
                  <input
                    type="text"
                    aria-label={`عذر غياب ${row.name}`}
                    aria-required="true"
                    value={row.notes}
                    onChange={(event) => updateRow(row.examineeId, { notes: event.target.value })}
                    placeholder="العذر (إجباري) — مثال: سفر، مرض"
                    className={cn(
                      'mt-2 h-9 w-full rounded-lg border bg-white px-2.5 text-sm text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20',
                      error && !row.notes.trim() ? 'border-rose-400' : 'border-stone-300',
                    )}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>

        {error ? (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </DetailPanel>
  );
}
