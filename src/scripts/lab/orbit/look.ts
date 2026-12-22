// ABOUTME: 宇宙の世界の見た目の寸法と色、通った道の記録です。GPU 版と軽量版が同じ値を使います。
// ABOUTME: 天体の大きさは見やすいように大きくしてあり、距離との比は本物とちがいます。
import type { Vec3 } from '../core/camera';
import { UNIT_SPEED, type System } from './model';

export const DUST = 20_000;
export const LIGHT_DUST = 1200;
export const SUN_SIZE = 0.15;
export interface Look {
  size: number;
  a: Vec3;
  b: Vec3;
  /** 表面の種類。planets.ts の groundOf と同じ番号 */
  kind: number;
  /** 大気の色と濃さ */
  air: Vec3;
  /** 自転の軸のかたむき（度）と、見た目の回る速さ */
  tilt: number;
  spin: number;
  ring?: boolean;
}
export const LOOKS: Record<string, Look> = {
  mercury: { size: 0.045, a: [0.36, 0.33, 0.3], b: [0.17, 0.155, 0.145], kind: 0, air: [0, 0, 0], tilt: 0, spin: 0.02 },
  venus: { size: 0.07, a: [0.86, 0.72, 0.47], b: [0.62, 0.42, 0.2], kind: 4, air: [0.5, 0.36, 0.16], tilt: 3, spin: -0.015 },
  earth: { size: 0.085, a: [0.05, 0.25, 0.75], b: [0.18, 0.5, 0.2], kind: 2, air: [0.13, 0.36, 0.95], tilt: 23.4, spin: 0.035 },
  mars: { size: 0.058, a: [0.62, 0.25, 0.1], b: [0.2, 0.085, 0.05], kind: 3, air: [0.2, 0.1, 0.05], tilt: 25, spin: 0.035 },
  jupiter: { size: 0.24, a: [0.76, 0.66, 0.53], b: [0.42, 0.21, 0.11], kind: 1, air: [0.16, 0.12, 0.08], tilt: 3, spin: 0.05 },
  saturn: { size: 0.2, a: [0.8, 0.67, 0.43], b: [0.56, 0.42, 0.24], kind: 5, air: [0.14, 0.11, 0.06], tilt: 26.7, spin: 0.05, ring: true },
  giant: { size: 0.17, a: [0.3, 0.62, 0.7], b: [0.07, 0.24, 0.42], kind: 6, air: [0.08, 0.24, 0.32], tilt: 28, spin: 0.05, ring: true },
};
/** 画面の世界では、軌道の面が水平になる */
export const toWorld = (x: number, y: number): Vec3 => [x, 0, -y];

export const VELOCITY_COLOR: Vec3 = [0.25, 0.95, 0.75];
export const GRAVITY_COLOR: Vec3 = [1, 0.45, 0.75];
/** 速度と重力の矢印。長さは見やすい割合にしてある */
export function arrows(system: System): { from: Vec3; to: Vec3; color: Vec3 }[] {
  const { x, y, r, vx, vy } = system.around(1), pull = Math.min(1.1, (0.42 * system.mass[0]) / (r * r));
  return [
    { from: toWorld(x, y), to: toWorld(x + (vx / UNIT_SPEED) * 0.55, y + (vy / UNIT_SPEED) * 0.55), color: VELOCITY_COLOR },
    { from: toWorld(x, y), to: toWorld(x - (x / r) * pull, y - (y / r) * pull), color: GRAVITY_COLOR },
  ];
}

export const TRAIL = 420;
/** 天体ごとの通った道。一つの点は、道のりがほどよくはなれるように間引く */
export class Trails {
  lines: Vec3[][] = [];
  /** 前の条件で通った道。新しいものから二つまで残す */
  past: Vec3[][] = [];
  /** 条件を変える前に、いまの道を残す。短すぎる道は残さない */
  keep(): void {
    if ((this.lines[0]?.length ?? 0) > 60) this.past = [this.lines[0], ...this.past].slice(0, 2);
  }
  clear(system: System): void {
    this.lines = system.kinds.map((_, i) => [toWorld(system.around(i + 1).x, system.around(i + 1).y)]);
  }
  add(system: System): void {
    this.lines.forEach((line, i) => {
      const { x, y } = system.around(i + 1), last = line.at(-1)!, gap = i === 0 ? 0.03 : Math.max(0.02, system.kinds[i].radius * 0.0165);
      if (Math.hypot(x - last[0], -y - last[2]) < gap) return;
      line.push(toWorld(x, y));
      if (line.length > TRAIL) line.shift();
    });
  }
}
