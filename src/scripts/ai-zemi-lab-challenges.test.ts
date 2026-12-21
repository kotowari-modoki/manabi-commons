// ABOUTME: Tests the second challenge of each Day 3 lab and how its progress is stored.
// ABOUTME: Brute-forces every slider setting so the clear conditions match what children can reach.

import { describe, expect, it } from 'vitest';
import {
  ECOSYSTEM_LONG_RUN_TURNS, GARDEN_SECOND_FENCE, checkEcoPowerAllWeather, gardenHeightRange, gardenWithFence, checkEcosystemDryDays, checkGardenSecond, checkLeverTwoHooks, labMissionId,
} from './ai-zemi-lab-challenges';

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('labMissionId', () => {
  it('keeps the first challenge on the old mission and stores the second separately', () => {
    expect(labMissionId('garden', 1)).toBe('garden');
    expect(labMissionId('garden', 2)).toBe('garden-2');
    expect(labMissionId('eco-power', 2)).toBe('eco-power-2');
  });
});

describe('garden second challenge (fence 24 m)', () => {
  it('clears only with a 6 m square, the largest area for a 24 m fence', () => {
    expect(GARDEN_SECOND_FENCE).toBe(24);
    const cleared = range(1, 9).flatMap(h => range(1, 9).map(w => [h, w] as const))
      .filter(([h, w]) => checkGardenSecond(h, w).cleared);
    expect(cleared).toEqual([[6, 6]]);
    expect(checkGardenSecond(6, 6)).toMatchObject({ perimeter: 24, area: 36 });
    expect(checkGardenSecond(5, 7)).toMatchObject({ perimeter: 24, area: 35, cleared: false });
  });
});

describe('garden with a fixed fence', () => {
  it('keeps the fence length fixed, so only the shape can change', () => {
    expect(gardenHeightRange(1)).toEqual({ min: 1, max: 9 });
    expect(gardenHeightRange(2)).toEqual({ min: 3, max: 9 });
    for (const challenge of [1, 2] as const) {
      const { min, max } = gardenHeightRange(challenge);
      for (const height of range(min, max)) {
        expect(gardenWithFence(challenge, height).perimeter).toBe(challenge === 2 ? 24 : 20);
      }
    }
    expect(gardenWithFence(1, 2)).toMatchObject({ height: 2, width: 8, area: 16, cleared: false });
  });

  it('clears only with the square, which has the largest area for the fence', () => {
    for (const challenge of [1, 2] as const) {
      const { min, max } = gardenHeightRange(challenge);
      const runs = range(min, max).map(h => gardenWithFence(challenge, h));
      const best = Math.max(...runs.map(r => r.area));
      expect(runs.filter(r => r.cleared)).toEqual(runs.filter(r => r.area === best));
      expect(runs.filter(r => r.cleared).map(r => [r.height, r.width])).toEqual(challenge === 1 ? [[5, 5]] : [[6, 6]]);
    }
  });

  it('keeps a height outside the range inside it', () => {
    expect(gardenWithFence(2, 1)).toMatchObject({ height: 3, width: 9 });
    expect(gardenWithFence(1, 12)).toMatchObject({ height: 9, width: 1 });
  });
});

describe('lever second challenge (two hooks on the right)', () => {
  it('balances when the sum of weight × distance on the right equals 3 × 2 on the left', () => {
    expect(checkLeverTwoHooks({ weights: 1, arm: 2, weights2: 1, arm2: 4 })).toMatchObject({ left: 6, right: 6, down: 'level', cleared: true });
    expect(checkLeverTwoHooks({ weights: 2, arm: 1, weights2: 1, arm2: 4 })).toMatchObject({ right: 6, cleared: true });
    expect(checkLeverTwoHooks({ weights: 1, arm: 1, weights2: 1, arm2: 4 })).toMatchObject({ right: 5, down: 'left', cleared: false });
    expect(checkLeverTwoHooks({ weights: 2, arm: 2, weights2: 1, arm2: 3 })).toMatchObject({ right: 7, down: 'right', cleared: false });
  });

  it('does not count two hooks at the same mark as two places', () => {
    const run = checkLeverTwoHooks({ weights: 1, arm: 3, weights2: 1, arm2: 3 });
    expect(run).toMatchObject({ right: 6, down: 'level', samePlace: true, cleared: false });
  });

  it('has several reachable answers with the sliders (1–4 weights, marks 1–6)', () => {
    const answers = range(1, 4).flatMap(w => range(1, 6).flatMap(a => range(1, 4).flatMap(w2 => range(1, 6)
      .filter(a2 => checkLeverTwoHooks({ weights: w, arm: a, weights2: w2, arm2: a2 }).cleared)
      .map(a2 => `${w}@${a}+${w2}@${a2}`))));
    expect(answers.length).toBeGreaterThan(4);
    for (const answer of answers) {
      const [[w, a], [w2, a2]] = answer.split('+').map(s => s.split('@').map(Number));
      expect(w * a + w2 * a2).toBe(6);
      expect(a).not.toBe(a2);
    }
  });
});

describe('eco-power second challenge (one plan for three kinds of weather)', () => {
  it('runs the same plan on sunny, windy and cloudy days', () => {
    const run = checkEcoPowerAllWeather({ panels: 3, turbines: 1, capacity: 0 });
    expect(run.days.map(d => d.weather)).toEqual(['sunny', 'windy', 'cloudy']);
    expect(run.cleared).toBe(false);
  });

  it('can be cleared within the budget, but only by a few plans', () => {
    const plans = range(0, 6).flatMap(p => range(0, 4).flatMap(t => range(0, 12)
      .filter(c => checkEcoPowerAllWeather({ panels: p, turbines: t, capacity: c }).cleared)
      .map(c => `${p}-${t}-${c}`)));
    expect(plans).toEqual(['2-2-5', '2-2-6']);
    const best = checkEcoPowerAllWeather({ panels: 2, turbines: 2, capacity: 5 });
    expect(best.cost).toBe(27);
    expect(best.days.every(d => d.unmet === 0)).toBe(true);
  });
});

describe('ecosystem second challenge (days with little rain)', () => {
  it('always uses the dry rain setting and clears only when the island lasts and keeps changing', () => {
    expect(checkEcosystemDryDays({ grass: 30, rabbits: 6, foxes: 2 }).cleared).toBe(false);
    // Clears with ordinary rain, but with little rain the grass runs out and the foxes disappear.
    expect(checkEcosystemDryDays({ grass: 30, rabbits: 10, foxes: 3 })).toMatchObject({ cleared: false, firstZero: { kind: 'grass' } });
    const run = checkEcosystemDryDays({ grass: 30, rabbits: 16, foxes: 8 });
    expect(run).toMatchObject({ cleared: true, survived: true, changed: true, lastsLongRun: true });
    expect(run.history).toHaveLength(21);
  });

  it('checks a longer run so a slow extinction cannot clear', () => {
    expect(ECOSYSTEM_LONG_RUN_TURNS).toBeGreaterThanOrEqual(60);
    for (const grass of range(0, 40)) for (const rabbits of range(0, 16)) for (const foxes of range(0, 8)) {
      const run = checkEcosystemDryDays({ grass, rabbits, foxes });
      if (run.cleared) expect(run.lastsLongRun).toBe(true);
      expect(run.cleared).toBe(run.cleared && run.survived && run.changed && run.lastsLongRun);
    }
  });
});
