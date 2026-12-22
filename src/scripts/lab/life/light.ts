// ABOUTME: 生命の世界の軽量版の描画です。同じカメラで、地面の草の量・木・動物を奥から順に Canvas 2D に描きます。
// ABOUTME: 動物の行動は GPU 版とまったく同じ計算です。ちがうのは描き方だけです。
import { fitCanvas } from '../core/gpu';
import type { OrbitCamera, Projected, Vec3 } from '../core/camera';
import { SIZE, type Forest } from './model';
import { HALF, type Herd, type Seen } from './look';
import { PROPS } from './scenery';
import { VERTEX_FLOATS, fox, rabbit, type Mesh } from './mesh';

const TILE = 2;
/** これより大きく写る動物は、GPU 版と同じ立体を面ごとに塗る。多いと重いので、近いものから数を限る */
const DETAILED = 70, MOST = 7;
const SUN: Vec3 = [-0.67, 0.61, 0.43];

export function createLifeLight(canvas: HTMLCanvasElement) {
  const found = canvas.getContext('2d');
  if (!found) throw new Error('Canvas 2D を使えません');
  const ctx: CanvasRenderingContext2D = found;
  let shapes: { rabbit: Mesh; fox: Mesh } | null = null;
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

  function solid(s: Seen, camera: OrbitCamera, project: (p: Vec3) => Projected | null): void {
    shapes ??= { rabbit: rabbit(false), fox: fox(false) };
    const mesh = s.fox ? shapes.fox : shapes.rabbit, eye = camera.eye, c = Math.cos(s.way), k = Math.sin(s.way), faces: { depth: number; points: Projected[]; color: string }[] = [];
    const foot = project([s.x, 0, s.z]);
    if (foot) oval('rgb(10 30 10 / .4)', foot.x, foot.y, foot.scale * s.size * 0.36, foot.scale * s.size * 0.36 * Math.sin(Math.max(0.12, camera.pitch)));
    const turn = (x: number, z: number): [number, number] => [x * c - z * k, x * k + z * c];
    for (let i = 0; i < mesh.length; i += VERTEX_FLOATS * 3) {
      const corners = [0, 1, 2].map((j): Vec3 => {
        const o = i + j * VERTEX_FLOATS, [x, z] = turn(mesh[o], mesh[o + 2]);
        return [s.x + x * s.size, (mesh[o + 1] + s.hop) * s.size, s.z + z * s.size];
      });
      const [nx, nz] = turn(mesh[i + 3], mesh[i + 5]), ny = mesh[i + 4], [p] = corners;
      if (nx * (eye[0] - p[0]) + ny * (eye[1] - p[1]) + nz * (eye[2] - p[2]) < 0) continue;
      const points = corners.map(project);
      if (points.some((q) => !q)) continue;
      const light = Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) * 1.9 + 0.42 + ny * 0.14;
      const color = [6, 7, 8].map((o) => Math.round(255 * Math.min(1, mesh[i + o] * light) ** (1 / 2.2)));
      faces.push({ depth: points[0]!.depth + points[1]!.depth + points[2]!.depth, points: points as Projected[], color: `rgb(${color.join(' ')})` });
    }
    ctx.lineWidth = 1;
    for (const { points, color } of faces.sort((a, b) => b.depth - a.depth)) {
      shape(color, points.map((q) => [q.x, q.y]));
      // 面と面のすきまに、後ろの色が見えないようにする
      ctx.strokeStyle = color;
      ctx.closePath();
      ctx.stroke();
    }
    // 目は小さいので、面とは別に描く
    for (const side of [-1, 1]) {
      const [ex, ey, ez] = s.fox ? [0.475, 0.645, 0.08] : [0.226, 0.385, 0.09], [x, z] = turn(ex, ez * side), [nx, nz] = turn(0.45, side);
      const at: Vec3 = [s.x + x * s.size, (ey + s.hop) * s.size, s.z + z * s.size], p = project(at);
      if (!p || nx * (eye[0] - at[0]) + nz * (eye[2] - at[2]) < 0) continue;
      const r = p.scale * s.size * (s.fox ? 0.019 : 0.026);
      oval('#140d0a', p.x, p.y, r, r * 1.15);
      oval('#fff', p.x - r * 0.3, p.y - r * 0.4, r * 0.28, r * 0.28);
    }
  }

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
      oval('#d9742a', x - side * u * 0.5, foot - u * 0.42, u * 0.26, u * 0.11, -side * 0.3);
      oval('#d9742a', x, foot - u * 0.33, u * 0.36, u * 0.18);
      oval('#d9742a', x + side * u * 0.38, foot - u * 0.53, u * 0.17, u * 0.15);
      shape('#d9742a', [[x + side * u * 0.28, foot - u * 0.6], [x + side * u * 0.33, foot - u * 0.85], [x + side * u * 0.46, foot - u * 0.62]]);
      shape('#fff4e6', [[x + side * u * 0.44, foot - u * 0.58], [x + side * u * 0.7, foot - u * 0.46], [x + side * u * 0.42, foot - u * 0.42]]);
    } else {
      oval('#a98866', x - side * u * 0.03, foot - u * 0.21, u * 0.25, u * 0.19);
      oval('#a98866', x + side * u * 0.12, foot - u * 0.55, u * 0.045, u * 0.17, -side * 0.25);
      oval('#b08e6b', x + side * u * 0.19, foot - u * 0.34, u * 0.135, u * 0.125);
      oval('#fff', x - side * u * 0.27, foot - u * 0.24, u * 0.075, u * 0.075);
    }
  }

  return function draw(camera: OrbitCamera, forest: Forest, herd: Herd, effect: boolean, bare: boolean): void {
    fitCanvas(canvas, 1.5);
    const { width, height } = canvas;
    camera.aspect = width / height;
    const project = camera.projector(width, height);
    const eye = camera.eye, way = camera.target.map((t, i) => t - eye[i]), flat = 400 / (Math.hypot(way[0], way[2]) || 1);
    const horizon = Math.max(0, Math.min(height, project([eye[0] + way[0] * flat, 0, eye[2] + way[2] * flat])?.y ?? 0));
    const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon));
    sky.addColorStop(0, '#7fa9c9');
    sky.addColorStop(1, '#d3dfd9');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, horizon);
    const field = ctx.createLinearGradient(0, horizon, 0, height);
    field.addColorStop(0, '#8fae86');
    field.addColorStop(0.35, '#548a3c');
    field.addColorStop(1, '#4a8032');
    ctx.fillStyle = field;
    ctx.fillRect(0, horizon, width, height - horizon);
    for (let z = 0; z < SIZE; z += TILE) for (let x = 0; x < SIZE; x += TILE) {
      const corners = [[x, z], [x + TILE, z], [x + TILE, z + TILE], [x, z + TILE]].map(([a, b]) => project([a - HALF, 0, b - HALF]));
      if (corners.some((c) => !c)) continue;
      const k = z * SIZE + x, g = (forest.grass[k] + forest.grass[k + 1] + forest.grass[k + SIZE] + forest.grass[k + SIZE + 1]) / 4;
      const color = `rgb(${Math.round(138 - 62 * g)} ${Math.round(104 + 32 * g)} ${Math.round(62 - 10 * g)})`;
      shape(color, corners.map((c) => [c!.x, c!.y]));
      ctx.strokeStyle = color;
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
    const shown = herd.seen.flatMap((s) => {
      const p = project([s.x, 0, s.z]);
      // カメラのすぐ前の動物は、見たい所をかくさないように描かない
      return p && p.depth > camera.distance * 0.4 ? [{ p, s }] : [];
    });
    const near3d = new Set(shown.filter(({ p, s }) => p.scale * s.size > DETAILED && p.x > -200 && p.x < width + 200).sort((a, b) => a.p.depth - b.p.depth).slice(0, MOST).map(({ s }) => s.id));
    for (const { p, s } of shown) list.push({ p, draw: () => (near3d.has(s.id) ? solid(s, camera, project) : animal(p, s, camera, effect && !bare)) });
    list.sort((a, b) => b.p.depth - a.p.depth).forEach((item) => item.draw());
  };
}
