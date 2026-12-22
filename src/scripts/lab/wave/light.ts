// ABOUTME: 波の世界の軽量版の描画です。同じカメラから見た水面を、画素ごとに水平面として求めて色をつけます。
// ABOUTME: 計算は model.ts の Water をそのまま使います。盛り上がりは明るさだけで表します。
import { fitCanvas } from '../core/gpu';
import type { OrbitCamera } from '../core/camera';
import { SIZE, type Setup, type Water } from './model';
import { PROBE_COLOR, SOURCE_COLOR, UNIT } from './look';

const WIDTH = 460;
const css = (c: number[]) => `rgb(${c.map((v) => Math.round(255 * v ** (1 / 2.2))).join(' ')})`;

export function createWaveLight(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D を使えません');
  const small = document.createElement('canvas');
  const pen = small.getContext('2d')!;
  let image: ImageData | null = null;
  return function draw(camera: OrbitCamera, water: Water, setup: Setup, effect: boolean, settled: number, bare: boolean): void {
    fitCanvas(canvas, 1.5);
    const { width, height } = canvas;
    camera.aspect = width / height;
    const w = Math.min(WIDTH, width), h = Math.round((w * height) / width);
    if (!image || small.width !== w || small.height !== h) {
      Object.assign(small, { width: w, height: h });
      image = pen.createImageData(w, h);
    }
    const { data } = image, { grid, height: u, amplitude } = water;
    const scale = (grid * UNIT) / SIZE, eye = camera.eye;
    // 遠くの水面が写る高さを、水平線とする
    const forward = camera.target.map((t, i) => t - eye[i]), flat = 400 / (Math.hypot(forward[0], forward[2]) || 1);
    const horizon = (camera.projector(w, h)([eye[0] + forward[0] * flat, 0, eye[2] + forward[2] * flat])?.y ?? 0) / h;
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      // 一つの行は、水平面の上でもまっすぐな線になる
      const a = camera.onPlane(0, v, 0), b = camera.onPlane(1, v, 0);
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        data[o + 3] = 255;
        if (!a || !b) {
          // 空。水平線に近いほど明るくかすむ
          const up = Math.min(1, Math.max(0, (horizon - v) * 2.2));
          data[o] = 196 - 92 * up; data[o + 1] = 217 - 62 * up; data[o + 2] = 226 - 26 * up;
          continue;
        }
        const t = (x + 0.5) / w, px = a[0] + (b[0] - a[0]) * t, pz = a[2] + (b[2] - a[2]) * t;
        const i = Math.floor(px * scale + grid / 2), j = Math.floor(pz * scale + grid / 2);
        let light = 0, warm = 0, dark = 0;
        if (i > 0 && j > 0 && i < grid - 1 && j < grid - 1) {
          const k = j * grid + i;
          light = (u[k] - u[k + 1] + u[k] - u[k + grid]) * 0.75 + u[k] * 0.12;
          if (effect && !bare) {
            warm = Math.min(1, Math.max(0, (amplitude[k] - 1.05) / 0.85)) * 0.32;
            dark = Math.min(1, Math.max(0, (0.55 - amplitude[k]) / 0.43)) * 0.6 * settled;
          }
        }
        // 近くは底の砂がすけるあさい水、遠くは空の色を映す水
        const far = 1 - Math.exp(-Math.hypot(px - eye[0], pz - eye[2]) * 0.16), s = Math.min(1.5, Math.max(0.45, 0.92 + light * 0.75)) * (1 - dark * 0.62);
        data[o] = (52 + 118 * far) * s + warm * 215 + dark * 14;
        data[o + 1] = (158 + 42 * far) * s + warm * 20 - dark * 26;
        data[o + 2] = (160 + 54 * far) * s - warm * 90 + dark * 22;
      }
    }
    pen.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(small, 0, 0, width, height);
    const project = camera.projector(width, height);
    for (const [s, color] of [...setup.sources.map((s) => [s, css(SOURCE_COLOR)] as const), [setup.probe, css(PROBE_COLOR)] as const]) {
      const p = project([s.x / UNIT, 0.02, s.z / UNIT]);
      if (!p) continue;
      const r = p.scale * 0.042, flat = Math.sin(Math.max(0.12, camera.pitch));
      if (!bare) {
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.5, p.scale * 0.006);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.scale * 0.085, p.scale * 0.085 * flat, 0, 0, 7);
        ctx.stroke();
      }
      // 白い帯のある浮き。明るさは上から光が当たっているように重ねる
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, 7);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#f6f4ee';
      ctx.fillRect(p.x - r, p.y - r * 0.32, r * 2, r * 0.42);
      const shade = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.5, r * 0.1, p.x, p.y, r * 1.15);
      shade.addColorStop(0, 'rgb(255 255 255 / .55)');
      shade.addColorStop(0.35, 'rgb(255 255 255 / 0)');
      shade.addColorStop(1, 'rgb(10 50 70 / .6)');
      ctx.fillStyle = shade;
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      ctx.restore();
    }
  };
}
