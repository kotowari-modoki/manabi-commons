// ABOUTME: 宇宙の世界の見た目の寸法と色、通った道の記録です。GPU 版と軽量版が同じ値を使います。
// ABOUTME: 天体の大きさは見やすいように大きくしてあり、距離との比は本物とちがいます。
import type { Vec3 } from '../core/camera';
import { UNIT_SPEED, type System } from './model';

export const DUST = 20_000;
export const LIGHT_DUST = 1200;
export const SUN_SIZE = 0.15;
export interface Look { size: number; a: Vec3; b: Vec3; /** 模様。0: しみ、1: しま、2: 海と陸 */ pattern: number; ring: boolean }
export const LOOKS: Record<string, Look> = {
  mercury: { size: 0.045, a: [0.5, 0.42, 0.36], b: [0.24, 0.2, 0.18], pattern: 0, ring: false },
  venus: { size: 0.07, a: [0.95, 0.72, 0.38], b: [0.72, 0.45, 0.2], pattern: 1, ring: false },
  earth: { size: 0.085, a: [0.05, 0.25, 0.75], b: [0.18, 0.5, 0.2], pattern: 2, ring: false },
  mars: { size: 0.058, a: [0.8, 0.28, 0.12], b: [0.4, 0.13, 0.07], pattern: 0, ring: false },
  jupiter: { size: 0.24, a: [0.85, 0.68, 0.5], b: [0.5, 0.27, 0.15], pattern: 1, ring: false },
  saturn: { size: 0.2, a: [0.88, 0.75, 0.5], b: [0.62, 0.47, 0.28], pattern: 1, ring: true },
  giant: { size: 0.17, a: [0.35, 0.75, 0.8], b: [0.1, 0.35, 0.55], pattern: 1, ring: true },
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
