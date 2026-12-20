// ABOUTME: Small, dependency-free AI-Zemi rules for mastery, shared by the curriculum, the quiz and the review queue.
// ABOUTME: A question is mastered by a first-try correct answer or by a correct answer on a later day than the first try.

/** The parts of a saved question record that the mastery rule reads. Older records may lack any of them. */
export interface MasteryRecordLike {
  firstResult?: string;
  firstAt?: string | null;
  lastCorrectAt?: string | null;
  reviewCorrectDates?: string[];
  lifetimeRewardClaimed?: boolean;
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
