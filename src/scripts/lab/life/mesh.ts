// ABOUTME: 森の立体（木・石・草・ウサギ・キツネ）を、面の数の少ない多面体として組み立てます。
// ABOUTME: 頂点は位置・面の向き・色の9つの数です。動物は +x の向きを前とし、足もとを高さ0にします。
import { cross, sub, unit, type Vec3 } from '../core/camera';

export type Mesh = Float32Array<ArrayBuffer>;
export const VERTEX_FLOATS = 9;

class Builder {
  private out: number[] = [];
  triangle(a: Vec3, b: Vec3, c: Vec3, color: Vec3): void {
    const n = unit(cross(sub(b, a), sub(c, a)));
    for (const p of [a, b, c]) this.out.push(...p, ...n, ...color);
  }
  /** 二十面体をつぶしたり伸ばしたりした、角ばった玉。rough で少しゆがめる */
  ball(center: Vec3, size: Vec3, color: Vec3, rough = 0, seed = 1): void {
    const t = (1 + Math.sqrt(5)) / 2;
    const corners: Vec3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const at = corners.map((p, i) => {
      const u = unit(p), k = 1 + rough * (Math.abs(Math.sin((i + 1) * 12.9 * seed) * 43758.5) % 1 - 0.5);
      return u.map((v, axis) => center[axis] + v * size[axis] * k) as Vec3;
    });
    for (const [a, b, c] of faces) this.triangle(at[a], at[b], at[c], color);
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

export function pine(): Mesh {
  const b = new Builder(), green: Vec3[] = [[0.03, 0.15, 0.05], [0.04, 0.19, 0.06], [0.055, 0.235, 0.07], [0.07, 0.28, 0.085]];
  b.cone([0, 0, 0], [0, 0.6, 0], 0.13, 0.1, 6, BARK);
  green.forEach((c, i) => b.cone([0, 0.4 + i * 0.52, 0], [0, 1.45 + i * 0.52, 0], 0.88 - i * 0.18, 0, 8, c, i * 0.4));
  return b.done();
}
export function broadleaf(): Mesh {
  const b = new Builder();
  b.cone([0, 0, 0], [0.05, 0.95, 0], 0.13, 0.08, 6, BARK);
  b.cone([0.02, 0.55, 0], [0.42, 1.05, 0.12], 0.06, 0.03, 5, BARK);
  b.ball([0, 1.5, 0], [0.82, 0.72, 0.8], [0.07, 0.29, 0.07], 0.22, 1);
  b.ball([0.5, 1.2, 0.2], [0.5, 0.42, 0.5], [0.055, 0.24, 0.06], 0.22, 2);
  b.ball([-0.45, 1.25, -0.25], [0.46, 0.4, 0.46], [0.09, 0.33, 0.08], 0.22, 3);
  return b.done();
}
export function rock(): Mesh {
  const b = new Builder();
  b.ball([0, 0.1, 0], [0.34, 0.24, 0.28], [0.23, 0.24, 0.25], 0.4, 4);
  b.ball([0.32, 0.05, 0.12], [0.17, 0.13, 0.15], [0.28, 0.29, 0.29], 0.4, 5);
  return b.done();
}
/** 草のしげみ。高さは、その場所の草の量で変える */
export function tuft(): Mesh {
  const b = new Builder();
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = 0.05 + 0.034 * i, x = Math.cos(a) * r, z = Math.sin(a) * r, lean = 0.13;
    const tip: Vec3 = [x + Math.cos(a) * lean, 0.3 + 0.09 * (i % 3), z + Math.sin(a) * lean], side = [Math.sin(a) * 0.035, -Math.cos(a) * 0.035];
    const color: Vec3 = [0.09, 0.3 + 0.04 * (i % 3), 0.045];
    b.triangle([x - side[0], 0, z - side[1]], [x + side[0], 0, z + side[1]], tip, color);
    b.triangle([x + side[0], 0, z + side[1]], [x - side[0], 0, z - side[1]], tip, color);
  }
  return b.done();
}
export function rabbit(): Mesh {
  const b = new Builder(), fur: Vec3 = [0.5, 0.34, 0.21], pale: Vec3 = [0.8, 0.7, 0.58], dark: Vec3 = [0.02, 0.015, 0.015];
  b.ball([-0.05, 0.2, 0], [0.24, 0.19, 0.17], fur);
  b.ball([0.19, 0.33, 0], [0.135, 0.13, 0.12], fur);
  b.ball([0.29, 0.3, 0], [0.05, 0.045, 0.055], pale);
  b.ball([-0.28, 0.24, 0], [0.075, 0.075, 0.075], [0.95, 0.93, 0.9]);
  for (const s of [-1, 1]) {
    b.cone([0.15, 0.42, 0.055 * s], [0.07, 0.72, 0.085 * s], 0.045, 0.018, 5, fur);
    b.ball([0.265, 0.36, 0.085 * s], [0.025, 0.028, 0.02], dark);
    b.ball([0.14, 0.05, 0.08 * s], [0.09, 0.05, 0.045], pale);
    b.ball([-0.1, 0.07, 0.13 * s], [0.14, 0.07, 0.05], fur);
  }
  return b.done();
}
export function fox(): Mesh {
  const b = new Builder(), fur: Vec3 = [0.92, 0.27, 0.035], white: Vec3 = [0.93, 0.88, 0.8], dark: Vec3 = [0.05, 0.03, 0.025];
  b.ball([-0.02, 0.37, 0], [0.36, 0.17, 0.155], fur);
  b.ball([0.2, 0.34, 0], [0.15, 0.13, 0.12], white);
  b.ball([0.4, 0.52, 0], [0.16, 0.14, 0.15], fur);
  b.cone([0.46, 0.49, 0], [0.71, 0.45, 0], 0.085, 0.022, 6, white);
  b.ball([0.71, 0.455, 0], [0.028, 0.026, 0.028], dark);
  b.cone([-0.32, 0.4, 0], [-0.6, 0.44, 0], 0.06, 0.13, 6, fur);
  b.cone([-0.6, 0.44, 0], [-0.8, 0.5, 0], 0.13, 0.05, 6, fur);
  b.cone([-0.8, 0.5, 0], [-0.93, 0.54, 0], 0.07, 0, 6, white);
  for (const s of [-1, 1]) {
    b.cone([0.38, 0.62, 0.09 * s], [0.36, 0.82, 0.115 * s], 0.06, 0, 4, fur);
    b.ball([0.51, 0.55, 0.085 * s], [0.022, 0.026, 0.018], dark);
    b.cone([0.19, 0.3, 0.085 * s], [0.21, 0, 0.085 * s], 0.045, 0.03, 5, dark);
    b.cone([-0.23, 0.3, 0.085 * s], [-0.25, 0, 0.085 * s], 0.05, 0.03, 5, dark);
  }
  return b.done();
}
