// ABOUTME: Unit tests for the base-lab experiments: magnets, overlapping mirror light, and pendulum timing.
// ABOUTME: Checks textbook-consistent outcomes, fair-test feedback, and which experiments each base level unlocks.

import { describe, expect, it } from 'vitest';
import {
  BASE_LAB_EXPERIMENTS,
  changedPendulumConditions,
  checkHiddenPoleGuess,
  magnetMeeting,
  mirrorLight,
  pendulumTenSwings,
  unlockedExperiments,
} from './ai-zemi-base-lab-logic';

describe('magnetMeeting', () => {
  it('repels when the same poles face each other', () => {
    expect(magnetMeeting('N', 'N')).toBe('repel');
    expect(magnetMeeting('S', 'S')).toBe('repel');
  });

  it('attracts when different poles face each other', () => {
    expect(magnetMeeting('N', 'S')).toBe('attract');
    expect(magnetMeeting('S', 'N')).toBe('attract');
  });
});

describe('checkHiddenPoleGuess', () => {
  it('accepts the guess only when it matches the hidden pole', () => {
    expect(checkHiddenPoleGuess('S', 'S')).toBe(true);
    expect(checkHiddenPoleGuess('S', 'N')).toBe(false);
  });
});

describe('mirrorLight', () => {
  it('matches the grade 3 example record for one and two mirrors', () => {
    expect(mirrorLight(1).riseAfter3Min).toBe(2);
    expect(mirrorLight(2).riseAfter3Min).toBe(5);
  });

  it('gets brighter and warmer as more mirror light overlaps', () => {
    const levels = [0, 1, 2, 3].map(mirrorLight);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i].brightness).toBeGreaterThan(levels[i - 1].brightness);
      expect(levels[i].riseAfter3Min).toBeGreaterThan(levels[i - 1].riseAfter3Min);
    }
    expect(levels[0].riseAfter3Min).toBe(0);
  });

  it('clamps the mirror count to 0..3', () => {
    expect(mirrorLight(-2)).toEqual(mirrorLight(0));
    expect(mirrorLight(9)).toEqual(mirrorLight(3));
  });
});

describe('pendulumTenSwings', () => {
  it('matches the grade 5 example record for 25 cm and 50 cm', () => {
    expect(pendulumTenSwings({ lengthCm: 25, weightG: 10, angleDeg: 10 })).toBeCloseTo(10.0, 1);
    expect(pendulumTenSwings({ lengthCm: 50, weightG: 10, angleDeg: 10 })).toBeCloseTo(14.2, 1);
  });

  it('depends on length but not on weight or small starting angles', () => {
    const base = pendulumTenSwings({ lengthCm: 25, weightG: 10, angleDeg: 10 });
    expect(pendulumTenSwings({ lengthCm: 25, weightG: 30, angleDeg: 10 })).toBe(base);
    expect(pendulumTenSwings({ lengthCm: 25, weightG: 10, angleDeg: 20 })).toBe(base);
    expect(pendulumTenSwings({ lengthCm: 100, weightG: 10, angleDeg: 10 })).toBeGreaterThan(base);
  });
});

describe('changedPendulumConditions', () => {
  it('lists every condition that differs from the previous trial', () => {
    const prev = { lengthCm: 25, weightG: 10, angleDeg: 10 };
    expect(changedPendulumConditions(prev, { lengthCm: 25, weightG: 10, angleDeg: 10 })).toEqual([]);
    expect(changedPendulumConditions(prev, { lengthCm: 50, weightG: 10, angleDeg: 10 })).toEqual(['長さ']);
    expect(changedPendulumConditions(prev, { lengthCm: 50, weightG: 20, angleDeg: 10 })).toEqual(['長さ', '重さ']);
  });
});

describe('unlockedExperiments', () => {
  it('opens only the magnet trial before the research lab level', () => {
    expect(unlockedExperiments(1)).toEqual(['magnet']);
    expect(unlockedExperiments(2)).toEqual(['magnet']);
  });

  it('opens magnets, light, and pendulum from Lv.3', () => {
    expect(unlockedExperiments(3)).toEqual(['magnet', 'light', 'pendulum']);
    expect(unlockedExperiments(5)).toEqual(['magnet', 'light', 'pendulum']);
  });

  it('describes every experiment with a takeaway and a textbook link', () => {
    for (const exp of BASE_LAB_EXPERIMENTS) {
      expect(exp.takeaway.length).toBeGreaterThan(0);
      expect(exp.textbookHref).toMatch(/^\/manabi-commons\/science\//);
    }
  });
});
