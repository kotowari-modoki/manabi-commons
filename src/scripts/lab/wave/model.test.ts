// ABOUTME: 水面の波のモデルを、波動方程式の理論（円形に広がる波・重ね合わせ・速さ）と照らし合わせるユニットテストです。
// ABOUTME: 画面で使う軽量版と同じ細かさの格子で計算し、数%以内で合うことを確かめます。
import { describe, expect, it } from 'vitest';
import { LIGHT_GRID, Metronome, REFERENCE, SPEED, Water, cellOf, hankel, placeOf, theoryAmplitude, type Setup } from './model';

function run(setup: Setup, seconds: number) {
  const water = new Water(LIGHT_GRID), clock = new Metronome(LIGHT_GRID);
  clock.restart(setup.wavelength);
  water.setSources(setup.sources);
  // 最後は、振幅をまとめ終えたところで止める。
  const total = Math.ceil(seconds / clock.timing.dt / clock.window) * clock.window;
  while (clock.step < total) for (const d of clock.advance(clock.timing.dt, setup.sources)) water.step(d, clock.timing.dt, clock.window);
  const at = (x: number, z: number) => {
    const i = cellOf(LIGHT_GRID, x), j = cellOf(LIGHT_GRID, z);
    return { measured: water.amplitude[j * LIGHT_GRID + i], theory: theoryAmplitude(setup, placeOf(LIGHT_GRID, i), placeOf(LIGHT_GRID, j))! };
  };
  return { water, at };
}
const pair = (phase = 0): Setup => ({ wavelength: 12, sources: [{ x: -12, z: 0, phase: 0 }, { x: 12, z: 0, phase }], probe: { x: 0, z: 30 } });

describe('理論値', () => {
  it('ハンケル関数の表の値と合う', () => {
    // J0(5) = -0.177597, Y0(5) = -0.308518
    expect(hankel(5)[0]).toBeCloseTo(-0.177597, 3);
    expect(hankel(5)[1]).toBeCloseTo(-0.308518, 3);
  });
  it('一つの波源から基準の距離で1になり、同じ位相の二つなら中央で強め合う', () => {
    expect(theoryAmplitude({ ...pair(), sources: [{ x: 0, z: 0, phase: 1 }] }, REFERENCE, 0)).toBeCloseTo(1, 6);
    expect(theoryAmplitude(pair(Math.PI), 0, 30)).toBeCloseTo(0, 6);
  });
  it('波源のすぐそばでは値を出さない', () => {
    expect(theoryAmplitude(pair(), -12, 1)).toBeNull();
  });
});

describe('水面の計算', () => {
  it('一つの波源の振幅が、どの向きでも理論値に近い', () => {
    const { at } = run({ wavelength: 12, sources: [{ x: 0, z: 0, phase: 0 }], probe: { x: 0, z: 0 } }, 9);
    for (const [x, z] of [[20, 0], [0, -35], [25, 25], [-15, 30]]) {
      const { measured, theory } = at(x, z);
      expect(Math.abs(measured / theory - 1)).toBeLessThan(0.04);
    }
  });
  it.each([0, Math.PI / 2, Math.PI])('二つの波源の干渉が理論値に近い（位相差 %f）', (phase) => {
    const { at } = run(pair(phase), 9);
    for (const x of [-40, -27, -18, -9, 0, 6, 14, 33]) {
      const { measured, theory } = at(x, 30);
      expect(Math.abs(measured - theory)).toBeLessThan(0.09);
    }
  });
  it('波の先頭は、決めた速さで進む', () => {
    const { water } = run({ wavelength: 8, sources: [{ x: 0, z: 0, phase: 0 }], probe: { x: 0, z: 0 } }, 1.6);
    const row = cellOf(LIGHT_GRID, 0) * LIGHT_GRID;
    const reach = SPEED * 1.6;
    expect(Math.abs(water.height[row + cellOf(LIGHT_GRID, reach + 8)])).toBeLessThan(0.02);
    const inside = Array.from({ length: 12 }, (_, i) => Math.abs(water.height[row + cellOf(LIGHT_GRID, reach - 14 + i)]));
    expect(Math.max(...inside)).toBeGreaterThan(0.3);
  });
});
