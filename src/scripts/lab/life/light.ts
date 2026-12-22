// ABOUTME: 生命の世界の軽量版の描画です。同じカメラで、地面の草の量・木・動物を奥から順に Canvas 2D に描きます。
// ABOUTME: 動物の行動は GPU 版とまったく同じ計算です。ちがうのは描き方だけです。
import { fitCanvas } from '../core/gpu';
import type { OrbitCamera, Projected } from '../core/camera';
import { SIZE, type Forest } from './model';
import { HALF, type Herd, type Seen } from './look';
import { PROPS } from './scenery';

const TILE = 2;

export function createLifeLight(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を使えません');
  const near = PROPS.filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < HALF + 9);
  const shape = (color: string, points: [number, number][]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.fill();
  };
  const oval = (color: string, x: number, y: number, rx: number, ry: number, turn = 0) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, turn, 0, 7);
    ctx.fill();
  };

  function animal({ x, y, scale }: Projected, s: Seen, camera: OrbitCamera, effect: boolean): void {
    const u = scale * s.size, side = Math.cos(s.way + camera.yaw) >= 0 ? 1 : -1, foot = y - s.hop * u;
    oval('rgb(10 30 10 / .35)', x, y, u * 0.34, u * 0.13);
    if (effect) {
      ctx.strokeStyle = s.fox ? '#ff9a2e' : '#e8f1ff';
      ctx.lineWidth = Math.max(1, u * 0.05);
      ctx.beginPath();
      ctx.ellipse(x, y, u * (s.fox ? 0.55 : 0.4), u * 0.24, 0, 0, 7);
      ctx.stroke();
    }
    if (s.fox) {
      oval('#ef7d1f', x - side * u * 0.5, foot - u * 0.42, u * 0.26, u * 0.11, -side * 0.3);
      oval('#ef7d1f', x, foot - u * 0.33, u * 0.36, u * 0.18);
      oval('#ef7d1f', x + side * u * 0.38, foot - u * 0.53, u * 0.17, u * 0.15);
      shape('#ef7d1f', [[x + side * u * 0.28, foot - u * 0.6], [x + side * u * 0.33, foot - u * 0.85], [x + side * u * 0.46, foot - u * 0.62]]);
      shape('#fff4e6', [[x + side * u * 0.44, foot - u * 0.58], [x + side * u * 0.7, foot - u * 0.46], [x + side * u * 0.42, foot - u * 0.42]]);
    } else {
      oval('#d9c3a6', x - side * u * 0.03, foot - u * 0.21, u * 0.25, u * 0.19);
      oval('#d9c3a6', x + side * u * 0.12, foot - u * 0.55, u * 0.045, u * 0.17, -side * 0.25);
      oval('#cdb494', x + side * u * 0.19, foot - u * 0.34, u * 0.135, u * 0.125);
      oval('#fff', x - side * u * 0.27, foot - u * 0.24, u * 0.075, u * 0.075);
    }
  }

  return function draw(camera: OrbitCamera, forest: Forest, herd: Herd, effect: boolean): void {
    fitCanvas(canvas, 1.5);
    const { width, height } = canvas;
    camera.aspect = width / height;
    const project = camera.projector(width, height);
    const back = ctx.createLinearGradient(0, 0, 0, height * 0.5);
    back.addColorStop(0, '#a9cbd4');
    back.addColorStop(1, '#3f7a3a');
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, width, height);
    for (let z = 0; z < SIZE; z += TILE) for (let x = 0; x < SIZE; x += TILE) {
      const corners = [[x, z], [x + TILE, z], [x + TILE, z + TILE], [x, z + TILE]].map(([a, b]) => project([a - HALF, 0, b - HALF]));
      if (corners.some((c) => !c)) continue;
      const k = z * SIZE + x, g = (forest.grass[k] + forest.grass[k + 1] + forest.grass[k + SIZE] + forest.grass[k + SIZE + 1]) / 4;
      const color = `rgb(${Math.round(150 - 78 * g)} ${Math.round(108 + 42 * g)} ${Math.round(66 - 8 * g)})`;
      shape(color, corners.map((c) => [c!.x, c!.y]));
      ctx.strokeStyle = 'rgb(20 60 20 / .18)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const list: { p: Projected; draw: () => void }[] = [];
    for (const t of near) {
      const p = project([t.x, 0, t.z]);
      if (!p) continue;
      list.push({ p, draw: () => {
        const u = p.scale * t.size;
        oval('rgb(10 40 10 / .3)', p.x + u * 0.3, p.y, u * 0.7, u * 0.25);
        if (t.kind === 'rock') return oval('#8b9092', p.x, p.y - u * 0.1, u * 0.34, u * 0.22);
        ctx.fillStyle = '#6b4630';
        ctx.fillRect(p.x - u * 0.09, p.y - u * 0.8, u * 0.18, u * 0.8);
        if (t.kind === 'pine') [0, 1, 2].forEach((i) => shape(['#2c6b34', '#35783a', '#428845'][i], [[p.x - u * (0.8 - i * 0.2), p.y - u * (0.45 + i * 0.6)], [p.x + u * (0.8 - i * 0.2), p.y - u * (0.45 + i * 0.6)], [p.x, p.y - u * (1.55 + i * 0.6)]]));
        else {
          oval('#3b7f35', p.x + u * 0.3, p.y - u * 1.15, u * 0.55, u * 0.45);
          oval('#4d9643', p.x - u * 0.1, p.y - u * 1.45, u * 0.75, u * 0.65);
        }
      } });
    }
    for (const s of herd.seen) {
      const p = project([s.x, 0, s.z]);
      if (p) list.push({ p, draw: () => animal(p, s, camera, effect) });
    }
    list.sort((a, b) => b.p.depth - a.p.depth).forEach((item) => item.draw());
  };
}
