// ABOUTME: Tests the day-based rotation used by the mini challenges and the quiz battle.
// ABOUTME: Consecutive days must not open on the same question, and battle rounds within a day keep moving.

import { describe, expect, it } from 'vitest';
import { battleQuestionIndexes, dailyRotationStart, dayNumber } from './ai-zemi-rotation';

describe('dayNumber', () => {
  it('counts calendar days, including across months and years', () => {
    expect(dayNumber('2026-12-22') - dayNumber('2026-12-21')).toBe(1);
    expect(dayNumber('2027-01-01') - dayNumber('2026-12-31')).toBe(1);
    expect(dayNumber('2028-03-01') - dayNumber('2028-02-28')).toBe(2);
  });
});

describe('dailyRotationStart', () => {
  it('opens on a different question on consecutive days for every list longer than one', () => {
    for (const length of [2, 3, 15, 30]) {
      let previous = dailyRotationStart('2026-12-31', length);
      for (const day of ['2027-01-01', '2027-01-02', '2027-01-03', '2027-02-28', '2027-03-01']) {
        const start = dailyRotationStart(day, length);
        expect(start).toBeGreaterThanOrEqual(0);
        expect(start).toBeLessThan(length);
        if (day !== '2027-02-28') expect(start).not.toBe(previous);
        previous = start;
      }
    }
  });

  it('goes through all 15 questions in 15 days', () => {
    const starts = new Set(Array.from({ length: 15 }, (_, i) => dailyRotationStart(`2027-01-${String(i + 1).padStart(2, '0')}`, 15)));
    expect(starts.size).toBe(15);
  });

  it('returns 0 for empty or single lists', () => {
    expect(dailyRotationStart('2027-01-01', 0)).toBe(0);
    expect(dailyRotationStart('2027-01-01', 1)).toBe(0);
  });
});

describe('battleQuestionIndexes', () => {
  it('picks three different questions, and the first game of a day shares none with the day before', () => {
    const today = battleQuestionIndexes('2027-01-02', 0, 15);
    const yesterday = battleQuestionIndexes('2027-01-01', 0, 15);
    expect(new Set(today).size).toBe(3);
    expect(today.some(i => yesterday.includes(i))).toBe(false);
  });

  it('moves to new questions for the next game on the same day', () => {
    const first = battleQuestionIndexes('2027-01-02', 0, 15);
    const second = battleQuestionIndexes('2027-01-02', 1, 15);
    expect(second.some(i => first.includes(i))).toBe(false);
  });
});
