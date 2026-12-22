// ABOUTME: 宇宙の世界が使う、万有引力で引き合う天体のモデルです。すべての天体どうしの力を計算し、理論値とエネルギーも求めます。
// ABOUTME: 長さは天文単位（au）、時間は年、質量は太陽を1とします。この単位では、万有引力の定数は 4π² になります。

export const G = 4 * Math.PI * Math.PI;
/** 一回の計算で進む時間（年） */
export const DT = 1 / 8000;
/** 小惑星は、この回数ごとに一回進める */
export const DUST_EVERY = 8;
/** 太陽の中心からこれより近づいたら、ぶつかったとみなす（au）。本物の太陽の半径は約0.005 auで、ずっと小さい */
export const SUN_RADIUS = 0.05;
/** 速さの基準。1 au を円の軌道でまわる速さ（au/年）と、その km/s での値 */
export const UNIT_SPEED = 2 * Math.PI;
export const UNIT_KMS = 29.8;

export type Method = 'leapfrog' | 'euler';
export type Companions = 'solar' | 'none' | 'heavy';
export interface Input {
  /** いまの地球の速さを1とした、最初の速さ */
  speed: number;
  /** 太陽の質量（いまの太陽を1） */
  sun: number;
  /** 最初の、太陽からの距離（au） */
  radius: number;
  companions: Companions;
  method: Method;
}
export const BASE: Input = { speed: 1, sun: 1, radius: 1, companions: 'solar', method: 'leapfrog' };

export interface Kind { id: string; name: string; mass: number; radius: number; angle: number }
const OTHERS: Record<Companions, Kind[]> = {
  none: [],
  // 質量と平均の距離は実際の値に近いもの。円の軌道から始め、最初の向きは見やすいように決めた。
  solar: [
    { id: 'mercury', name: '水星', mass: 1.66e-7, radius: 0.387, angle: 2.2 },
    { id: 'venus', name: '金星', mass: 2.45e-6, radius: 0.723, angle: 3.9 },
    { id: 'mars', name: '火星', mass: 3.23e-7, radius: 1.524, angle: 5.4 },
    { id: 'jupiter', name: '木星', mass: 9.55e-4, radius: 5.203, angle: 2.75 },
    { id: 'saturn', name: '土星', mass: 2.86e-4, radius: 9.537, angle: 0.95 },
  ],
  heavy: [{ id: 'giant', name: '重い惑星', mass: 0.03, radius: 1.75, angle: 2.4 }],
};
export const EARTH: Kind = { id: 'earth', name: '惑星', mass: 3e-6, radius: 1, angle: 0.5 };

export type Outcome = 'bound' | 'collided' | 'escaped';

/** 太陽（番号0）・動かす惑星（番号1）・ほかの惑星の動き */
export class System {
  readonly kinds: Kind[];
  readonly count: number;
  readonly place: Float64Array;
  readonly motion: Float64Array;
  readonly mass: Float64Array;
  private readonly pull: Float64Array;
  private readonly startEnergy: number;
  steps = 0;
  outcome: Outcome = 'bound';
  /** 太陽のまわりをまわった角度の合計 */
  private turned = 0;
  private lastTurn = 0;
  private near = Infinity;
  private far = 0;
  /** 最後に終わった一周の結果 */
  lap: { period: number; near: number; far: number } | null = null;

  constructor(readonly input: Input) {
    this.kinds = [EARTH, ...OTHERS[input.companions]];
    this.count = this.kinds.length + 1;
    this.place = new Float64Array(this.count * 2);
    this.motion = new Float64Array(this.count * 2);
    this.pull = new Float64Array(this.count * 2);
    this.mass = Float64Array.from([input.sun, ...this.kinds.map((k) => k.mass)]);
    let px = 0, py = 0;
    this.kinds.forEach((k, n) => {
      const i = (n + 1) * 2, r = n === 0 ? input.radius : k.radius;
      const v = n === 0 ? input.speed * UNIT_SPEED : Math.sqrt((G * (input.sun + k.mass)) / r);
      this.place.set([r * Math.cos(k.angle), r * Math.sin(k.angle)], i);
      this.motion.set([-v * Math.sin(k.angle), v * Math.cos(k.angle)], i);
      px += k.mass * this.motion[i];
      py += k.mass * this.motion[i + 1];
    });
    // 全体の重心が動いていかないように、太陽にも小さな速さを与える。
    this.motion.set([-px / input.sun, -py / input.sun], 0);
    for (let n = 1; n < this.count; n++) {
      this.motion[n * 2] += this.motion[0];
      this.motion[n * 2 + 1] += this.motion[1];
    }
    this.gravity();
    this.startEnergy = this.energy();
  }

  get time(): number { return this.steps * DT; }

  private gravity(): void {
    const { place, pull, mass, count } = this;
    pull.fill(0);
    for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
      const dx = place[j * 2] - place[i * 2], dy = place[j * 2 + 1] - place[i * 2 + 1];
      const r2 = dx * dx + dy * dy, k = G / (r2 * Math.sqrt(r2));
      pull[i * 2] += k * mass[j] * dx;
      pull[i * 2 + 1] += k * mass[j] * dy;
      pull[j * 2] -= k * mass[i] * dx;
      pull[j * 2 + 1] -= k * mass[i] * dy;
    }
  }

  step(): void {
    if (this.outcome === 'collided') return;
    const { place, motion, pull } = this;
    const before = this.around(1), angle = Math.atan2(before.y, before.x);
    if (this.input.method === 'euler') {
      // いまの速さと力だけで進む、いちばん単純な方法
      for (let i = 0; i < place.length; i++) {
        place[i] += motion[i] * DT;
        motion[i] += pull[i] * DT;
      }
      this.gravity();
    } else {
      for (let i = 0; i < place.length; i++) {
        motion[i] += (pull[i] * DT) / 2;
        place[i] += motion[i] * DT;
      }
      this.gravity();
      for (let i = 0; i < place.length; i++) motion[i] += (pull[i] * DT) / 2;
    }
    this.steps++;
    this.watch(angle);
  }

  /** 一周の時間・いちばん近い距離と遠い距離・ぶつかったかを記録する */
  private watch(angle: number): void {
    const { x, y, r } = this.around(1);
    this.near = Math.min(this.near, r);
    this.far = Math.max(this.far, r);
    let turn = Math.atan2(y, x) - angle;
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
    this.turned += turn;
    if (Math.abs(this.turned) >= 2 * Math.PI) {
      this.turned -= Math.sign(this.turned) * 2 * Math.PI;
      const now = this.time - DT * Math.abs(this.turned / turn);
      this.lap = { period: now - this.lastTurn, near: this.near, far: this.far };
      this.lastTurn = now;
      this.near = this.far = r;
    }
    if (r < SUN_RADIUS) this.outcome = 'collided';
    else if (r > 4 && this.orbit().energy > 0) this.outcome = 'escaped';
  }

  /** 太陽から見た、天体 n の位置と速さ */
  around(n: number): { x: number; y: number; r: number; vx: number; vy: number; v: number } {
    const { place: p, motion: m } = this;
    const x = p[n * 2] - p[0], y = p[n * 2 + 1] - p[1], vx = m[n * 2] - m[0], vy = m[n * 2 + 1] - m[1];
    return { x, y, r: Math.sqrt(x * x + y * y), vx, vy, v: Math.sqrt(vx * vx + vy * vy) };
  }

  /** 惑星の、質量1あたりのエネルギー（基準の速さの2乗を1とする） */
  orbit(): { kinetic: number; potential: number; energy: number } {
    const { r, v } = this.around(1), unit = UNIT_SPEED ** 2;
    const kinetic = (v * v) / 2 / unit, potential = (-G * (this.mass[0] + this.mass[1])) / r / unit;
    return { kinetic, potential, energy: kinetic + potential };
  }

  /** 全部の天体のエネルギーの合計 */
  private energy(): number {
    const { place, motion, mass, count } = this;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += (mass[i] * (motion[i * 2] ** 2 + motion[i * 2 + 1] ** 2)) / 2;
      for (let j = i + 1; j < count; j++) sum -= (G * mass[i] * mass[j]) / Math.hypot(place[j * 2] - place[i * 2], place[j * 2 + 1] - place[i * 2 + 1]);
    }
    return sum;
  }

  /** 最初からの、エネルギーの合計のずれの割合 */
  get drift(): number { return Math.abs(this.energy() / this.startEnergy - 1); }
}

export interface Ellipse { /** 長半径。だ円にならないときは null */ a: number | null; e: number; period: number | null; near: number; far: number | null }

/** 太陽と惑星だけなら、最初の速さと距離からどんな軌道になるか */
export function theoryOrbit({ speed, sun, radius }: Input): Ellipse {
  const mu = sun + EARTH.mass, v2 = speed * speed;
  // 単位を基準の速さと au にすると、1/a = 2/r − v²/μ
  const inverse = 2 / radius - v2 / mu, e = Math.abs((v2 * radius) / mu - 1);
  const h2 = v2 * radius * radius, near = h2 / mu / (1 + e);
  if (inverse <= 1e-9) return { a: null, e, period: null, near, far: null };
  const a = 1 / inverse;
  return { a, e, period: Math.sqrt(a ** 3 / mu), near, far: a * (1 + e) };
}

/** 太陽から見た、理論の軌道の点。遠くへ行く軌道は limit まで */
export function theoryPath(input: Input, limit = 14, points = 240): [number, number][] {
  const { e } = theoryOrbit(input), mu = input.sun + EARTH.mass, p = (input.speed * input.radius) ** 2 / mu;
  // 始まりの点は、速さが円の軌道より大きければ太陽にいちばん近い点、小さければいちばん遠い点
  const start = EARTH.angle + ((input.speed ** 2 * input.radius) / mu >= 1 ? 0 : Math.PI);
  const path: [number, number][] = [];
  for (let i = 0; i <= points; i++) {
    const t = -Math.PI + (2 * Math.PI * i) / points, r = p / (1 + e * Math.cos(t));
    if (r > 0 && r < limit) path.push([r * Math.cos(t + start), r * Math.sin(t + start)]);
  }
  return path;
}

/** 小惑星の最初の状態。[x, y, vx, vy] ずつ。太陽だけに引かれたときの、円に近い軌道にする */
export function createDust(count: number, sun: number, seed = 20261223): Float32Array {
  let a = seed;
  const random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = 2.15 + 1.1 * (random() + random()) / 2 + 0.1 * (random() - 0.5), t = random() * 2 * Math.PI;
    const v = Math.sqrt((G * sun) / r) * (1 + 0.05 * (random() - 0.5)), aim = t + Math.PI / 2 + 0.05 * (random() - 0.5);
    out.set([r * Math.cos(t), r * Math.sin(t), v * Math.cos(aim), v * Math.sin(aim)], i * 4);
  }
  return out;
}

/** 小惑星どうしの力や、小惑星が惑星を引く力は、とても小さいので計算しない。webgpu.ts の step と同じ式 */
export const DUST_SOFTENING = 1e-4;
export function stepDust(dust: Float32Array, bodies: Float32Array, count: number): void {
  const dt = DT * DUST_EVERY;
  for (let i = 0; i < dust.length; i += 4) {
    const x = dust[i] + (dust[i + 2] * dt) / 2, y = dust[i + 1] + (dust[i + 3] * dt) / 2;
    let ax = 0, ay = 0;
    for (let j = 0; j < count; j++) {
      const dx = bodies[j * 4] - x, dy = bodies[j * 4 + 1] - y, r2 = dx * dx + dy * dy + DUST_SOFTENING;
      const k = bodies[j * 4 + 2] / (r2 * Math.sqrt(r2));
      ax += k * dx;
      ay += k * dy;
    }
    const vx = dust[i + 2] + ax * dt, vy = dust[i + 3] + ay * dt;
    dust[i] = x + (vx * dt) / 2;
    dust[i + 1] = y + (vy * dt) / 2;
    dust[i + 2] = vx;
    dust[i + 3] = vy;
  }
}
