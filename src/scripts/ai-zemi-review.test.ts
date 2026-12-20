// ABOUTME: Unit tests for the AI-Zemi mastery rule shared by the curriculum, the quiz and the review queue.
// ABOUTME: Checks that only a first-try correct answer or a correct answer on a later day counts as mastered.

import { describe, expect, it } from 'vitest';
import { isQuestionRecordMastered } from './ai-zemi-review';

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
