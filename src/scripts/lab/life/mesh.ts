// ABOUTME: 森の立体（木・石・草・花・ウサギ・キツネ）の形と色を決めます。動物と茂みは sculpt.ts で彫り出します。
// ABOUTME: 頂点は位置・面の向き・色の9つの数です。動物は +x の向きを前とし、足もとを高さ0にします。
import { cross, sub, unit, type Vec3 } from '../core/camera';
import { bead, carve, join, type Part } from './sculpt';

export type Mesh = Float32Array<ArrayBuffer>;
export const VERTEX_FLOATS = 9;

class Builder {
  private out: number[] = [];
  triangle(a: Vec3, b: Vec3, c: Vec3, color: Vec3): void {
    const n = unit(cross(sub(b, a), sub(c, a)));
    for (const p of [a, b, c]) this.out.push(...p, ...n, ...color);
  }
  /** 底から先へ細くなる、角ばった柱や円すい */
  cone(from: Vec3, to: Vec3, r0: number, r1: number, sides: number, color: Vec3, turn = 0): void {
    const way = unit(sub(to, from)), x = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = cross(way, x);
    const ring = (c: Vec3, r: number, i: number): Vec3 => {
      const a = turn + (2 * Math.PI * i) / sides;
      return c.map((v, k) => v + (x[k] * Math.cos(a) + y[k] * Math.sin(a)) * r) as Vec3;
    };
    for (let i = 0; i < sides; i++) {
      const a = ring(from, r0, i), b = ring(from, r0, i + 1), c = ring(to, r1, i), d = ring(to, r1, i + 1);
      this.triangle(a, b, d, color);
      if (r1 > 0) this.triangle(a, d, c, color);
      this.triangle(b, a, from, color);
    }
  }
  done(): Mesh { return new Float32Array(this.out); }
}

const BARK: Vec3 = [0.16, 0.075, 0.04];

/** 位置から決まる、なめらかでない小さなでこぼこ */
const bumpy = (x: number, y: number, z: number) => Math.sin(x * 9.1 + y * 3.3) * Math.sin(y * 8.3 + z * 4.1) * Math.sin(z * 9.7 + x * 2.9);
const mesh = (...lists: number[][]): Mesh => new Float32Array(lists.flat());

export function pine(): Mesh {
  const b = new Builder(), out: number[] = [];
  b.cone([0, 0, 0], [0, 1.2, 0], 0.12, 0.07, 7, BARK);
  // 枝先がぎざぎざにたれる段を、上ほど小さく重ねる
  const tiers = 8, sides = 18;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), base = 0.42 + t * 0.33, top = base + 0.62, wide = 0.95 * (1 - k * 0.8);
    const point = (i: number): number[] => {
      const a = (i / sides) * Math.PI * 2 + t * 0.7, long = i % 2 ? 0.68 : 1 + 0.12 * Math.sin(i * 5 + t * 3), r = wide * long;
      return [Math.cos(a) * r, base - (i % 2 ? -0.07 : 0.1) * (1 - k * 0.5), Math.sin(a) * r, Math.cos(a) * 0.72, 0.69, Math.sin(a) * 0.72];
    };
    const shade = 0.75 + 0.55 * k, tip = [0.045 * shade, 0.165 * shade, 0.06 * shade], deep = tip.map((v) => v * 0.45);
    for (let i = 0; i < sides; i++) {
      const p = point(i), q = point(i + 1), n = [(p[3] + q[3]) / 2, 0.75, (p[5] + q[5]) / 2];
      out.push(...p, ...tip, 0, top, 0, ...n, ...deep, ...q, ...tip, ...p, ...deep, ...q, ...deep, 0, base + 0.16, 0, 0, -1, 0, ...deep);
    }
  }
  return mesh([...b.done()], out);
}
export function broadleaf(): Mesh {
  const leaf: Vec3 = [0.075, 0.215, 0.04], light: Vec3 = [0.12, 0.29, 0.055];
  const crown: Part[] = [{ a: [0, 1.72, 0], ra: 0.62, squash: [1.15, 0.9, 1.1], color: leaf, join: 0.12 }];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.62 - 0.03 * i;
    crown.push({ a: [Math.cos(a) * r, 1.42 + 0.085 * i, Math.sin(a) * r], ra: 0.36 - 0.012 * i, color: i > 4 ? light : leaf, join: 0.1 });
  }
  const wood: Part[] = [
    { a: [0, -0.05, 0], b: [0.04, 1.1, 0], ra: 0.15, rb: 0.08, color: BARK }, { a: [0.03, 0.7, 0], b: [0.45, 1.25, 0.15], ra: 0.06, rb: 0.03, color: BARK }, { a: [0.02, 0.8, 0], b: [-0.4, 1.3, -0.2], ra: 0.055, rb: 0.03, color: BARK },
  ];
  return mesh(carve(join(wood), 0.09), carve(join(crown, (x, y, z) => bumpy(x, y, z) * 0.07), 0.125));
}
export function rock(): Mesh {
  const grey: Vec3 = [0.2, 0.2, 0.19], moss: Vec3 = [0.13, 0.17, 0.08];
  return mesh(carve(join([
    { a: [0, 0.05, 0], ra: 0.3, squash: [1.2, 0.8, 1], color: grey, join: 0.03 }, { a: [0.36, 0, 0.14], ra: 0.17, color: grey, join: 0.03 }, { a: [-0.05, 0.2, 0.02], ra: 0.14, squash: [1.3, 0.6, 1.2], color: moss, join: 0.08 },
  ], (x, y, z) => bumpy(x * 1.3, y, z) * 0.035), 0.06));
}
/** 草のしげみ。葉は先が細く、外へしなる。高さは、その場所の草の量で変える */
export function tuft(): Mesh {
  const out: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.02 + 0.03 * i, x = Math.cos(a) * r, z = Math.sin(a) * r, tall = 0.3 + 0.075 * ((i * 5) % 4), lean = 0.07 + 0.028 * (i % 4);
    const side = [Math.sin(a) * 0.017, -Math.cos(a) * 0.017], root = [0.028, 0.105, 0.016], tip = [0.17, 0.36, 0.06];
    const at = (k: number, s: number) => {
      const w = s * (1 - k * k * 0.85);
      return [x + Math.cos(a) * lean * k * k * 1.6 + side[0] * w, tall * (k - 0.12 * k * k), z + Math.sin(a) * lean * k * k * 1.6 + side[1] * w, Math.cos(a) * 0.25, 0.95, Math.sin(a) * 0.25, ...root.map((c, n) => c + (tip[n] - c) * k)];
    };
    const [p, q, m, n, t] = [at(0, -1), at(0, 1), at(0.55, -1), at(0.55, 1), at(1, 0)];
    for (const v of [p, q, n, p, n, m, m, n, t]) out.push(...v);
  }
  return mesh(out);
}
export function flower(): Mesh {
  const out: number[] = [];
  for (const [x, z, h] of [[0, 0, 0.42], [0.16, 0.07, 0.34], [-0.1, 0.13, 0.37]]) {
    const b = new Builder();
    b.cone([x, 0, z], [x + 0.02, h, z], 0.009, 0.006, 3, [0.07, 0.2, 0.03]);
    out.push(...b.done(), ...bead([x + 0.02, h + 0.012, z], [0.018, 0.013, 0.018], [0.85, 0.5, 0.05], 3));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      out.push(...bead([x + 0.02 + c * 0.034, h + 0.006, z + s * 0.034], [0.021, 0.005, 0.021], [0.86, 0.85, 0.8], 3));
    }
  }
  return mesh(out);
}

const both = <T,>(make: (side: number) => T[]): T[] => [-1, 1].flatMap(make);
/** near は、すぐ近くで見るときの細かい形 */
export function rabbit(near: boolean): Mesh {
  const fur: Vec3 = [0.36, 0.235, 0.14], light: Vec3 = [0.62, 0.5, 0.38], white: Vec3 = [0.9, 0.86, 0.8], pink: Vec3 = [0.6, 0.27, 0.22];
  const body: Part[] = [
    { a: [-0.13, 0.2, 0], ra: 0.17, squash: [1.12, 1.06, 0.96], color: fur, join: 0.08 }, { a: [0.05, 0.2, 0], ra: 0.125, color: fur, join: 0.1 },
    { a: [0.09, 0.15, 0], ra: 0.08, color: light, join: 0.06 }, { a: [0.17, 0.36, 0], ra: 0.115, squash: [1.12, 0.98, 0.92], color: fur, join: 0.05 },
    { a: [0.265, 0.325, 0], ra: 0.052, squash: [1, 0.85, 1.05], color: light, join: 0.045 }, { a: [-0.315, 0.2, 0], ra: 0.062, color: white, join: 0.02 },
    ...both<Part>((s) => [
      { a: [0.13, 0.44, 0.045 * s], b: [0.04, 0.72, 0.075 * s], ra: 0.034, rb: 0.03, squash: [0.75, 1, 1.15], color: fur, join: 0.03 },
      { a: [0.145, 0.49, 0.052 * s], b: [0.07, 0.69, 0.078 * s], ra: 0.018, rb: 0.013, color: pink, join: 0.008 },
      { a: [-0.15, 0.13, 0.115 * s], ra: 0.095, squash: [1.15, 1, 0.62], color: fur, join: 0.03 },
      { a: [-0.16, 0.022, 0.12 * s], b: [0, 0.02, 0.125 * s], ra: 0.032, rb: 0.026, color: light, join: 0.03 },
      { a: [0.09, 0.15, 0.06 * s], b: [0.13, 0.02, 0.06 * s], ra: 0.036, rb: 0.026, color: light, join: 0.03 },
    ]),
  ];
  const dots = [bead([0.318, 0.343, 0], [0.012, 0.01, 0.014], pink, 4), ...both((s) => [
    bead([0.222, 0.385, 0.082 * s], [0.024, 0.028, 0.017], [0.012, 0.008, 0.006]), bead([0.236, 0.396, 0.0935 * s], [0.0065, 0.0065, 0.005], [2.2, 2.2, 2.2], 3),
  ])];
  return mesh(carve(join(body), near ? 0.0165 : 0.05), ...(near ? dots : []));
}
export function fox(near: boolean): Mesh {
  const fur: Vec3 = [0.62, 0.19, 0.035], white: Vec3 = [0.86, 0.8, 0.7], dark: Vec3 = [0.035, 0.022, 0.018];
  const body: Part[] = [
    { a: [-0.24, 0.41, 0], b: [0.16, 0.42, 0], ra: 0.125, rb: 0.135, squash: [1, 1.08, 0.92], color: fur, join: 0.08 }, { a: [0.2, 0.37, 0], ra: 0.115, color: white, join: 0.06 },
    { a: [0.22, 0.45, 0], b: [0.34, 0.58, 0], ra: 0.1, rb: 0.085, color: fur, join: 0.07 }, { a: [0.385, 0.62, 0], ra: 0.115, squash: [1.05, 0.9, 1.08], color: fur, join: 0.05 },
    { a: [0.45, 0.585, 0], b: [0.6, 0.555, 0], ra: 0.06, rb: 0.028, color: fur, join: 0.05 }, { a: [0.44, 0.55, 0], b: [0.59, 0.535, 0], ra: 0.048, rb: 0.022, color: white, join: 0.02 },
    { a: [-0.32, 0.43, 0], b: [-0.58, 0.36, 0.03], ra: 0.055, rb: 0.105, color: fur, join: 0.05 }, { a: [-0.58, 0.36, 0.03], b: [-0.78, 0.38, 0.05], ra: 0.105, rb: 0.07, color: fur, join: 0.05 }, { a: [-0.8, 0.385, 0.05], b: [-0.9, 0.41, 0.055], ra: 0.066, rb: 0.018, color: white, join: 0.03 },
    ...both<Part>((s) => [
      { a: [0.43, 0.565, 0.075 * s], ra: 0.05, color: white, join: 0.03 },
      { a: [0.365, 0.68, 0.075 * s], b: [0.35, 0.83, 0.1 * s], ra: 0.052, rb: 0.012, squash: [0.55, 1, 1], color: fur, join: 0.03 }, { a: [0.35, 0.79, 0.095 * s], b: [0.345, 0.835, 0.1 * s], ra: 0.024, rb: 0.012, squash: [0.6, 1, 1], color: dark, join: 0.012 },
      { a: [0.19, 0.36, 0.075 * s], b: [0.2, 0.19, 0.078 * s], ra: 0.058, rb: 0.036, color: fur, join: 0.04 }, { a: [0.2, 0.18, 0.078 * s], b: [0.21, 0.025, 0.08 * s], ra: 0.033, rb: 0.03, color: dark, join: 0.02 }, { a: [0.235, 0.022, 0.08 * s], ra: 0.03, squash: [1.3, 0.8, 1], color: dark, join: 0.02 },
      { a: [-0.25, 0.37, 0.075 * s], b: [-0.29, 0.2, 0.08 * s], ra: 0.078, rb: 0.038, color: fur, join: 0.05 }, { a: [-0.29, 0.19, 0.08 * s], b: [-0.26, 0.025, 0.08 * s], ra: 0.034, rb: 0.029, color: dark, join: 0.02 }, { a: [-0.235, 0.022, 0.08 * s], ra: 0.03, squash: [1.3, 0.8, 1], color: dark, join: 0.02 },
    ]),
  ];
  const dots = [bead([0.632, 0.562, 0], [0.018, 0.016, 0.02], dark, 5), ...both((s) => [
    bead([0.468, 0.645, 0.072 * s], [0.017, 0.021, 0.014], [0.02, 0.01, 0.004]), bead([0.48, 0.654, 0.079 * s], [0.0055, 0.0055, 0.004], [2.2, 2.2, 2.2], 3),
  ])];
  return mesh(carve(join(body), near ? 0.0185 : 0.06), ...(near ? dots : []));
}
