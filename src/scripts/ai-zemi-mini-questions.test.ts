// ABOUTME: Checks the shape of the mini challenge pools (1分ひらめき・○×) and the quiz battle pool.
// ABOUTME: Pool sizes, unique choices, valid answers and answer positions spread across the choices.

import { describe, expect, it } from 'vitest';
import { CHALLENGE_BANK } from './ai-zemi-boot';
import { BATTLE_QUESTIONS } from './ai-zemi-phase3';

const sparkBand = (band: string) => CHALLENGE_BANK.filter(q => q.mode === 'spark' && q.band === band);
const marubatsu = CHALLENGE_BANK.filter(q => q.mode === 'marubatsu');

function spread(answers: number[], choiceCount: number) {
  const counts = Array.from({ length: choiceCount }, (_, i) => answers.filter(a => a === i).length);
  return Math.max(...counts) - Math.min(...counts);
}

describe('mini challenge pools', () => {
  it('has 15 spark questions for each grade band and 15 ○× questions', () => {
    expect(sparkBand('3-4')).toHaveLength(15);
    expect(sparkBand('5-6')).toHaveLength(15);
    expect(marubatsu).toHaveLength(15);
  });

  it('uses unique ids and valid, unique choices', () => {
    const ids = CHALLENGE_BANK.map(q => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const q of CHALLENGE_BANK) {
      expect(new Set(q.choices).size, q.id).toBe(q.choices.length);
      expect(q.answer, q.id).toBeGreaterThanOrEqual(0);
      expect(q.answer, q.id).toBeLessThan(q.choices.length);
      expect(q.hint.length, q.id).toBeGreaterThan(0);
      expect(q.explain.length, q.id).toBeGreaterThan(0);
    }
    for (const q of sparkBand('3-4').concat(sparkBand('5-6'))) expect(q.choices, q.id).toHaveLength(4);
  });

  it('spreads the answer positions so no position is a shortcut', () => {
    expect(spread(sparkBand('3-4').map(q => q.answer), 4)).toBeLessThanOrEqual(1);
    expect(spread(sparkBand('5-6').map(q => q.answer), 4)).toBeLessThanOrEqual(1);
    expect(spread(marubatsu.map(q => q.answer), 2)).toBeLessThanOrEqual(1);
  });
});

describe('quiz battle pool', () => {
  it('has 15 three-choice questions with unique questions and spread answers', () => {
    expect(BATTLE_QUESTIONS).toHaveLength(15);
    expect(new Set(BATTLE_QUESTIONS.map(q => q.q)).size).toBe(15);
    for (const q of BATTLE_QUESTIONS) {
      expect(q.choices).toHaveLength(3);
      expect(new Set(q.choices).size).toBe(3);
    }
    expect(spread(BATTLE_QUESTIONS.map(q => q.answer), 3)).toBeLessThanOrEqual(1);
  });
});
