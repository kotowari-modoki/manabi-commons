// ABOUTME: 分子の世界の軽量版の描画です。同じカメラで粒を奥から順に並べ、Canvas 2D で描きます。
// ABOUTME: 計算は model.ts をそのまま使うので、GPU 版と同じ条件・同じはかり方になります。
import { fitCanvas } from '../core/gpu';
import type { OrbitCamera } from '../core/camera';
import { MARK_SECONDS, type GasConditions, type Particles } from './model';
import { EDGES, FAST, FASTEST, SLOW, drawRadius, markStrength, toWorld, type Trail } from './look';

const COLORS = 10;
const SPRITE = 64;

/** ガラス玉の絵を、速さの色ごとに一度だけ描いておく */
function sprites(): HTMLCanvasElement[] {
  return Array.from({ length: COLORS }, (_, i) => {
    const t = i / (COLORS - 1);
    const rgb = SLOW.map((s, k) => Math.round((s + (FAST[k] - s) * t) * 215 + 40)).join(' ');
    const canvas = Object.assign(document.createElement('canvas'), { width: SPRITE, height: SPRITE });
    const ctx = canvas.getContext('2d')!, c = SPRITE / 2;
    const body = ctx.createRadialGradient(c, c, 0, c, c, c);
    body.addColorStop(0, `rgb(${rgb} / .3)`);
    body.addColorStop(0.6, `rgb(${rgb} / .45)`);
    body.addColorStop(0.9, `rgb(${rgb} / 1)`);
    body.addColorStop(1, `rgb(${rgb} / 0)`);
    ctx.fillStyle = body;
    ctx.fillRect(0, 0, SPRITE, SPRITE);
    ctx.fillStyle = 'rgb(255 255 255 / .85)';
    ctx.beginPath();
    ctx.arc(c * 0.7, c * 0.62, c * 0.13, 0, 7);
    ctx.fill();
    return canvas;
  });
}

export function createGasLight(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を使えません');
  const balls = sprites();
  return function draw(camera: OrbitCamera, particles: Particles, conditions: GasConditions, trail: Trail, effect: boolean): void {
    fitCanvas(canvas, 1.5);
    const { width, height } = canvas;
    camera.aspect = width / height;
    const project = camera.projector(width, height);
    const back = ctx.createLinearGradient(0, 0, 0, height);
    back.addColorStop(0, '#060818');
    back.addColorStop(1, '#101a45');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);

    const { place, motion, marks, count } = particles;
    const { speed } = conditions;
    if (effect) {
      ctx.fillStyle = '#ffb84a';
      for (let i = 0; i < count; i++) {
        const left = 1 - place[i * 4 + 3] / MARK_SECONDS;
        if (left <= 0) continue;
        const p = project(toWorld(conditions, marks[i * 4], marks[i * 4 + 1], marks[i * 4 + 2]));
        if (!p) continue;
        ctx.globalAlpha = left * 0.55 * markStrength(count);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.scale * 0.045, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    const lines = (points: ReturnType<typeof project>[][], color: string, thick: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = thick;
      ctx.beginPath();
      for (const line of points) line.forEach((p, i) => p && (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    };
    lines(EDGES.map((edge) => edge.map(([x, y, z]) => project(toWorld(conditions, x, y, z)))), 'rgb(120 180 255 / .75)', Math.max(1.5, height / 320));

    const seen = [];
    for (let i = 0; i < count; i++) {
      const o = i * 4, p = project(toWorld(conditions, place[o], place[o + 1], place[o + 2]));
      if (p) seen.push({ p, t: (Math.hypot(motion[o], motion[o + 1], motion[o + 2]) * speed) / FASTEST });
    }
    seen.sort((a, b) => b.p.depth - a.p.depth);
    const radius = drawRadius(count);
    for (const { p, t } of seen) {
      const r = Math.max(1.5, p.scale * radius);
      ctx.drawImage(balls[Math.min(COLORS - 1, Math.floor(t * COLORS))], p.x - r, p.y - r, r * 2, r * 2);
    }
    lines([trail.points.map(project)], 'rgb(255 250 210 / .6)', Math.max(1.5, height / 380));
    const head = project(trail.head);
    if (head) {
      ctx.lineWidth = Math.max(2, height / 260);
      ctx.strokeStyle = '#fffbe0';
      ctx.beginPath();
      ctx.arc(head.x, head.y, Math.max(6, head.scale * (radius + 0.015)), 0, 7);
      ctx.stroke();
    }
  };
}
