import { describe, expect, it } from 'vitest';
import type { AyahRef, Question, QuestionEvaluation } from '../../types';
import { computeTestSummary } from '../testResults';
import { buildTestSessionDetails, questionsWithMistakes } from '../testDetails';

function makeQuestion(id: string, index: number, surahName: string): Question {
  const startAyah: AyahRef = {
    number: index + 10,
    numberInSurah: index + 3,
    text: `آية ${index}`,
    juz: 1,
    page: index + 2,
    surahNumber: 2,
    surahName,
    surahEnglishName: 'Test',
    surahTranslation: 'Test',
  };
  return {
    id,
    index,
    startAyah,
    segment: { kind: 'ayah', index, from: 1, to: 1, count: 1 },
  };
}

function makeEvaluation(
  questionId: string,
  points: number | null,
  response = 0,
  prompt = 0,
  note = '',
): QuestionEvaluation {
  return {
    questionId,
    points,
    responseMistakes: response,
    promptMistakes: prompt,
    hesitations: 0,
    note,
    reviewedAyahs: 1,
    completedAt: '2026-12-01T10:00:00.000Z',
  };
}

describe('buildTestSessionDetails', () => {
  const questions = [
    makeQuestion('a', 0, 'البقرة'),
    makeQuestion('b', 1, 'البقرة'),
  ];
  const summary = computeTestSummary(questions, {
    a: makeEvaluation('a', 1.5, 1, 1, '  تردد في الآية  '),
    b: makeEvaluation('b', 0),
  });

  it('keeps totals and one entry per question in test order', () => {
    const details = buildTestSessionDetails(summary, '2026-12-04T09:00:00.000Z');
    expect(details.takenAt).toBe('2026-12-04T09:00:00.000Z');
    expect(details.totalPoints).toBe(1.5);
    expect(details.totalQuestions).toBe(2);
    expect(details.questions).toHaveLength(2);
    expect(details.questions[0]).toMatchObject({
      order: 1,
      surahName: 'البقرة',
      ayahNumber: 3,
      page: 2,
      points: 1.5,
      responseMistakes: 1,
      promptMistakes: 1,
      note: 'تردد في الآية',
    });
  });

  it('lists only the questions that have mistakes', () => {
    const details = buildTestSessionDetails(summary);
    expect(questionsWithMistakes(details).map((q) => q.order)).toEqual([1]);
  });

  it('survives a JSON round trip unchanged', () => {
    const details = buildTestSessionDetails(summary, '2026-12-04T09:00:00.000Z');
    expect(JSON.parse(JSON.stringify(details))).toEqual(details);
  });
});
