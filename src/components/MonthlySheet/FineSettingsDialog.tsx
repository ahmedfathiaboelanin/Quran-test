import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, RotateCcw, Settings2, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import {
  DEFAULT_FINE_RULES,
  describeFineRules,
} from '../../utils/absences';
import type { FineRules } from '../../utils/absences';
import { formatNumber } from '../../utils/helpers';
import { Button } from '../ui/Button';

interface FineSettingsDialogProps {
  open: boolean;
  rules: FineRules;
  /** False when the settings migration is not applied yet. */
  available: boolean;
  onClose: () => void;
  onSave: (rules: FineRules) => Promise<unknown>;
}

const fields: Array<{ key: keyof FineRules; label: string; hint: string; step: string }> = [
  {
    key: 'unexcusedFine',
    label: 'غرامة الغياب بدون عذر',
    hint: 'تُخصم عن كل غياب بدون عذر.',
    step: 'any',
  },
  {
    key: 'freeExcused',
    label: 'مرات الغياب بعذر المجانية في الشهر',
    hint: 'عدد مرات الغياب بعذر التي لا تُحسب عليها غرامة.',
    step: '1',
  },
  {
    key: 'excusedFine',
    label: 'غرامة الغياب بعذر بعد المرات المجانية',
    hint: 'تُخصم عن كل غياب بعذر بعد المرات المجانية.',
    step: 'any',
  },
];

/** Examiner-only settings for the absence fine rules. */
export function FineSettingsDialog({
  open,
  rules,
  available,
  onClose,
  onSave,
}: FineSettingsDialogProps) {
  const ids = useId();
  const containerRef = useDialogFocus(open, onClose);
  const [draft, setDraft] = useState<Record<keyof FineRules, string>>({
    unexcusedFine: '',
    excusedFine: '',
    freeExcused: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fill = (source: FineRules) =>
    setDraft({
      unexcusedFine: String(source.unexcusedFine),
      excusedFine: String(source.excusedFine),
      freeExcused: String(source.freeExcused),
    });

  useEffect(() => {
    if (!open) return;
    fill(rules);
    setSaving(false);
    setError(null);
  }, [open, rules]);

  if (!open) return null;

  const parsed = (() => {
    const values = {} as FineRules;
    for (const field of fields) {
      const raw = draft[field.key].trim();
      const value = Number(raw);
      if (!raw || !Number.isFinite(value) || value < 0) return null;
      if (field.key === 'freeExcused' && !Number.isInteger(value)) return null;
      values[field.key] = value;
    }
    return values;
  })();

  const handleSubmit = async () => {
    if (!parsed) {
      setError('أدخل أرقامًا صحيحة غير سالبة (وعدد المرات المجانية رقمًا صحيحًا).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(parsed);
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذّر حفظ الإعدادات.');
      setSaving(false);
    }
  };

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
            void handleSubmit();
          }}
        >
          <span className="grid h-11 w-11 place-items-center rounded-lg bg-teal-100 text-teal-800">
            <Settings2 className="h-5 w-5" />
          </span>
          <h2 id={`${ids}-title`} className="mt-3 pe-10 text-lg font-bold text-stone-900">
            إعدادات غرامات الغياب
          </h2>
          <p className="mt-1 text-xs leading-6 text-stone-500">
            تُطبّق على الشهرية والسرد (كل تبويب يُحسب وحده في كل شهر)، وعلى كل المختبَرين حتى المعفيين (الإعفاء يخص مكافأة وغرامة الدرجات فقط).
          </p>

          {!available ? (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
              تُستخدم القيم الافتراضية الآن. لحفظ قيم أخرى طبّق ملف الترحيل{' '}
              <code dir="ltr" className="font-bold">20261210000000_app_settings_fines.sql</code>.
            </p>
          ) : null}

          <div className="mt-4 space-y-3">
            {fields.map((field) => (
              <label key={field.key} className="block">
                <span className="text-xs font-bold text-stone-700">{field.label}</span>
                <input
                  type="number"
                  min={0}
                  step={field.step}
                  inputMode={field.step === '1' ? 'numeric' : 'decimal'}
                  dir="ltr"
                  value={draft[field.key]}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, [field.key]: event.target.value }))
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-bold tabular-nums text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
                <span className="mt-0.5 block text-[10px] text-stone-500">{field.hint}</span>
              </label>
            ))}
          </div>

          {parsed ? (
            <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-xs leading-6 text-teal-900">
              {describeFineRules(parsed, formatNumber)}.
            </p>
          ) : null}

          {error ? (
            <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800" role="alert">
              {error}
            </p>
          ) : null}

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <Button
              variant="ghost"
              size="sm"
              className="sm:me-auto"
              onClick={() => fill(DEFAULT_FINE_RULES)}
              disabled={saving}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              القيم الافتراضية
            </Button>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              إلغاء
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              حفظ
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
