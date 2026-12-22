// ABOUTME: 分子の世界が使う、立体の理想気体モデルです。CPU版の計算と、GPU版の答え合わせの基準になります。
// ABOUTME: 画面やボタンのことは知らず、条件・粒・壁に伝わった力積・理論値だけをあつかいます。

/** 速さの決め方。maxwell は熱平衡の分布、single はどの粒も同じ速さ（向きだけばらばら） */
export type Distribution = 'maxwell' | 'single';

export interface Conditions {
  /** 絶対温度（K） */
  temperature: number;
  /** 入れ物の大きさ。基準を1とした比 */
  volume: number;
  /** 粒の数 */
  count: number;
  distribution: Distribution;
}

/** 計算に使う、モデルの長さ・速さに直した条件 */
export interface GasConditions extends Conditions {
  width: number;
  /** 高さと奥行きは、いつも1 */
  area: { x: number; y: number; z: number };
  /** 速度の一方向の成分のばらつき（標準偏差）。粒の質量を1とする */
  speed: number;
}

/**
 * 粒の状態。一粒あたり4つずつの数を持つ。
 * place は [x, y, z, 壁に当たってからの秒]。位置は入れ物の横はば・高さ・奥行きを1とした割合。
 * motion は [vx, vy, vz, 0]。速度は thermal speed を1とした値。
 * marks は、最後に壁へ当たった場所 [x, y, z, 壁の向き 0〜2]。
 * 温度や大きさを変えても配列は書きかえず、条件だけを変えればよいので、くり返しても誤差がたまらない。
 */
export interface Particles {
  count: number;
  place: Float32Array;
  motion: Float32Array;
  marks: Float32Array;
}

export interface Tally {
  steps: number;
  hits: number;
  /** 左右・上下・前後の壁に伝わった力積の合計 */
  impulse: [number, number, number];
}

/** ある時間のあいだにはかった値。圧力とエネルギーは基準の条件の理論値を1とする */
export interface Sample {
  seconds: number;
  hits: number;
  hitsPerSecond: number;
  pressure: number;
  energy: number;
  /** 速さの分布。SPEED_BINS 個に分けた、それぞれの粒の数 */
  histogram: Uint32Array<ArrayBufferLike>;
}

export const BASE: Conditions = { temperature: 300, volume: 1, count: 400, distribution: 'maxwell' };
export const TEMPERATURE = { min: 150, max: 600, step: 50 };
export const VOLUME = { min: 0.5, max: 1.5, step: 0.1 };

/** 物理の時間刻み（秒）。描画の速さとは関係なく固定する */
export const DT = 1 / 120;
/** 基準の温度での、速度の一方向の成分のばらつき（入れ物の高さ／秒） */
export const THERMAL_SPEED = 0.35;
/** 高さを1としたときの、基準の大きさでの横はば */
export const BASE_WIDTH = 1.5;
/** 印が消えるまでの時間（秒） */
export const MARK_SECONDS = 0.35;
/** まだ当たっていない粒の印に入れておく、十分に古い時間 */
export const MARK_NEVER = 1e3;
export const SEED = 20261223;
/** 速さの分布を数える区間の数と、一区間のはば（thermal speed を1とした値）。最後の区間はそれ以上をまとめる */
export const SPEED_BINS = 24;
export const SPEED_BIN_WIDTH = 0.2;

// ループの中で何度も使うので、先に取り出しておく。
const { abs, fround, sqrt } = Math;

export function gasConditions(c: Conditions): GasConditions {
  return {
    ...c,
    width: BASE_WIDTH * c.volume,
    area: { x: 1, y: BASE_WIDTH * c.volume, z: BASE_WIDTH * c.volume },
    speed: THERMAL_SPEED * Math.sqrt(c.temperature / BASE.temperature),
  };
}

/** 種から 0 以上 1 未満の数を順に作る（mulberry32） */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 位置は一様に、速度は正規分布（マクスウェル分布）から決める。single では速さをそろえ、向きだけを一様にする。
 * そのあと全部の粒に同じ倍率をかけ、二乗平均をちょうど3（一方向あたり1）にそろえる。
 * これで粒が少なくても「平均の運動エネルギー ＝ 温度で決まる値」がぴったり成り立つ。
 */
export function createParticles(count: number, seed: number, distribution: Distribution = 'maxwell'): Particles {
  const random = randomFrom(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const place = new Float32Array(count * 4), motion = new Float32Array(count * 4), marks = new Float32Array(count * 4);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const v = [normal(), normal(), normal()];
    if (distribution === 'single') {
      const scale = Math.sqrt(3) / Math.hypot(...v);
      v.forEach((_, k) => { v[k] *= scale; });
    }
    place.set([random(), random(), random(), MARK_NEVER], i * 4);
    motion.set(v, i * 4);
    sum += v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
  }
  const scale = Math.sqrt((3 * count) / sum);
  for (let i = 0; i < motion.length; i++) motion[i] *= scale;
  return { count, place, motion, marks };
}

export const emptyTally = (): Tally => ({ steps: 0, hits: 0, impulse: [0, 0, 0] });

/**
 * 粒を steps 回進め、壁に伝わった力積を tally に足す。粒どうしの衝突は計算しない。
 * WGSL 版（webgpu.ts の step）と同じ順序の計算にしてある。片方を変えるときは両方を変える。
 */
export function stepParticles(p: Particles, c: GasConditions, steps: number, tally: Tally): void {
  const { place, motion, marks, count } = p;
  const { speed } = c;
  const dx = (speed * DT) / c.width, dy = speed * DT;
  let hits = 0, ix = 0, iy = 0, iz = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    let x = place[o], y = place[o + 1], z = place[o + 2], age = place[o + 3];
    let vx = motion[o], vy = motion[o + 1], vz = motion[o + 2];
    for (let s = 0; s < steps; s++) {
      age += DT;
      x = fround(x + vx * dx);
      y = fround(y + vy * dy);
      z = fround(z + vz * dy);
      if (x < 0 || x > 1) {
        x = x < 0 ? -x : 2 - x;
        vx = -vx;
        ix += 2 * abs(vx) * speed;
        hits++;
        marks[o] = x < 0.5 ? 0 : 1; marks[o + 1] = y; marks[o + 2] = z; marks[o + 3] = 0; age = 0;
      }
      if (y < 0 || y > 1) {
        y = y < 0 ? -y : 2 - y;
        vy = -vy;
        iy += 2 * abs(vy) * speed;
        hits++;
        marks[o] = x; marks[o + 1] = y < 0.5 ? 0 : 1; marks[o + 2] = z; marks[o + 3] = 1; age = 0;
      }
      if (z < 0 || z > 1) {
        z = z < 0 ? -z : 2 - z;
        vz = -vz;
        iz += 2 * abs(vz) * speed;
        hits++;
        marks[o] = x; marks[o + 1] = y; marks[o + 2] = z < 0.5 ? 0 : 1; marks[o + 3] = 2; age = 0;
      }
    }
    place[o] = x; place[o + 1] = y; place[o + 2] = z; place[o + 3] = age;
    motion[o] = vx; motion[o + 1] = vy; motion[o + 2] = vz;
  }
  tally.steps += steps;
  tally.hits += hits;
  tally.impulse[0] += ix;
  tally.impulse[1] += iy;
  tally.impulse[2] += iz;
}

/** 速度の二乗平均（thermal speed を1とした値）。粒の状態から実際に計算する */
export function meanSquareSpeed({ motion, count }: Particles): number {
  let sum = 0;
  for (let i = 0; i < count; i++) sum += motion[i * 4] ** 2 + motion[i * 4 + 1] ** 2 + motion[i * 4 + 2] ** 2;
  return sum / count;
}

/** 粒の状態から、速さの分布を数える */
export function speedHistogram(p: Particles): Uint32Array {
  const bins = new Uint32Array(SPEED_BINS);
  for (let i = 0; i < p.count; i++) {
    const v = sqrt(p.motion[i * 4] ** 2 + p.motion[i * 4 + 1] ** 2 + p.motion[i * 4 + 2] ** 2);
    bins[Math.min(SPEED_BINS - 1, Math.floor(v / SPEED_BIN_WIDTH))]++;
  }
  return bins;
}

/** 三次元のマクスウェル分布の、速さ v での密度（thermal speed を1とした値） */
export const maxwellDensity = (v: number) => Math.sqrt(2 / Math.PI) * v * v * Math.exp((-v * v) / 2);

/** 速さが区間 [from, to] に入る割合。シンプソンの公式で積分する */
export function maxwellShare(from: number, to: number): number {
  const middle = (from + to) / 2;
  return ((to - from) / 6) * (maxwellDensity(from) + 4 * maxwellDensity(middle) + maxwellDensity(to));
}

/**
 * 時間 seconds ごとにはかった圧力の、ばらつき（標準偏差 ÷ 平均）の見積もり。
 * どの衝突もたがいに独立で、一度の測定のあいだに同じ粒が何度も当たらない、とみなした近似。
 */
export function pressureSpread(c: GasConditions, seconds: number): number {
  const single = c.distribution === 'single';
  // 単位の面積・時間あたりに壁へ来る粒の割合と、壁へ来る粒の法線方向の速さの <v²>/<v>²
  const flux = single ? Math.sqrt(3) / 4 : 1 / Math.sqrt(2 * Math.PI);
  const ratio = single ? 9 / 8 : 4 / Math.PI;
  const rate = (c.count / c.width) * c.speed * flux * seconds;
  return Math.sqrt((ratio / 9) * (1 / (2 * c.area.x) + 1 / (2 * c.area.y) + 1 / (2 * c.area.z)) / rate);
}

/** 理想気体の圧力 P = N kT / V（kT = 質量 × speed²） */
const idealPressure = (c: GasConditions) => (c.count * c.speed * c.speed) / c.width;

const BASE_PRESSURE = idealPressure(gasConditions(BASE));

/** 理想気体の理論値。基準の条件を1とする */
export function theoryPressure(c: Conditions): number {
  return (c.count / BASE.count) * (c.temperature / BASE.temperature) / c.volume;
}

/**
 * 力積の合計から圧力を求める。圧力 ＝ 力積 ÷（時間 × 壁の面積）。
 * 左右・上下・前後の壁で別々に求めて、平均する。理論値は使わない。
 */
export function sampleFromTally(tally: Tally, c: GasConditions, meanSquare: number, histogram: Uint32Array<ArrayBufferLike> = new Uint32Array(SPEED_BINS)): Sample {
  const seconds = tally.steps * DT;
  const [x, y, z] = tally.impulse;
  const pressure = (x / c.area.x + y / c.area.y + z / c.area.z) / (3 * 2 * seconds);
  return {
    seconds,
    hits: tally.hits,
    hitsPerSecond: tally.hits / seconds,
    pressure: pressure / BASE_PRESSURE,
    energy: (meanSquare * c.speed * c.speed) / (3 * THERMAL_SPEED * THERMAL_SPEED),
    histogram,
  };
}
