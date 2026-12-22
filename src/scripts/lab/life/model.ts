// ABOUTME: 生命の世界が使う、草・ウサギ・キツネのモデルです。一匹ずつの動き・食べる・増える・死ぬを、決まった順に計算します。
// ABOUTME: 乱数の種が同じなら、いつも同じ結果になります。時間の「月」や数の決まりは、しくみを見るための単純なものです。

/** 森の一辺。1が約10 mのつもりの、モデルの長さ */
export const SIZE = 40;
export const STEPS_PER_MONTH = 30;
export const MAX_RABBITS = 1400;
export const MAX_FOXES = 260;

export interface Input {
  rabbits: number;
  foxes: number;
  /** 草の育つ速さ（基準を1） */
  grass: number;
  /** ウサギの増えやすさ（基準を1） */
  breeding: number;
  seed: number;
  /** 森の外から、ときどき動物が入ってくるか。はじめに0匹だった動物は入ってこない */
  open: boolean;
}
export const BASE: Input = { rabbits: 150, foxes: 12, grass: 1, breeding: 1, seed: 1, open: true };

/** 一月あたりの量。あとで変えて試せるように、ここにまとめる */
export const RULES = {
  grassGrowth: 0.9, grassSeed: 0.02,
  rabbitCost: 0.42, rabbitBite: 1.1, rabbitBreed: 0.7, rabbitReady: 0.85, rabbitFull: 1.5, rabbitOld: 0.012,
  foxCost: 0.25, foxGain: 0.3, foxBreed: 0.2, foxReady: 1.05, foxFull: 1.6, foxOld: 0.012, foxCatch: 0.4,
  rabbitWalk: 0.05, rabbitRun: 0.1, foxWalk: 0.09, foxRun: 0.17, rabbitSight: 1.5, foxSight: 5, arrivals: 0.25,
};

export interface Animal {
  id: number;
  x: number;
  z: number;
  /** 体の向き（ラジアン） */
  way: number;
  energy: number;
  /** いま走っている */
  running: boolean;
  /** 動いた道のり。はねる動きを描くのに使う */
  gait: number;
  /** 生まれてからの月 */
  age: number;
}

const { min, max, sqrt, atan2, cos, sin, PI, floor } = Math;

export class Forest {
  readonly grass = new Float32Array(SIZE * SIZE);
  rabbits: Animal[] = [];
  foxes: Animal[] = [];
  steps = 0;
  /** はじめからの、食べられたウサギの数 */
  caught = 0;
  private state: number;
  private nextId = 1;
  private cells: Animal[][] = Array.from({ length: SIZE * SIZE }, () => []);

  constructor(readonly input: Input) {
    this.state = Math.imul(input.seed, 7919) + 20261223;
    for (let i = 0; i < this.grass.length; i++) this.grass[i] = 0.55 + 0.4 * this.random();
    for (let i = 0; i < input.rabbits; i++) this.add('rabbits');
    for (let i = 0; i < input.foxes; i++) this.add('foxes');
  }

  private random(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  add(kind: 'rabbits' | 'foxes', x = this.random() * SIZE, z = this.random() * SIZE, energy = 0.7 + this.random() * 0.5, age = this.random() * 12): void {
    if (this[kind].length >= (kind === 'rabbits' ? MAX_RABBITS : MAX_FOXES)) return;
    this[kind].push({ id: this.nextId++, x, z, way: this.random() * 2 * PI, energy, running: false, gait: 0, age });
  }

  /** 森のはしから、大人が一匹入ってくる */
  private arrive(kind: 'rabbits' | 'foxes'): void {
    this.add(kind, 0.5, this.random() * SIZE, 1, 12);
  }

  get month(): number { return this.steps / STEPS_PER_MONTH; }

  /** 草の量の、いっぱいに生えたときに対する割合 */
  get cover(): number {
    let sum = 0;
    for (const g of this.grass) sum += g;
    return sum / this.grass.length;
  }

  /** (x, z) からいちばん近い動物。reach より遠ければ null */
  private closest(x: number, z: number, reach: number): Animal | null {
    let found: Animal | null = null, best = reach * reach;
    const r = Math.ceil(reach), cx = floor(x), cz = floor(z);
    for (let j = max(0, cz - r); j <= min(SIZE - 1, cz + r); j++) for (let i = max(0, cx - r); i <= min(SIZE - 1, cx + r); i++) {
      for (const a of this.cells[j * SIZE + i]) {
        const d = (a.x - x) ** 2 + (a.z - z) ** 2;
        if (d < best && a.energy > 0) {
          best = d;
          found = a;
        }
      }
    }
    return found;
  }

  private place(list: Animal[]): void {
    for (const cell of this.cells) cell.length = 0;
    for (const a of list) this.cells[floor(a.z) * SIZE + floor(a.x)].push(a);
  }

  private walk(a: Animal, speed: number): void {
    a.x += cos(a.way) * speed;
    a.z += sin(a.way) * speed;
    a.gait += speed;
    const edge = SIZE - 0.3;
    if (a.x < 0.3 || a.x > edge || a.z < 0.3 || a.z > edge) {
      a.x = min(edge, max(0.3, a.x));
      a.z = min(edge, max(0.3, a.z));
      a.way = atan2(SIZE / 2 - a.z, SIZE / 2 - a.x) + (this.random() - 0.5);
    }
  }

  step(): void {
    const { grass, input } = this, r = RULES, dt = 1 / STEPS_PER_MONTH;
    const growth = r.grassGrowth * input.grass * dt, sprout = r.grassSeed * input.grass * dt;
    for (let i = 0; i < grass.length; i++) grass[i] = min(1, grass[i] + growth * grass[i] * (1 - grass[i]) + sprout);

    // ---- ウサギ。近くにキツネがいれば逃げ、いなければ草の多いほうへ行って食べる ----
    this.place(this.foxes);
    const born: Animal[] = [];
    for (const a of this.rabbits) {
      const enemy = this.closest(a.x, a.z, r.rabbitSight);
      a.running = enemy !== null;
      a.age += dt;
      const cell = floor(a.z) * SIZE + floor(a.x);
      if (enemy) a.way = atan2(a.z - enemy.z, a.x - enemy.x) + (this.random() - 0.5) * 0.9;
      else {
        const bite = min(grass[cell], r.rabbitBite * dt, r.rabbitFull - a.energy);
        grass[cell] -= bite;
        a.energy += bite;
        if (grass[cell] < 0.25 || a.energy >= r.rabbitFull - 0.05) {
          let best = grass[cell] + 0.02;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const x = floor(a.x) + i, z = floor(a.z) + j;
            if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || grass[z * SIZE + x] <= best) continue;
            best = grass[z * SIZE + x];
            a.way = atan2(z + 0.5 - a.z, x + 0.5 - a.x);
          }
          a.way += (this.random() - 0.5) * 0.8;
        }
      }
      // 食べているあいだは止まり、草が少なくなったら動く
      if (enemy || grass[cell] < 0.25 || this.random() < 0.12) this.walk(a, enemy ? r.rabbitRun : r.rabbitWalk);
      a.energy -= r.rabbitCost * dt * (enemy ? 1.5 : 1);
      if (a.energy > r.rabbitReady && a.age > 1 && this.random() < r.rabbitBreed * input.breeding * dt) {
        a.energy *= 0.55;
        born.push(a);
      }
      if (this.random() < r.rabbitOld * dt) a.energy = 0;
    }
    for (const a of born) this.add('rabbits', a.x, a.z, a.energy, 0);

    // ---- キツネ。おなかがすいていて、見える所にウサギがいれば追う ----
    this.place(this.rabbits);
    const cubs: Animal[] = [];
    for (const a of this.foxes) {
      a.age += dt;
      const prey = a.energy < r.foxFull - r.foxGain * 0.6 ? this.closest(a.x, a.z, r.foxSight) : null;
      a.running = prey !== null;
      if (prey) {
        const dx = prey.x - a.x, dz = prey.z - a.z, d = sqrt(dx * dx + dz * dz);
        a.way = atan2(dz, dx);
        if (d < 0.35 && this.random() < r.foxCatch) {
          prey.energy = 0;
          a.energy = min(r.foxFull, a.energy + r.foxGain);
          this.caught++;
        }
      } else a.way += (this.random() - 0.5) * 0.35;
      this.walk(a, prey ? r.foxRun : r.foxWalk);
      a.energy -= r.foxCost * dt * (prey ? 1.2 : 1);
      if (a.energy > r.foxReady && a.age > 4 && this.random() < r.foxBreed * dt) {
        a.energy *= 0.6;
        cubs.push(a);
      }
      if (this.random() < r.foxOld * dt) a.energy = 0;
    }
    for (const a of cubs) this.add('foxes', a.x, a.z, a.energy, 0);

    this.rabbits = this.rabbits.filter((a) => a.energy > 0);
    this.foxes = this.foxes.filter((a) => a.energy > 0);
    if (input.open) {
      if (input.rabbits > 0 && this.random() < r.arrivals * dt) this.arrive('rabbits');
      if (input.foxes > 0 && this.random() < r.arrivals * dt) this.arrive('foxes');
    }
    this.steps++;
  }
}
