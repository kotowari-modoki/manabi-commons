// ABOUTME: 生命の世界を共通の画面につなぎます。森を決まった刻みで進め、数の記録・平均・グラフを作り、触れた所に動物を放します。
// ABOUTME: 動物と草の計算は GPU 版でも軽量版でも同じです。ちがうのは描き方だけです。
import { openGpu } from '../core/gpu';
import { niceMax, plot, timeAxis, type Point } from '../core/chart';
import type { Conditions, Host, Runtime, Vec3, World } from '../core/types';
import { Forest, SIZE, STEPS_PER_MONTH, type Input } from './model';
import { HALF, Herd } from './look';
import { parseReleased } from './scenery';
import { createLifeGpu } from './webgpu';
import { createLifeLight } from './light';
import { info } from './info';

/** 平均を取る月の数と、はじめの様子を平均に入れないために待つ月の数 */
const WINDOW = 24;
const WARM_UP = 12;
const SHOWN = 90;

export const toInput = (c: Conditions): Input => ({
  rabbits: c.rabbits as number, foxes: c.foxes as number, grass: (c.grass as number) / 100, breeding: (c.breeding as number) / 100,
  seed: c.seed as number, open: c.open === 'yes',
});
/** 森を最初からやり直す必要のある条件 */
const STARTING = info.controls.filter((c) => !c.aside && c.key !== 'released').map((c) => c.key);
const sameStart = (a: Conditions, b: Conditions) => STARTING.every((key) => a[key] === b[key]);

interface Moment { month: number; rabbits: number; foxes: number; cover: number; caught: number }

function runtime(host: Host, kind: Runtime['kind'], paint: (seconds: number, forest: Forest, herd: Herd, effect: boolean, bare: boolean) => void, close: () => void): Runtime {
  let forest: Forest, conditions: Conditions, history: Moment[] = [], left = 0, since = WARM_UP;
  let herd = new Herd();
  const chosen: Record<string, number> = {};
  const note = () => history.push({ month: forest.month, rabbits: forest.rabbits.length, foxes: forest.foxes.length, cover: forest.cover * 100, caught: forest.caught });

  function restart(c: Conditions): void {
    conditions = c;
    forest = new Forest(toInput(c));
    const released = parseReleased(c.released as string);
    for (let i = 0; i < released.rabbits; i++) forest.add('rabbits');
    for (let i = 0; i < released.foxes; i++) forest.add('foxes');
    herd = new Herd();
    history = [];
    left = 0;
    since = WARM_UP;
    note();
    for (let i = 0; i < 60; i++) herd.update(forest);
  }

  return {
    kind,
    restart,
    change(c) {
      if (!sameStart(c, conditions)) restart(c);
      else conditions = c;
    },
    advance(seconds) {
      left += seconds * (conditions.pace as number) * STEPS_PER_MONTH;
      const steps = Math.floor(left);
      left -= steps;
      for (let i = 0; i < steps; i++) {
        forest.step();
        if (forest.steps % (STEPS_PER_MONTH / 2) === 0) note();
      }
      while (history[0].month < forest.month - SHOWN) history.shift();
      herd.update(forest);
    },
    draw: (seconds, effect, bare) => paint(seconds, forest, herd, effect, bare),
    places: () => (['rabbit', 'fox'] as const).flatMap((id) => {
      const fox = id === 'fox', same = herd.seen.filter((s) => s.fox === fox);
      // 同じ一匹を追いつづける。いなくなったら、まん中にいちばん近い一匹に移る
      const found = same.find((s) => s.id === chosen[id]) ?? same.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
      if (!found) return [];
      chosen[id] = found.id;
      return [{ id, at: [found.x, found.size * (fox ? 0.42 : 0.3), found.z] as Vec3, size: found.size * 0.42, wide: 6 }];
    }),
    measure() {
      const { month, rabbits, foxes } = forest, ready = month >= since + WINDOW;
      const recent = history.filter((m) => m.month > month - WINDOW), mean = (key: keyof Moment) => recent.reduce((sum, m) => sum + m[key], 0) / recent.length;
      const average = ready ? mean('rabbits') : 0;
      const state = !rabbits.length && !foxes.length ? 'ウサギもキツネもいません' : !rabbits.length ? 'ウサギがいなくなりました' : !foxes.length && conditions.foxes !== 0 ? 'キツネがいなくなりました' : '';
      return {
        ready, state, span: ready ? `${Math.floor(month)}か月め` : `${Math.floor(month)}か月め（あと${Math.ceil(since + WINDOW - month)}か月）`,
        values: {
          rabbits: rabbits.length, foxes: foxes.length, cover: forest.cover * 100,
          meanRabbits: ready ? average : null, meanFoxes: ready ? mean('foxes') : null, meanCover: ready ? mean('cover') : null,
          caught: ready ? (forest.caught - recent[0].caught) / (month - recent[0].month) : null,
          spread: ready && average > 0 ? Math.sqrt(recent.reduce((sum, m) => sum + (m.rabbits - average) ** 2, 0) / recent.length) / average : null,
        },
      };
    },
    charts(level) {
      const x = timeAxis(forest.month, SHOWN, 'はじめてからの時間（か月）');
      const line = (id: 'rabbits' | 'foxes' | 'cover', name: string, label: string, floor: number, limit = Infinity) => plot({
        label: `${label}の時間変化。`, x, y: { max: Math.min(limit, niceMax(Math.max(floor, ...history.map((m) => m[id])) * 1.05)) },
        items: [{ kind: 'line', name, points: history.map((m): Point => [m.month, m[id]]), end: true }],
      });
      const out: Record<string, string> = {
        rabbits: line('rabbits', 'mean', 'ウサギの数', 100), foxes: line('foxes', 'second', 'キツネの数', 10), cover: line('cover', 'third', '草の量', 100, 100),
      };
      if (level >= 2) {
        const wide = niceMax(Math.max(100, ...history.map((m) => m.rabbits)) * 1.05), points = history.map((m): Point => [m.rabbits, m.foxes]);
        out.phase = plot({
          label: '横にウサギの数、縦にキツネの数をとった図。', x: { min: 0, max: wide, ticks: [0, wide / 2, wide], label: 'ウサギの数（縦はキツネの数）' },
          y: { max: niceMax(Math.max(10, ...history.map((m) => m.foxes)) * 1.05) }, items: [{ kind: 'line', name: 'mean', points }, { kind: 'dot', name: 'now', at: points.at(-1)! }],
        });
      }
      return out;
    },
    touch({ u, v, phase }, change) {
      if (conditions.tool === 'look') return false;
      const at = phase === 'down' ? host.camera.onPlane(u, v, 0) : null;
      if (!at || Math.max(Math.abs(at[0]), Math.abs(at[2])) > HALF - 0.5) return phase !== 'down';
      const fox = conditions.tool === 'fox', count = fox ? 1 : 5, sum = parseReleased(conditions.released as string);
      for (let i = 0; i < count; i++) {
        const spread = (k: number) => Math.min(SIZE - 0.5, Math.max(0.5, k + HALF + Math.sin(i * 2.5 + k) * (i ? 0.7 : 0)));
        forest.add(fox ? 'foxes' : 'rabbits', spread(at[0]), spread(at[2]), 1, 6);
      }
      sum[fox ? 'foxes' : 'rabbits'] += count;
      since = Math.max(since, forest.month);
      herd.update(forest);
      change({ ...conditions, released: `r${sum.rabbits}f${sum.foxes}` });
      return true;
    },
    destroy: close,
  };
}

export const world: World = {
  info,
  adjust: (before, after) => (sameStart(before, after) ? after : { ...after, released: '' }),
  async open(host) {
    const gpu = await openGpu(host.canvas, 1 << 20, host.onFailure);
    try {
      const { draw } = await createLifeGpu(gpu);
      return runtime(host, 'webgpu', (...rest) => draw(host.camera, ...rest), () => gpu.destroy());
    } catch (error) {
      gpu.destroy();
      throw error;
    }
  },
  openLight(host) {
    const draw = createLifeLight(host.canvas);
    return runtime(host, 'cpu', (_seconds, forest, herd, effect, bare) => draw(host.camera, forest, herd, effect, bare), () => {});
  },
};
