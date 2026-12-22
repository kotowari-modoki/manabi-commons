// ABOUTME: 波の世界を共通の画面につなぎます。条件から波源の配置を決め、時間を進め、はかった値とグラフを作ります。
// ABOUTME: GPU 版と軽量版のちがいは、水面の計算と描画をどこで行うかと、格子の細かさだけです。
import { openGpu } from '../core/gpu';
import { niceMax, plot, type Item, type Point } from '../core/chart';
import type { Conditions, Host, Runtime, Vec3, World } from '../core/types';
import { GRID, LIGHT_GRID, Metronome, SIZE, SPEED, Water, cellOf, placeOf, theoryAmplitude, type Drive, type Setup } from './model';
import { UNIT, nearest } from './look';
import { HISTORY, createWaveGpu, type Read } from './webgpu';
import { createWaveLight } from './light';
import { info } from './info';

/** 条件を変えてから、波が広がりきって、はかれるようになるまで（秒） */
const SETTLE = 5.5;
const SHOWN = 4;

/** 波源を動かした場所は、"x,z;x,z" の形で条件の中に持つ */
const parse = (placed: string) => placed.split(';').map((pair) => pair.split(',').map(Number));

export function toSetup(c: Conditions): Setup {
  const count = c.count as number, gap = c.gap as number, turn = ((c.phase as number) * Math.PI) / 180;
  const places = c.placed ? parse(c.placed as string) : Array.from({ length: count }, (_, i) => [(i - (count - 1) / 2) * gap, 0]);
  return {
    wavelength: c.wavelength as number,
    sources: places.map(([x, z], i) => ({ x, z, phase: i * turn })),
    probe: { x: c.x as number, z: c.z as number },
  };
}

interface Parts {
  restart(setup: Setup): void;
  change(setup: Setup): void;
  moveProbe(setup: Setup): void;
  step(drives: Drive[], clock: Metronome): void;
  read(clock: Metronome): void;
  draw(seconds: number, effect: boolean, settled: number, bare: boolean): void;
}

function runtime(host: Host, kind: Runtime['kind'], grid: number, connect: (onRead: (r: Read) => void) => Parts, close: () => void): Runtime {
  const clock = new Metronome(grid);
  let conditions: Conditions, setup: Setup, changed = 0, sinceRead = 0;
  let read: Read | null = null;
  let held: number | 'probe' | null = null;
  const parts = connect((next) => { read = next; });
  const settledFor = () => clock.time - changed;
  const amplitudeAt = (x: number) => read!.row[cellOf(grid, x)];

  function set(c: Conditions, restart: boolean): void {
    const wavelength = setup?.wavelength;
    conditions = c;
    setup = toSetup(c);
    read = null;
    if (restart || wavelength !== setup.wavelength) {
      clock.restart(setup.wavelength);
      changed = 0;
      parts.restart(setup);
    } else {
      changed = clock.time;
      parts.change(setup);
    }
  }

  return {
    kind,
    restart: (c) => set(c, true),
    change: (c) => {
      const sameWater = info.controls.every((k) => k.key === 'x' || k.key === 'z' || c[k.key] === conditions[k.key]);
      if (sameWater) {
        conditions = c;
        setup = toSetup(c);
        read = null;
        parts.moveProbe(setup);
      } else set(c, false);
      // 次の読み取りを待たせない
      sinceRead = 1;
    },
    advance(seconds) {
      const drives = clock.advance(seconds, setup.sources);
      parts.step(drives, clock);
      sinceRead += seconds;
      if (sinceRead < 0.2) return;
      sinceRead = 0;
      parts.read(clock);
    },
    draw: (seconds, effect, bare) => parts.draw(seconds, effect, Math.min(1, Math.max(0, settledFor() - 1.5) / 3), bare),
    places: () => [
      ...setup.sources.slice(0, 1).map((s) => ({ id: 'source', at: [s.x / UNIT, 0.01, s.z / UNIT] as Vec3, size: 0.06, wide: 13 })),
      { id: 'probe', at: [setup.probe.x / UNIT, 0.01, setup.probe.z / UNIT], size: 0.06, wide: 13 },
    ],
    measure() {
      const { sources, probe, wavelength } = setup, settled = settledFor() >= SETTLE;
      const difference = sources.length === 2 ? Math.abs(Math.hypot(probe.x - sources[0].x, probe.z - sources[0].z) - Math.hypot(probe.x - sources[1].x, probe.z - sources[1].z)) : null;
      const amplitude = read && settled ? amplitudeAt(probe.x) : null;
      return {
        ready: amplitude !== null,
        span: settled ? '2周期ぶんの水面の動きから' : `波が広がるのを待っています（あと${Math.ceil(SETTLE - settledFor())}秒）`,
        values: {
          amplitude, difference, cycles: difference === null ? null : difference / wavelength,
          theory: theoryAmplitude(setup, placeOf(grid, cellOf(grid, probe.x)), placeOf(grid, cellOf(grid, probe.z))),
          frequency: SPEED / wavelength, intensity: amplitude === null ? null : amplitude ** 2, cells: (wavelength / SIZE) * grid,
        },
      };
    },
    charts(level) {
      const { probe } = setup, heights: Point[] = [], row: Item[] = [];
      const end = read ? read.step * clock.timing.dt : clock.time, start = Math.max(0, end - SHOWN);
      if (read) {
        const count = Math.min(read.step, HISTORY - 1, Math.floor(SHOWN / clock.timing.dt)), skip = Math.ceil(count / 260);
        for (let i = count; i >= 0; i -= skip) heights.push([(read.step - i) * clock.timing.dt, read.trace[(read.step - i) % HISTORY]]);
      }
      const reach = 50, places = Array.from({ length: 101 }, (_, i) => i - reach);
      const z = placeOf(grid, cellOf(grid, probe.z)), theory = places.map((x): Point => [x, theoryAmplitude(setup, x, z) ?? NaN]);
      if (level >= 1) row.push({ kind: 'line', name: 'theory', points: theory });
      if (read && settledFor() > 2) {
        row.push({ kind: 'line', name: 'mean', points: places.map((x) => [x, amplitudeAt(x)]) });
        row.push({ kind: 'dot', name: 'now', at: [probe.x, amplitudeAt(probe.x)] });
      }
      const top = niceMax(Math.max(1, ...heights.map((p) => Math.abs(p[1]))));
      const tallest = niceMax(Math.min(6, Math.max(1.5, ...theory.map((p) => p[1] || 0)) * 1.05));
      return {
        height: plot({
          label: '観測点の水面の高さの時間変化。', y: { min: -top, max: top }, items: [{ kind: 'line', name: 'mean', points: heights, end: true }],
          x: { min: start, max: start + SHOWN, label: '時間（秒）', ticks: [0, 1, 2, 3, 4].map((i) => start + i), format: (v) => v.toFixed(1) },
        }),
        row: plot({ label: '観測点を通る横一列の振幅。破線は理論値です。', x: { min: -reach, max: reach, ticks: [-40, -20, 0, 20, 40], label: '左右の位置（cm）' }, y: { max: tallest }, items: row }),
      };
    },
    touch({ u, v, phase }, change) {
      const at = host.camera.onPlane(u, v, 0);
      if (phase === 'up') held = null;
      if (!at) return held !== null;
      const [x, , z] = at.map((value) => value * UNIT);
      if (phase === 'down') held = nearest(setup, x, z, 5.5 * Math.max(1, host.camera.distance / 2));
      if (held === null || phase !== 'move') return held !== null;
      const inside = (value: number, max: number) => Math.round(Math.min(max, Math.max(-45, value)));
      if (held === 'probe') change({ ...conditions, x: inside(x, 45), z: inside(z, 50) });
      else change({ ...conditions, placed: setup.sources.map((s, i) => (i === held ? `${inside(x, 45)},${inside(z, 45)}` : `${s.x},${s.z}`)).join(';') });
      return true;
    },
    destroy: close,
  };
}

export const world: World = {
  info,
  // 間かくや数を変えたら、動かした波源は一列にもどす。
  adjust: (before, after) => (before.gap !== after.gap || before.count !== after.count ? { ...after, placed: '' } : after),
  async open(host) {
    const gpu = await openGpu(host.canvas, GRID * GRID * 8, host.onFailure);
    try {
      let onRead: (r: Read) => void;
      const parts = await createWaveGpu(gpu, (r) => onRead(r));
      return runtime(host, 'webgpu', GRID, (listen) => {
        onRead = listen;
        return { ...parts, draw: (...rest) => parts.draw(host.camera, ...rest) };
      }, () => gpu.destroy());
    } catch (error) {
      gpu.destroy();
      throw error;
    }
  },
  openLight(host) {
    const paint = createWaveLight(host.canvas), water = new Water(LIGHT_GRID), trace = new Float32Array(HISTORY);
    let setup: Setup;
    return runtime(host, 'cpu', LIGHT_GRID, (onRead) => {
      const change = (next: Setup) => {
        setup = next;
        trace.fill(0);
        water.setSources(setup.sources);
      };
      return {
        restart(next) { water.clear(); change(next); },
        change,
        moveProbe(next) {
          setup = next;
          trace.fill(0);
        },
        step(drives, clock) {
          const at = cellOf(LIGHT_GRID, setup.probe.z) * LIGHT_GRID + cellOf(LIGHT_GRID, setup.probe.x);
          drives.forEach((d, i) => {
            water.step(d, clock.timing.dt, clock.window);
            trace[(clock.step - drives.length + i + 1) % HISTORY] = water.height[at];
          });
        },
        read(clock) {
          const z = cellOf(LIGHT_GRID, setup.probe.z) * LIGHT_GRID;
          onRead({ trace, row: water.amplitude.slice(z, z + LIGHT_GRID), step: clock.step });
        },
        draw(_seconds, effect, settled, bare) { paint(host.camera, water, setup, effect, settled, bare); },
      };
    }, () => {});
  },
};
