// ABOUTME: 分子の世界を共通の画面につなぎます。計算を進め、はかった値を平均し、グラフを作ります。
// ABOUTME: GPU 版と軽量版のちがいは、粒の計算と描画をどこで行うかだけです。
import { openGpu } from '../core/gpu';
import { niceMax, plot, timeAxis, type Item, type Point } from '../core/chart';
import type { Conditions, Host, Runtime, World } from '../core/types';
import {
  BASE, DT, SEED, SPEED_BINS, SPEED_BIN_WIDTH, createParticles, emptyTally, gasConditions, maxwellDensity, meanSquareSpeed,
  pressureSpread, sampleFromTally, speedHistogram, stepParticles, theoryPressure, type Conditions as GasInput, type Distribution,
} from './model';
import { Observation, SECONDS_TO_RECORD, STEPS_PER_SAMPLE, StepClock } from './observation';
import { Trail, drawRadius } from './look';
import { createGasGpu, type GasGpu } from './webgpu';
import { createGasLight } from './light';
import { MAX_COUNT, info } from './info';

export const toInput = (c: Conditions): GasInput => ({
  temperature: c.temperature as number, volume: (c.volume as number) / 100, count: c.count as number, distribution: c.distribution as Distribution,
});

function runtime(host: Host, kind: Runtime['kind'], connect: (observation: Observation) => Pick<GasGpu, 'reset' | 'setConditions' | 'step' | 'sample' | 'draw'>, close: () => void): Runtime {
  const observation = new Observation();
  const clock = new StepClock();
  const parts = connect(observation);
  let input = { ...BASE };
  const trail = new Trail(SEED, gasConditions(input));

  const restart = (next: GasInput) => {
    input = next;
    const particles = createParticles(input.count, SEED, input.distribution), c = gasConditions(input);
    trail.start(particles, c);
    parts.reset(particles, c);
    clock.restartSample();
  };

  return {
    kind,
    restart(c) {
      observation.clear();
      restart(toInput(c));
    },
    change(c) {
      const next = toInput(c);
      observation.startSegment();
      if (next.count !== input.count || next.distribution !== input.distribution) restart(next);
      else {
        input = next;
        parts.setConditions(gasConditions(input));
        trail.change(gasConditions(input));
        clock.restartSample();
      }
    },
    advance(seconds) {
      for (const part of clock.advance(seconds, 1)) {
        parts.step(part.steps);
        trail.step(part.steps);
        if (part.sample) parts.sample();
      }
    },
    draw(seconds, effect, bare) {
      parts.draw(host.camera, seconds, trail, effect, bare);
    },
    places: () => [{ id: 'marked', at: trail.head, size: drawRadius(input.count) + 0.03, wide: 13 }],
    measure() {
      const s = observation.summary();
      const theory = theoryPressure(input), estimate = pressureSpread(gasConditions(input), STEPS_PER_SAMPLE * DT);
      return {
        ready: (s?.seconds ?? 0) >= SECONDS_TO_RECORD,
        span: s ? `${s.seconds.toFixed(1)}秒間の平均` : 'はかり始めます',
        values: { hits: s?.hitsPerSecond ?? null, energy: s?.energy ?? null, pressure: s?.pressure ?? null, theory, spread: s?.spread ?? null, estimate },
      };
    },
    charts(level, records) {
      const { points } = observation, theory = theoryPressure(input), summary = observation.summary();
      const axis = timeAxis(points.at(-1)?.time ?? 0, 30, '実験の時間（秒）');
      const items: Item[] = [];
      const segments = [...new Set(points.map((p) => p.segment))];
      segments.forEach((segment, i) => {
        const part = points.filter((p) => p.segment === segment && p.time >= axis.min);
        if (!part.length) return;
        if (i > 0) items.push({ kind: 'cut', x: part[0].time - 0.5 });
        items.push({ kind: 'line', name: 'each', points: part.map((p): Point => [p.time, p.pressure]) });
        items.push({ kind: 'line', name: 'mean', points: part.map((p): Point => [p.time, p.average]), end: i === segments.length - 1 });
      });
      if (level >= 1) {
        const from = segments.length > 1 ? points.find((p) => p.segment === segments.at(-1))!.time - 0.5 : axis.min;
        items.unshift({ kind: 'line', name: 'theory', points: [[Math.max(axis.min, from), theory], [axis.max, theory]] });
      }
      const max = Math.max(level >= 1 ? theory : 0.1, ...points.filter((p) => p.time >= axis.min).map((p) => p.pressure));
      const out: Record<string, string> = {
        pressure: plot({ label: '圧力の時間変化。数値は「はかった値」にもあります。', x: axis, y: { max: niceMax(max * 1.08) }, items }),
      };
      if (level >= 1) {
        const reduced = (i: GasInput, p: number) => (p / (i.count / BASE.count)) * (BASE.temperature / i.temperature);
        const curve = Array.from({ length: 41 }, (_, i): Point => [50 + (i * 100) / 40, 100 / (50 + (i * 100) / 40)]);
        const dots: Item[] = summary ? [{ kind: 'dot', name: 'now', at: [input.volume * 100, reduced(input, summary.pressure)] }] : [];
        for (const key of ['a', 'b'] as const) {
          const r = records[key];
          if (r) dots.push({ kind: 'dot', name: key, text: key.toUpperCase(), at: [r.conditions.volume as number, reduced(toInput(r.conditions), r.measured.values.pressure!)] });
        }
        out.volume = plot({
          label: '入れ物の大きさと圧力。破線は理論値、点ははかった値です。',
          x: { min: 40, max: 160, ticks: [50, 100, 150], label: '入れ物の大きさ（%）' }, y: { max: 2.5, ticks: [0, 1, 2] },
          items: [{ kind: 'line', name: 'theory', points: curve }, ...dots],
        });
      }
      if (level >= 2) {
        // 横軸は基準の温度での速さにそろえ、温度を変えると山が動くのが見えるようにする。
        const scale = Math.sqrt(input.temperature / BASE.temperature), total = summary?.histogram.reduce((a, b) => a + b, 0) || 1;
        const bars = Array.from(summary?.histogram ?? [], (count, i): Point => [i * SPEED_BIN_WIDTH * scale, count / total / (SPEED_BIN_WIDTH * scale)]);
        const curve = Array.from({ length: SPEED_BINS * 3 }, (_, i): Point => {
          const v = (i * SPEED_BIN_WIDTH) / 3;
          return [v * scale, maxwellDensity(v) / scale];
        });
        out.speed = plot({
          label: '粒の速さの分布。棒は数えた割合、破線は理論の分布です。',
          x: { min: 0, max: 6.4, ticks: [0, 2, 4, 6], label: '粒の速さ（基準の温度での √(kT/m) を1）' },
          y: { max: niceMax(Math.max(...bars.map((b) => b[1]), ...curve.map((c) => c[1])) * 1.05) },
          items: [{ kind: 'bars', name: 'bar', width: SPEED_BIN_WIDTH * scale, points: bars }, { kind: 'line', name: 'theory', points: curve }],
        });
      }
      return out;
    },
    destroy: close,
  };
}

export const world: World = {
  info,
  async open(host) {
    const gpu = await openGpu(host.canvas, MAX_COUNT * 16, host.onFailure);
    try {
      let observation: Observation;
      const parts = await createGasGpu(gpu, MAX_COUNT, (sample) => observation.add(sample));
      return runtime(host, 'webgpu', (o) => { observation = o; return parts; }, () => gpu.destroy());
    } catch (error) {
      gpu.destroy();
      throw error;
    }
  },
  openLight(host) {
    const paint = createGasLight(host.canvas);
    let particles = createParticles(1, SEED), conditions = gasConditions(BASE), tally = emptyTally();
    return runtime(host, 'cpu', (observation) => ({
      reset(p, c) { particles = p; conditions = c; tally = emptyTally(); },
      setConditions(c) { conditions = c; tally = emptyTally(); },
      step(steps) { stepParticles(particles, conditions, steps, tally); },
      sample() {
        observation.add(sampleFromTally(tally, conditions, meanSquareSpeed(particles), speedHistogram(particles)));
        tally = emptyTally();
      },
      draw(camera, _seconds, trail, effect, bare) { paint(camera, particles, conditions, trail, effect, bare); },
    }), () => {});
  },
};
