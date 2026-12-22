// ABOUTME: 分子の世界の軽量版の描画です。同じカメラで粒を奥から順に並べ、Canvas 2D で描きます。
// ABOUTME: 計算は model.ts をそのまま使うので、GPU 版と同じ条件・同じはかり方になります。
import { fitCanvas } from '../core/gpu';
import type { OrbitCamera } from '../core/camera';
import { MARK_SECONDS, type GasConditions, type Particles } from './model';
import { EDGES, FASTEST, tint, drawRadius, markStrength, toWorld, type Trail } from './look';

const COLORS = 10;
const SPRITE = 128;

/** つやのある玉の絵を、速さの色ごとに一度だけ描いておく */
function sprites(): HTMLCanvasElement[] {
  const css = (c: number[], k: number) => `rgb(${c.map((v) => Math.round(255 * Math.min(1, v * k) ** (1 / 2.2))).join(' ')})`;
  return Array.from({ length: COLORS }, (_, i) => {
    const color = tint(i / (COLORS - 1)), canvas = Object.assign(document.createElement('canvas'), { width: SPRITE, height: SPRITE });
    const ctx = canvas.getContext('2d')!, c = SPRITE / 2;
    const body = ctx.createRadialGradient(c * 0.68, c * 0.55, 0, c * 0.9, c * 0.85, c * 1.2);
    body.addColorStop(0, css(color, 1.5));
    body.addColorStop(0.5, css(color, 0.75));
    body.addColorStop(1, css(color, 0.13));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(c, c, c - 0.5, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgb(255 255 255 / .5)';
    ctx.beginPath();
    ctx.ellipse(c * 0.66, c * 0.52, c * 0.2, c * 0.13, -0.6, 0, 7);
    ctx.fill();
    return canvas;
  });
}

export function createGasLight(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を使えません');
  const balls = sprites();
  return function draw(camera: OrbitCamera, particles: Particles, conditions: GasConditions, trail: Trail, effect: boolean, bare: boolean): void {
    fitCanvas(canvas, 1.5);
    const { width, height } = canvas;
    camera.aspect = width / height;
    const project = camera.projector(width, height);
    const back = ctx.createLinearGradient(0, 0, 0, height);
    back.addColorStop(0, '#101a33');
    back.addColorStop(0.45, '#1c2b50');
    back.addColorStop(1, '#080d1e');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);

    const { place, motion, marks, count } = particles;
    const { speed } = conditions;
    if (effect && !bare) {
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
      // カメラのすぐ前の粒は、見たい所をかくさないように描かない
      if (p && p.depth > camera.distance * 0.45) seen.push({ p, t: (Math.hypot(motion[o], motion[o + 1], motion[o + 2]) * speed) / FASTEST });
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
