// ABOUTME: 草・ウサギ・キツネのモデルが、決まりどおりに動くことを確かめるユニットテストです。
// ABOUTME: 個体数の細かい値ではなく、同じ種なら同じ結果になること、増えすぎが草で止まること、食べる・食べられる関係を見ます。
import { describe, expect, it } from 'vitest';
import { BASE, Forest, SIZE, STEPS_PER_MONTH, type Input } from './model';

function run(change: Partial<Input>, months: number) {
  const forest = new Forest({ ...BASE, ...change });
  const rabbits: number[] = [], foxes: number[] = [], cover: number[] = [];
  for (let i = 0; i < months * STEPS_PER_MONTH; i++) {
    forest.step();
    if (i % STEPS_PER_MONTH) continue;
    rabbits.push(forest.rabbits.length);
    foxes.push(forest.foxes.length);
    cover.push(forest.cover);
  }
  const late = (list: number[]) => list.slice(-24).reduce((a, b) => a + b, 0) / 24;
  return { forest, rabbits, foxes, cover, late };
}

/** 60か月の計算は重いので、同じ条件の結果は使い回す */
const withoutFoxes = lazy(() => run({ foxes: 0 }, 60));
function lazy<T>(make: () => T): () => T {
  let made: T | undefined;
  return () => (made ??= make());
}

describe('森のモデル', () => {
  it('同じ種なら同じ結果、ちがう種ならちがう結果になる', () => {
    expect(run({}, 12).rabbits).toEqual(run({}, 12).rabbits);
    expect(run({}, 12).rabbits).not.toEqual(run({ seed: 2 }, 12).rabbits);
  });

  it('動物は森の中にいて、草は0から1のあいだにある', () => {
    const { forest } = run({ foxes: 30 }, 10);
    for (const a of [...forest.rabbits, ...forest.foxes]) {
      expect(a.x > 0 && a.x < SIZE && a.z > 0 && a.z < SIZE).toBe(true);
    }
    expect(Math.min(...forest.grass)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...forest.grass)).toBeLessThanOrEqual(1);
  });

  it('動物がいなければ、草は森いっぱいに育つ', () => {
    expect(run({ rabbits: 0, foxes: 0 }, 20).forest.cover).toBeGreaterThan(0.98);
  });

  it('キツネがいなくても、ウサギは増え続けず、草の量で止まる', () => {
    const none = withoutFoxes();
    expect(none.forest.foxes).toHaveLength(0);
    expect(none.late(none.rabbits)).toBeGreaterThan(300);
    expect(Math.max(...none.rabbits)).toBeLessThan(900);
    const poor = run({ foxes: 0, grass: 0.5 }, 60);
    expect(poor.late(poor.rabbits)).toBeLessThan(none.late(none.rabbits) * 0.75);
  });

  it('キツネがいると、ウサギは減り、草は増える', () => {
    const none = withoutFoxes(), some = run({}, 60);
    expect(some.forest.caught).toBeGreaterThan(100);
    expect(some.late(some.rabbits)).toBeLessThan(none.late(none.rabbits) * 0.8);
    expect(some.late(some.cover)).toBeGreaterThan(none.late(none.cover));
  });

  it('ウサギがいなければ、キツネはいなくなる', () => {
    expect(run({ rabbits: 0, open: false }, 30).forest.foxes).toHaveLength(0);
  });
});
