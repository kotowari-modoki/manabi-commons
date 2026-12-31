// ABOUTME: Unit tests for the base-lab experiments: magnets, overlapping mirror light, and pendulum timing.
// ABOUTME: Checks textbook-consistent outcomes, fair-test feedback, and which experiments each base level unlocks.

import { describe, expect, it } from 'vitest';
import {
  BASE_LAB_EXPERIMENTS,
  LIGHT_RIG,
  MAGNET_LEN,
  MIRROR_STEPS,
  TABLE_HALF,
  changedPendulumConditions,
  checkHiddenPoleGuess,
  compareTenSwingTimes,
  guessMystery,
  magnetGap,
  magnetMeeting,
  magnetsAtGap,
  mirrorLight,
  pendulumFeedback,
  pendulumTenSwings,
  pickNearest,
  probeMystery,
  reflect,
  settleMagnets,
  simulateTenSwings,
  startMystery,
  startSwing,
  stepSwing,
  traceMirror,
  unlockedExperiments,
  MOON_RIG,
  MOON_SPOTS,
  clipsLifted,
  electroFeedback,
  electroPole,
  liftAt,
  LIFT_SECONDS,
  litDiscPath,
  moonBallAt,
  moonView,
  type ElectroSetup,
  type V3,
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
  });

  it('adds the moon model at Lv.4 and the electromagnet at Lv.5', () => {
    expect(unlockedExperiments(4)).toEqual(['magnet', 'light', 'pendulum', 'moon']);
    expect(unlockedExperiments(5)).toEqual(['magnet', 'light', 'pendulum', 'moon', 'electro']);
  });

  it('describes every experiment with a takeaway and a textbook link', () => {
    for (const exp of BASE_LAB_EXPERIMENTS) {
      expect(exp.takeaway.length).toBeGreaterThan(0);
      expect(exp.textbookHref).toMatch(/^\/science\//);
    }
  });
});

describe('hidden-pole challenge', () => {
  const always = (value: number) => () => value;

  it('asks the child to bring a pole close before answering', () => {
    const state = startMystery(always(0.1));
    const { verdict, state: next } = guessMystery(state, state.hidden, always(0.1));
    expect(verdict).toBe('need-probe');
    expect(next.solved).toBe(false);
  });

  it('solves when the first answer after a probe is right', () => {
    let state = startMystery(always(0.9));
    expect(state.hidden).toBe('S');
    const probe = probeMystery(state, 'N');
    expect(probe.outcome).toBe('attract');
    state = probe.state;
    const { verdict, state: next } = guessMystery(state, 'S', always(0.9));
    expect(verdict).toBe('correct');
    expect(next.solved).toBe(true);
  });

  it('does not advance when both answers are pressed one after the other', () => {
    let state = startMystery(always(0.1));
    state = probeMystery(state, 'S').state;
    const wrong = state.hidden === 'N' ? 'S' : 'N';
    const first = guessMystery(state, wrong, always(0.1));
    expect(first.verdict).toBe('wrong');
    const second = guessMystery(first.state, state.hidden, always(0.1));
    expect(second.verdict).toBe('need-probe');
    expect(second.state.solved).toBe(false);
  });

  it('re-tapes the end after a wrong answer so it must be probed again', () => {
    let state = startMystery(always(0.1));
    state = probeMystery(state, 'N').state;
    const { state: next } = guessMystery(state, 'S', always(0.9));
    expect(next.hidden).toBe('S');
    expect(next.probes).toEqual([]);
  });
});

describe('compareTenSwingTimes', () => {
  it('reports exactly equal times as unchanged, not "almost"', () => {
    expect(compareTenSwingTimes(10.0, 10.0)).toBe('same');
  });

  it('reports a small difference as almost the same', () => {
    expect(compareTenSwingTimes(10.0, 10.1)).toBe('almost-same');
  });

  it('reports a clear difference as changed', () => {
    expect(compareTenSwingTimes(10.0, 14.2)).toBe('changed');
  });
});

describe('pendulumFeedback', () => {
  const base = { lengthCm: 25, weightG: 10, angleDeg: 10 };

  it('says the time did not change when only the weight changed', () => {
    const prev = { setup: base, time: pendulumTenSwings(base) };
    const next = { ...base, weightG: 30 };
    const fb = pendulumFeedback(prev, next, pendulumTenSwings(next));
    expect(fb.fairTest).toEqual({ condition: '重さ', changed: false });
    expect(fb.message).toContain('変わらなかった');
    expect(fb.message).not.toContain('ほとんど');
  });

  it('says the time changed when only the length changed', () => {
    const prev = { setup: base, time: pendulumTenSwings(base) };
    const next = { ...base, lengthCm: 100 };
    const fb = pendulumFeedback(prev, next, pendulumTenSwings(next));
    expect(fb.fairTest).toEqual({ condition: '長さ', changed: true });
    expect(fb.message).toContain('変わった');
  });

  it('refuses to decide when two conditions changed at once', () => {
    const prev = { setup: base, time: pendulumTenSwings(base) };
    const next = { ...base, lengthCm: 50, weightG: 20 };
    const fb = pendulumFeedback(prev, next, pendulumTenSwings(next));
    expect(fb.fairTest).toBeUndefined();
    expect(fb.message).toContain('決められない');
  });

  it('asks for one change when nothing changed or on the first trial', () => {
    expect(pendulumFeedback({ setup: base, time: 10 }, base, 10).message).toContain('前と同じ条件');
    expect(pendulumFeedback(null, base, 10).message).toContain('1つだけ変えて');
  });
});

describe('time-stepped pendulum', () => {
  it('takes as long for 10 swings as the small-swing formula', () => {
    for (const lengthCm of [25, 50, 75, 100]) {
      const setup = { lengthCm, weightG: 10, angleDeg: 15 };
      expect(Math.abs(simulateTenSwings(setup) - pendulumTenSwings(setup))).toBeLessThan(0.05);
    }
  });

  it('ignores the weight and small starting angles', () => {
    const a = simulateTenSwings({ lengthCm: 50, weightG: 10, angleDeg: 10 });
    expect(simulateTenSwings({ lengthCm: 50, weightG: 30, angleDeg: 10 })).toBeCloseTo(a, 6);
    expect(simulateTenSwings({ lengthCm: 50, weightG: 10, angleDeg: 20 })).toBeCloseTo(a, 6);
  });

  it('swings between both sides without growing', () => {
    const setup = { lengthCm: 50, weightG: 10, angleDeg: 20 };
    let state = startSwing(setup);
    let min = state.angle;
    let max = state.angle;
    for (let i = 0; i < 600; i += 1) {
      state = stepSwing(state, setup, 1 / 60);
      min = Math.min(min, state.angle);
      max = Math.max(max, state.angle);
    }
    const amp = (20 * Math.PI) / 180;
    expect(max).toBeLessThanOrEqual(amp * 1.01);
    expect(min).toBeLessThan(-amp * 0.98);
    expect(state.swings).toBeGreaterThan(0);
  });
});

describe('magnets on the table', () => {
  it('slides attracting magnets together until they touch', () => {
    const end = settleMagnets(magnetsAtGap(0.3), 'attract');
    expect(magnetGap(end)).toBeCloseTo(0, 5);
  });

  it('pushes repelling magnets apart', () => {
    const end = settleMagnets(magnetsAtGap(0.3), 'repel');
    expect(magnetGap(end)).toBeGreaterThan(0.6);
    expect(end.right + MAGNET_LEN / 2).toBeLessThanOrEqual(TABLE_HALF + 1e-9);
  });

  it('moves both magnets equally, so their middle stays put', () => {
    const end = settleMagnets(magnetsAtGap(0.3), 'attract');
    expect(end.left + end.right).toBeCloseTo(0, 5);
  });

  it('does not move magnets that are placed far apart', () => {
    const start = magnetsAtGap(1.0);
    const end = settleMagnets(start, 'attract');
    expect(magnetGap(end)).toBeCloseTo(1.0, 5);
  });
});

describe('mirror light rig', () => {
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  it('reflects with equal angles on both sides of the mirror', () => {
    const n: V3 = [0, 1, 0];
    const d: V3 = [0.6, -0.8, 0];
    const r = reflect(d, n);
    expect(r[0]).toBeCloseTo(0.6, 6);
    expect(r[1]).toBeCloseTo(0.8, 6);
    expect(dot(r, n)).toBeCloseTo(-dot(d, n), 6);
  });

  it('lights the board only when a mirror is turned to its aiming step', () => {
    LIGHT_RIG.mirrors.forEach((mirror, i) => {
      for (let step = 0; step < MIRROR_STEPS; step += 1) {
        const trace = traceMirror(i, step);
        expect(Boolean(trace.hit)).toBe(step === mirror.aimStep);
      }
    });
  });

  it('starts with every mirror turned away from the board', () => {
    LIGHT_RIG.mirrors.forEach((mirror, i) => {
      expect(traceMirror(i, mirror.startStep).hit).toBeNull();
    });
  });
});

describe('pickNearest', () => {
  const points = [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 100, y: 0 },
  ];

  it('returns the closest point within reach', () => {
    expect(pickNearest(points, 90, 10, 40)).toBe('b');
  });

  it('returns null when nothing is close enough', () => {
    expect(pickNearest(points, 50, 80, 40)).toBeNull();
  });
});

describe('moon model', () => {
  const minus = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v - b[i]);
  const dot = (a: readonly number[], b: readonly number[]) => a.reduce((t, v, i) => t + v * b[i], 0);

  // Counts the points of the ball that face the eye and are lit, straight from the 3D positions.
  function seen(spot: number) {
    const toEye = minus(MOON_RIG.eye, moonBallAt(spot)).map((v) => v / MOON_RIG.reach);
    // The observer's right when looking at the ball: look × up.
    const right = [toEye[2], 0, -toEye[0]];
    let facing = 0, lit = 0, litRight = 0;
    for (let i = 0; i < 4000; i += 1) {
      const y = 1 - (2 * (i + 0.5)) / 4000, a = i * 2.399963, r = Math.sqrt(1 - y * y);
      const n = [Math.cos(a) * r, y, Math.sin(a) * r];
      const share = dot(n, toEye);
      if (share <= 0) continue;
      facing += share;
      if (dot(n, MOON_RIG.toLamp) <= 0) continue;
      lit += share;
      if (dot(n, right) > 0) litRight += share;
    }
    return { fraction: lit / facing, rightShare: lit ? litRight / lit : 0 };
  }

  it('names the same shape that the 3D ball shows from the eye', () => {
    for (let spot = 0; spot < MOON_SPOTS; spot += 1) {
      const view = moonView(spot), real = seen(spot);
      expect(Math.abs(real.fraction - view.fraction), `spot ${spot}`).toBeLessThan(0.03);
      if (view.litSide === 'right') expect(real.rightShare).toBeGreaterThan(0.55);
      if (view.litSide === 'left') expect(real.rightShare).toBeLessThan(0.45);
    }
  });

  it('follows the textbook: thin near the lamp, half at a right angle, full with the lamp behind', () => {
    expect([0, 1, 2, 3, 4].map((s) => moonView(s).look)).toEqual(['none', 'thin', 'half', 'most', 'full']);
    expect(moonView(6).look).toBe('half');
  });

  it('keeps the ball above the head shadow behind the observer', () => {
    expect(moonBallAt(4)[1] - MOON_RIG.ballRadius).toBeGreaterThan(MOON_RIG.eye[1]);
  });

  it('draws the lit part on the named side', () => {
    expect(litDiscPath(moonView(0), 10)).toBe('');
    expect(litDiscPath(moonView(1), 10)).toBe('M0 -10A10 10 0 0 1 0 10A7.07 10 0 0 0 0 -10Z');
    expect(litDiscPath(moonView(3), 10)).toBe('M0 -10A10 10 0 0 1 0 10A7.07 10 0 0 1 0 -10Z');
    expect(litDiscPath(moonView(7), 10)).toBe('M0 -10A10 10 0 0 0 0 10A7.07 10 0 0 1 0 -10Z');
  });
});

describe('electromagnet', () => {
  const base: ElectroSetup = { turns: 50, amps: 0.2, reversed: false };

  it('uses the textbook records and never lets the battery direction change the count', () => {
    expect(clipsLifted(base)).toEqual([3, 4, 3]);
    expect(clipsLifted({ ...base, amps: 0.4 })).toEqual([7, 6, 7]);
    expect(clipsLifted({ ...base, turns: 100 })).toEqual([6, 7, 6]);
    expect(clipsLifted({ ...base, reversed: true })).toEqual(clipsLifted(base));
  });

  it('swaps the pole of ア when the battery is reversed', () => {
    expect(electroPole(base)).toBe('S');
    expect(electroPole({ ...base, reversed: true })).toBe('N');
  });

  it('accepts only one changed condition as a fair test', () => {
    expect(electroFeedback(null, base).fairTest).toBeUndefined();
    expect(electroFeedback(base, base).fairTest).toBeUndefined();
    expect(electroFeedback(base, { turns: 100, amps: 0.4, reversed: false }).fairTest).toBeUndefined();
    const turns = electroFeedback(base, { ...base, turns: 100 });
    expect(turns.fairTest).toBe('まき数');
    expect(turns.message).toContain('ふえた');
    const battery = electroFeedback(base, { ...base, reversed: true });
    expect(battery.message).toContain('変わらなかった');
    expect(battery.message).toContain('S極からN極');
  });

  it('starts raised, dips into the clips with the current on, and ends raised', () => {
    expect(liftAt(0).down).toBe(0);
    expect(liftAt(0.6)).toEqual({ down: 1, on: true, holding: true });
    expect(liftAt(LIFT_SECONDS).down).toBe(0);
  });
});
