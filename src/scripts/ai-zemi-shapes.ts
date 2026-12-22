// ABOUTME: Smooth 3D shapes for the AI-Zemi scenes: rounded boxes, turned solids and spheres with soft normals.
// ABOUTME: Also names the surface materials that the WebGL2 renderer shades, such as wood, metal and grass.

import { triangle, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';

/** Surface kinds understood by the shader in ai-zemi-gl2.ts. The numbers are the ids it branches on. */
export const SURFACE = {
  matte: 0, wood: 1, metal: 2, gloss: 3, grass: 4, soil: 5, water: 6, leaf: 7, stone: 8,
} as const;
export type Surface = keyof typeof SURFACE;

/** A pure-white part of an instanced shape takes the tint of each instance. */
export const TINT: Vec3 = [1, 1, 1];

/** Everything pushed after this call gets the given surface. */
export function surface(mesh: MeshBuilder, name: Surface): void {
  (mesh.surfaces ??= []).push([mesh.positions.length / 3, SURFACE[name]]);
}

function vertex(mesh: MeshBuilder, p: Vec3, n: Vec3, color: Vec3): void {
  mesh.positions.push(p[0], p[1], p[2]);
  mesh.normals.push(n[0], n[1], n[2]);
  mesh.colors.push(color[0], color[1], color[2]);
}

type Corner = { p: Vec3; n: Vec3 };
function quad(mesh: MeshBuilder, a: Corner, b: Corner, c: Corner, d: Corner, color: Vec3): void {
  for (const k of [a, b, c, a, c, d]) vertex(mesh, k.p, k.n, color);
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** A box with rounded edges. Same arguments as pushBox; thin parts get a proportionally smaller radius. */
export function softBox(
  mesh: MeshBuilder, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: Vec3, radius = 0.05,
): void {
  const half: Vec3 = [sx / 2, sy / 2, sz / 2];
  const r = Math.min(radius, Math.min(...half) * 0.45);
  const inner = half.map(h => h - r);
  // Every face is a 3×3 grid: a flat middle, and border cells that bend towards the neighbouring faces.
  const at = (axis: number, sign: number, i: number, j: number): Corner => {
    const u = (axis + 1) % 3, w = (axis + 2) % 3;
    const cell = (k: number, a: number) => [-half[a], -inner[a], inner[a], half[a]][k];
    const p: Vec3 = [0, 0, 0];
    p[axis] = sign * half[axis];
    p[u] = cell(i, u);
    p[w] = cell(j, w);
    const core = p.map((v, k) => Math.max(-inner[k], Math.min(inner[k], v))) as Vec3;
    const n = unit([p[0] - core[0], p[1] - core[1], p[2] - core[2]]);
    return { p: [cx + core[0] + n[0] * r, cy + core[1] + n[1] * r, cz + core[2] + n[2] * r], n };
  };
  for (let axis = 0; axis < 3; axis += 1) {
    for (const sign of [1, -1]) {
      for (let i = 0; i < 3; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          const a = at(axis, sign, i, j), b = at(axis, sign, i + 1, j);
          const c = at(axis, sign, i + 1, j + 1), d = at(axis, sign, i, j + 1);
          if (sign > 0) quad(mesh, a, b, c, d, color);
          else quad(mesh, a, d, c, b, color);
        }
      }
    }
  }
}

/** Turns a profile of [radius, height] points around the vertical axis. Gentle bends are smooth, sharp ones stay crisp. */
export function lathe(mesh: MeshBuilder, [x, y, z]: Vec3, profile: Array<[number, number]>, color: Vec3, sides = 18): void {
  const slopes = profile.slice(1).map(([r, h], i) => {
    const dr = r - profile[i][0], dh = h - profile[i][1];
    const l = Math.hypot(dr, dh) || 1;
    return [dh / l, -dr / l] as const;
  });
  const blend = (i: number, j: number) => {
    const a = slopes[i], b = slopes[j];
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.72) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l] as const;
  };
  const corner = (k: number, side: number, slope: readonly [number, number]): Corner => {
    const a = side * 2 * Math.PI / sides, c = Math.cos(a), s = Math.sin(a);
    const [r, h] = profile[k];
    return { p: [x + r * c, y + h, z + r * s], n: [slope[0] * c, slope[1], slope[0] * s] };
  };
  slopes.forEach((_, i) => {
    const low = blend(i, i - 1), high = blend(i, i + 1);
    for (let k = 0; k < sides; k += 1) {
      const a = corner(i, k, low), b = corner(i + 1, k, high), c = corner(i + 1, k + 1, high), d = corner(i, k + 1, low);
      if (profile[i + 1][0] > 1e-6) for (const v of [a, b, c]) vertex(mesh, v.p, v.n, color);
      if (profile[i][0] > 1e-6) {
        const top = profile[i + 1][0] > 1e-6 ? c : b;
        for (const v of [a, top, d]) vertex(mesh, v.p, v.n, color);
      }
    }
  });
}

/** An upright cylinder or cone standing on y, closed at both ends. */
export function post(mesh: MeshBuilder, x: number, y: number, z: number, bottom: number, top: number, height: number,
  color: Vec3, sides = 16): void {
  const profile: Array<[number, number]> = [[0, 0], [bottom, 0], [top, height]];
  if (top > 1e-6) profile.push([0, height]);
  lathe(mesh, [x, y, z], profile, color, sides);
}

/** A smooth ellipsoid. */
export function ball(mesh: MeshBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number,
  color: Vec3, sides = 16, rings = 10): void {
  const at = (i: number, j: number): Corner => {
    const th = j * Math.PI / rings, ph = i * 2 * Math.PI / sides;
    const d: Vec3 = [Math.sin(th) * Math.cos(ph), -Math.cos(th), Math.sin(th) * Math.sin(ph)];
    return { p: [x + d[0] * rx, y + d[1] * ry, z + d[2] * rz], n: unit([d[0] / rx, d[1] / ry, d[2] / rz]) };
  };
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < sides; i += 1) {
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j);
      // The first and last rows end in a point, so each of their cells is a single triangle.
      if (j < rings - 1) for (const v of [a, b, c]) vertex(mesh, v.p, v.n, color);
      if (j > 0) for (const v of [a, c, d]) vertex(mesh, v.p, v.n, color);
    }
  }
}

/** A round rod between two points, for ropes, poles and pipes. */
export function rod(mesh: MeshBuilder, from: Vec3, to: Vec3, radius: number, color: Vec3, sides = 10): void {
  const along = unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
  const helper: Vec3 = Math.abs(along[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = unit([along[1] * helper[2] - along[2] * helper[1], along[2] * helper[0] - along[0] * helper[2], along[0] * helper[1] - along[1] * helper[0]]);
  const w: Vec3 = [along[1] * u[2] - along[2] * u[1], along[2] * u[0] - along[0] * u[2], along[0] * u[1] - along[1] * u[0]];
  const at = (end: Vec3, k: number): Corner => {
    const a = k * 2 * Math.PI / sides, c = Math.cos(a), s = Math.sin(a);
    const n: Vec3 = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s];
    return { p: [end[0] + n[0] * radius, end[1] + n[1] * radius, end[2] + n[2] * radius], n };
  };
  for (let k = 0; k < sides; k += 1) {
    const a = at(from, k), b = at(from, k + 1), c = at(to, k + 1), d = at(to, k);
    quad(mesh, a, b, c, d, color);
    triangle(mesh, to, d.p, c.p, color);
    triangle(mesh, from, b.p, a.p, color);
  }
}

/** A gabled roof whose ridge runs along x. */
export function gable(mesh: MeshBuilder, cx: number, y: number, cz: number, width: number, height: number, depth: number, color: Vec3): void {
  const x0 = cx - width / 2, x1 = cx + width / 2, z0 = cz - depth / 2, z1 = cz + depth / 2;
  const ridge0: Vec3 = [x0, y + height, cz], ridge1: Vec3 = [x1, y + height, cz];
  triangle(mesh, [x0, y, z1], [x1, y, z1], ridge1, color);
  triangle(mesh, [x0, y, z1], ridge1, ridge0, color);
  triangle(mesh, [x1, y, z0], [x0, y, z0], ridge0, color);
  triangle(mesh, [x1, y, z0], ridge0, ridge1, color);
  triangle(mesh, [x1, y, z1], [x1, y, z0], ridge1, color);
  triangle(mesh, [x0, y, z0], [x0, y, z1], ridge0, color);
  triangle(mesh, [x0, y, z0], [x1, y, z0], [x1, y, z1], color);
  triangle(mesh, [x0, y, z0], [x1, y, z1], [x0, y, z1], color);
}

/** Adds one mesh to another, moved by the given offset, together with its surfaces. */
export function append(to: MeshBuilder, from: MeshBuilder, at: Vec3 = [0, 0, 0]): void {
  const first = to.positions.length / 3;
  from.positions.forEach((v, i) => to.positions.push(v + at[i % 3]));
  for (const key of ['normals', 'colors'] as const) for (const v of from[key]) to[key].push(v);
  (to.surfaces ??= []).push([first, 0], ...(from.surfaces ?? []).map(([start, id]) => [start + first, id] as [number, number]));
}

/** Softens flat faces that meet at a gentle angle, from the given vertex on. Sharp edges stay. */
export function smoothNormals(mesh: MeshBuilder, first = 0, limit = 0.6): void {
  const { positions: p, normals } = mesh, flat = normals.slice();
  const near = new Map<string, number[]>();
  const key = (i: number) => `${Math.round(p[i] * 2e3)},${Math.round(p[i + 1] * 2e3)},${Math.round(p[i + 2] * 2e3)}`;
  for (let i = first * 3; i < p.length; i += 3) {
    const k = key(i), list = near.get(k);
    if (list) list.push(i); else near.set(k, [i]);
  }
  for (const group of near.values()) {
    for (const i of group) {
      const sum: Vec3 = [0, 0, 0];
      const counted = new Set<string>();
      for (const j of group) {
        // Two triangles of one flat face count once.
        const face = [0, 1, 2].map(k => flat[j + k].toFixed(3)).join();
        if (counted.has(face)) continue;
        counted.add(face);
        if (flat[i] * flat[j] + flat[i + 1] * flat[j + 1] + flat[i + 2] * flat[j + 2] < limit) continue;
        for (let k = 0; k < 3; k += 1) sum[k] += flat[j + k];
      }
      unit(sum).forEach((v, k) => { normals[i + k] = v; });
    }
  }
}

/** Where one copy of a shape stands. `turn` is around y, `lean` around z, both in radians. */
export interface Placement {
  at: Vec3;
  size?: number | Vec3;
  turn?: number;
  lean?: number;
  tint?: Vec3;
}
export interface Prop { shape: MeshBuilder; items: Placement[] }

/** The three rows of the 3×4 matrix for a placement, then its tint: 16 floats for the GPU. */
export function placementRow({ at, size = 1, turn = 0, lean = 0, tint = TINT }: Placement, out: Float32Array | number[], o: number): void {
  const [sx, sy, sz] = typeof size === 'number' ? [size, size, size] : size;
  const c = Math.cos(turn), s = Math.sin(turn), cl = Math.cos(lean), sl = Math.sin(lean);
  // Lean first, then turn.
  out[o] = c * cl * sx; out[o + 1] = -c * sl * sy; out[o + 2] = s * sz; out[o + 3] = at[0];
  out[o + 4] = sl * sx; out[o + 5] = cl * sy; out[o + 6] = 0; out[o + 7] = at[1];
  out[o + 8] = -s * cl * sx; out[o + 9] = s * sl * sy; out[o + 10] = c * sz; out[o + 11] = at[2];
  out[o + 12] = tint[0]; out[o + 13] = tint[1]; out[o + 14] = tint[2]; out[o + 15] = 0;
}

/** Copies every placement into one mesh, for the 2D painting and for tests. */
export function bake(base: MeshBuilder, props: Prop[]): MeshBuilder {
  const out: MeshBuilder = { positions: [...base.positions], normals: [...base.normals], colors: [...base.colors] };
  const m: number[] = new Array(16);
  for (const { shape, items } of props) {
    for (const item of items) {
      placementRow(item, m, 0);
      const scale = [0, 1, 2].map(k => m[k] ** 2 + m[4 + k] ** 2 + m[8 + k] ** 2 || 1);
      for (let i = 0; i < shape.positions.length; i += 3) {
        const [x, y, z] = [shape.positions[i], shape.positions[i + 1], shape.positions[i + 2]];
        const n = [shape.normals[i] / scale[0], shape.normals[i + 1] / scale[1], shape.normals[i + 2] / scale[2]];
        for (const r of [0, 4, 8]) out.positions.push(m[r] * x + m[r + 1] * y + m[r + 2] * z + m[r + 3]);
        out.normals.push(...unit([0, 4, 8].map(r => m[r] * n[0] + m[r + 1] * n[1] + m[r + 2] * n[2]) as Vec3));
        const c = shape.colors.slice(i, i + 3);
        out.colors.push(...(c.every(v => v === 1) ? [m[12], m[13], m[14]] : c));
      }
    }
  }
  return out;
}
