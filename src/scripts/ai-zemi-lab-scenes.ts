// ABOUTME: Builds the miniature juice stand, power town and meadow from the shared WebGL primitives.
// ABOUTME: Draws the same lab meshes in 2D or reveals the original juice SVG when WebGL is unavailable.

import { createBuilder, createGLScene, pushBox, type MeshBuilder } from './ai-zemi-webgl';
import type { MeadowPopulation, TownPlan } from './ai-zemi-core';

type Color = [number, number, number];
type JuiceScene = { kind: 'juice'; weather: string; people: number; eco: boolean; revenue: number };
type TownScene = TownPlan & { kind: 'town'; period: number; stored: number; unmet: number };
type MeadowScene = MeadowPopulation & { kind: 'meadow' };
type LabScene = JuiceScene | TownScene | MeadowScene;

const cream: Color = [1, 0.94, 0.78];
const orange: Color = [1, 0.42, 0.13];
const teal: Color = [0.08, 0.58, 0.53];
const leaf: Color = [0.26, 0.65, 0.25];
const navy: Color = [0.1, 0.23, 0.42];
const gold: Color = [1, 0.82, 0.19];

function juiceStand(b: MeshBuilder, s: JuiceScene, t: number) {
  pushBox(b, -0.6, 0.44, -0.35, 2.15, 0.88, 1.25, cream);
  pushBox(b, -0.6, 0.92, 0.2, 2.35, 0.15, 0.48, teal);
  for (const x of [-1.5, 0.3]) pushBox(b, x, 1.35, -0.65, 0.09, 1, 0.09, navy);
  for (let i = 0; i < 7; i++) {
    pushBox(b, -1.65 + 0.35 * i, 1.82, -0.32, 0.35, 0.21, 1.65, i % 2 ? cream : orange);
  }
  for (let i = 0; i < 4; i++) {
    pushBox(b, -1.35 + i * 0.2, 1.1, 0.2, 0.13, 0.22, 0.13, s.eco ? leaf : orange);
  }
  // Each gold tile on the till represents a full 1,000 yen of sales.
  for (let i = 0; i < Math.floor(s.revenue / 1000); i++) {
    pushBox(b, 0.15, 1.04 + i * 0.07, 0.2, 0.24, 0.06, 0.18, gold);
  }
  const crowd = Math.round(s.people / 6);
  for (let i = 0; i < crowd; i++) {
    const x = -1.6 + ((i * 0.58 + t * 0.22) % 3.5);
    const z = 0.85 + (i % 2) * 0.4;
    const bounce = Math.abs(Math.sin(t * 2 + i)) * 0.06;
    pushBox(b, x, 0.23 + bounce, z, 0.22, 0.43, 0.2, [teal, orange, navy][i % 3]);
    pushBox(b, x, 0.53 + bounce, z, 0.21, 0.21, 0.21, cream);
  }
  if (s.weather === 'sunny') {
    pushBox(b, 1.65, 1.98, -1.1, 0.45, 0.45, 0.45, gold);
  } else {
    pushBox(b, 1.42, 1.93, -0.9, 1.2, 0.24, 0.5, cream);
    pushBox(b, 1.5, 2.1, -0.9, 0.58, 0.25, 0.44, cream);
    if (s.weather === 'rainy') {
      for (let i = 0; i < 9; i++) {
        pushBox(b, 0.92 + (i % 3) * 0.38, 1.7 - ((t + i * 0.31) % 1.65), -0.8 + (i % 2) * 0.3, 0.04, 0.18, 0.04, navy);
      }
    }
  }
}

function windmill(b: MeshBuilder, x: number, angle: number) {
  const hub = 1.25;
  pushBox(b, x, hub / 2, -0.94, 0.09, hub, 0.1, cream);
  for (let i = 0; i < 3; i++) {
    const start = b.positions.length;
    pushBox(b, 0, 0.24, 0, 0.09, 0.48, 0.08, cream);
    const a = angle + i * Math.PI * 2 / 3;
    for (let j = start; j < b.positions.length; j += 3) {
      const [px, py] = [b.positions[j], b.positions[j + 1]];
      b.positions[j] = x + px * Math.cos(a) - py * Math.sin(a);
      b.positions[j + 1] = hub + px * Math.sin(a) + py * Math.cos(a);
      b.positions[j + 2] -= 0.86;
      const [nx, ny] = [b.normals[j], b.normals[j + 1]];
      b.normals[j] = nx * Math.cos(a) - ny * Math.sin(a);
      b.normals[j + 1] = nx * Math.sin(a) + ny * Math.cos(a);
    }
  }
}

function powerTown(b: MeshBuilder, s: TownScene, t: number) {
  for (let i = 0; i < s.panels; i++) {
    const x = -1.6 + i % 3 * 0.72;
    const z = 0.08 + Math.floor(i / 3) * 0.62;
    pushBox(b, x, 0.12, z, 0.12, 0.24, 0.12, cream);
    pushBox(b, x, 0.26, z, 0.65, 0.07, 0.45, navy);
    pushBox(b, x, 0.3, z, 0.025, 0.015, 0.44, cream);
  }
  for (let i = 0; i < s.turbines; i++) windmill(b, -1.6 + i * 1.05, t * (s.weather === 'windy' ? 3 : 1.5));
  for (const x of [0.65, 1.5]) {
    pushBox(b, x, 0.32, 0.32, 0.65, 0.64, 0.72, cream);
    pushBox(b, x, 0.71, 0.32, 0.78, 0.18, 0.84, orange);
    pushBox(b, x, 0.37, 0.7, 0.35, 0.23, 0.04, s.unmet ? navy : gold);
  }
  if (s.capacity > 0) {
    pushBox(b, 0, 0.2, 1.13, 1.45, 0.34, 0.2, navy);
    const fill = 1.35 * s.stored / s.capacity;
    if (fill > 0) pushBox(b, -0.675 + fill / 2, 0.2, 1.25, fill, 0.23, 0.06, gold);
  }
}

function meadow(b: MeshBuilder, s: MeadowScene, t: number) {
  for (let i = 0; i < s.grass; i++) {
    pushBox(b, -1.9 + (i * 17 % 40) / 10, 0.12, -1.22 + (i * 13 % 25) / 10, 0.1, 0.24, 0.1, leaf);
  }
  for (const species of ['rabbits', 'foxes'] as const) {
    const rabbit = species === 'rabbits';
    for (let i = 0; i < s[species]; i++) {
      const x = -1.86 + (i * 11 % 38) / 10 + Math.sin(t + i) * 0.08;
      const z = (rabbit ? -1.02 : 0.26) + (i * 7 % 12) / 10;
      const y = 0.18 + Math.abs(Math.sin(t * 2 + i)) * (rabbit ? 0.1 : 0.03);
      const fur = rabbit ? cream : orange;
      pushBox(b, x, y, z, 0.29, 0.21, 0.2, fur);
      pushBox(b, x + 0.13, y + 0.12, z, 0.17, 0.17, 0.18, fur);
      for (const side of [-0.055, 0.055]) {
        pushBox(b, x + 0.12, y + 0.24, z + side, 0.055, rabbit ? 0.22 : 0.09, 0.05, fur);
      }
      pushBox(b, x + 0.21, y + 0.1, z, 0.06, 0.05, 0.07, navy);
      pushBox(b, x + 0.16, y + 0.15, z + 0.09, 0.04, 0.04, 0.025, navy);
      if (rabbit) {
        pushBox(b, x - 0.17, y + 0.06, z, 0.09, 0.09, 0.09, cream);
      } else {
        pushBox(b, x - 0.21, y + 0.05, z, 0.2, 0.11, 0.11, orange);
        pushBox(b, x - 0.33, y + 0.09, z, 0.09, 0.1, 0.1, cream);
      }
    }
  }
}

function buildScene(s: LabScene, t: number) {
  const mesh = createBuilder();
  let sky: Color = [0.71, 0.9, 0.98];
  pushBox(mesh, 0, -0.23, 0, 4.6, 0.4, 3.0, [0.62, 0.46, 0.3]);
  pushBox(mesh, 0, -0.02, 0, 4.6, 0.12, 3.0, s.kind === 'juice' ? [0.91, 0.78, 0.6] : [0.58, 0.79, 0.42]);
  if (s.kind === 'town') {
    powerTown(mesh, s, t);
    if (s.period === 3) sky = [0.12, 0.2, 0.36];
    else if (s.period === 2) sky = [0.99, 0.79, 0.65];
    else if (s.weather === 'cloudy') sky = [0.72, 0.77, 0.81];
  } else if (s.kind === 'meadow') {
    meadow(mesh, s, t);
  } else {
    juiceStand(mesh, s, t);
    if (s.weather !== 'sunny') sky = s.weather === 'rainy' ? [0.55, 0.63, 0.74] : [0.76, 0.8, 0.84];
  }
  return { mesh, sky };
}

// Orthographic side view for devices without WebGL. Paint far faces first.
function drawFallback(canvas: HTMLCanvasElement, state: LabScene) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = Math.max(1, canvas.clientWidth);
  canvas.height = Math.max(1, canvas.clientHeight);
  const scale = Math.min(canvas.width / 6.3, canvas.height / 3.5);
  const { mesh, sky } = buildScene(state, 0);
  const rgb = (c: number[]) => 'rgb(' + c.map(v => Math.round(v * 255)).join(',') + ')';
  ctx.fillStyle = rgb(sky);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const groundEnd = 2 * 6 * 18;
  const groundFaces = [];
  const objectFaces = [];
  for (let i = 0; i < mesh.positions.length; i += 18) {
    const light = mesh.normals[i] * 0.35 + mesh.normals[i + 1] * 0.6 + mesh.normals[i + 2];
    if (light <= 0) continue;
    const path = new Path2D();
    let depth = 0;
    for (const [corner, offset] of [0, 3, 6, 15].entries()) {
      const [x, y, z] = mesh.positions.slice(i + offset, i + offset + 3);
      const px = canvas.width / 2 + (x - 0.35 * z) * scale;
      const py = canvas.height * 0.66 + (0.45 * z + 0.16 * x - y) * scale;
      if (!corner) path.moveTo(px, py);
      else path.lineTo(px, py);
      depth += 0.35 * x + 0.51 * y + z;
    }
    path.closePath();
    const face = { path, depth, color: rgb(mesh.colors.slice(i, i + 3).map(v => v * (0.63 + 0.32 * light))) };
    if (i < groundEnd) groundFaces.push(face);
    else objectFaces.push(face);
  }
  for (const layer of [groundFaces, objectFaces]) {
    for (const face of layer.sort((a, b) => a.depth - b.depth)) {
      ctx.fillStyle = face.color;
      ctx.fill(face.path);
    }
  }
}

export function mountLabScene(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-lab-webgl]')!;
  const fallback = root.querySelector<HTMLElement | SVGElement>('[data-lab-fallback]')!;
  let state: LabScene;
  function useFallback() {
    canvas.hidden = true;
    fallback.removeAttribute('hidden');
    if (state && fallback instanceof HTMLCanvasElement) drawFallback(fallback, state);
  }
  const scene = createGLScene(canvas, 0.27, 0.44, 6.6, useFallback);
  canvas.hidden = !scene;
  fallback.toggleAttribute('hidden', Boolean(scene));
  let started = false;
  function frame(t: number) {
    const { mesh, sky } = buildScene(state, t);
    scene?.setMesh(mesh, sky, false);
  }
  return (next: LabScene) => {
    state = next;
    if (!scene || canvas.hidden) return useFallback();
    frame(0);
    scene.renderOnce();
    if (!started) {
      started = true;
      scene.startLoop(frame, false);
    }
  };
}
