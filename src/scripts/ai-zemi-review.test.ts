// ABOUTME: Unit tests for the AI-Zemi mastery rule shared by the curriculum, the quiz and the review queue.
// ABOUTME: Checks that only a first-try correct answer or a correct answer on a later day counts as mastered.

import { describe, expect, it } from 'vitest';
import { isQuestionRecordMastered, reviewDueDate, reviewIntervalDays, scheduleAfterAnswer } from './ai-zemi-review';

describe('isQuestionRecordMastered', () => {
  it('counts a first-try correct answer', () => {
    expect(isQuestionRecordMastered({
      firstResult: 'correct', firstAt: '2026-12-07', lastCorrectAt: '2026-12-07', reviewCorrectDates: [], lifetimeRewardClaimed: true,
    })).toBe(true);
  });

  it('does not count a correct answer after a wrong first try on the same day', () => {
    expect(isQuestionRecordMastered({
      firstResult: 'wrong', firstAt: '2026-12-07', lastCorrectAt: '2026-12-07', reviewCorrectDates: [], lifetimeRewardClaimed: true,
    })).toBe(false);
  });

  it('counts a correct answer on a later day than the first try', () => {
    expect(isQuestionRecordMastered({
      firstResult: 'wrong', firstAt: '2026-12-07', lastCorrectAt: '2026-12-08', reviewCorrectDates: ['2026-12-08'], lifetimeRewardClaimed: true,
    })).toBe(true);
    // A later correct date alone is enough even if the review date list was not filled in.
    expect(isQuestionRecordMastered({
      firstResult: 'wrong', firstAt: '2026-12-07', lastCorrectAt: '2026-12-09', reviewCorrectDates: [], lifetimeRewardClaimed: true,
    })).toBe(true);
  });

  it('does not count a question that was only answered wrong', () => {
    expect(isQuestionRecordMastered({
      firstResult: 'wrong', firstAt: '2026-12-07', lastCorrectAt: null, reviewCorrectDates: [], lifetimeRewardClaimed: false,
    })).toBe(false);
  });

  it('keeps legacy records that were migrated from v1 counted as solved', () => {
    expect(isQuestionRecordMastered({
      firstResult: 'unknown', firstAt: null, lastCorrectAt: null, reviewCorrectDates: [], lifetimeRewardClaimed: true,
    })).toBe(true);
    // Older partial records without a first-try date keep counting a correct answer.
    expect(isQuestionRecordMastered({ lastCorrectAt: '2026-12-07' })).toBe(true);
    expect(isQuestionRecordMastered({ firstResult: 'unknown', firstAt: null, lastCorrectAt: null, lifetimeRewardClaimed: false })).toBe(false);
    expect(isQuestionRecordMastered(undefined)).toBe(false);
  });
});

describe('review intervals 1 -> 3 -> 7 -> 14 days', () => {
  it('lengthens the interval after each successive correct answer and stays at 14 days', () => {
    expect([1, 2, 3, 4, 5, 9].map(reviewIntervalDays)).toEqual([1, 3, 7, 14, 14, 14]);
    expect(reviewIntervalDays(0)).toBe(1);
  });

  it('schedules the next review from each correct answer on a different day', () => {
    let s = scheduleAfterAnswer(undefined, true, '2026-12-01');
    expect(s).toEqual({ reviewStep: 1, nextReviewAt: '2026-12-02', lastAnsweredAt: '2026-12-01' });
    s = scheduleAfterAnswer(s, true, '2026-12-02');
    expect(s.nextReviewAt).toBe('2026-12-05');
    s = scheduleAfterAnswer(s, true, '2026-12-05');
    expect(s.nextReviewAt).toBe('2026-12-12');
    s = scheduleAfterAnswer(s, true, '2026-12-12');
    expect(s.nextReviewAt).toBe('2026-12-26');
    s = scheduleAfterAnswer(s, true, '2026-12-26');
    expect(s).toMatchObject({ reviewStep: 5, nextReviewAt: '2027-01-09' });
  });

  it('resets to one day after a wrong answer', () => {
    let s = scheduleAfterAnswer({ reviewStep: 3, nextReviewAt: '2026-12-12', lastAnsweredAt: '2026-12-05' }, false, '2026-12-12');
    expect(s).toEqual({ reviewStep: 0, nextReviewAt: '2026-12-13', lastAnsweredAt: '2026-12-12' });
    s = scheduleAfterAnswer(s, true, '2026-12-13');
    expect(s).toMatchObject({ reviewStep: 1, nextReviewAt: '2026-12-14' });
  });

  it('does not lengthen the interval for a correct retry on the same day as a wrong try', () => {
    let s = scheduleAfterAnswer(undefined, false, '2026-12-01');
    s = scheduleAfterAnswer(s, true, '2026-12-01');
    expect(s).toEqual({ reviewStep: 0, nextReviewAt: '2026-12-02', lastAnsweredAt: '2026-12-01' });
    // Answering a correct question again on the same day changes nothing.
    const first = scheduleAfterAnswer(undefined, true, '2026-12-01');
    expect(scheduleAfterAnswer(first, true, '2026-12-01')).toEqual(first);
  });

  it('crosses month and year boundaries by calendar date', () => {
    expect(scheduleAfterAnswer({ reviewStep: 3, lastAnsweredAt: '2026-12-20' }, true, '2026-12-28').nextReviewAt).toBe('2027-01-11');
  });
});

describe('reviewDueDate', () => {
  it('uses the saved next review date when there is one', () => {
    expect(reviewDueDate({ firstResult: 'correct', firstAt: '2026-12-01', lastCorrectAt: '2026-12-01', nextReviewAt: '2026-12-09' })).toBe('2026-12-09');
  });

  it('derives a due date for records saved before the schedule existed', () => {
    // Only wrong so far: the next day.
    expect(reviewDueDate({ firstResult: 'wrong', firstAt: '2026-12-01', lastCorrectAt: null, reviewCorrectDates: [] })).toBe('2026-12-02');
    // Same-day retry, not mastered yet: the day after the correct answer.
    expect(reviewDueDate({ firstResult: 'wrong', firstAt: '2026-12-01', lastCorrectAt: '2026-12-01', reviewCorrectDates: [] })).toBe('2026-12-02');
    // First-try correct: 1 day; after one review: 3 days; after two reviews: 7 days.
    expect(reviewDueDate({ firstResult: 'correct', firstAt: '2026-12-01', lastCorrectAt: '2026-12-01', reviewCorrectDates: [] })).toBe('2026-12-02');
    expect(reviewDueDate({ firstResult: 'correct', firstAt: '2026-12-01', lastCorrectAt: '2026-12-02', reviewCorrectDates: ['2026-12-02'] })).toBe('2026-12-05');
    expect(reviewDueDate({ firstResult: 'wrong', firstAt: '2026-12-01', lastCorrectAt: '2026-12-05', reviewCorrectDates: ['2026-12-02', '2026-12-05'] })).toBe('2026-12-08');
    // A migrated v1 record without any dates is not scheduled.
    expect(reviewDueDate({ firstResult: 'unknown', firstAt: null, lastCorrectAt: null, lifetimeRewardClaimed: true })).toBeNull();
  });
});
