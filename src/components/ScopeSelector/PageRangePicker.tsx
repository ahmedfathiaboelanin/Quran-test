import { useEffect, useRef, useState } from 'react';
import { BookOpenCheck, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import type { PageRange } from '../../types';
import { TOTAL_PAGES } from '../../utils/quranHelpers';
import { formatNumber, formatPageRange } from '../../utils/helpers';
import { Switch } from '../ui/Switch';

interface PageRangePickerProps {
  value: PageRange | null;
  onChange: (range: PageRange | null) => void;
}

const QUICK_RANGES: Array<{ label: string; range: PageRange }> = [
  { label: 'القرآن كامل', range: { from: 1, to: TOTAL_PAGES } },
  { label: 'النصف الأول', range: { from: 1, to: 302 } },
  { label: 'النصف الأخير', range: { from: 303, to: TOTAL_PAGES } },
  { label: 'أول ١٠٠ صفحة', range: { from: 1, to: 100 } },
  { label: 'آخر ١٠٠ صفحة', range: { from: 505, to: TOTAL_PAGES } },
  { label: 'جزء عمّ', range: { from: 582, to: TOTAL_PAGES } },
];

/** Converts Arabic-Indic digits and drops anything that is not a digit. */
function toLatinDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
}

interface PageFieldProps {
  label: string;
  value: number;
  /** Called with a whole page number between 1 and TOTAL_PAGES. */
  onCommit: (page: number) => void;
  /** Lowest value typed digits are applied live (otherwise on blur/Enter). */
  liveMin: number;
  liveMax: number;
}

/** Page number field: free typing (can be cleared), +/− buttons, hold to repeat. */
function PageField({ label, value, onCommit, liveMin, liveMax }: PageFieldProps) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const valueRef = useRef(value);
  const commitRef = useRef(onCommit);
  const timers = useRef<{ delay?: number; repeat?: number }>({});
  valueRef.current = value;
  commitRef.current = onCommit;

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  useEffect(() => () => stopRepeat(), []);

  const clamp = (page: number) => Math.min(Math.max(Math.round(page), 1), TOTAL_PAGES);

  const finish = () => {
    const page = Number(draft);
    if (draft && Number.isFinite(page)) {
      const safe = clamp(page);
      commitRef.current(safe);
      setDraft(String(safe));
    } else {
      setDraft(String(valueRef.current));
    }
  };

  const step = (delta: number) => {
    const next = clamp(valueRef.current + delta);
    if (next === valueRef.current) return;
    valueRef.current = next;
    commitRef.current(next);
    setDraft(String(next));
  };

  function stopRepeat() {
    window.clearTimeout(timers.current.delay);
    window.clearInterval(timers.current.repeat);
    timers.current = {};
  }

  const startRepeat = (delta: number) => {
    stopRepeat();
    step(delta);
    timers.current.delay = window.setTimeout(() => {
      timers.current.repeat = window.setInterval(() => step(delta), 70);
    }, 380);
  };

  const stepButton = (delta: number, text: string) => (
    <button
      type="button"
      aria-label={text}
      title={text}
      disabled={delta < 0 ? value <= 1 : value >= TOTAL_PAGES}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        startRepeat(delta);
      }}
      onPointerUp={stopRepeat}
      onPointerLeave={stopRepeat}
      onPointerCancel={stopRepeat}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          step(delta);
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
      className="grid h-11 w-11 shrink-0 touch-manipulation select-none place-items-center rounded-lg border border-stone-300 bg-white text-teal-800 transition hover:border-teal-400 hover:bg-teal-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
    >
      {delta < 0 ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
    </button>
  );

  return (
    <div className="flex items-center gap-2">
      {stepButton(1, `زيادة ${label}`)}
      <input
        type="text"
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        dir="ltr"
        value={draft}
        onFocus={(event) => {
          setFocused(true);
          event.currentTarget.select();
        }}
        onChange={(event) => {
          const digits = toLatinDigits(event.target.value).slice(0, 3);
          setDraft(digits);
          const page = Number(digits);
          // Apply right away only when it needs no correction; otherwise on blur.
          if (digits && page >= liveMin && page <= liveMax) commitRef.current(page);
        }}
        onBlur={() => {
          setFocused(false);
          finish();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            step(1);
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            step(-1);
          }
        }}
        className="h-11 min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3 text-center text-base font-bold tabular-nums text-stone-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        aria-label={label}
      />
      {stepButton(-1, `إنقاص ${label}`)}
    </div>
  );
}

export function PageRangePicker({ value, onChange }: PageRangePickerProps) {
  const isEnabled = value !== null;
  const from = value?.from ?? 1;
  const to = value?.to ?? TOTAL_PAGES;

  // Moving one end past the other drags the other end along.
  const updateFrom = (nextFrom: number) => {
    const safe = Math.min(Math.max(Math.round(nextFrom), 1), TOTAL_PAGES);
    onChange({ from: safe, to: Math.max(to, safe) });
  };

  const updateTo = (nextTo: number) => {
    const safe = Math.min(Math.max(Math.round(nextTo), 1), TOTAL_PAGES);
    onChange({ from: Math.min(from, safe), to: safe });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
        <Switch
          id="enable-page-range"
          checked={isEnabled}
          onChange={(checked) =>
            onChange(checked ? { from: 1, to: TOTAL_PAGES } : null)
          }
          label="تضمين نطاق صفحات"
          description="أضف كل الآيات الواقعة بين صفحتين من المصحف إلى نطاق الاختبار."
        />
      </div>

      {isEnabled ? (
        <div className="space-y-5 rounded-xl border border-teal-100 bg-teal-50/30 p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-teal-900">
              <BookOpenCheck className="h-4 w-4 shrink-0" />
              من الصفحة {formatNumber(from)} إلى الصفحة {formatNumber(to)}
            </span>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-teal-700 ring-1 ring-teal-200">
              {formatNumber(to - from + 1)} صفحة
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-4">
            <div className="min-w-0 space-y-2">
              <span className="flex items-center justify-between text-xs font-semibold text-stone-600">
                <span>من صفحة</span>
                <span className="tabular-nums text-teal-700">{formatNumber(from)}</span>
              </span>
              <PageField
                label="من صفحة"
                value={from}
                onCommit={updateFrom}
                liveMin={1}
                liveMax={to}
              />
              <input
                type="range"
                min={1}
                max={TOTAL_PAGES}
                value={from}
                onChange={(event) => updateFrom(Number(event.target.value))}
                className="w-full accent-teal-600"
                aria-label="اختيار صفحة البداية"
              />
            </div>

            <div className="min-w-0 space-y-2">
              <span className="flex items-center justify-between text-xs font-semibold text-stone-600">
                <span>إلى صفحة</span>
                <span className="tabular-nums text-teal-700">{formatNumber(to)}</span>
              </span>
              <PageField
                label="إلى صفحة"
                value={to}
                onCommit={updateTo}
                liveMin={from}
                liveMax={TOTAL_PAGES}
              />
              <input
                type="range"
                min={1}
                max={TOTAL_PAGES}
                value={to}
                onChange={(event) => updateTo(Number(event.target.value))}
                className="w-full accent-teal-600"
                aria-label="اختيار صفحة النهاية"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-stone-500">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>
              سيتم تضمين الصفحات {formatPageRange(from, to)} — أي{' '}
              {formatNumber(to - from + 1)} صفحة من المصحف.
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">
          فعّل النطاق أعلاه أو اختر أحد النطاقات السريعة.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {QUICK_RANGES.map((quickRange) => {
          const isActive =
            isEnabled &&
            quickRange.range.from === from &&
            quickRange.range.to === to;
          return (
            <button
              key={quickRange.label}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(quickRange.range)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? 'border-teal-600 bg-teal-700 text-white'
                  : 'border-stone-300 bg-white text-stone-600 hover:border-teal-400 hover:text-teal-700'
              }`}
            >
              {quickRange.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
