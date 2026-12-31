// ABOUTME: Builds the five AI-Zemi islands and progress markers from the local learner profile.
// ABOUTME: Shares one orthographic projection between rendering, label placement and triangle picking.

import type { CurriculumCategoryId, ThemeId } from './ai-zemi-core';
import { band, createBuilder, rgb, triangle, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { ball as oval, post as tower, smoothNormals, softBox as pushBox } from './ai-zemi-shapes';

export interface WebGLMapState {
  theme: ThemeId;
  completedAreas: string[];
  reviewAreas: string[];
  boatUnlocked: boolean;
  growthStage: number;
}

interface Island {
  id: CurriculumCategoryId;
  x: number;
  z: number;
  height: number;
  radius: number;
  grass: number;
}

export const islands: Island[] = [
  { id: 'day-1', x: -3.08, z: 0.82, height: 0.64, radius: 1.32, grass: 0x98df68 },
  { id: 'day-2', x: -1.72, z: -1.72, height: 0.78, radius: 1.23, grass: 0x63d9ac },
  { id: 'day-3', x: 0, z: 1.47, height: 0.55, radius: 1.36, grass: 0xffd566 },
  { id: 'day-4', x: 1.72, z: -1.72, height: 0.7, radius: 1.3, grass: 0xb1e650 },
  { id: 'day-5', x: 3.08, z: 0.82, height: 0.84, radius: 1.25, grass: 0xbfa2ff },
];

export const homeView = { yaw: 0, pitch: 0.65, zoom: 1, offsetX: 0, offsetY: 0 };
export const zoomLimits = { min: 0.8, max: 2.5 };

// Keep the point under the initial pinch midpoint under the moving midpoint.
export function zoomView(view: typeof homeView, scale: number, from: [number, number] = [0, 0], to = from) {
  const zoom = Math.max(zoomLimits.min, Math.min(zoomLimits.max, view.zoom * scale));
  const limit = Math.max(0, zoom - 1);
  const offset = (axis: 0 | 1, old: number) =>
    limit === 0 ? 0 : Math.max(-limit, Math.min(limit, to[axis] - (from[axis] - old) * zoom / view.zoom));
  return { ...view, zoom, offsetX: offset(0, view.offsetX), offsetY: offset(1, view.offsetY) };
}

export function moveView(view: typeof homeView, yaw: number, pitch: number, scale: number, u = 0, v = 0) {
  return {
    ...zoomView(view, scale, [u, v]),
    yaw: view.yaw + yaw,
    pitch: Math.max(0.42, Math.min(1.17, view.pitch + pitch)),
  };
}

export function mapCamera(view: typeof homeView, aspect: number, hasVisitor = false) {
  const { yaw, pitch } = view;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const up = Math.cos(pitch), depth = Math.sin(pitch);
  // Fit the shore and the tallest landmark, including when the long axis turns vertical.
  let halfWidth = 0, bottom = Infinity, top = -Infinity;
  for (const { x, z, radius, height } of islands) {
    const y = -(x * s + z * c) * depth;
    halfWidth = Math.max(halfWidth, Math.abs(x * c - z * s) + radius + 0.37);
    bottom = Math.min(bottom, y - radius * depth - 0.53);
    top = Math.max(top, y + Math.max((height + 1.7) * up, radius * depth + height * up) + 0.35);
  }
  // Reserve foreground water for the entire visit so the camera never jumps on surfacing or diving.
  if (hasVisitor) bottom -= 0.9;
  return cameraMatrix(view, aspect, Math.max((top - bottom) / 2, halfWidth / aspect), (top + bottom) / 2);
}

export function visitorCamera(view: typeof homeView, aspect: number) {
  // Leave water around the longest tail and above the whale's spray.
  return cameraMatrix(view, aspect, Math.max(1.12, 1.38 / aspect), 0.14);
}

function cameraMatrix(view: typeof homeView, aspect: number, halfHeight: number, center: number) {
  const { yaw, pitch, zoom, offsetX, offsetY } = view;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const up = Math.cos(pitch), depth = Math.sin(pitch);
  const sy = zoom / halfHeight;
  const sx = sy / aspect;
  // Column-major, with the nearest surface at the smallest clip-space Z.
  return new Float32Array([
    c * sx, -s * depth * sy, -s * up / 50, 0,
    0, up * sy, -depth / 50, 0,
    -s * sx, -c * depth * sy, -c * up / 50, 0,
    offsetX, offsetY - center * sy, 0, 1,
  ]);
}

export function project(m: Float32Array, x: number, y: number, z: number): Vec3 {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

export function mapPins(m: Float32Array, width: number, height: number) {
  const shores = islands.map(island => {
    const [u, v, depth] = project(m, island.x, 0, island.z);
    const rx = island.radius * Math.hypot(m[0], m[8]) * width / 2;
    const ry = island.radius * Math.hypot(m[1], m[9]) * height / 2;
    const rise = island.height * m[5] * height / 2;
    return { x: (1 + u) * width / 2, y: (1 - v) * height / 2, rx, ry, rise, depth };
  });
  return shores.map(shore => {
    const x = shore.x, y = shore.y + shore.ry;
    // Leave the nearer island tappable even when its neighbour is directly behind it.
    const covered = shores.some(other =>
      other.depth < shore.depth && Math.abs(x - other.x) < 0.9 * other.rx &&
      y > other.y - other.ry - other.rise - 8 && y < other.y + other.ry + 12);
    return { x, y, visible: !covered && x > 12 && x < width - 12 && y > 8 && y < height - 8 };
  });
}

// Interpolate depth only at the tap. This avoids a second GPU pass or a pixel readback.
export function pickIsland(models: ReturnType<typeof buildIslands>, m: Float32Array, u: number, v: number, time = 0) {
  let best = Infinity;
  let hit: CurriculumCategoryId | undefined;
  function check(id: CurriculumCategoryId, mesh: MeshBuilder) {
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 9) {
      const [ax, ay, az] = project(m, p[i], p[i + 1], p[i + 2]);
      const [bx, by, bz] = project(m, p[i + 3], p[i + 4], p[i + 5]);
      const [cx, cy, cz] = project(m, p[i + 6], p[i + 7], p[i + 8]);
      const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(det) < 1e-10) continue;
      const b = ((u - ax) * (cy - ay) - (v - ay) * (cx - ax)) / det;
      const c = ((v - ay) * (bx - ax) - (u - ax) * (by - ay)) / det;
      if (b < -1e-6 || c < -1e-6 || b + c > 1.000001) continue;
      const depth = az + b * (bz - az) + c * (cz - az);
      if (depth < best) {
        best = depth;
        hit = id;
      }
    }
  }
  for (const { id, mesh } of models) {
    check(id, mesh);
    if (id === 'day-3') check(id, windmillBlades(time));
  }
  return hit;
}

const cream = rgb(0xfff5db), navy = rgb(0x203558), coral = rgb(0xff493e), gold = rgb(0xffbc29);

function terrain(mesh: MeshBuilder, island: Island, phase: number) {
  const { x, height: y, z, radius, grass } = island;
  // Reuse the same irregular coastline at each elevation so adjacent strata meet exactly.
  const CORNERS = 18, SIDES = 72, first = mesh.positions.length / 3;
  const size = Array.from({ length: CORNERS }, (_, i) => 1 + 0.065 * Math.cos(i * 1.9 + phase) + 0.05 * Math.sin(i * 0.75 - phase));
  const between = (values: number[], at: number) => {
    const i = Math.floor(at), f = at - i, e = f * f * (3 - 2 * f);
    return values[i % CORNERS] * (1 - e) + values[(i + 1) % CORNERS] * e;
  };
  const rise = Array.from({ length: CORNERS }, (_, i) => 0.04 * Math.sin(i + phase));
  const coast = Array.from({ length: SIDES }, (_, k) => {
    const a = k * 2 * Math.PI / SIDES, at = k * CORNERS / SIDES, r = radius * between(size, at);
    return { dx: r * Math.cos(a), dz: 0.94 * r * Math.sin(a), rise: between(rise, at) };
  });
  const layer = (size: number, h: number, roughness: number): Vec3[] =>
    coast.map(({ dx, dz, rise }) => [x + dx * size, h + rise * roughness, z + dz * size]);
  let rim = layer(1.05, -0.14, 0);
  function add(size: number, h: number, roughness: number, color: number) {
    const next = layer(size, h, roughness);
    band(mesh, rim, next, rgb(color));
    rim = next;
  }
  add(0.97, 0.08, 0.4, 0xffcf76);
  add(0.8, 0.15, 0.7, 0xffebad);
  add(0.76, y * 0.52, 1, 0xb86c48);
  add(0.775, y * 0.61, 1, 0xffb46a);
  add(0.72, y - 0.14, 0.6, 0xcf7a50);
  add(0.79, y - 0.09, 0.6, 0x257961);
  add(0.74, y, 0, grass);
  add(0, y, 0, grass);
  smoothNormals(mesh, first);

  for (const [dx, dz, size] of [[-0.62, -0.23, 1], [-0.68, 0.16, 0.72], [0.57, -0.35, 0.9]]) {
    const tx = x + dx, tz = z + dz;
    tower(mesh, tx, y, tz, 0.05, 0.04, 0.26 * size, rgb(0x8c4727), 12);
    tower(mesh, tx, y + 0.14 * size, tz, 0.24 * size, 0, 0.43 * size, rgb(0x13865a), 12);
    tower(mesh, tx, y + 0.32 * size, tz, 0.18 * size, 0, 0.38 * size, rgb(0x32bf68), 12);
  }
  for (const [dx, dz, size] of [[-0.47, 0.93, 0.13], [-0.64, 0.87, 0.086], [0.9, 0.52, 0.14]]) {
    oval(mesh, x + dx, 0.12, z + dz, size, size, size * 0.8, rgb(0x978b86));
  }
  for (const [dx, dz] of [[-0.4, 0.48], [0.17, 0.62], [0.46, 0.25]]) {
    oval(mesh, x + dx, y + 0.04, z + dz, 0.07, 0.065, 0.07, cream);
    oval(mesh, x + dx + 0.09, y + 0.04, z + dz - 0.09, 0.06, 0.075, 0.06, coral);
  }
}

function manapiko(mesh: MeshBuilder, { x, height: y, z }: Island, stage: number) {
  const mint = rgb(0xa9ed81), sky = rgb(0x64ffff);
  oval(mesh, x, y + 0.23, z, 0.31, 0.29, 0.25, mint);
  for (const dir of [-1, 1]) {
    oval(mesh, x + dir * 0.39, y + 0.66, z, 0.11, 0.16, 0.13, sky);
    oval(mesh, x + dir * 0.32, y + 0.26, z + 0.1, 0.1, 0.12, 0.13, mint);
  }
  oval(mesh, x, y + 0.68, z, 0.46, 0.42, 0.36, mint);
  oval(mesh, x, y + 0.7, z + 0.19, 0.38, 0.31, 0.24, navy);
  for (const dir of [-1, 1]) {
    oval(mesh, x + dir * 0.14, y + 0.79, z + 0.403, 0.043, 0.075, 0.036, sky);
  }
  oval(mesh, x, y + 0.65, z + 0.43, 0.066, 0.031, 0.017, sky);
  oval(mesh, x, y + 1.1, z, 0.1, 0.12, 0.1, gold);
  if (stage < 2) return;
  const leaf = rgb(0x19a24d);
  tower(mesh, x, y + 1.14, z, 0.03, 0.025, stage > 2 ? 0.27 : 0.14, leaf);
  for (const d of [-1, 1]) oval(mesh, x + d * 0.14, y + 1.26, z, 0.17, 0.08, 0.1, leaf);
  const pink = rgb(0xff548a);
  if (stage === 3) oval(mesh, x, y + 1.44, z, 0.14, 0.19, 0.14, pink);
  if (stage === 4) {
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      oval(mesh, x + Math.sin(a) * 0.15, y + 1.51 + Math.cos(a) * 0.15, z, 0.12, 0.12, 0.1, pink);
    }
    oval(mesh, x, y + 1.51, z + 0.08, 0.11, 0.11, 0.1, gold);
  }
  if (stage === 5) {
    const point = (i: number): Vec3 => {
      const r = i % 2 ? 0.15 : 0.34;
      return [x + r * Math.sin(i * Math.PI / 5), y + 1.55 + r * Math.cos(i * Math.PI / 5), z];
    };
    for (let i = 0; i < 10; i++) {
      triangle(mesh, [x, y + 1.55, z + 0.12], point(i + 1), point(i), rgb(0xffde28));
      triangle(mesh, [x, y + 1.55, z - 0.12], point(i), point(i + 1), gold);
    }
  }
}

const mill = islands.find(island => island.id === 'day-3')!;
export const hub: Vec3 = [mill.x, mill.height + 0.88, mill.z + 0.43];
export const bladeAngle = (time: number) => -0.62 * time;

// The GPU rotates the initial mesh. Only a tap needs the rotated vertices on the CPU.
export function windmillBlades(time: number) {
  const mesh = createBuilder();
  for (let i = 0; i < 4; i++) {
    const a = 0.6 + i * Math.PI / 2 + bladeAngle(time);
    const blade = (r: number, w: number): Vec3 =>
      [hub[0] + r * Math.cos(a) - w * Math.sin(a), hub[1] + r * Math.sin(a) + w * Math.cos(a), hub[2]];
    triangle(mesh, blade(0, 0), blade(0.73, -0.1), blade(0.73, 0.1), navy);
    triangle(mesh, blade(0, 0), blade(0.73, 0.1), blade(0.32, 0.08), rgb(0x1686a6));
  }
  return mesh;
}

function landmark(mesh: MeshBuilder, island: Island, stage: number) {
  const { id, x, height: y, z } = island;
  switch (id) {
    case 'day-1':
      manapiko(mesh, island, stage);
      break;
    case 'day-2':
      tower(mesh, x, y, z, 0.33, 0.29, 0.36, cream);
      tower(mesh, x, y + 0.36, z, 0.29, 0.26, 0.22, coral);
      tower(mesh, x, y + 0.58, z, 0.26, 0.22, 0.31, cream);
      tower(mesh, x, y + 0.89, z, 0.34, 0.34, 0.09, navy);
      tower(mesh, x, y + 0.98, z, 0.22, 0.22, 0.26, rgb(0xffdf46));
      tower(mesh, x, y + 1.24, z, 0.36, 0, 0.29, coral);
      pushBox(mesh, x, y + 0.15, z + 0.32, 0.15, 0.3, 0.04, navy);
      break;
    case 'day-3':
      tower(mesh, x, y, z, 0.41, 0.27, 0.88, cream);
      tower(mesh, x, y + 0.88, z, 0.4, 0, 0.39, rgb(0xef6339));
      pushBox(mesh, x, y + 0.15, z + 0.38, 0.17, 0.3, 0.06, rgb(0x894626));
      oval(mesh, ...hub, 0.14, 0.14, 0.12, gold);
      break;
    case 'day-4':
      tower(mesh, x, y, z, 0.2, 0.12, 1.1, rgb(0xa0522b));
      for (const d of [-1, 1]) {
        oval(mesh, x + d * 0.31, y + 0.91, z, 0.4, 0.42, 0.44, rgb(0x1ca753));
        oval(mesh, x + d * 0.38, y + 0.91, z + 0.43, 0.097, 0.1, 0.09, coral);
      }
      oval(mesh, x, y + 1.27, z, 0.48, 0.46, 0.5, rgb(0x76d639));
      oval(mesh, x - 0.11, y + 1.38, z + 0.47, 0.1, 0.1, 0.09, coral);
      break;
    case 'day-5':
      tower(mesh, x, y, z, 0.49, 0.49, 0.09, navy);
      tower(mesh, x, y + 0.09, z, 0.26, 0.18, 0.2, gold);
      tower(mesh, x, y + 0.29, z, 0.23, 0.29, 0.65, cream);
      tower(mesh, x, y + 0.94, z, 0.29, 0.22, 0.28, cream);
      tower(mesh, x, y + 1.22, z, 0.22, 0, 0.38, coral);
      oval(mesh, x, y + 0.87, z + 0.26, 0.155, 0.16, 0.07, navy);
      oval(mesh, x, y + 0.87, z + 0.29, 0.11, 0.11, 0.07, rgb(0x39bff4));
      for (const d of [-1, 1]) {
        triangle(mesh, [x, y + 0.27, z], [x + d * 0.55, y + 0.09, z], [x + d * 0.44, y + 0.51, z], coral);
        triangle(mesh, [x, y + 0.27, z], [x + d * 0.44, y + 0.51, z], [x, y + 0.89, z], coral);
      }
  }
}

export function buildIslands(state: WebGLMapState) {
  return islands.map((island, i) => {
    const mesh = createBuilder();
    const { id, x, height: y, z } = island;
    terrain(mesh, island, i);
    landmark(mesh, island, state.growthStage);
    if (state.completedAreas.includes(id)) {
      const px = x + 0.6, pz = z + 0.35;
      tower(mesh, px, y, pz, 0.036, 0.03, 1.21, navy, 10);
      oval(mesh, px, y + 1.23, pz, 0.06, 0.06, 0.06, gold);
      triangle(mesh, [px, y + 0.81, pz], [px + 0.54, y + 1.01, pz - 0.08], [px, y + 1.18, pz], coral);
    }
    if (state.reviewAreas.includes(id)) {
      // The exclamation mark stays separate from the flag when both apply.
      oval(mesh, x - 0.64, y + 1.1, z + 0.23, 0.24, 0.28, 0.23, rgb(0xff8321));
      pushBox(mesh, x - 0.64, y + 1.2, z + 0.45, 0.067, 0.18, 0.04, navy);
      pushBox(mesh, x - 0.64, y + 1.02, z + 0.45, 0.067, 0.067, 0.04, navy);
    }
    return { ...island, mesh };
  });
}

export function boatPosition(unlocked: boolean, time: number): Vec3 {
  return [
    unlocked ? 0.84 * Math.sin(time * 0.47) : -0.48,
    0.07 + 0.035 * Math.sin(time * 2.5),
    -3.18 + 0.05 * Math.cos(time * 1.3),
  ];
}
