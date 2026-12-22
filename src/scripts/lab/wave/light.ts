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
  return function draw(camera: OrbitCamera, water: Water, setup: Setup, effect: boolean, settled: number): void {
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
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      // 一つの行は、水平面の上でもまっすぐな線になる
      const a = camera.onPlane(0, v, 0), b = camera.onPlane(1, v, 0);
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        data[o + 3] = 255;
        if (!a || !b) {
          data[o] = 4; data[o + 1] = 34; data[o + 2] = 66;
          continue;
        }
        const t = (x + 0.5) / w, px = a[0] + (b[0] - a[0]) * t, pz = a[2] + (b[2] - a[2]) * t;
        const i = Math.floor(px * scale + grid / 2), j = Math.floor(pz * scale + grid / 2);
        let light = 0, warm = 0, dark = 0;
        if (i > 0 && j > 0 && i < grid - 1 && j < grid - 1) {
          const k = j * grid + i;
          light = (u[k] - u[k + 1] + u[k] - u[k + grid]) * 0.75 + u[k] * 0.12;
          if (effect) {
            warm = Math.min(1, Math.max(0, (amplitude[k] - 1.05) / 0.85)) * 0.32;
            dark = Math.min(1, Math.max(0, (0.55 - amplitude[k]) / 0.43)) * 0.6 * settled;
          }
        }
        const far = Math.min(1, Math.hypot(px - eye[0], pz - eye[2]) / 9);
        const s = Math.min(1.6, Math.max(0.25, 0.8 + light)) * (1 - dark * 0.7);
        data[o] = (8 + 12 * far + 20 * Math.max(0, light)) * s + warm * 200;
        data[o + 1] = (128 - 80 * far) * s + warm * 60;
        data[o + 2] = (165 - 80 * far) * s - warm * 60 + dark * 30;
      }
    }
    pen.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(small, 0, 0, width, height);
    const project = camera.projector(width, height);
    for (const [s, color] of [...setup.sources.map((s) => [s, css(SOURCE_COLOR)] as const), [setup.probe, css(PROBE_COLOR)] as const]) {
      const p = project([s.x / UNIT, 0.02, s.z / UNIT]);
      if (!p) continue;
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, p.scale * 0.006);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.scale * 0.028, 0, 7);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.scale * 0.075, p.scale * 0.075 * Math.sin(Math.max(0.15, camera.pitch)), 0, 0, 7);
      ctx.stroke();
    }
  };
}
