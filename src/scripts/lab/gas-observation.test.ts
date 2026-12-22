// ABOUTME: はかった値の平均・ゆらぎ・条件が変わったときの区切り・A/B の比べ方を確かめるユニットテストです。
// ABOUTME: 画面を使わず、決まった値を入れて結果を確認します。
import { describe, expect, it } from 'vitest';
import { BASE, type Sample } from './gas-model';
import { Observation, STEPS_PER_SAMPLE, StepClock, compareRecords, describeComparison } from './gas-observation';

const sample = (over: Partial<Sample> = {}): Sample => ({
  seconds: 0.5, hits: 100, hitsPerSecond: 200, pressure: 1, energy: 1, histogram: new Uint32Array([1, 2]), ...over,
});

describe('Observation', () => {
  it('時間の長さで重みをつけて平均する', () => {
    const o = new Observation();
    o.add(sample({ pressure: 1, hits: 100 }));
    o.add(sample({ pressure: 4, hits: 600, seconds: 1 }));
    expect(o.summary()).toMatchObject({ seconds: 1.5, pressure: 3 });
    expect(o.summary()!.hitsPerSecond).toBeCloseTo(700 / 1.5, 6);
  });

  it('条件が変わったら平均をやり直し、グラフの記録には区切りを残す', () => {
    const o = new Observation();
    o.add(sample({ pressure: 1 }));
    o.startSegment();
    expect(o.summary()).toBeNull();
    o.add(sample({ pressure: 2 }));
    expect(o.summary()!.pressure).toBe(2);
    expect(o.points.map((p) => p.segment)).toEqual([0, 1]);
    expect(o.points[1].time).toBe(1);
  });

  it('続けて条件を変えても、測定のない区切りは増えない', () => {
    const o = new Observation();
    o.startSegment();
    o.startSegment();
    o.add(sample());
    expect(o.points[0].segment).toBe(0);
  });

  it('ゆらぎは8回以上はかってから出す', () => {
    const o = new Observation();
    for (let i = 0; i < 7; i++) o.add(sample({ pressure: i % 2 ? 0.9 : 1.1 }));
    expect(o.summary()!.spread).toBeNull();
    o.add(sample({ pressure: 0.9 }));
    expect(o.summary()!.spread).toBeCloseTo(0.1069, 3);
  });
});

describe('StepClock', () => {
  it('画面の更新の間隔がちがっても、進む回数は実際の時間で決まる', () => {
    const count = (frame: number) => {
      const clock = new StepClock();
      let total = 0;
      for (let t = 0; t < 2 - 1e-9; t += frame) total += clock.advance(frame, 1).reduce((a, b) => a + b.steps, 0);
      return total;
    };
    expect(Math.abs(count(1 / 60) - 240)).toBeLessThanOrEqual(1);
    expect(Math.abs(count(1 / 30) - 240)).toBeLessThanOrEqual(1);
  });

  it('測定の区切りで計算を分け、ちょうど決まった回数ごとに測定する', () => {
    const clock = new StepClock();
    let steps = 0;
    const at: number[] = [];
    for (let i = 0; i < 100; i++) for (const part of clock.advance(0.05, 1)) { steps += part.steps; if (part.sample) at.push(steps); }
    expect(at.slice(0, 3)).toEqual([STEPS_PER_SAMPLE, STEPS_PER_SAMPLE * 2, STEPS_PER_SAMPLE * 3]);
  });

  it('長く止まっていたあとでも、一度に進みすぎない', () => {
    expect(new StepClock().advance(30, 1).reduce((a, b) => a + b.steps, 0)).toBeLessThanOrEqual(12);
  });
});

describe('A と B の比べ方', () => {
  const record = (over: object, pressure = 1) => ({
    conditions: { ...BASE, ...over },
    summary: { seconds: 5, hitsPerSecond: 100, pressure, energy: 1, spread: null, histogram: new Uint32Array(2) },
  });

  it('変えた条件が一つなら、その名前と倍率を返す', () => {
    const c = compareRecords(record({}), record({ volume: 0.5 }, 2));
    expect(c.changed).toEqual(['volume']);
    expect(c.pressure).toBe(2);
    expect(describeComparison(c)).toContain('変えたのは「大きさ」だけ');
  });

  it('二つ以上変えたときは、どちらの影響か分からないと伝える', () => {
    const c = compareRecords(record({}), record({ volume: 0.5, temperature: 600 }, 4));
    expect(describeComparison(c)).toContain('二つ以上');
  });

  it('同じ条件どうしなら、差はばらつきだと伝える', () => {
    expect(describeComparison(compareRecords(record({}), record({}, 1.02)))).toContain('同じ条件');
  });
});
