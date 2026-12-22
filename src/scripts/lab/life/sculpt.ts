// ABOUTME: 玉や棒をなめらかにつなげて、一つの立体を彫り出します。動物の体と、木の葉の茂みに使います。
// ABOUTME: 形は「表面までの距離」で表し、ます目に区切って表面だけを三角形にします。面の向きも距離の変わり方から求めます。
import type { Vec3 } from '../core/camera';

const { min, max, hypot, floor, ceil, sqrt } = Math;

/** a から b までの、太さの変わる棒。a と b が同じなら玉。squash で軸ごとにつぶす */
export interface Part { a: Vec3; b?: Vec3; ra: number; rb?: number; squash?: Vec3; color: Vec3; /** つなぎ目のなめらかさ */ join?: number }

function distance(p: Part, x: number, y: number, z: number): number {
  const s = p.squash, b = p.b ?? p.a;
  let px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2], bx = b[0] - p.a[0], by = b[1] - p.a[1], bz = b[2] - p.a[2];
  if (s) { px /= s[0]; py /= s[1]; pz /= s[2]; bx /= s[0]; by /= s[1]; bz /= s[2]; }
  const length = bx * bx + by * by + bz * bz, t = length ? min(1, max(0, (px * bx + py * by + pz * bz) / length)) : 0;
  const d = hypot(px - bx * t, py - by * t, pz - bz * t) - (p.ra + ((p.rb ?? p.ra) - p.ra) * t);
  return s ? d * min(s[0], s[1], s[2]) : d;
}

export interface Field { at(x: number, y: number, z: number): number; color(x: number, y: number, z: number): Vec3; low: Vec3; high: Vec3 }

export function join(parts: Part[], bumps: (x: number, y: number, z: number) => number = () => 0): Field {
  const both = (x: number, y: number, z: number, tint: Vec3 | null): number => {
    let d = 1e9;
    for (const p of parts) {
      const next = distance(p, x, y, z), k = p.join ?? 0.05, h = max(0, min(1, 0.5 + (0.5 * (d - next)) / k));
      d = d > 1e8 ? next : d + (next - d) * h - k * h * (1 - h);
      if (tint) for (let i = 0; i < 3; i++) tint[i] += (p.color[i] - tint[i]) * h;
    }
    return d + bumps(x, y, z);
  };
  const low: Vec3 = [1e9, 1e9, 1e9], high: Vec3 = [-1e9, -1e9, -1e9];
  for (const p of parts) for (const [c, r] of [[p.a, p.ra], [p.b ?? p.a, p.rb ?? p.ra]] as [Vec3, number][]) for (let i = 0; i < 3; i++) {
    const reach = r * (p.squash?.[i] ?? 1) + 0.12;
    low[i] = min(low[i], c[i] - reach);
    high[i] = max(high[i], c[i] + reach);
  }
  return {
    low, high,
    at: (x, y, z) => both(x, y, z, null),
    color(x, y, z) {
      const tint: Vec3 = [...parts[0].color];
      both(x, y, z, tint);
      return tint;
    },
  };
}

/** 表面をまたぐます目ごとに点を一つ置き、となりの点と結ぶ。位置・向き・色の9つの数を並べる */
export function carve(field: Field, step: number): number[] {
  const n = field.low.map((v, i) => ceil((field.high[i] - v) / step) + 1), [nx, ny, nz] = n;
  const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const place = (i: number, axis: number) => field.low[axis] + i * step;
  const values = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) values[at(i, j, k)] = field.at(place(i, 0), place(j, 1), place(k, 2));
  const found = new Map<number, number[]>();
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let count = 0, x = 0, y = 0, z = 0;
    for (let e = 0; e < 12; e++) {
      const axis = floor(e / 4), u = e & 1, v = (e >> 1) & 1, from = [0, 0, 0];
      from[(axis + 1) % 3] = u;
      from[(axis + 2) % 3] = v;
      const to = [...from];
      to[axis] = 1;
      const a = values[at(i + from[0], j + from[1], k + from[2])], b = values[at(i + to[0], j + to[1], k + to[2])];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      count++;
      x += from[0] + (to[0] - from[0]) * t;
      y += from[1] + (to[1] - from[1]) * t;
      z += from[2] + (to[2] - from[2]) * t;
    }
    if (!count) continue;
    const p: Vec3 = [place(i + x / count, 0), place(j + y / count, 1), place(k + z / count, 2)], e = step * 0.5;
    const g = [field.at(p[0] + e, p[1], p[2]) - field.at(p[0] - e, p[1], p[2]), field.at(p[0], p[1] + e, p[2]) - field.at(p[0], p[1] - e, p[2]), field.at(p[0], p[1], p[2] + e) - field.at(p[0], p[1], p[2] - e)];
    const l = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]) || 1;
    found.set(at(i, j, k), [...p, g[0] / l, g[1] / l, g[2] / l, ...field.color(...p)]);
  }
  const out: number[] = [];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = values[at(i, j, k)] < 0;
    for (let axis = 0; axis < 3; axis++) {
      const next = [i, j, k];
      next[axis]++;
      if (inside === values[at(next[0], next[1], next[2])] < 0) continue;
      const corner = (u: number, v: number) => {
        const c = [i, j, k];
        c[(axis + 1) % 3] -= u;
        c[(axis + 2) % 3] -= v;
        return found.get(at(c[0], c[1], c[2]));
      };
      const [a, b, c, d] = [corner(1, 1), corner(0, 1), corner(0, 0), corner(1, 0)];
      if (!a || !b || !c || !d) continue;
      for (const p of inside ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) out.push(...p);
    }
  }
  return out;
}

/** 目や鼻のような、小さくてつるりとした玉 */
export function bead(center: Vec3, size: Vec3, color: Vec3, rows = 6): number[] {
  const out: number[] = [], sides = rows * 2;
  const at = (r: number, s: number) => {
    const a = (r / rows) * Math.PI, b = (s / sides) * Math.PI * 2, n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
    return [...n.map((v, i) => center[i] + v * size[i]), ...n, ...color];
  };
  for (let r = 0; r < rows; r++) for (let s = 0; s < sides; s++) {
    const a = at(r, s), b = at(r + 1, s), c = at(r + 1, s + 1), d = at(r, s + 1);
    for (const p of [a, b, c, a, c, d]) out.push(...p);
  }
  return out;
}
