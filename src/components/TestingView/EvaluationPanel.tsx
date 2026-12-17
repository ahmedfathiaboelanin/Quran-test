import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bell,
  BookOpenText,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Eye,
  EyeOff,
  FileText,
  Info,
  LogOut,
  Minus,
  NotebookPen,
  Plus,
  RefreshCcw,
  RotateCcw,
  SkipForward,
  User,
  X,
} from 'lucide-react';
import type { EvaluationDraft } from '../../hooks/useTestEngine';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import type { Question, QuestionEvaluation } from '../../types';
import { cn, formatNumber } from '../../utils/helpers';
import { computeEvaluationPoints, formatPoints, weightLabel } from '../../utils/scoring';
import { Button } from '../ui/Button';
import { getScoreRules } from '../../utils/scoreRules';

export interface MobilePageNavigation {
  currentIndex: number;
  totalQuestions: number;
  currentPage?: number;
  progressPercent: number;
  canGoPrevious: boolean;
  canGoNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onGoToStart?: () => void;
  isAtStart?: boolean;
  onToggleHideText?: () => void;
  isTextHidden?: boolean;
  onToggleDisplayMode?: () => void;
  isPageMode?: boolean;
}

interface EvaluationPanelProps {
  question: Question;
  isLastQuestion: boolean;
  viewedAyahs: number;
  totalQuestions?: number;
  studentName?: string;
  initialEvaluation?: QuestionEvaluation | null;
  canGoPreviousQuestion?: boolean;
  onPreviousQuestion?: () => void;
  onReplaceQuestion?: () => void;
  onEarlyFinish?: () => void;
  onSubmit: (draft: EvaluationDraft, finishAfter?: boolean) => void;
  /** Extra controls shown at the top of the mobile dock. */
  mobilePageNavigation?: MobilePageNavigation;
}

type CounterTone = 'amber' | 'rose' | 'violet';

interface MistakeCounterProps {
  label: string;
  hint: string;
  value: number;
  tone: CounterTone;
  icon: typeof AlertCircle;
  onChange: (value: number) => void;
}

const counterToneClasses: Record<
  CounterTone,
  { icon: string; active: string; button: string; value: string }
> = {
  amber: {
    icon: 'bg-amber-100 text-amber-700',
    active: 'border-amber-300 bg-amber-50/70',
    button: 'border-amber-200 bg-amber-100 text-amber-800 hover:bg-amber-200 shadow-2xs',
    value: 'text-amber-700',
  },
  rose: {
    icon: 'bg-rose-100 text-rose-700',
    active: 'border-rose-300 bg-rose-50/70',
    button: 'border-rose-200 bg-rose-100 text-rose-800 hover:bg-rose-200 shadow-2xs',
    value: 'text-rose-700',
  },
  violet: {
    icon: 'bg-violet-100 text-violet-700',
    active: 'border-violet-300 bg-violet-50/70',
    button: 'border-violet-200 bg-violet-100 text-violet-800 hover:bg-violet-200 shadow-2xs',
    value: 'text-violet-700',
  },
};

function MistakeCounter({
  label,
  hint,
  value,
  tone,
  icon: Icon,
  onChange,
}: MistakeCounterProps) {
  const tones = counterToneClasses[tone];

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl border p-3 transition',
        value > 0 ? tones.active : 'border-stone-200 bg-white',
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', tones.icon)}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold text-stone-800">{label}</p>
          <p className="mt-0.5 text-[10px] leading-4 text-stone-500">{hint}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value === 0}
          aria-label={`تقليل ${label}`}
          className={cn(
            'grid h-9 w-9 place-items-center rounded-xl border border-stone-200 bg-white text-stone-500 transition active:scale-95',
            'hover:border-stone-300 hover:text-stone-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
            'disabled:cursor-not-allowed disabled:opacity-30',
          )}
        >
          <Minus className="h-4 w-4" />
        </button>
        <span
          className="w-7 text-center text-base font-bold tabular-nums text-stone-900"
          aria-live="polite"
        >
          {formatNumber(value)}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(99, value + 1))}
          aria-label={`زيادة ${label}`}
          className={cn(
            'grid h-9 w-9 place-items-center rounded-xl border transition active:scale-95 font-bold',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
            tones.button,
          )}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

interface DockCounterProps {
  label: string;
  pointsLabel: string;
  value: number;
  tone: CounterTone;
  icon: typeof AlertCircle;
  onChange: (value: number) => void;
}

function DockCounter({
  label,
  pointsLabel,
  value,
  tone,
  icon: Icon,
  onChange,
}: DockCounterProps) {
  const tones = counterToneClasses[tone];

  return (
    <div
      className={cn(
        'min-w-0 rounded-xl border px-1.5 py-1.5 transition',
        value > 0 ? tones.active : 'border-stone-200 bg-white',
      )}
    >
      <div className="flex items-center justify-center gap-1">
        <Icon className={cn('h-3 w-3 shrink-0', value > 0 ? tones.value : 'text-stone-400')} />
        <p className="truncate text-[10px] font-bold text-stone-700">{label}</p>
        <span className="shrink-0 rounded-full bg-stone-100 px-1 py-0.5 text-[8px] font-bold text-stone-500">
          {pointsLabel}
        </span>
      </div>

      <div className="mt-1 flex items-center justify-center">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value === 0}
          aria-label={`تقليل ${label}`}
          className="grid h-9 w-9 touch-manipulation place-items-center rounded-lg border border-stone-200 bg-white text-stone-500 transition active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span
          className={cn(
            'w-5 text-center text-sm font-bold tabular-nums',
            value > 0 ? tones.value : 'text-stone-700',
          )}
          aria-live="polite"
        >
          {formatNumber(value)}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(99, value + 1))}
          aria-label={`زيادة ${label}`}
          className={cn(
            'grid h-9 w-9 touch-manipulation place-items-center rounded-lg border border-stone-200 bg-white text-stone-500 transition active:bg-stone-100',
            tones.button,
          )}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

interface NoteSheetProps {
  textareaId: string;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
}

function NoteSheet({ textareaId, value, onChange, onClose }: NoteSheetProps) {
  const containerRef = useDialogFocus(true, onClose);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] lg:hidden print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${textareaId}-title`}
      dir="rtl"
    >
      <button
        type="button"
        aria-label="إغلاق ملاحظات المختبر"
        onClick={onClose}
        className="overlay-enter absolute inset-0 h-full w-full cursor-default bg-stone-950/45 backdrop-blur-sm"
      />
      <div
        ref={containerRef}
        className="sheet-enter absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-stone-300/70 bg-[#fbf7ee] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
      >
        <div className="mx-auto w-full max-w-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold text-teal-700">اختياري</p>
              <h3
                id={`${textareaId}-title`}
                className="mt-0.5 flex items-center gap-1.5 text-base font-bold text-stone-900"
              >
                <NotebookPen className="h-4 w-4 text-stone-400" />
                ملاحظات المختبر
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="grid h-9 w-9 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <textarea
            id={textareaId}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            rows={4}
            autoFocus
            data-autofocus
            placeholder="مثال: تحسين موضع الوقف، أو تنبيه على المد..."
            className="mt-3 w-full resize-y rounded-lg border border-stone-300 bg-[#fffdf8] px-3 py-2.5 text-base leading-6 text-stone-800 placeholder:text-stone-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />

          <Button size="lg" className="mt-3 w-full" onClick={onClose}>
            <CheckCheck className="h-4 w-4" />
            تم
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

interface DockPageNavigationProps {
  navigation: MobilePageNavigation;
}

function DockPageNavigation({ navigation }: DockPageNavigationProps) {
  const {
    currentIndex,
    totalQuestions,
    currentPage,
    progressPercent,
    canGoPrevious,
    canGoNext,
    onPrevious,
    onNext,
    onGoToStart,
    isAtStart,
    onToggleHideText,
    isTextHidden,
    onToggleDisplayMode,
    isPageMode,
  } = navigation;

  return (
    <div className="mb-1.5 flex items-center justify-between gap-1 rounded-lg border border-stone-300/60 bg-[#f2ecdf]/70 p-1">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onPrevious}
          disabled={!canGoPrevious}
          aria-label={isPageMode ? 'الصفحة السابقة' : 'الآية السابقة'}
          className="inline-flex min-h-8 shrink-0 touch-manipulation items-center gap-0.5 rounded-lg border border-stone-200 bg-white px-2 text-[10px] font-semibold text-stone-700 transition active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight className="h-3.5 w-3.5" />
          <span>السابقة</span>
        </button>

        {onGoToStart ? (
          <button
            type="button"
            onClick={onGoToStart}
            disabled={isAtStart}
            aria-label="العودة لبداية السؤال"
            title="العودة لبداية السؤال"
            className="inline-flex min-h-8 shrink-0 touch-manipulation items-center gap-1 rounded-lg border border-stone-200 bg-white px-1.5 text-[10px] font-semibold text-stone-600 transition active:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <RotateCcw className="h-3 w-3 text-teal-600 dark:text-teal-400" />
            <span className="hidden min-[360px]:inline">البداية</span>
          </button>
        ) : null}
      </div>

      <div className="min-w-0 flex-1 px-1 text-center">
        <div className="flex items-center justify-center gap-1 text-[10px] leading-4">
          <span className="truncate font-bold text-stone-800">
            السؤال {formatNumber(currentIndex + 1)} من {formatNumber(totalQuestions)}
          </span>
          {onToggleDisplayMode ? (
            <button
              type="button"
              onClick={onToggleDisplayMode}
              title={
                isPageMode
                  ? 'الوضع: صفحة كاملة — اضغط للتبديل لعرض آية واحدة [P]'
                  : 'الوضع: آية واحدة — اضغط للتبديل لعرض الصفحة كاملة [P]'
              }
              aria-label={
                isPageMode ? 'التبديل إلى عرض آية واحدة' : 'التبديل إلى عرض الصفحة كاملة'
              }
              className="inline-flex items-center gap-0.5 rounded-md border border-stone-200/90 bg-white/90 px-1 py-0.5 text-[9px] font-bold text-teal-850 shadow-2xs transition hover:bg-teal-50 active:scale-95 dark:text-teal-300"
            >
              {isPageMode ? (
                <>
                  <FileText className="h-2.5 w-2.5 text-teal-600 dark:text-teal-400" />
                  <span>صفحة {currentPage ? formatNumber(currentPage) : ''}</span>
                </>
              ) : (
                <>
                  <BookOpenText className="h-2.5 w-2.5 text-teal-600 dark:text-teal-400" />
                  <span>آية</span>
                </>
              )}
            </button>
          ) : currentPage ? (
            <span className="shrink-0 font-semibold text-teal-700 dark:text-teal-400">
              (ص {formatNumber(currentPage)})
            </span>
          ) : null}
        </div>
        <div className="mx-auto mt-0.5 h-1 max-w-[120px] overflow-hidden rounded-full bg-stone-200">
          <div
            className="h-full rounded-full bg-teal-600 transition-[width] duration-300"
            style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
          />
        </div>
      </div>

      <div className="flex items-center gap-1">
        {onToggleHideText ? (
          <button
            type="button"
            onClick={onToggleHideText}
            aria-label={isTextHidden ? 'إظهار النص' : 'إخفاء النص'}
            title={isTextHidden ? 'إظهار النص' : 'إخفاء النص'}
            className={cn(
              'inline-flex min-h-8 shrink-0 touch-manipulation items-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold transition active:scale-95',
              isTextHidden
                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                : 'border-stone-200 bg-white text-stone-600',
            )}
          >
            {isTextHidden ? (
              <Eye className="h-3 w-3 text-amber-600 dark:text-amber-400" />
            ) : (
              <EyeOff className="h-3 w-3 text-stone-500" />
            )}
            <span className="hidden min-[360px]:inline">
              {isTextHidden ? 'إظهار' : 'إخفاء'}
            </span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onNext}
          disabled={!canGoNext}
          aria-label={isPageMode ? 'الصفحة التالية' : 'الآية التالية'}
          className="inline-flex min-h-8 shrink-0 touch-manipulation items-center gap-0.5 rounded-lg border border-teal-600 bg-teal-700 px-2 text-[10px] font-semibold text-white transition active:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-30"
        >
          <span>التالية</span>
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

interface MobileEvaluationDockProps {
  question: Question;
  isLastQuestion: boolean;
  responseMistakes: number;
  promptMistakes: number;
  note: string;
  totalPoints: number;
  pageNavigation?: MobilePageNavigation;
  onEarlyFinish?: () => void;
  onResponseChange: (value: number) => void;
  onPromptChange: (value: number) => void;
  onSave: () => void;
  onSkip: () => void;
  onOpenNote: () => void;
}

function MobileEvaluationDock({
  question,
  isLastQuestion,
  responseMistakes,
  promptMistakes,
  note,
  totalPoints,
  pageNavigation,
  onEarlyFinish,
  onResponseChange,
  onPromptChange,
  onSave,
  onSkip,
  onOpenNote,
}: MobileEvaluationDockProps) {
  return createPortal(
    <div
      className="fixed inset-x-0 bottom-0 z-50 border-t border-stone-200/80 bg-[#f2ecdf]/95 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-10px_30px_rgba(28,25,23,0.08)] backdrop-blur-xl lg:hidden print:hidden"
      dir="rtl"
      role="region"
      aria-label="تقييم السؤال"
    >
      <div className="mx-auto w-full max-w-lg">
        {pageNavigation ? <DockPageNavigation navigation={pageNavigation} /> : null}

        <div className="grid grid-cols-2 gap-1.5">
          <DockCounter
            label="الرد"
            pointsLabel={formatPoints(getScoreRules().weights.response)}
            value={responseMistakes}
            tone="rose"
            icon={AlertCircle}
            onChange={onResponseChange}
          />
          <DockCounter
            label="تنبيه"
            pointsLabel={formatPoints(getScoreRules().weights.prompt)}
            value={promptMistakes}
            tone="violet"
            icon={Bell}
            onChange={onPromptChange}
          />
        </div>

        <div className="mt-1.5 flex items-center gap-1.5">
          <div
            className={cn(
              'flex h-11 min-w-[3.75rem] shrink-0 flex-col items-center justify-center rounded-xl border px-1.5',
              totalPoints === 0
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-rose-200 bg-rose-50',
            )}
            aria-label={`درجة السؤال ${formatPoints(totalPoints)}`}
          >
            <span className="text-[8px] font-semibold leading-none text-stone-500">
              الدرجة
            </span>
            <span
              className={cn(
                'text-lg font-bold leading-tight tabular-nums',
                totalPoints === 0 ? 'text-emerald-700' : 'text-rose-700',
              )}
              aria-live="polite"
            >
              {formatPoints(totalPoints)}
            </span>
          </div>

          <Button size="md" className="min-h-11 flex-1 px-3" onClick={onSave}>
            <CheckCheck className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {isLastQuestion ? 'عرض النتائج' : 'حفظ والتالي'}
            </span>
          </Button>

          <button
            type="button"
            onClick={onOpenNote}
            aria-label="ملاحظات المختبر"
            className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-stone-500 transition hover:bg-stone-50 hover:text-stone-800"
          >
            <NotebookPen className="h-4 w-4" />
            {note.trim() ? (
              <span className="absolute left-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-teal-600" />
            ) : null}
          </button>

          <button
            type="button"
            onClick={onSkip}
            aria-label="تخطي هذا السؤال بدون تقييم"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-stone-400 transition hover:bg-stone-50 hover:text-stone-700"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          {onEarlyFinish ? (
            <button
              type="button"
              onClick={onEarlyFinish}
              aria-label="خروج من الاختبار"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 hover:text-rose-800"
              title="خروج"
            >
              <LogOut className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {pageNavigation ? null : (
          <p className="mt-1 text-center text-[9px] leading-4 text-stone-400">
            السؤال {formatNumber(question.index + 1)} • الرد = {weightLabel(getScoreRules().weights.response)}، والتنبيه ={' '}
            {weightLabel(getScoreRules().weights.prompt)}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function EvaluationPanel({
  question,
  isLastQuestion,
  viewedAyahs,
  totalQuestions,
  studentName,
  initialEvaluation,
  canGoPreviousQuestion,
  onPreviousQuestion,
  onReplaceQuestion,
  onEarlyFinish,
  onSubmit,
  mobilePageNavigation,
}: EvaluationPanelProps) {
  const [responseMistakes, setResponseMistakes] = useState(
    initialEvaluation?.responseMistakes ?? 0,
  );
  const [promptMistakes, setPromptMistakes] = useState(
    initialEvaluation?.promptMistakes ?? 0,
  );
  const [note, setNote] = useState(initialEvaluation?.note ?? '');
  const [noteOpen, setNoteOpen] = useState(false);

  const totalPoints = computeEvaluationPoints({
    responseMistakes,
    promptMistakes,
    hesitations: 0,
  });

  const draft: EvaluationDraft = {
    responseMistakes,
    promptMistakes,
    hesitations: 0,
    note,
  };

  const closeNote = useCallback(() => setNoteOpen(false), []);

  const handleSkip = useCallback(() => {
    onSubmit(
      {
        responseMistakes: 0,
        promptMistakes: 0,
        hesitations: 0,
        note: '',
        skipped: true,
      },
      false,
    );
  }, [onSubmit]);

  // اختصارات لوحة المفاتيح لتسجيل الأخطاء والانتقال السريع
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Do not hijack keys while a dialog or sheet is open.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.tagName === 'A' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '1') {
        e.preventDefault();
        setResponseMistakes((v) => Math.min(99, v + 1));
      } else if (e.key === '2') {
        e.preventDefault();
        setPromptMistakes((v) => Math.min(99, v + 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onSubmit(draft, false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [draft, onSubmit]);

  return (
    <>
      <section className="hidden rounded-xl border border-stone-300/70 bg-[#fbf7ee]/90 p-5 shadow-[0_18px_40px_-34px_rgba(24,37,31,0.5)] lg:block">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-amber-700">
              السؤال {formatNumber(question.index + 1)}
              {totalQuestions ? ` من ${formatNumber(totalQuestions)}` : ''}
            </p>
            {studentName ? (
              <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-stone-600">
                <User className="h-3 w-3 text-teal-700" />
                المختبَر: <span className="font-bold text-stone-900">{studentName}</span>
              </p>
            ) : null}
            <h2 className="mt-0.5 text-lg font-bold text-stone-900">
              تقييم التسميع بالدرجات
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[10px] font-semibold text-stone-500">
              {formatNumber(viewedAyahs)} آية مفتوحة
            </span>
            {onPreviousQuestion ? (
              <button
                type="button"
                onClick={onPreviousQuestion}
                disabled={!canGoPreviousQuestion}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-stone-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronsRight className="h-3 w-3" />
                السؤال السابق
              </button>
            ) : null}
            {mobilePageNavigation?.onGoToStart ? (
              <button
                type="button"
                onClick={mobilePageNavigation.onGoToStart}
                disabled={mobilePageNavigation.isAtStart}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-stone-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-3 w-3" />
                بداية السؤال
              </button>
            ) : null}
            {onReplaceQuestion ? (
              <button
                type="button"
                onClick={onReplaceQuestion}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-stone-600 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800"
              >
                <RefreshCcw className="h-3 w-3" />
                سؤال آخر
              </button>
            ) : null}
          </div>
        </div>

        {mobilePageNavigation ? (
          <div className="mt-3.5">
            <DockPageNavigation navigation={mobilePageNavigation} />
          </div>
        ) : null}

        <div
          className={cn(
            'mt-4 rounded-lg border p-4 text-center transition-colors',
            totalPoints === 0
              ? 'border-emerald-200 bg-emerald-50/80'
              : 'border-rose-200 bg-rose-50/80',
          )}
          aria-live="polite"
        >
          <p className="text-[11px] font-bold text-stone-600">درجة السؤال</p>
          <p
            className={cn(
              'mt-1 font-arabic text-4xl font-bold tabular-nums',
              totalPoints === 0 ? 'text-emerald-700' : 'text-rose-700',
            )}
          >
            {formatPoints(totalPoints)}
          </p>
          <p className="mt-1 text-[11px] font-medium text-stone-500">
            {totalPoints === 0 ? 'بدون أخطاء' : 'مجموع الأخطاء — الأقل أفضل'}
          </p>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-stone-800">سجّل الأخطاء</span>
            {totalPoints > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setResponseMistakes(0);
                  setPromptMistakes(0);
                }}
                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-stone-500 hover:bg-stone-100 hover:text-stone-800"
              >
                تصفير
              </button>
            ) : null}
          </div>

          {/* أزرار سريعة بنقرة واحدة */}
          <div className="mb-3 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setResponseMistakes((v) => Math.min(99, v + 1))}
              className="flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50/80 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 active:scale-95 shadow-2xs"
              title="تسجيل رد خاطئ (+١ درجة) — مفتاح [1]"
            >
              <span>+١ رد</span>
              <kbd className="hidden text-[10px] opacity-60 sm:inline">[1]</kbd>
            </button>

            <button
              type="button"
              onClick={() => setPromptMistakes((v) => Math.min(99, v + 1))}
              className="flex items-center justify-center gap-1 rounded-xl border border-violet-200 bg-violet-50/80 py-2 text-xs font-bold text-violet-700 transition hover:bg-violet-100 active:scale-95 shadow-2xs"
              title={`تسجيل تنبيه (+${formatPoints(getScoreRules().weights.prompt)} درجة) — مفتاح [2]`}
            >
              <span>+{formatPoints(getScoreRules().weights.prompt)} تنبيه</span>
              <kbd className="hidden text-[10px] opacity-60 sm:inline">[2]</kbd>
            </button>
          </div>

          <div className="space-y-2">
            <MistakeCounter
              label="الرد"
              hint={`${weightLabel(getScoreRules().weights.response)} لكل رد خاطئ`}
              value={responseMistakes}
              tone="rose"
              icon={AlertCircle}
              onChange={setResponseMistakes}
            />
            <MistakeCounter
              label="تنبيه"
              hint={`${weightLabel(getScoreRules().weights.prompt)} لكل تنبيه`}
              value={promptMistakes}
              tone="violet"
              icon={Bell}
              onChange={setPromptMistakes}
            />
          </div>
        </div>

        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-teal-50/70 p-2.5 text-[10px] leading-5 text-teal-900">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          التقييم بيد المختبر: الدرجة تعبّر عن الأخطاء وليست عن الإجابات الصحيحة.
          كل رد خاطئ = {weightLabel(getScoreRules().weights.response)}، وكل تنبيه ={' '}
          {weightLabel(getScoreRules().weights.prompt)}. إذا لم تسجّل أي خطأ ستكون
          الدرجة ٠.
        </p>

        <div className="mt-4">
          <label
            htmlFor={`question-note-${question.id}`}
            className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-stone-800"
          >
            <NotebookPen className="h-3.5 w-3.5 text-stone-400" />
            ملاحظات المختبر
            <span className="text-[10px] font-normal text-stone-400">(اختياري)</span>
          </label>
          <textarea
            id={`question-note-${question.id}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            placeholder="مثال: تحسين موضع الوقف، أو تنبيه على المد..."
            className="w-full resize-y rounded-lg border border-stone-300 bg-[#fffdf8] px-3 py-2.5 text-sm leading-6 text-stone-800 placeholder:text-stone-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>

        <div className="mt-5 space-y-2">
          <Button size="lg" className="w-full" onClick={() => onSubmit(draft, false)}>
            <CheckCheck className="h-4 w-4" />
            {isLastQuestion ? 'حفظ وعرض النتائج' : 'حفظ والتالي'}
          </Button>

          <button
            type="button"
            onClick={handleSkip}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold text-stone-400 hover:bg-stone-50 hover:text-stone-600"
          >
            <SkipForward className="h-3 w-3" />
            تخطي هذا السؤال بدون تقييم
          </button>

          {onEarlyFinish ? (
            <button
              type="button"
              onClick={onEarlyFinish}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-800 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              إنهاء الاختبار وعرض النتائج
            </button>
          ) : null}
        </div>
      </section>

      <MobileEvaluationDock
        question={question}
        isLastQuestion={isLastQuestion}
        responseMistakes={responseMistakes}
        promptMistakes={promptMistakes}
        note={note}
        totalPoints={totalPoints}
        pageNavigation={mobilePageNavigation}
        onEarlyFinish={onEarlyFinish}
        onResponseChange={setResponseMistakes}
        onPromptChange={setPromptMistakes}
        onSave={() => onSubmit(draft, false)}
        onSkip={handleSkip}
        onOpenNote={() => setNoteOpen(true)}
      />

      {noteOpen ? (
        <NoteSheet
          textareaId={`mobile-question-note-${question.id}`}
          value={note}
          onChange={setNote}
          onClose={closeNote}
        />
      ) : null}
    </>
  );
}
