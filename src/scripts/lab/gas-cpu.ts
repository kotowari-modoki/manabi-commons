// ABOUTME: WebGPU を使えない環境のための、CPU 計算と Canvas 2D 描画による軽量版です。
// ABOUTME: 計算は gas-model.ts をそのまま使うので、GPU 版と同じ条件・同じはかり方になります。
import {
  MARK_SECONDS, emptyTally, meanSquareSpeed, sampleFromTally, speedHistogram, stepParticles,
  type GasConditions, type Particles,
} from './gas-model';
import {
  FASTEST_COLOR, MARGIN, VIEW_WIDTH, drawRadius, fitCanvas, markAlpha,
  type BackendEvents, type GasBackend, type Rgb, type ViewStyle,
} from './gas-view';

const COLOR_STEPS = 12;
const css = (c: Rgb) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;

export function createCpuBackend(canvas: HTMLCanvasElement, events: BackendEvents): GasBackend {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D を使えません');
  const ctx = context;
  let particles: Particles;
  let conditions: GasConditions;
  let tally = emptyTally();

  return {
    kind: 'cpu',
    reset(nextParticles, nextConditions) {
      particles = nextParticles;
      conditions = nextConditions;
      tally = emptyTally();
    },
    setConditions(next) {
      conditions = next;
      tally = emptyTally();
    },
    step(steps) {
      stepParticles(particles, conditions, steps, tally);
    },
    sample() {
      if (tally.steps === 0) return;
      const sample = sampleFromTally(tally, conditions, meanSquareSpeed(particles), speedHistogram(particles));
      tally = emptyTally();
      events.onSample(sample);
    },
    draw(style) {
      fitCanvas(canvas);
      const unit = canvas.width / VIEW_WIDTH;
      const { state, marks, count } = particles;
      const { width, height, speed } = conditions;
      const px = (x: number) => (MARGIN + x * width) * unit;
      const py = (y: number) => (MARGIN + (1 - y) * height) * unit;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (style.showMarks) {
        ctx.fillStyle = css(style.mark);
        for (let i = 0; i < count; i++) {
          const left = 1 - marks[i * 4 + 2] / MARK_SECONDS;
          if (left <= 0) continue;
          ctx.globalAlpha = markAlpha(count) * left;
          ctx.beginPath();
          ctx.arc(px(marks[i * 4]), py(marks[i * 4 + 1]), unit * 0.035, 0, 7);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // 色ごとに一つの図形へまとめ、塗る回数を減らす。
      const radius = Math.max(1, drawRadius(count) * unit);
      const paths = Array.from({ length: COLOR_STEPS }, () => new Path2D());
      for (let i = 0; i < count; i++) {
        const o = i * 4;
        const v = Math.hypot(state[o + 2], state[o + 3]) * speed;
        const path = paths[Math.min(COLOR_STEPS - 1, Math.floor((v / FASTEST_COLOR) * COLOR_STEPS))];
        const x = px(state[o]), y = py(state[o + 1]);
        path.moveTo(x + radius, y);
        path.arc(x, y, radius, 0, 7);
      }
      paths.forEach((path, i) => {
        const t = i / (COLOR_STEPS - 1);
        ctx.fillStyle = css(style.slow.map((s, k) => s + (style.fast[k] - s) * t) as Rgb);
        ctx.fill(path);
      });

      ctx.strokeStyle = css(style.ink);
      ctx.lineWidth = Math.max(2, unit * 0.007);
      ctx.beginPath();
      ctx.arc(px(state[0]), py(state[1]), Math.max(radius, unit * 0.012) + ctx.lineWidth, 0, 7);
      ctx.stroke();
    },
    destroy() {},
  };
}
