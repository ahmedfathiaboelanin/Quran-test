import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';

interface DetailPanelProps {
  open: boolean;
  onClose: () => void;
  /** Small label above the title, e.g. the month. */
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Right side of the header, e.g. the score badge. */
  aside?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  labelId: string;
}

/**
 * A full-screen page that opens on top of the monthly table. It behaves like
 * a dialog (focus trap, Escape, scroll lock) but reads like its own page.
 */
export function DetailPanel({
  open,
  onClose,
  eyebrow,
  title,
  subtitle,
  aside,
  children,
  footer,
  labelId,
}: DetailPanelProps) {
  const containerRef = useDialogFocus(open, onClose);
  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex justify-center bg-stone-950/45 backdrop-blur-sm sm:p-6 print:static print:bg-transparent print:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      dir="rtl"
    >
      <div
        ref={containerRef}
        className="dialog-enter relative flex h-full w-full max-w-3xl flex-col overflow-hidden bg-[#fbf7ee] shadow-2xl shadow-stone-950/30 sm:rounded-2xl sm:border sm:border-stone-300/80"
      >
        <header className="relative shrink-0 overflow-hidden bg-[#10251e] px-4 pb-5 pt-3 text-white sm:px-6">
          <div className="pointer-events-none absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_10%_10%,#fef3c7_0,transparent_28%),radial-gradient(circle_at_90%_90%,#5eead4_0,transparent_30%)]" />
          <div className="relative">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-teal-100 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 print:hidden"
            >
              <ArrowRight className="h-4 w-4" />
              رجوع للجدول
            </button>
            <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                {eyebrow ? (
                  <p className="text-[11px] font-semibold text-amber-300">{eyebrow}</p>
                ) : null}
                <h2 id={labelId} className="mt-1 text-2xl font-bold leading-tight sm:text-3xl">
                  {title}
                </h2>
                {subtitle ? (
                  <p className="mt-1.5 text-xs leading-6 text-teal-100/85 sm:text-sm">
                    {subtitle}
                  </p>
                ) : null}
              </div>
              {aside}
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>

        {footer ? (
          <footer className="shrink-0 border-t border-stone-300/70 bg-[#f2ecdf] px-4 py-3 sm:px-6 print:hidden">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function ScoreBadge({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-amber-300/40 bg-white/10 px-4 py-2 text-center">
      <p className="text-[10px] font-semibold text-teal-100/80">{label}</p>
      <p className="text-2xl font-extrabold tabular-nums text-amber-200">{value}</p>
    </div>
  );
}

export function StatTile({
  label,
  value,
  tone = 'stone',
}: {
  label: string;
  value: string;
  tone?: 'stone' | 'rose' | 'amber' | 'emerald' | 'teal';
}) {
  const tones = {
    stone: 'border-stone-200 bg-white text-stone-900',
    rose: 'border-rose-200 bg-rose-50 text-rose-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    teal: 'border-teal-200 bg-teal-50 text-teal-800',
  } as const;
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${tones[tone]}`}>
      <p className="text-[10px] font-semibold opacity-80">{label}</p>
      <p className="mt-0.5 text-lg font-extrabold tabular-nums">{value}</p>
    </div>
  );
}

const gregorianFormatter = new Intl.DateTimeFormat('ar-EG', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const hijriFormatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** "الخميس، ٤ ديسمبر ٢٠٢٦ — ١٣ جمادى الآخرة ١٤٤٨ هـ" */
export function formatSessionDate(value: string | null): string {
  if (!value) return '—';
  // Bare dates (yyyy-mm-dd) are parsed at local noon to avoid timezone shifts.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${gregorianFormatter.format(date)} — ${hijriFormatter.format(date)}`;
}
