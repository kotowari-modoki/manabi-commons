// ABOUTME: 波の世界の見た目の寸法と色です。GPU 版と軽量版が同じ値を使います。
// ABOUTME: 画面の世界の1は50 cm。水面の高さは、見やすいように大きくして描きます。
import type { Vec3 } from '../core/camera';
import type { Setup } from './model';

export const UNIT = 50;
export const LIFT = 0.021;
export const DEEP: Vec3 = [0.004, 0.05, 0.13];
export const SHALLOW: Vec3 = [0.01, 0.36, 0.5];
export const SKY: Vec3 = [0.03, 0.17, 0.36];
export const SOURCE_COLOR: Vec3 = [1, 0.85, 0.45];
export const PROBE_COLOR: Vec3 = [1, 0.32, 0.1];

/** 画面でつかめるもの。いちばん近いものを、近くにあるときだけ返す */
export function nearest(setup: Setup, x: number, z: number, reach: number): number | 'probe' | null {
  const things: [number | 'probe', number][] = [
    ['probe', Math.hypot(x - setup.probe.x, z - setup.probe.z)],
    ...setup.sources.map((s, i): [number, number] => [i, Math.hypot(x - s.x, z - s.z)]),
  ];
  const [found, distance] = things.sort((a, b) => a[1] - b[1])[0];
  return distance < reach ? found : null;
}
