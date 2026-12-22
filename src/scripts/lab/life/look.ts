// ABOUTME: 動物を描くための位置・向き・大きさをそろえます。急な向きの変化をなめらかにし、子どもは小さくします。
// ABOUTME: 見た目だけの計算で、モデルの状態は変えません。動物は、見やすいように大きく描きます。
import { SIZE, type Animal, type Forest } from './model';

export const HALF = SIZE / 2;
export interface Seen { x: number; z: number; way: number; size: number; hop: number; tilt: number; fox: boolean; id: number; /** 歩みの調子 */ beat: number; /** 一匹ごとの色のちがい */ tone: number }

/** 重なって見えないように、描く場所だけをずらす距離 */
const ROOM = 0.95;

export class Herd {
  private ways = new Map<number, number>();
  private shifts = new Map<number, [number, number]>();
  seen: Seen[] = [];
  update(forest: Forest): void {
    const ways = new Map<number, number>(), shifts = new Map<number, [number, number]>();
    const look = (a: Animal, fox: boolean): Seen => {
      const before = this.ways.get(a.id) ?? a.way, beat = a.gait * (fox ? 3.2 : 4.4);
      const way = before + Math.atan2(Math.sin(a.way - before), Math.cos(a.way - before)) * 0.16;
      const shift = this.shifts.get(a.id) ?? [Math.sin(a.id * 2.4) * 0.45, Math.cos(a.id * 2.4) * 0.45];
      ways.set(a.id, way);
      shifts.set(a.id, shift);
      return {
        x: a.x - HALF + shift[0], z: a.z - HALF + shift[1], way, fox, id: a.id, beat: beat % 628, tone: (a.id * 0.618) % 1,
        size: (fox ? 1.75 : 1.35) * Math.min(1, 0.5 + a.age * 0.17),
        hop: fox ? Math.abs(Math.sin(beat)) * 0.05 : Math.max(0, Math.sin(beat)) * 0.2, tilt: Math.cos(beat) * (fox ? 0.03 : 0.2),
      };
    };
    this.seen = [...forest.rabbits.map((a) => look(a, false)), ...forest.foxes.map((a) => look(a, true))];
    this.ways = ways;
    this.shifts = shifts;
    this.spread();
  }

  /** 近くにいるものどうしを、少しずつ離す。離れたら、もとの場所へもどす */
  private spread(): void {
    const cells = new Map<number, Seen[]>(), key = (x: number, z: number) => Math.floor(x + 100) * 1000 + Math.floor(z + 100);
    for (const s of this.seen) {
      const k = key(s.x, s.z), list = cells.get(k);
      if (list) list.push(s);
      else cells.set(k, [s]);
    }
    for (const s of this.seen) {
      let dx = 0, dz = 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of cells.get(key(s.x + i, s.z + j)) ?? []) {
        if (o === s) continue;
        const x = s.x - o.x, z = s.z - o.z, far = Math.hypot(x, z) || 0.01, over = ROOM * ((s.size + o.size) / 2.7) - far;
        if (over <= 0) continue;
        dx += (x / far) * over;
        dz += (z / far) * over;
      }
      const shift = this.shifts.get(s.id)!, k = 0.12;
      shift[0] = Math.max(-1.6, Math.min(1.6, shift[0] * 0.985 + dx * k));
      shift[1] = Math.max(-1.6, Math.min(1.6, shift[1] * 0.985 + dz * k));
    }
  }
}
