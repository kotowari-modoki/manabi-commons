// ABOUTME: 動物を描くための位置・向き・大きさをそろえます。急な向きの変化をなめらかにし、子どもは小さくします。
// ABOUTME: 見た目だけの計算で、モデルの状態は変えません。動物は、見やすいように大きく描きます。
import { SIZE, type Animal, type Forest } from './model';

export const HALF = SIZE / 2;
export interface Seen { x: number; z: number; way: number; size: number; hop: number; tilt: number; fox: boolean }

export class Herd {
  private ways = new Map<number, number>();
  seen: Seen[] = [];
  update(forest: Forest): void {
    const next = new Map<number, number>();
    const look = (a: Animal, fox: boolean): Seen => {
      const before = this.ways.get(a.id) ?? a.way;
      const way = before + Math.atan2(Math.sin(a.way - before), Math.cos(a.way - before)) * 0.16;
      next.set(a.id, way);
      const beat = a.gait * (fox ? 3.2 : 4.4);
      return {
        // 同じ所に集まった動物が一つに重なって見えないように、一匹ごとに少しずらす
        x: a.x - HALF + Math.sin(a.id * 2.4) * 0.45, z: a.z - HALF + Math.cos(a.id * 2.4) * 0.45, way, fox,
        size: (fox ? 1.75 : 1.35) * Math.min(1, 0.5 + a.age * 0.17),
        hop: fox ? Math.abs(Math.sin(beat)) * 0.07 : Math.max(0, Math.sin(beat)) * 0.2, tilt: Math.cos(beat) * (fox ? 0.06 : 0.2),
      };
    };
    this.seen = [...forest.rabbits.map((a) => look(a, false)), ...forest.foxes.map((a) => look(a, true))];
    this.ways = next;
  }
}
