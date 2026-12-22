// ABOUTME: 万有引力のモデルを、ケプラーの法則・エネルギー保存・脱出と衝突の条件に照らして確かめるユニットテストです。
// ABOUTME: 画面で使うのと同じ時間の刻みで計算します。
import { describe, expect, it } from 'vitest';
import { BASE, DT, System, createDust, stepDust, theoryOrbit, theoryPath, type Input } from './model';

function run(change: Partial<Input>, years: number) {
  const system = new System({ ...BASE, companions: 'none', ...change });
  for (let i = 0; i < years / DT && system.outcome === 'bound'; i++) system.step();
  return system;
}

describe('一つの惑星', () => {
  it('地球の速さと距離なら、円に近い軌道を1年でまわる', () => {
    const { lap } = run({}, 2.1);
    expect(lap!.period).toBeCloseTo(1, 3);
    expect(lap!.far - lap!.near).toBeLessThan(0.001);
  });

  it.each([[0.6, 1, 1], [0.8, 1, 1], [1.2, 1, 1], [1, 2, 1], [0.9, 1, 1.4], [0.7, 0.6, 0.8]])(
    '速さ%f・太陽の質量%f・距離%f で、周期と距離がケプラーの法則に合う', (speed, sun, radius) => {
      const theory = theoryOrbit({ ...BASE, speed, sun, radius });
      const { lap } = run({ speed, sun, radius }, theory.period! * 2.1);
      expect(lap!.period / theory.period!).toBeCloseTo(1, 2);
      expect(lap!.near / theory.near).toBeCloseTo(1, 2);
      expect(lap!.far / theory.far!).toBeCloseTo(1, 2);
    });

  it('予想線は、始まりの点を通る', () => {
    for (const speed of [0.7, 1.2, 1.5]) {
      const closest = Math.min(...theoryPath({ ...BASE, speed }).map(([x, y]) => Math.hypot(x - Math.cos(0.5), y - Math.sin(0.5))));
      expect(closest).toBeLessThan(0.02);
    }
  });

  it('円の軌道の√2倍より速いと、もどってこない', () => {
    expect(theoryOrbit({ ...BASE, speed: 1.4 }).a).not.toBeNull();
    expect(theoryOrbit({ ...BASE, speed: 1.5 }).a).toBeNull();
    expect(run({ speed: 1.5 }, 6).outcome).toBe('escaped');
  });

  it('おそすぎると、太陽にぶつかる', () => {
    expect(run({ speed: 0.3 }, 2).outcome).toBe('collided');
    expect(run({ speed: 0.4 }, 2).outcome).toBe('bound');
  });
});

describe('エネルギー', () => {
  it('ふつうの計算方法では保たれ、単純な方法では増えていく', () => {
    expect(run({ speed: 0.8 }, 10).drift).toBeLessThan(1e-5);
    expect(run({ speed: 0.8, method: 'euler' }, 10).drift).toBeGreaterThan(0.01);
  });
  it('重い惑星がいると、一周の時間がそろわなくなる', () => {
    const alone = run({}, 5.1).lap!, pulled = run({ companions: 'heavy' }, 5.1).lap!;
    expect(Math.abs(alone.period - 1)).toBeLessThan(0.001);
    expect(Math.abs(pulled.period - 1)).toBeGreaterThan(0.01);
  });
  it('太陽系のほかの惑星は、1年ではほとんど影響しない', () => {
    expect(run({ companions: 'solar' }, 1.1).lap!.period).toBeCloseTo(1, 2);
  });
});

describe('小惑星', () => {
  it('太陽だけなら、10年たっても帯のかたちを保つ', () => {
    const dust = createDust(200, 1), sun = new Float32Array([0, 0, 4 * Math.PI ** 2, 0]);
    for (let i = 0; i < 10_000; i++) stepDust(dust, sun, 1);
    for (let i = 0; i < dust.length; i += 4) {
      const r = Math.hypot(dust[i], dust[i + 1]);
      expect(r).toBeGreaterThan(1.8);
      expect(r).toBeLessThan(3.7);
    }
  });
});
