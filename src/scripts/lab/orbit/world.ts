// ABOUTME: 宇宙の世界を共通の画面につなぎます。天体を決まった刻みで進め、通った道・はかった値・グラフを作ります。
// ABOUTME: 惑星の計算は GPU 版でも軽量版でも同じです。ちがうのは小惑星の数と描き方だけです。
import { openGpu } from '../core/gpu';
import { niceMax, plot, timeAxis, type Item, type Point } from '../core/chart';
import type { Conditions, Host, Runtime, World } from '../core/types';
import { DT, DUST_EVERY, G, UNIT_KMS, UNIT_SPEED, System, createDust, stepDust, theoryOrbit, type Input } from './model';
import { DUST, LIGHT_DUST, LOOKS, SUN_SIZE, Trails, toWorld } from './look';
import { createOrbitGpu } from './webgpu';
import { createOrbitLight } from './light';
import { info } from './info';

/** 実際の1秒で進む年 */
const YEARS_PER_SECOND = 0.2;
const HISTORY_YEARS = 6;

export const toInput = (c: Conditions): Input => ({
  speed: (c.speed as number) / 100, sun: (c.sun as number) / 100, radius: c.radius as number,
  companions: c.companions as Input['companions'], method: c.method as Input['method'],
});

interface Parts {
  restart(system: System): void;
  step(bodies: Float32Array[], count: number): void;
  draw(seconds: number, system: System, trails: Trails, effect: boolean, bare: boolean): void;
}
interface Moment { time: number; distance: number; kinetic: number; potential: number }

function runtime(kind: Runtime['kind'], parts: Parts, close: () => void): Runtime {
  let system: System, left = 0, history: Moment[] = [];
  const trails = new Trails();
  function restart(c: Conditions): void {
    system = new System(toInput(c));
    left = 0;
    history = [];
    trails.clear(system);
    parts.restart(system);
  }
  return {
    kind,
    restart(c) {
      trails.past = [];
      restart(c);
    },
    // どの条件も「最初の状態」を決めるものなので、変えたら始めからになる。
    change(c) {
      trails.keep();
      restart(c);
    },
    advance(seconds) {
      left += (seconds * YEARS_PER_SECOND) / (DT * DUST_EVERY);
      const steps = Math.floor(left), bodies: Float32Array[] = [];
      left -= steps;
      for (let s = 0; s < steps && system.outcome !== 'collided'; s++) {
        for (let i = 0; i < DUST_EVERY; i++) system.step();
        const now = new Float32Array(system.count * 4);
        for (let n = 0; n < system.count; n++) now.set([system.place[n * 2], system.place[n * 2 + 1], G * system.mass[n], 0], n * 4);
        bodies.push(now);
        trails.add(system);
        if (system.time - (history.at(-1)?.time ?? -1) < 0.02) continue;
        history.push({ time: system.time, distance: system.around(1).r, ...system.orbit() });
        while (history[0].time < system.time - HISTORY_YEARS) history.shift();
      }
      parts.step(bodies, system.count);
    },
    draw: (seconds, effect, bare) => parts.draw(seconds, system, trails, effect, bare),
    places: () => [
      { id: 'sun', at: [0, 0, 0], size: SUN_SIZE * Math.cbrt(system.input.sun) },
      ...system.kinds.flatMap(({ id }, i) => {
        const { x, y } = system.around(i + 1);
        return i === 0 && system.outcome === 'collided' ? [] : [{ id, at: toWorld(x, y), size: LOOKS[id].size, wide: LOOKS[id].ring ? 8 : 5.2 }];
      }),
    ],
    measure() {
      const { lap, outcome, input } = system, { r, v } = system.around(1), theory = theoryOrbit(input);
      const state = outcome === 'collided' ? '太陽にぶつかりました' : outcome === 'escaped' ? '太陽からはなれて、もどってきません' : lap && lap.far / lap.near < 1.05 ? '円に近い道をまわっています' : lap ? 'だ円の道をまわっています' : '一周目です';
      return {
        ready: lap !== null || outcome !== 'bound', state, span: `始めてから${system.time.toFixed(1)}年`,
        values: {
          distance: r, velocity: (v / UNIT_SPEED) * UNIT_KMS, period: lap?.period ?? null, near: lap?.near ?? null, far: lap?.far ?? null,
          theory: theory.period, eccentricity: theory.e, drift: system.drift,
        },
      };
    },
    charts(level, records) {
      const x = timeAxis(system.time, HISTORY_YEARS, '始めてからの時間（年）');
      const line = (pick: (m: Moment) => number): Point[] => history.map((m) => [m.time, pick(m)]);
      const out: Record<string, string> = {
        distance: plot({ label: '太陽からの距離の時間変化。', x, y: { max: niceMax(Math.max(1.5, ...history.map((m) => m.distance)) * 1.02) }, items: [{ kind: 'line', name: 'mean', points: line((m) => m.distance), end: true }] }),
      };
      if (level < 1) return out;
      const cube = (near: number, far: number) => ((near + far) / 2) ** 3, dots: Item[] = [];
      if (system.lap) dots.push({ kind: 'dot', name: 'now', at: [cube(system.lap.near, system.lap.far), system.lap.period ** 2] });
      for (const key of ['a', 'b'] as const) {
        const v = records[key]?.measured.values;
        if (v?.period != null) dots.push({ kind: 'dot', name: key, text: key.toUpperCase(), at: [cube(v.near!, v.far!), v.period ** 2] });
      }
      const wide = niceMax(Math.max(2, ...dots.map((d) => (d.kind === 'dot' ? d.at[0] : 0))) * 1.05), slope = 1 / system.input.sun;
      out.kepler = plot({
        label: '周期の2乗と半長軸の3乗。破線は、いまの太陽の質量での理論値です。',
        x: { min: 0, max: wide, ticks: [0, wide / 2, wide], label: '半長軸の3乗（au³）' },
        y: { max: niceMax(Math.max(wide * slope, ...dots.map((d) => (d.kind === 'dot' ? d.at[1] : 0)))), format: (v) => `${Number(v.toPrecision(2))}` },
        items: [{ kind: 'line', name: 'theory', points: [[0, 0], [wide, wide * slope]] }, ...dots],
      });
      const size = niceMax(Math.min(8, Math.max(1, ...history.map((m) => Math.max(m.kinetic, -m.potential))) * 1.02));
      out.energy = plot({
        label: '運動エネルギー、位置エネルギー、その和の時間変化。', x, y: { min: -size, max: size },
        items: [
          { kind: 'line', name: 'third', points: line((m) => m.potential), end: true }, { kind: 'line', name: 'second', points: line((m) => m.kinetic), end: true },
          { kind: 'line', name: 'mean', points: line((m) => m.kinetic + m.potential), end: true },
        ],
      });
      return out;
    },
    destroy: close,
  };
}

export const world: World = {
  info,
  async open(host: Host) {
    const gpu = await openGpu(host.canvas, DUST * 16, host.onFailure);
    try {
      const parts = await createOrbitGpu(gpu);
      return runtime('webgpu', { ...parts, draw: (...rest) => parts.draw(host.camera, ...rest) }, () => gpu.destroy());
    } catch (error) {
      gpu.destroy();
      throw error;
    }
  },
  openLight(host) {
    const paint = createOrbitLight(host.canvas);
    let dust = new Float32Array(0);
    return runtime('cpu', {
      restart(system) { dust = createDust(LIGHT_DUST, system.input.sun) as Float32Array<ArrayBuffer>; },
      step(bodies, count) { for (const b of bodies) stepDust(dust, b, count); },
      draw(seconds, system, trails, effect, bare) { paint(host.camera, seconds, system, trails, dust, effect, bare); },
    }, () => {});
  },
};
