// ABOUTME: 宇宙の世界の軽量版の描画です。同じカメラで、太陽・惑星・小惑星・通った道を Canvas 2D に描きます。
// ABOUTME: 惑星の動きは GPU 版とまったく同じ計算です。小惑星の数だけを減らしています。
import { fitCanvas } from '../core/gpu';
import type { OrbitCamera, Vec3 } from '../core/camera';
import { theoryPath, type System } from './model';
import { LOOKS, SUN_SIZE, arrows, toWorld, type Trails } from './look';

const css = (c: number[], alpha = 1) => `rgb(${c.map((v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2))).join(' ')} / ${alpha})`;

export function createOrbitLight(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を使えません');
  const stars = Array.from({ length: 260 }, (_, i) => [(i * 0.6180339) % 1, (i * 0.7548776) % 1, ((i * 0.5698402) % 1) ** 3]);
  return function draw(camera: OrbitCamera, system: System, trails: Trails, dust: Float32Array, effect: boolean): void {
    fitCanvas(canvas, 1.5);
    const { width, height } = canvas;
    camera.aspect = width / height;
    const project = camera.projector(width, height), thin = Math.max(1, height / 520);
    const back = ctx.createRadialGradient(width * 0.3, height * 0.6, 0, width * 0.3, height * 0.6, width * 0.8);
    back.addColorStop(0, '#16243a');
    back.addColorStop(1, '#04060d');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#dfe8ff';
    for (const [x, y, s] of stars) {
      ctx.globalAlpha = 0.25 + s * 0.7;
      ctx.fillRect(x * width, y * height, thin * (1 + s), thin * (1 + s));
    }
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#a58e76';
    for (let i = 0; i < dust.length; i += 4) {
      const p = project(toWorld(dust[i] - system.place[0], dust[i + 1] - system.place[1]));
      if (p) ctx.fillRect(p.x, p.y, thin * 1.4, thin * 1.4);
    }
    ctx.globalAlpha = 1;
    const line = (points: Vec3[], color: string, wide: number, dash: number[] = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = wide;
      ctx.setLineDash(dash);
      ctx.beginPath();
      points.map(project).forEach((p, i, all) => { if (p) (i && all[i - 1] ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); });
      ctx.stroke();
      ctx.setLineDash([]);
    };
    trails.lines.forEach((points, i) => line(points, i === 0 ? '#5fa8ff' : 'rgb(200 180 130 / .55)', thin * (i === 0 ? 2 : 1.1)));
    if (effect) line(theoryPath(system.input).map(([x, y]) => toWorld(x, y)), 'rgb(230 238 255 / .75)', thin, [thin * 6, thin * 6]);

    const balls = [{ at: [0, 0, 0] as Vec3, id: 'sun', size: SUN_SIZE * Math.cbrt(system.input.sun) }];
    system.kinds.forEach((k, i) => {
      if (i === 0 && system.outcome === 'collided') return;
      const { x, y } = system.around(i + 1);
      balls.push({ at: toWorld(x, y), id: k.id, size: LOOKS[k.id].size });
    });
    const sun = project([0, 0, 0]);
    const seen = balls.map((b) => ({ ...b, p: project(b.at) })).filter((b) => b.p).sort((a, b) => b.p!.depth - a.p!.depth);
    for (const { id, size, p } of seen) {
      const { x, y } = p!, r = Math.max(2, p!.scale * size), look = LOOKS[id];
      let paint: CanvasGradient;
      if (!look) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
        glow.addColorStop(0, 'rgb(255 170 70 / .8)');
        glow.addColorStop(1, 'rgb(255 120 30 / 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
        paint = ctx.createRadialGradient(x, y, 0, x, y, r);
        paint.addColorStop(0, '#fffbe8');
        paint.addColorStop(1, '#ffb13d');
      } else {
        const way = sun ? Math.atan2(sun.y - y, sun.x - x) : 0;
        paint = ctx.createRadialGradient(x + Math.cos(way) * r * 0.6, y + Math.sin(way) * r * 0.6, 0, x, y, r * 1.5);
        paint.addColorStop(0, css(look.a.map((v) => v * 1.4)));
        paint.addColorStop(1, css(look.b.map((v) => v * 0.12)));
      }
      ctx.fillStyle = paint;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
      if (!look?.ring) continue;
      ctx.strokeStyle = css(look.a, 0.7);
      ctx.lineWidth = r * 0.45;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.8, r * 0.6, 0.25, -0.35, Math.PI + 0.35);
      ctx.stroke();
    }
    if (effect && system.outcome !== 'collided') for (const { from, to, color } of arrows(system)) {
      line([from, to], css(color), thin * 2.4);
      const a = project(from), b = project(to);
      if (!a || !b) continue;
      const way = Math.atan2(b.y - a.y, b.x - a.x), size = thin * 8;
      ctx.fillStyle = css(color);
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(way) * size, b.y + Math.sin(way) * size);
      for (const turn of [2.4, -2.4]) ctx.lineTo(b.x + Math.cos(way + turn) * size, b.y + Math.sin(way + turn) * size);
      ctx.fill();
    }
  };
}
