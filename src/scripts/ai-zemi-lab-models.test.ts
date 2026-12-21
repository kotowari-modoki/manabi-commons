// ABOUTME: Tests the simplified town-systems and changing-quantity lab models.
// ABOUTME: Keeps the numbers children see small, whole and consistent with the clear rules.

import { describe, expect, it } from 'vitest';
import {
  PATTERN_SCENES, TOWN_LANDFILL_LONGEST_YEARS, checkPatternRule, patternValue, ruleValue, simulateTownSystems,
} from './ai-zemi-lab-models';

describe('town systems lab', () => {
  it('sends enough water on a usual day even when no family saves water', () => {
    const run = simulateTownSystems({ savers: 0, sorters: 0, season: 'usual' });
    expect(run.water).toEqual({ supply: 100, used: 100, short: 0, cleanedToRiver: 100 });
  });

  it('needs at least 7 of 10 families saving water in a dry summer', () => {
    expect(simulateTownSystems({ savers: 6, sorters: 10, season: 'dry' }).water)
      .toMatchObject({ supply: 80, used: 82, short: 2 });
    expect(simulateTownSystems({ savers: 7, sorters: 10, season: 'dry' }).water)
      .toMatchObject({ used: 79, short: 0 });
  });

  it('turns sorted waste into resources and makes the landfill last longer', () => {
    expect(simulateTownSystems({ savers: 0, sorters: 0, season: 'usual' }).waste)
      .toEqual({ burned: 100, recycled: 0, landfillPerYear: 50, landfillYears: 10 });
    expect(simulateTownSystems({ savers: 0, sorters: 10, season: 'usual' }).waste)
      .toEqual({ burned: 60, recycled: 40, landfillPerYear: 30, landfillYears: 18 });
    expect(simulateTownSystems({ savers: 0, sorters: 6, season: 'usual' }).waste.landfillYears).toBe(14);
    expect(simulateTownSystems({ savers: 0, sorters: 7, season: 'usual' }).waste.landfillYears).toBe(15);
    expect(TOWN_LANDFILL_LONGEST_YEARS).toBe(18);
  });

  it('fills the landfill in step with the burned bags, so sorting cuts both by the same share', () => {
    for (let sorters = 0; sorters <= 10; sorters++) {
      const { waste } = simulateTownSystems({ savers: 0, sorters, season: 'usual' });
      expect(waste.landfillPerYear * 2).toBe(waste.burned);
    }
  });

  it('clears only when a dry summer has no shortage and the landfill lasts 15 years', () => {
    expect(simulateTownSystems({ savers: 7, sorters: 7, season: 'dry' }).cleared).toBe(true);
    expect(simulateTownSystems({ savers: 10, sorters: 6, season: 'dry' }).cleared).toBe(false);
    expect(simulateTownSystems({ savers: 6, sorters: 10, season: 'dry' }).cleared).toBe(false);
    expect(simulateTownSystems({ savers: 10, sorters: 10, season: 'usual' }).cleared).toBe(false);
  });

  it('keeps family counts inside 0 to 10', () => {
    expect(simulateTownSystems({ savers: 15, sorters: -3, season: 'usual' }))
      .toEqual(simulateTownSystems({ savers: 10, sorters: 0, season: 'usual' }));
  });
});

describe('pattern discovery lab', () => {
  it('counts matchsticks for squares in a row and water depth over time', () => {
    expect([1, 2, 3, 4].map(n => patternValue('matches', n))).toEqual([4, 7, 10, 13]);
    expect([1, 2, 3, 4].map(n => patternValue('water', n))).toEqual([2, 4, 6, 8]);
  });

  it('offers rules that agree on one row so a single row cannot decide', () => {
    expect(PATTERN_SCENES.matches.rules.map(r => ruleValue(r.id, 1))).toEqual([4, 4, 4]);
    expect(PATTERN_SCENES.water.rules.map(r => ruleValue(r.id, 2)).filter(v => v === 4)).toHaveLength(2);
  });

  it('asks for at least three different rows before judging', () => {
    expect(checkPatternRule('matches', [1, 1, 2], 'times3plus1', false).status).toBe('need-more');
    expect(checkPatternRule('matches', [1, 2, 3], 'times3plus1', false).status).toBe('correct');
  });

  it('shows a row from the table that breaks a wrong rule', () => {
    expect(checkPatternRule('matches', [1, 3, 2], 'times4', false))
      .toEqual({ status: 'rule-wrong', row: { n: 2, actual: 7, predicted: 8 } });
    expect(checkPatternRule('water', [2, 3, 5], 'plus2', true))
      .toEqual({ status: 'rule-wrong', row: { n: 3, actual: 6, predicted: 5 } });
  });

  it('separates proportional water depth from the matchstick pattern', () => {
    expect(PATTERN_SCENES.water.proportional).toBe(true);
    expect(PATTERN_SCENES.matches.proportional).toBe(false);
    expect(patternValue('water', 4)).toBe(2 * patternValue('water', 2));
    expect(patternValue('matches', 4)).not.toBe(2 * patternValue('matches', 2));
    expect(checkPatternRule('water', [1, 2, 3], 'times2', false).status).toBe('proportion-wrong');
    expect(checkPatternRule('matches', [1, 2, 3], 'times3plus1', true).status).toBe('proportion-wrong');
    expect(checkPatternRule('water', [1, 2, 3], 'times2', true).status).toBe('correct');
  });

  it('rejects a rule from the other scene', () => {
    expect(checkPatternRule('water', [1, 2, 3], 'times3plus1', true).status).toBe('rule-wrong');
  });
});
