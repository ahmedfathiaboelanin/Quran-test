import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  Calculator,
  CircleDollarSign,
  LoaderCircle,
  PauseCircle,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { DEFAULT_FINE_RULES, describeFineRules } from '../../utils/absences';
import type { FineRules } from '../../utils/absences';
import { cn, formatNumber } from '../../utils/helpers';
import { DEFAULT_MEMORIZATION_HOLD } from '../../utils/memorizationHold';
import type { MemorizationHoldRule } from '../../utils/memorizationHold';
import {
  DEFAULT_SCORE_RULES,
  MAX_TIERS,
  amountForTotal,
  validateTiers,
} from '../../utils/scoreRules';
import type { ScoreRules, TierOperator } from '../../utils/scoreRules';
import { Button } from '../ui/Button';
import { Switch } from '../ui/Switch';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  /** False when the settings migration is not applied yet. */
  available: boolean;
  fineRules: FineRules;
  onSaveFines: (rules: FineRules) => Promise<unknown>;
  holdRule: MemorizationHoldRule;
  onSaveHold: (rule: MemorizationHoldRule) => Promise<unknown>;
  scoreRules: ScoreRules;
  onSaveScoreRules: (rules: ScoreRules) => Promise<unknown>;
  /** Called after a successful save. */
  onSaved?: () => void;
}

type Tab = 'fines' | 'scores' | 'hold';

interface TierDraft {
  op: TierOperator;
  limit: string;
  amount: string;
}

interface Draft {
  unexcusedFine: string;
  excusedFine: string;
  freeExcused: string;
  holdEnabled: boolean;
  holdThreshold: string;
  response: string;
  prompt: string;
  hesitation: string;
  dropHighestWeek: boolean;
  perfectAmount: string;
  perMistakePenalty: string;
  tiers: TierDraft[];
}

const toDraft = (fines: FineRules, hold: MemorizationHoldRule, score: ScoreRules): Draft => ({
  unexcusedFine: String(fines.unexcusedFine),
  excusedFine: String(fines.excusedFine),
  freeExcused: String(fines.freeExcused),
  holdEnabled: hold.enabled,
  holdThreshold: String(hold.threshold),
  response: String(score.weights.response),
  prompt: String(score.weights.prompt),
  hesitation: String(score.weights.hesitation),
  dropHighestWeek: score.dropHighestWeek,
  perfectAmount: String(score.perfectAmount),
  perMistakePenalty: String(score.perMistakePenalty),
  tiers: score.tiers.map((tier) => ({
    op: tier.op,
    limit: String(tier.limit),
    amount: String(tier.amount),
  })),
});

/** Parses a number field; null when empty or invalid. */
function parse(raw: string, { min, integer }: { min?: number; integer?: boolean } = {}) {
  const text = raw.trim();
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  if (min !== undefined && value < min) return null;
  if (integer && !Number.isInteger(value)) return null;
  return value;
}

function formatSigned(amount: number): string {
  if (amount > 0) return `+${formatNumber(amount)}`;
  if (amount < 0) return `−${formatNumber(Math.abs(amount))}`;
  return formatNumber(0);
}

const inputClass =
  'h-10 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm font-bold tabular-nums text-stone-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20';

function NumberField({
  label,
  hint,
  value,
  onChange,
  decimal = true,
  allowNegative = false,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  decimal?: boolean;
  allowNegative?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-stone-700">{label}</span>
      <input
        type="number"
        min={allowNegative ? undefined : 0}
        step={decimal ? 'any' : '1'}
        inputMode={allowNegative ? 'text' : decimal ? 'decimal' : 'numeric'}
        dir="ltr"
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => onChange(event.target.value)}
        className={cn('mt-1', inputClass)}
      />
      {hint ? <span className="mt-0.5 block text-[10px] leading-4 text-stone-500">{hint}</span> : null}
    </label>
  );
}

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3">
      <p className="mb-2 text-xs font-bold text-stone-800">{title}</p>
      {children}
    </div>
  );
}

/** Examiner-only settings: absence fines, scoring rules and memorization hold. */
export function SettingsDialog({
  open,
  onClose,
  available,
  fineRules,
  onSaveFines,
  holdRule,
  onSaveHold,
  scoreRules,
  onSaveScoreRules,
  onSaved,
}: SettingsDialogProps) {
  const ids = useId();
  const containerRef = useDialogFocus(open, onClose);
  const [tab, setTab] = useState<Tab>('fines');
  const [draft, setDraft] = useState<Draft>(() => toDraft(fineRules, holdRule, scoreRules));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(toDraft(fineRules, holdRule, scoreRules));
    setSaving(false);
    setError(null);
    // Fill from the saved values only when the dialog opens, so saving one
    // section does not reset the others mid-save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const setTier = (index: number, patch: Partial<TierDraft>) =>
    setDraft((current) => ({
      ...current,
      tiers: current.tiers.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)),
    }));

  // ---- Parsing -----------------------------------------------------------
  const parsedFines = (() => {
    const unexcusedFine = parse(draft.unexcusedFine, { min: 0 });
    const excusedFine = parse(draft.excusedFine, { min: 0 });
    const freeExcused = parse(draft.freeExcused, { min: 0, integer: true });
    if (unexcusedFine === null || excusedFine === null || freeExcused === null) return null;
    return { unexcusedFine, excusedFine, freeExcused } satisfies FineRules;
  })();

  const parsedThreshold = parse(draft.holdThreshold, { min: 0 });

  const parsedScore = (() => {
    const response = parse(draft.response, { min: 0 });
    const prompt = parse(draft.prompt, { min: 0 });
    const hesitation = parse(draft.hesitation, { min: 0 });
    const perfectAmount = parse(draft.perfectAmount);
    const perMistakePenalty = parse(draft.perMistakePenalty, { min: 0 });
    if (
      response === null || prompt === null || hesitation === null ||
      perfectAmount === null || perMistakePenalty === null
    ) {
      return null;
    }
    const tiers = [];
    for (const tier of draft.tiers) {
      const limit = parse(tier.limit, { min: 0 });
      const amount = parse(tier.amount);
      if (limit === null || amount === null) return null;
      tiers.push({ op: tier.op, limit, amount });
    }
    return {
      weights: { response, prompt, hesitation },
      dropHighestWeek: draft.dropHighestWeek,
      perfectAmount,
      tiers,
      perMistakePenalty,
    } satisfies ScoreRules;
  })();
  const tierError = parsedScore ? validateTiers(parsedScore.tiers) : null;

  const tabErrors: Record<Tab, boolean> = {
    fines: !parsedFines,
    scores: !parsedScore || Boolean(tierError),
    hold: parsedThreshold === null,
  };

  // ---- Saving ------------------------------------------------------------
  const handleSubmit = async () => {
    if (!parsedFines) {
      setTab('fines');
      setError('أدخل أرقامًا صحيحة غير سالبة للغرامات (وعدد المرات المجانية رقمًا صحيحًا).');
      return;
    }
    if (!parsedScore || tierError) {
      setTab('scores');
      setError(tierError ?? 'أكمل كل خانات الدرجات والمبالغ بأرقام صحيحة (الأوزان والحدود غير سالبة).');
      return;
    }
    if (parsedThreshold === null) {
      setTab('hold');
      setError('أدخل حد الأخطاء لإيقاف الحفظ الجديد رقمًا غير سالب.');
      return;
    }
    setSaving(true);
    setError(null);
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    try {
      if (!same(parsedFines, fineRules)) await onSaveFines(parsedFines);
      if (!same(parsedScore, scoreRules)) await onSaveScoreRules(parsedScore);
      const nextHold = { enabled: draft.holdEnabled, threshold: parsedThreshold };
      if (!same(nextHold, holdRule)) await onSaveHold(nextHold);
      onSaved?.();
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'تعذّر حفظ الإعدادات.');
      setSaving(false);
    }
  };

  const resetTab = () => {
    const defaults = toDraft(DEFAULT_FINE_RULES, DEFAULT_MEMORIZATION_HOLD, DEFAULT_SCORE_RULES);
    setDraft((current) => {
      if (tab === 'fines') {
        const { unexcusedFine, excusedFine, freeExcused } = defaults;
        return { ...current, unexcusedFine, excusedFine, freeExcused };
      }
      if (tab === 'hold') {
        const { holdEnabled, holdThreshold } = defaults;
        return { ...current, holdEnabled, holdThreshold };
      }
      const { unexcusedFine, excusedFine, freeExcused, holdEnabled, holdThreshold } = current;
      return { ...defaults, unexcusedFine, excusedFine, freeExcused, holdEnabled, holdThreshold };
    });
  };

  const tabs: Array<{ id: Tab; label: string; icon: typeof Calculator }> = [
    { id: 'fines', label: 'الغرامات', icon: CircleDollarSign },
    { id: 'scores', label: 'الدرجات والمبالغ', icon: Calculator },
    { id: 'hold', label: 'الحفظ الجديد', icon: PauseCircle },
  ];

  const previewTotals = [0, 1, 2, 3.5, 5, 7];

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
        className="dialog-enter relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-stone-300/80 bg-[#fbf7ee] shadow-2xl shadow-stone-950/25"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="absolute left-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-xl text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
        >
          <X className="h-4 w-4" />
        </button>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <div className="px-5 pt-5 sm:px-6 sm:pt-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-teal-100 text-teal-800">
                <Settings2 className="h-5 w-5" />
              </span>
              <div>
                <h2 id={`${ids}-title`} className="text-lg font-bold text-stone-900">
                  الإعدادات
                </h2>
                <p className="text-xs text-stone-500">قواعد تُطبّق على كل المختبَرين.</p>
              </div>
            </div>

            <div role="tablist" aria-label="أقسام الإعدادات" className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-stone-200 bg-stone-100 p-1">
              {tabs.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={cn(
                    'relative flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
                    tab === id
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'text-stone-600 hover:bg-white hover:text-stone-900',
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                  {tabErrors[id] ? (
                    <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-rose-500" aria-label="فيه خطأ" />
                  ) : null}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
            {!available ? (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
                تُستخدم القيم الافتراضية الآن. لحفظ قيم أخرى طبّق ملف الترحيل{' '}
                <code dir="ltr" className="font-bold">20261210000000_app_settings_fines.sql</code>.
              </p>
            ) : null}

            {tab === 'fines' ? (
              <div className="space-y-3">
                <p className="text-xs leading-6 text-stone-500">
                  تُطبّق على الشهرية والسرد (كل تبويب يُحسب وحده في كل شهر)، وعلى كل المختبَرين حتى المعفيين.
                </p>
                <NumberField
                  label="غرامة الغياب بدون عذر"
                  hint="تُخصم عن كل غياب بدون عذر."
                  value={draft.unexcusedFine}
                  onChange={(value) => set('unexcusedFine', value)}
                />
                <NumberField
                  label="مرات الغياب بعذر المجانية في الشهر"
                  hint="عدد مرات الغياب بعذر التي لا تُحسب عليها غرامة."
                  value={draft.freeExcused}
                  decimal={false}
                  onChange={(value) => set('freeExcused', value)}
                />
                <NumberField
                  label="غرامة الغياب بعذر بعد المرات المجانية"
                  hint="تُخصم عن كل غياب بعذر بعد المرات المجانية."
                  value={draft.excusedFine}
                  onChange={(value) => set('excusedFine', value)}
                />
                {parsedFines ? (
                  <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs leading-6 text-teal-900">
                    {describeFineRules(parsedFines, formatNumber)}.
                  </p>
                ) : null}
              </div>
            ) : null}

            {tab === 'scores' ? (
              <div className="space-y-3">
                <SectionCard title="وزن كل خطأ (بالدرجات)">
                  <div className="grid grid-cols-3 gap-2">
                    <NumberField label="رد خاطئ" value={draft.response} onChange={(value) => set('response', value)} />
                    <NumberField label="تنبيه" value={draft.prompt} onChange={(value) => set('prompt', value)} />
                    <NumberField label="تردد" value={draft.hesitation} onChange={(value) => set('hesitation', value)} />
                  </div>
                  <p className="mt-2 text-[10px] leading-4 text-stone-500">
                    تُطبّق على الاختبارات والسرد التي تُسجَّل بعد الحفظ؛ الدرجات المحفوظة من قبل لا تتغير.
                  </p>
                </SectionCard>

                <SectionCard title="حساب مجموع الشهر">
                  <Switch
                    id={`${ids}-drop`}
                    checked={draft.dropHighestWeek}
                    onChange={(value) => set('dropHighestWeek', value)}
                    label="إسقاط أعلى أسبوع"
                    description={
                      draft.dropHighestWeek
                        ? 'المجموع = الأسابيع − أسوأ أسبوع + المراجعة الشهرية.'
                        : 'المجموع = كل الأسابيع + المراجعة الشهرية.'
                    }
                  />
                </SectionCard>

                <SectionCard title="المكافأة والخصم حسب المجموع">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[10px] font-bold text-stone-500">
                      <span className="w-[8.5rem] shrink-0">المجموع</span>
                      <span className="flex-1">المبلغ (+ مكافأة، − خصم)</span>
                      <span className="w-9 shrink-0" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-[8.5rem] shrink-0 text-xs font-semibold text-stone-700">
                        بدون أخطاء (٠)
                      </span>
                      <input
                        type="number"
                        step="any"
                        dir="ltr"
                        aria-label="مبلغ المجموع صفر"
                        value={draft.perfectAmount}
                        onFocus={(event) => event.currentTarget.select()}
                        onChange={(event) => set('perfectAmount', event.target.value)}
                        className={cn(inputClass, 'h-9')}
                      />
                    </div>

                    {draft.tiers.map((tier, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <div className="flex w-[8.5rem] shrink-0 items-center gap-1">
                          <span className="text-xs text-stone-500">إذا</span>
                          <select
                            aria-label={`شرط الشريحة ${index + 1}`}
                            value={tier.op}
                            onChange={(event) => setTier(index, { op: event.target.value as TierOperator })}
                            className="h-9 rounded-lg border border-stone-300 bg-white px-1 text-xs font-bold text-stone-800 focus:border-teal-500 focus:outline-none"
                          >
                            <option value="lte">≤</option>
                            <option value="lt">&lt;</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            inputMode="decimal"
                            dir="ltr"
                            aria-label={`حد الشريحة ${index + 1}`}
                            value={tier.limit}
                            onFocus={(event) => event.currentTarget.select()}
                            onChange={(event) => setTier(index, { limit: event.target.value })}
                            className={cn(inputClass, 'h-9 px-2')}
                          />
                        </div>
                        <input
                          type="number"
                          step="any"
                          dir="ltr"
                          aria-label={`مبلغ الشريحة ${index + 1}`}
                          value={tier.amount}
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) => setTier(index, { amount: event.target.value })}
                          className={cn(inputClass, 'h-9')}
                        />
                        <button
                          type="button"
                          aria-label={`حذف الشريحة ${index + 1}`}
                          onClick={() =>
                            setDraft((current) => ({
                              ...current,
                              tiers: current.tiers.filter((_, i) => i !== index),
                            }))
                          }
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-stone-400 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}

                    <div className="flex items-center gap-2">
                      <span className="w-[8.5rem] shrink-0 text-xs font-semibold text-stone-700">
                        بعد ذلك: خصم لكل خطأ
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        dir="ltr"
                        aria-label="الخصم لكل خطأ بعد آخر شريحة"
                        value={draft.perMistakePenalty}
                        onFocus={(event) => event.currentTarget.select()}
                        onChange={(event) => set('perMistakePenalty', event.target.value)}
                        className={cn(inputClass, 'h-9')}
                      />
                    </div>

                    {draft.tiers.length < MAX_TIERS ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDraft((current) => {
                            const last = current.tiers[current.tiers.length - 1];
                            const nextLimit = last ? String((Number(last.limit) || 0) + 1) : '1';
                            return {
                              ...current,
                              tiers: [...current.tiers, { op: 'lt', limit: nextLimit, amount: '0' }],
                            };
                          })
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                        إضافة شريحة
                      </Button>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[10px] leading-4 text-stone-500">
                    تُقرأ الشرائح بالترتيب وأول شريحة تنطبق هي المستخدمة. المبلغ الموجب مكافأة والسالب خصم. المعفيون لا مكافأة ولا خصم لهم.
                  </p>
                  {tierError ? (
                    <p className="mt-2 text-xs font-bold text-rose-700">{tierError}</p>
                  ) : null}
                </SectionCard>

                {parsedScore && !tierError ? (
                  <div className="rounded-xl bg-teal-50 px-3 py-2.5">
                    <p className="text-[11px] font-bold text-teal-900">معاينة</p>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                      {previewTotals.map((total) => {
                        const amount = amountForTotal(total, parsedScore);
                        return (
                          <div key={total} className="rounded-lg bg-white px-2 py-1.5 text-center">
                            <p className="text-[10px] text-stone-500">مجموع {formatNumber(total)}</p>
                            <p
                              dir="ltr"
                              className={cn(
                                'text-sm font-extrabold tabular-nums',
                                amount > 0 ? 'text-teal-700' : amount < 0 ? 'text-rose-700' : 'text-stone-700',
                              )}
                            >
                              {formatSigned(amount)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <p className="text-[10px] leading-4 text-stone-500">
                  لكي يتبع المبلغ المحفوظ في قاعدة البيانات هذه القواعد طبّق ملف الترحيل{' '}
                  <code dir="ltr" className="font-bold">20261217000000_score_rules.sql</code>. الجدول في التطبيق يتبعها في كل الأحوال.
                </p>
              </div>
            ) : null}

            {tab === 'hold' ? (
              <div className="rounded-xl border border-stone-200 bg-white p-3">
                <Switch
                  id={`${ids}-hold`}
                  checked={draft.holdEnabled}
                  onChange={(value) => set('holdEnabled', value)}
                  label="تنبيه إيقاف الحفظ الجديد"
                  description="تظهر علامة بجوار المختبَر في الشهرية إذا زاد مجموعه عن الحد، ويتوقف عن الحفظ الجديد حتى تتحسن درجته."
                />
                {draft.holdEnabled ? (
                  <div className="mt-3">
                    <NumberField
                      label="يتوقف إذا زاد المجموع عن"
                      value={draft.holdThreshold}
                      onChange={(value) => set('holdThreshold', value)}
                      hint={
                        parsedThreshold !== null
                          ? `مثال: مجموع ${formatNumber(parsedThreshold + 0.25)} يوقف الحفظ الجديد، و${formatNumber(parsedThreshold)} لا يوقفه.`
                          : 'رقم الأخطاء الذي يبدأ بعده الإيقاف.'
                      }
                    />
                  </div>
                ) : null}
              </div>
            ) : null}

            {error ? (
              <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800" role="alert">
                {error}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-stone-200 px-5 py-3 sm:flex-row sm:items-center sm:px-6">
            <Button variant="ghost" size="sm" className="sm:me-auto" onClick={resetTab} disabled={saving}>
              <RotateCcw className="h-3.5 w-3.5" />
              افتراضي هذا القسم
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
