// ABOUTME: 気体モデル（温度・力積・P-V-T の関係・再現性）を数値で確かめるユニットテストです。
// ABOUTME: 種・時間刻み・測定時間・許容する差を各テストの中に書き、同じ結果をいつでも再現できるようにします。
import { describe, expect, it } from 'vitest';
import {
  BASE,
  DT,
  THERMAL_SPEED,
  TEMPERATURE,
  VOLUME,
  createParticles,
  emptyTally,
  gasConditions,
  maxwellShare,
  meanSquareSpeed,
  pressureSpread,
  sampleFromTally,
  speedHistogram,
  SPEED_BIN_WIDTH,
  SPEED_BINS,
  stepParticles,
  theoryPressure,
} from './gas-model';

function measure(conditions: Partial<typeof BASE>, seconds: number, seed = 20261223) {
  const c = gasConditions({ ...BASE, ...conditions });
  const p = createParticles(c.count, seed, c.distribution);
  const tally = emptyTally();
  const steps = Math.round(seconds / DT);
  stepParticles(p, c, steps, tally);
  return sampleFromTally(tally, c, meanSquareSpeed(p));
}

describe('初期状態', () => {
  it('同じ種なら同じ粒、ちがう種ならちがう粒になる', () => {
    expect(createParticles(100, 7).state).toEqual(createParticles(100, 7).state);
    expect(createParticles(100, 7).state).not.toEqual(createParticles(100, 8).state);
  });

  it('粒はすべて入れ物の中から始まる', () => {
    const { state, count } = createParticles(5000, 1);
    for (let i = 0; i < count; i++) {
      expect(state[i * 4]).toBeGreaterThanOrEqual(0);
      expect(state[i * 4]).toBeLessThanOrEqual(1);
      expect(state[i * 4 + 1]).toBeGreaterThanOrEqual(0);
      expect(state[i * 4 + 1]).toBeLessThanOrEqual(1);
    }
  });

  it('速度の一方向の成分は、平均0・分散1の正規分布に従う（4次のモーメントは3）', () => {
    const { state, count } = createParticles(50_000, 3);
    let m1 = 0, m2 = 0, m4 = 0;
    for (let i = 0; i < count; i++) {
      const v = state[i * 4 + 2];
      m1 += v / count; m2 += v ** 2 / count; m4 += v ** 4 / count;
    }
    expect(Math.abs(m1)).toBeLessThan(0.02);
    expect(Math.abs(m2 - 1)).toBeLessThan(0.02);
    expect(Math.abs(m4 - 3)).toBeLessThan(0.15);
  });

  it('粒が少なくても、二乗平均が温度の決まりとぴったり合うようにそろえる', () => {
    for (const count of [2, 50, 400]) expect(meanSquareSpeed(createParticles(count, 5))).toBeCloseTo(2, 4);
  });
});

describe('温度と平均の運動エネルギー', () => {
  it('平均の運動エネルギーは絶対温度に比例する', () => {
    const at = (temperature: number) => measure({ temperature }, 0.5).energy;
    expect(at(300)).toBeCloseTo(1, 4);
    expect(at(600)).toBeCloseTo(2, 4);
    expect(at(150)).toBeCloseTo(0.5, 4);
  });

  it('かべではね返っても運動エネルギーは変わらない（600秒ぶん）', () => {
    const p = createParticles(400, 11);
    stepParticles(p, gasConditions(BASE), 72_000, emptyTally());
    expect(meanSquareSpeed(p)).toBeCloseTo(2, 4);
  });
});

describe('かべに伝わる力積', () => {
  it('一つの粒が往復するとき、力積と回数が手計算と合う', () => {
    const c = gasConditions({ ...BASE, count: 1 });
    // 横向きだけに動く粒。10秒で進む道のり ÷ 横はば が、かべに当たる回数になる。
    const p = { count: 1, state: new Float32Array([0.5, 0.5, 1, 0]), marks: new Float32Array(4) };
    const tally = emptyTally();
    stepParticles(p, c, Math.round(10 / DT), tally);
    const hits = Math.floor((10 * THERMAL_SPEED) / c.width + 0.5);
    expect(tally.hits).toBe(hits);
    expect(tally.impulseX).toBeCloseTo(2 * THERMAL_SPEED * hits, 5);
    expect(tally.impulseY).toBe(0);
  });

  it('粒は極端な条件でも入れ物の外へ出ない', () => {
    const c = gasConditions({ ...BASE, temperature: TEMPERATURE.max, volume: VOLUME.min, count: 5000 });
    const p = createParticles(c.count, 13);
    stepParticles(p, c, 2400, emptyTally());
    for (let i = 0; i < c.count; i++) {
      expect(p.state[i * 4]).toBeGreaterThanOrEqual(0);
      expect(p.state[i * 4]).toBeLessThanOrEqual(1);
      expect(p.state[i * 4 + 1]).toBeGreaterThanOrEqual(0);
      expect(p.state[i * 4 + 1]).toBeLessThanOrEqual(1);
    }
  });
});

describe('P・V・T の関係（はかった値と理論値）', () => {
  // 種 20261223、粒 4000、時間刻み 1/120 秒、測定 40 秒、許容する差 3%。
  it.each([
    [300, 1], [600, 1], [150, 1], [300, 0.5], [300, 1.5], [600, 0.5],
  ])('%d K・大きさ %d で、はかった圧力が N T / V と 3%% 以内で合う', (temperature, volume) => {
    const conditions = { ...BASE, temperature, volume, count: 4000 };
    const theory = theoryPressure(conditions);
    expect(Math.abs(measure(conditions, 40).pressure / theory - 1)).toBeLessThan(0.03);
  });

  it('理論値は、基準の条件で1、大きさ半分で2、温度2倍で2になる', () => {
    expect(theoryPressure(BASE)).toBe(1);
    expect(theoryPressure({ ...BASE, volume: 0.5 })).toBe(2);
    expect(theoryPressure({ ...BASE, temperature: 600 })).toBe(2);
    expect(theoryPressure({ ...BASE, count: BASE.count * 2 })).toBe(2);
  });

  it('温度を2倍にすると、当たる回数は約1.41倍にしかならないが、圧力は約2倍になる', () => {
    const cold = measure({ temperature: 300, count: 4000 }, 40);
    const hot = measure({ temperature: 600, count: 4000 }, 40);
    expect(hot.hitsPerSecond / cold.hitsPerSecond).toBeCloseTo(Math.SQRT2, 1);
    expect(hot.pressure / cold.pressure).toBeGreaterThan(1.9);
    expect(hot.pressure / cold.pressure).toBeLessThan(2.1);
  });

  /** 0.5秒ごとの圧力を80回はかったときの、標準偏差 ÷ 平均 */
  const spread = (conditions: Partial<typeof BASE>) => {
    const c = gasConditions({ ...BASE, ...conditions });
    const p = createParticles(c.count, 17, c.distribution);
    const values = Array.from({ length: 80 }, () => {
      const tally = emptyTally();
      stepParticles(p, c, 60, tally);
      return sampleFromTally(tally, c, 2).pressure;
    });
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) / mean;
  };

  // 80回の標準偏差の推定誤差は約8%。粒の往復による相関もあるので、許容する差は30%とする。
  it.each([
    { count: 400 }, { count: 4000 }, { count: 4000, volume: 0.5 }, { count: 4000, distribution: 'single' as const },
  ])('0.5秒ごとの圧力のばらつきは、独立な衝突とみなした見積もりに近い %o', (conditions) => {
    const expected = pressureSpread(gasConditions({ ...BASE, ...conditions }), 0.5);
    expect(Math.abs(spread(conditions) / expected - 1)).toBeLessThan(0.3);
  });

  it('ばらつきの見積もりは、粒を100倍にすると10分の1になる', () => {
    const at = (count: number) => pressureSpread(gasConditions({ ...BASE, count }), 0.5);
    expect(at(400) / at(40_000)).toBeCloseTo(10, 6);
  });
});

describe('速さの分布', () => {
  it('マクスウェル分布から作った粒は、理論の割合と合う', () => {
    const count = 50_000;
    const bins = speedHistogram(createParticles(count, 3));
    expect(bins.reduce((a, b) => a + b, 0)).toBe(count);
    for (let i = 0; i < SPEED_BINS - 1; i++) {
      const share = maxwellShare(i * SPEED_BIN_WIDTH, (i + 1) * SPEED_BIN_WIDTH);
      expect(Math.abs(bins[i] / count - share)).toBeLessThan(0.01);
    }
  });

  it('粒どうしがぶつからないので、そろえた速さは時間がたっても広がらない', () => {
    const p = createParticles(1000, 3, 'single');
    const before = speedHistogram(p);
    stepParticles(p, gasConditions({ ...BASE, count: 1000, distribution: 'single' }), 6000, emptyTally());
    expect(speedHistogram(p)).toEqual(before);
    expect(before.filter((n) => n > 0)).toHaveLength(1);
  });

  it('二乗平均が同じなら、速さの分布がちがっても圧力は同じになる（差3%以内）', () => {
    const maxwell = measure({ count: 4000 }, 40).pressure;
    const single = measure({ count: 4000, distribution: 'single' }, 40).pressure;
    expect(Math.abs(single / maxwell - 1)).toBeLessThan(0.03);
  });
});
