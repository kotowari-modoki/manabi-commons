// ABOUTME: Small, dependency-free AI-Zemi rules for mastery and spaced review, shared by the curriculum, quiz and review queue.
// ABOUTME: Mastery needs a first-try or later-day correct answer; reviews come back 1, 3, 7, then every 14 days.

/** The parts of a saved question record that the mastery rule reads. Older records may lack any of them. */
export interface MasteryRecordLike {
  firstResult?: string;
  firstAt?: string | null;
  lastCorrectAt?: string | null;
  reviewCorrectDates?: string[];
  lifetimeRewardClaimed?: boolean;
  reviewStep?: number;
  nextReviewAt?: string | null;
  lastAnsweredAt?: string | null;
}

/**
 * Mastered = the first try was correct, or a correct answer came on a later local date than the first try.
 * Retrying until correct on the same day does not count yet; the question comes back for review on another day.
 * Records migrated from v1 (firstResult 'unknown') and partial records without a first-try date keep counting.
 */
export function isQuestionRecordMastered(rec: MasteryRecordLike | null | undefined): boolean {
  if (!rec) return false;
  if (rec.firstResult === 'correct') return true;
  if (rec.firstResult === 'unknown' && rec.lifetimeRewardClaimed === true) return true;
  const firstAt = rec.firstAt ?? null;
  const lastCorrectAt = rec.lastCorrectAt ?? null;
  // Without a first-try date we cannot tell days apart, so keep the old behaviour for such legacy records.
  if (!firstAt) return Boolean(lastCorrectAt);
  // Date keys are YYYY-MM-DD, so string order is date order.
  if (lastCorrectAt && lastCorrectAt > firstAt) return true;
  return (rec.reviewCorrectDates ?? []).some((date) => date > firstAt);
}

/** Days until the next review after the n-th correct answer in a row on separate days (approved 2026-12-21, T361). */
export const REVIEW_INTERVAL_DAYS = [1, 3, 7, 14] as const;

export interface ReviewSchedule {
  /** Correct answers in a row on separate days; 0 after a wrong answer or a same-day retry. */
  reviewStep: number;
  nextReviewAt: string;
  lastAnsweredAt: string;
}

export function reviewIntervalDays(step: number): number {
  if (step < 1) return REVIEW_INTERVAL_DAYS[0];
  return REVIEW_INTERVAL_DAYS[Math.min(step, REVIEW_INTERVAL_DAYS.length) - 1];
}

function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** For records saved before the schedule existed: correct answers on separate days that are known. */
function legacyReviewStep(rec: MasteryRecordLike): number {
  if (!isQuestionRecordMastered(rec)) return 0;
  const count = (rec.firstResult === 'correct' ? 1 : 0) + (rec.reviewCorrectDates?.length ?? 0);
  return Math.max(1, count);
}

/**
 * The schedule after answering on `todayKey`.
 * Wrong: back tomorrow, from the start. Correct on a new day: one step further (1 -> 3 -> 7 -> 14 days).
 * Another answer on a day already answered keeps the step, so a same-day retry does not count as a review.
 */
export function scheduleAfterAnswer(
  prev: MasteryRecordLike | undefined,
  correct: boolean,
  todayKey: string,
): ReviewSchedule {
  if (!correct) return { reviewStep: 0, nextReviewAt: addDays(todayKey, 1), lastAnsweredAt: todayKey };
  const prevStep = prev ? (typeof prev.reviewStep === 'number' ? prev.reviewStep : legacyReviewStep(prev)) : 0;
  const lastAnswered = prev ? (prev.lastAnsweredAt ?? prev.lastCorrectAt ?? prev.firstAt ?? null) : null;
  if (lastAnswered === todayKey) {
    return {
      reviewStep: prevStep,
      nextReviewAt: prev?.nextReviewAt ?? addDays(todayKey, reviewIntervalDays(prevStep)),
      lastAnsweredAt: todayKey,
    };
  }
  const reviewStep = prevStep + 1;
  return { reviewStep, nextReviewAt: addDays(todayKey, reviewIntervalDays(reviewStep)), lastAnsweredAt: todayKey };
}

/** The date a question is due for review, or null when it cannot be scheduled (e.g. a migrated v1 record). */
export function reviewDueDate(rec: MasteryRecordLike): string | null {
  if (rec.nextReviewAt) return rec.nextReviewAt;
  const lastCorrectAt = rec.lastCorrectAt ?? null;
  if (!lastCorrectAt) return rec.firstAt ? addDays(rec.firstAt, 1) : null;
  return addDays(lastCorrectAt, reviewIntervalDays(legacyReviewStep(rec)));
}
