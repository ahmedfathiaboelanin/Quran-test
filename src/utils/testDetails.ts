import type { TestSummary } from '../types';
import type {
  TestSessionDetails,
  TestSessionQuestion,
} from '../types/monthlySheet';

/**
 * Builds the serializable snapshot stored with a monthly cell, so the
 * examiner can later reopen the cell and see every question and mistake.
 */
export function buildTestSessionDetails(
  summary: TestSummary,
  takenAt: string = summary.completedAt ?? new Date().toISOString(),
): TestSessionDetails {
  const questions: TestSessionQuestion[] = summary.results.map(
    ({ question, evaluation }, position) => ({
      order: position + 1,
      surahNumber: question.startAyah.surahNumber,
      surahName: question.startAyah.surahName,
      ayahNumber: question.startAyah.numberInSurah,
      page: question.startAyah.page,
      juz: question.startAyah.juz,
      text: question.startAyah.text,
      points: evaluation?.points ?? null,
      responseMistakes: evaluation?.responseMistakes ?? 0,
      promptMistakes: evaluation?.promptMistakes ?? 0,
      hesitations: evaluation?.hesitations ?? 0,
      note: evaluation?.note.trim() ?? '',
    }),
  );

  return {
    takenAt,
    totalPoints: summary.totalPoints,
    totalQuestions: summary.totalQuestions,
    responseMistakes: summary.responseMistakes,
    promptMistakes: summary.promptMistakes,
    hesitations: summary.hesitations,
    cleanQuestions: summary.cleanQuestions,
    questions,
  };
}

/** Questions that recorded at least one mistake of any kind. */
export function questionsWithMistakes(
  details: TestSessionDetails,
): TestSessionQuestion[] {
  return details.questions.filter(
    (question) =>
      question.responseMistakes > 0 ||
      question.promptMistakes > 0 ||
      question.hesitations > 0,
  );
}
