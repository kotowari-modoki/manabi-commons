// ABOUTME: Tests the juice stand model used by AI Zemi Day 3 Step 1 and Step 2.
// ABOUTME: Checks the starting plan, the clear rules and that feedback follows the same rules.

import { describe, expect, it } from 'vitest';
import {
  JUICE_START, JUICE_WEEK, describeJuiceOutcome, simulateJuiceDay, simulateJuiceWeek,
} from './ai-zemi-juice-model';

describe('juice stand model', () => {
  it('keeps the existing demand and cost rules', () => {
    expect(simulateJuiceDay({ price: 150, stock: 30, weather: 1.2, eco: false })).toEqual({
      demand: 38, sold: 30, leftover: 0, missed: 8, revenue: 4500, totalCost: 2800, profit: 1700, lossRate: 0, achieved: true,
    });
    expect(simulateJuiceDay({ price: 150, stock: 30, weather: 1, eco: true })).toMatchObject({ demand: 35, totalCost: 3100 });
  });

  it('starts with a plan that meets neither challenge, so the learner has to change something', () => {
    for (const weather of [1.2, 1, 0.65]) {
      expect(simulateJuiceDay({ ...JUICE_START, weather, eco: false }).achieved).toBe(false);
    }
    const week = simulateJuiceWeek({ price: JUICE_START.price, stocks: JUICE_WEEK.map(() => JUICE_START.stock), eco: false });
    expect(week.achieved).toBe(false);
  });

  it('lets each day of the week have its own stock', () => {
    const stocks = [40, 30, 45, 20, 35];
    const week = simulateJuiceWeek({ price: 150, stocks, eco: false });
    expect(week.days.map(d => d.demand)).toEqual([38, 32, 45, 21, 37]);
    expect(week.days.map(d => d.leftover)).toEqual([2, 0, 0, 0, 0]);
    expect(week).toMatchObject({ totalStock: 170, totalLeftover: 2, lossRate: 1, achieved: true });
  });

  it('judges the week by the 20% loss rate, not by the one-day leftover rule', () => {
    const week = simulateJuiceWeek({ price: 150, stocks: [30, 30, 30, 30, 30], eco: false });
    expect(week).toMatchObject({ totalLeftover: 9, lossRate: 6, achieved: true });
    const outcome = describeJuiceOutcome(week, 'week');
    expect(outcome.facts).toEqual({ profit: true, leftover: false, soldout: true });
    expect(outcome.lines.join('')).not.toContain('こえた');
  });

  it('marks too much leftover with the rule of each scope', () => {
    const day = simulateJuiceDay({ price: 150, stock: 50, weather: 1.2, eco: false });
    expect(describeJuiceOutcome(day, 'day').facts).toEqual({ profit: false, leftover: true, soldout: false });
    const week = simulateJuiceWeek({ price: 150, stocks: [50, 50, 50, 50, 50], eco: false });
    expect(week.lossRate).toBeGreaterThan(20);
    expect(describeJuiceOutcome(week, 'week').facts.leftover).toBe(true);
  });
});
