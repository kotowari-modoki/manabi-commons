// ABOUTME: 分子の世界の見た目の寸法と色です。GPU 版と軽量版が同じ値を使います。
// ABOUTME: 粒の半径は見やすくするためのもので、計算上の粒には大きさがありません。
import { DT, THERMAL_SPEED, createParticles, emptyTally, stepParticles, type GasConditions, type Particles } from './model';
import type { Vec3 } from '../core/camera';

export const SLOW: Vec3 = [0.03, 0.17, 0.72];
export const MIDDLE: Vec3 = [0.62, 0.7, 0.8];
export const FAST: Vec3 = [0.95, 0.2, 0.03];
/** 速さの割合（0〜1）の色。おそい青、中くらいの白、速いだいだい */
export function tint(t: number): Vec3 {
  const step = (a: number, b: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const low = step(0.2, 0.46), high = step(0.44, 0.72);
  return SLOW.map((s, i) => (s + (MIDDLE[i] - s) * low) * (1 - high) + FAST[i] * high) as Vec3;
}
export const drawRadius = (count: number) => Math.min(0.055, 0.29 / Math.cbrt(count));
/** この速さのとき、いちばん速い色になる */
export const FASTEST = THERMAL_SPEED * 3.4;
/** 壁の印のこさ。粒が多いときは一つずつをうすくする */
export const markStrength = (count: number) => Math.min(1, 14 / Math.sqrt(count));

/** 入れ物の中の割合の位置を、画面の世界の位置に直す */
export const toWorld = (c: GasConditions, x: number, y: number, z: number): Vec3 => [(x - 0.5) * c.width, y, z - 0.5];

export const EDGES: [Vec3, Vec3][] = [0, 1].flatMap((a) => [0, 1].flatMap((b): [Vec3, Vec3][] => [
  [[0, a, b], [1, a, b]], [[a, 0, b], [a, 1, b]], [[a, b, 0], [a, b, 1]],
]));

export const TRAIL = 90;
/** 輪のついた粒（番号0）の通り道。同じ計算を一粒だけ続けて記録する */
export class Trail {
  points: Vec3[] = [];
  private one!: Particles;
  private skip = 0;
  constructor(seed: number, private conditions: GasConditions) {
    this.start(createParticles(1, seed), conditions);
  }
  start(all: Particles, conditions: GasConditions): void {
    this.conditions = conditions;
    this.points = [];
    this.one = { count: 1, place: all.place.slice(0, 4), motion: all.motion.slice(0, 4), marks: new Float32Array(4) };
  }
  change(conditions: GasConditions): void {
    this.conditions = conditions;
    this.points = [];
  }
  step(steps: number): void {
    for (let i = 0; i < steps; i++) {
      stepParticles(this.one, this.conditions, 1, emptyTally());
      this.skip = (this.skip + 1) % Math.round(0.017 / DT);
      if (this.skip) continue;
      this.points.push(this.head);
      if (this.points.length > TRAIL) this.points.shift();
    }
  }
  get head(): Vec3 {
    const [x, y, z] = this.one.place;
    return toWorld(this.conditions, x, y, z);
  }
}
