import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  BookOpenText,
  CalendarDays,
  CircleCheck,
  LoaderCircle,
  NotebookPen,
  Pencil,
  Printer,
  UserX,
} from 'lucide-react';
import {
  fetchTestSession,
  isMissingTableError,
} from '../../services/testSessionService';
import type {
  RecitationRecord,
  SheetSlot,
  TestAbsence,
  TestSession,
  TestSessionQuestion,
} from '../../types/monthlySheet';
import { SHEET_SLOT_LABELS } from '../../types/monthlySheet';
import { cn, formatNumber } from '../../utils/helpers';
import { formatPoints } from '../../utils/scoring';
import { questionsWithMistakes } from '../../utils/testDetails';
import { Button } from '../ui/Button';
import { DetailPanel, ScoreBadge, StatTile, formatSessionDate } from './DetailPanel';

export interface TestDetailsTarget {
  sheetId: string;
  sheetTitle: string;
  examineeId: string;
  examineeName: string;
  slot: SheetSlot;
  /** Score currently shown in the table cell. */
  score: number | null;
  /** Test absence of this cell, if any. */
  absence?: TestAbsence | null;
  /** Fine of that absence (negative, or 0). */
  absenceFine?: number;
  /**
   * Recitation of the same week. `undefined` hides the section (monthly exam,
   * or recitation not loaded); `null` means nothing was recorded.
   */
  recitation?: RecitationRecord | null;
  recitationFine?: number;
  /** False for exempt examinees (no score reward/penalty; absence fines still apply). */
  isAccountable?: boolean;
}

interface TestDetailsDialogProps {
  target: TestDetailsTarget | null;
  onClose: () => void;
  /** Examiner only: opens the absence editor of this cell. */
  onEditAbsence?: () => void;
}

function formatFine(fine: number): string {
  return fine < 0 ? `−${formatNumber(Math.abs(fine))}` : 'بدون غرامة';
}

function AbsenceCard({
  excused,
  reason,
  fine,
  autoMarked,
  autoNote,
  onEdit,
}: {
  excused: boolean;
  reason: string;
  fine: number;
  autoMarked: boolean;
  autoNote: string;
  onEdit?: () => void;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border p-4',
        excused ? 'border-amber-200 bg-amber-50' : 'border-rose-200 bg-rose-50',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'grid h-9 w-9 place-items-center rounded-lg',
              excused ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700',
            )}
          >
            <UserX className="h-4 w-4" />
          </span>
          <div>
            <p className={cn('text-sm font-bold', excused ? 'text-amber-900' : 'text-rose-800')}>
              {excused ? 'غائب بعذر' : 'غائب بدون عذر'}
            </p>
            {reason ? <p className="text-xs text-stone-600">العذر: {reason}</p> : null}
          </div>
        </div>
        <div className="text-center">
          <p className="text-[10px] font-semibold text-stone-500">الغرامة</p>
          <p
            dir={fine < 0 ? 'ltr' : undefined}
            className={cn(
              'text-lg font-extrabold tabular-nums',
              fine < 0 ? 'text-rose-700' : 'text-emerald-700',
            )}
          >
            {formatFine(fine)}
          </p>
        </div>
      </div>
      {excused && fine === 0 ? (
        <p className="mt-2 text-[11px] text-amber-900">غياب بعذر بدون غرامة (من المرات المجانية في الشهر).</p>
      ) : null}
      {autoMarked ? (
        <p className="mt-2 text-[11px] leading-5 text-stone-600">{autoNote}</p>
      ) : null}
      {onEdit ? (
        <Button size="sm" variant="secondary" className="mt-3 print:hidden" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          تعديل الغياب أو إضافة عذر
        </Button>
      ) : null}
    </div>
  );
}

function RecitationSection({
  recitation,
  fine,
}: {
  recitation: RecitationRecord | null;
  fine: number;
}) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-base font-bold text-stone-900">
        <span className="recitation-icon grid h-7 w-7 place-items-center rounded-lg">
          <BookOpenCheck className="h-4 w-4" />
        </span>
        السرد في هذا الأسبوع
      </h3>
      {recitation === null ? (
        <div className="recitation-empty flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center">
          <span className="recitation-icon grid h-10 w-10 place-items-center rounded-full">
            <BookOpenText className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold">لم يُسجَّل سرد في هذا الأسبوع.</p>
        </div>
      ) : !recitation.attended ? (
        <AbsenceCard
          excused={recitation.excused}
          reason={recitation.notes}
          fine={fine}
          autoMarked={recitation.auto_marked}
          autoNote="سُجّل هذا الغياب تلقائيًا لأن سرد أسبوع لاحق سُجّل قبله."
        />
      ) : (
        <div className="recitation-card space-y-3 rounded-xl border p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="recitation-muted text-[11px] font-semibold">المقدار المسرود</p>
              <p className="recitation-strong text-base font-bold">{recitation.portion || '—'}</p>
              {recitation.recited_on ? (
                <p className="recitation-muted mt-0.5 inline-flex items-center gap-1 text-[11px]">
                  <CalendarDays className="h-3 w-3" />
                  {formatSessionDate(recitation.recited_on)}
                </p>
              ) : null}
            </div>
            <span
              className={cn(
                'recitation-score rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums',
                recitation.score === 0 ? 'is-clean' : 'is-mistakes',
              )}
            >
              {formatPoints(recitation.score ?? 0)} درجة
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'ردود خاطئة', value: recitation.response_mistakes, tone: 'rose' },
              { label: 'تنبيهات', value: recitation.prompt_mistakes, tone: 'amber' },
              { label: 'تردد', value: recitation.hesitations, tone: 'stone' },
            ].map((stat) => (
              <div key={stat.label} className={`recitation-stat tone-${stat.tone} rounded-xl px-3 py-2.5`}>
                <p className="text-[10px] font-semibold opacity-80">{stat.label}</p>
                <p className="mt-0.5 text-lg font-extrabold tabular-nums">{formatNumber(stat.value)}</p>
              </div>
            ))}
          </div>
          {recitation.notes ? (
            <p className="recitation-note flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-xs leading-5">
              <NotebookPen className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {recitation.notes}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; session: TestSession | null }
  | { status: 'missing-table' }
  | { status: 'error'; message: string };

function MistakeChips({ question }: { question: TestSessionQuestion }) {
  const chips: Array<{ label: string; count: number; className: string }> = [
    {
      label: 'رد خاطئ',
      count: question.responseMistakes,
      className: 'border-rose-200 bg-rose-50 text-rose-800',
    },
    {
      label: 'تنبيه',
      count: question.promptMistakes,
      className: 'border-amber-200 bg-amber-50 text-amber-800',
    },
    {
      label: 'تردد',
      count: question.hesitations,
      className: 'border-stone-200 bg-stone-100 text-stone-700',
    },
  ];
  const visible = chips.filter((chip) => chip.count > 0);

  if (question.points === null) {
    return (
      <span className="rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-500">
        لم يُقيَّم
      </span>
    );
  }
  if (visible.length === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
        <CircleCheck className="h-3 w-3" />
        بدون أخطاء
      </span>
    );
  }
  return (
    <>
      {visible.map((chip) => (
        <span
          key={chip.label}
          className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', chip.className)}
        >
          {chip.label} × {formatNumber(chip.count)}
        </span>
      ))}
    </>
  );
}

function QuestionCard({ question }: { question: TestSessionQuestion }) {
  const hasMistakes =
    question.responseMistakes + question.promptMistakes + question.hesitations > 0;
  return (
    <li
      className={cn(
        'rounded-xl border bg-white p-3.5 sm:p-4',
        hasMistakes ? 'border-rose-200' : 'border-stone-200',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-teal-700 text-xs font-bold text-white">
            {formatNumber(question.order)}
          </span>
          <div>
            <p className="text-sm font-bold text-stone-900">
              {question.surahName} — آية {formatNumber(question.ayahNumber)}
            </p>
            <p className="text-[10px] text-stone-500">
              صفحة {formatNumber(question.page)} • الجزء {formatNumber(question.juz)}
            </p>
          </div>
        </div>
        <span
          className={cn(
            'rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ring-1',
            question.points === null
              ? 'bg-stone-100 text-stone-500 ring-stone-200'
              : question.points === 0
                ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                : 'bg-rose-50 text-rose-800 ring-rose-200',
          )}
        >
          {question.points === null ? '—' : `${formatPoints(question.points)} درجة`}
        </span>
      </div>

      <p className="quran-text mt-3 line-clamp-3 text-lg leading-loose text-stone-800">
        {question.text}
      </p>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <MistakeChips question={question} />
      </div>

      {question.note ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50/70 px-2.5 py-1.5 text-xs leading-5 text-amber-900">
          <NotebookPen className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {question.note}
        </p>
      ) : null}
    </li>
  );
}

export function TestDetailsDialog({ target, onClose, onEditAbsence }: TestDetailsDialogProps) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [filter, setFilter] = useState<'all' | 'mistakes'>('all');

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setState({ status: 'loading' });
    setFilter('all');
    fetchTestSession(target.sheetId, target.examineeId, target.slot)
      .then((session) => {
        if (!cancelled) setState({ status: 'ready', session });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (isMissingTableError(error)) {
          setState({ status: 'missing-table' });
        } else {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'تعذّر تحميل التفاصيل.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [target]);

  const session = state.status === 'ready' ? state.session : null;
  const details = session?.details ?? null;
  const shownScore = target?.score ?? session?.score ?? null;
  const mistakeQuestions = details ? questionsWithMistakes(details) : [];
  const listed = details
    ? filter === 'mistakes'
      ? mistakeQuestions
      : details.questions
    : [];
  const absence = target?.absence ?? null;
  const weekFine =
    (absence ? target?.absenceFine ?? 0 : 0) +
    (target?.recitation && !target.recitation.attended ? target.recitationFine ?? 0 : 0);
  const scoreEdited =
    session !== null && target?.score !== null && target?.score !== undefined &&
    Math.abs(target.score - session.score) > 0.001;

  return (
    <DetailPanel
      open={target !== null}
      onClose={onClose}
      labelId="test-details-title"
      eyebrow={target ? `${target.sheetTitle} • ${SHEET_SLOT_LABELS[target.slot]}` : null}
      title={target?.examineeName ?? ''}
      subtitle={
        session ? (
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-amber-300" />
            {formatSessionDate(session.taken_at)}
          </span>
        ) : null
      }
      aside={
        <div className="flex gap-2">
          <ScoreBadge
            label="الدرجة"
            value={absence ? 'غائب' : shownScore === null ? '—' : formatPoints(shownScore)}
          />
          {weekFine < 0 ? (
            <ScoreBadge label="غرامة الأسبوع" value={formatFine(weekFine)} />
          ) : null}
        </div>
      }
      footer={
        details ? (
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              طباعة
            </Button>
          </div>
        ) : null
      }
    >
      {absence ? (
        <div className="mb-5">
          <AbsenceCard
            excused={absence.excused}
            reason={absence.reason}
            fine={target?.absenceFine ?? 0}
            autoMarked={absence.auto_marked}
            autoNote="سُجّل هذا الغياب تلقائيًا لأن درجة أسبوع لاحق سُجّلت قبله، ويبقى بدون عذر حتى يضيف المختبر العذر."
            onEdit={onEditAbsence}
          />
        </div>
      ) : null}

      {state.status === 'loading' ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-stone-500">
          <LoaderCircle className="h-4 w-4 animate-spin text-teal-600" />
          جارٍ تحميل تفاصيل الاختبار…
        </div>
      ) : null}

      {state.status === 'error' ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {state.message}
        </div>
      ) : null}

      {state.status === 'missing-table' ? (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm leading-7 text-amber-900">
          حفظ تفاصيل الاختبارات يحتاج تطبيق ملف الترحيل{' '}
          <code dir="ltr" className="text-xs font-bold">
            20261204000000_test_details_and_recitation.sql
          </code>{' '}
          على قاعدة البيانات.
        </div>
      ) : null}

      {state.status === 'ready' && !details && !absence ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white/60 px-5 py-12 text-center">
          <BookOpenText className="mx-auto h-9 w-9 text-stone-300" />
          <p className="mt-3 text-sm font-bold text-stone-800">
            لا توجد تفاصيل محفوظة لهذه الخانة
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-6 text-stone-500">
            تُحفظ الأسئلة والأخطاء تلقائيًا عند حفظ نتيجة الاختبار من شاشة النتائج.
            الدرجات المكتوبة يدويًا في الجدول ليس لها تفاصيل.
          </p>
        </div>
      ) : null}

      {details ? (
        <div className="space-y-5">
          {scoreEdited ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900">
              عُدّلت درجة الخانة يدويًا بعد الاختبار. درجة الاختبار الأصلية:{' '}
              <strong>{formatPoints(session!.score)}</strong>.
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile label="عدد الأسئلة" value={formatNumber(details.totalQuestions)} tone="teal" />
            <StatTile label="ردود خاطئة" value={formatNumber(details.responseMistakes)} tone="rose" />
            <StatTile label="تنبيهات" value={formatNumber(details.promptMistakes)} tone="amber" />
            <StatTile label="بدون أخطاء" value={formatNumber(details.cleanQuestions)} tone="emerald" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-stone-900">الأسئلة</h3>
            <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5 text-xs font-bold print:hidden" role="group" aria-label="تصفية الأسئلة">
              {(
                [
                  ['all', `الكل (${formatNumber(details.questions.length)})`],
                  ['mistakes', `الأخطاء (${formatNumber(mistakeQuestions.length)})`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={cn(
                    'rounded-md px-3 py-1.5 transition',
                    filter === value ? 'bg-teal-700 text-white' : 'text-stone-600 hover:bg-stone-100',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {listed.length === 0 ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-6 text-center text-sm font-bold text-emerald-800">
              ما شاء الله — لا توجد أخطاء في هذا الاختبار.
            </p>
          ) : (
            <ol className="space-y-2.5">
              {listed.map((question) => (
                <QuestionCard key={question.order} question={question} />
              ))}
            </ol>
          )}
        </div>
      ) : null}
      {target && target.recitation !== undefined ? (
        <div className="mt-6 border-t border-stone-200 pt-5">
          <RecitationSection
            recitation={target.recitation}
            fine={target.recitationFine ?? 0}
          />
        </div>
      ) : null}
    </DetailPanel>
  );
}
