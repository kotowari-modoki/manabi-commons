// ABOUTME: 気体の実験室が使う、二次元の理想気体モデルです。CPU版の計算と、GPU版の答え合わせの基準になります。
// ABOUTME: 画面やボタンのことは知らず、条件・粒・かべに伝わった力積・理論値だけをあつかいます。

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
  height: number;
  /** 速度の一方向の成分のばらつき（標準偏差）。粒の質量を1とする */
  speed: number;
}

/**
 * 粒の状態。state は一粒あたり [x, y, vx, vy] の4つ。
 * 位置は入れ物のはばと高さを1とした割合、速度は thermal speed を1とした値で持つ。
 * 温度や大きさを変えても配列は書きかえず、条件だけを変えればよいので、くり返しても誤差がたまらない。
 * marks は、最後にかべへ当たった場所と、それからの時間 [x, y, 秒, 強さ]。
 */
export interface Particles {
  count: number;
  state: Float32Array;
  marks: Float32Array;
}

export interface Tally {
  steps: number;
  hits: number;
  /** 左右のかべに伝わった力積の合計 */
  impulseX: number;
  /** 上下のかべに伝わった力積の合計 */
  impulseY: number;
}

/** ある時間のあいだにはかった値。圧力とエネルギーは基準の条件の理論値を1とする */
export interface Sample {
  seconds: number;
  hits: number;
  hitsPerSecond: number;
  pressure: number;
  energy: number;
  /** 速さの分布。SPEED_BINS 個に分けた、それぞれの粒の数 */
  histogram: Uint32Array;
}

export const BASE: Conditions = { temperature: 300, volume: 1, count: 400, distribution: 'maxwell' };
export const TEMPERATURE = { min: 150, max: 600, step: 50 };
export const VOLUME = { min: 0.5, max: 1.5, step: 0.1 };

/** 物理の時間刻み（秒）。描画の速さとは関係なく固定する */
export const DT = 1 / 120;
/** 基準の温度での、速度の一方向の成分のばらつき（入れ物の高さ／秒） */
export const THERMAL_SPEED = 0.35;
/** 高さを1としたときの、基準の大きさでの横はば */
export const BASE_WIDTH = 1.1;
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
    height: 1,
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
 * そのあと全部の粒に同じ倍率をかけ、二乗平均をちょうど2（一方向あたり1）にそろえる。
 * これで粒が少なくても「平均の運動エネルギー ＝ 温度で決まる値」がぴったり成り立つ。
 */
export function createParticles(count: number, seed: number, distribution: Distribution = 'maxwell'): Particles {
  const random = randomFrom(seed);
  const state = new Float32Array(count * 4);
  const marks = new Float32Array(count * 4);
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const draw = random();
    const radius = distribution === 'single' ? Math.SQRT2 : Math.sqrt(-2 * Math.log(1 - draw));
    const angle = 2 * Math.PI * random();
    const vx = radius * Math.cos(angle);
    const vy = radius * Math.sin(angle);
    state.set([random(), random(), vx, vy], i * 4);
    marks[i * 4 + 2] = MARK_NEVER;
    sum += vx * vx + vy * vy;
  }
  const scale = Math.sqrt((2 * count) / sum);
  for (let i = 0; i < count; i++) {
    state[i * 4 + 2] *= scale;
    state[i * 4 + 3] *= scale;
  }
  return { count, state, marks };
}

export const emptyTally = (): Tally => ({ steps: 0, hits: 0, impulseX: 0, impulseY: 0 });

/**
 * 粒を steps 回進め、かべに伝わった力積を tally に足す。粒どうしの衝突は計算しない。
 * WGSL 版（gas-webgpu.ts の step）と同じ順序の計算にしてある。片方を変えるときは両方を変える。
 */
export function stepParticles(p: Particles, c: GasConditions, steps: number, tally: Tally): void {
  const { state, marks, count } = p;
  const dx = (c.speed * DT) / c.width;
  const dy = (c.speed * DT) / c.height;
  const { speed } = c;
  let hits = 0, impulseX = 0, impulseY = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    let x = state[o], y = state[o + 1], vx = state[o + 2], vy = state[o + 3], age = marks[o + 2];
    for (let s = 0; s < steps; s++) {
      age += DT;
      x = fround(x + vx * dx);
      y = fround(y + vy * dy);
      if (x < 0 || x > 1) {
        x = x < 0 ? -x : 2 - x;
        vx = -vx;
        impulseX += 2 * abs(vx) * speed;
        hits++;
        marks[o] = x < 0.5 ? 0 : 1; marks[o + 1] = y; marks[o + 3] = abs(vx) * speed; age = 0;
      }
      if (y < 0 || y > 1) {
        y = y < 0 ? -y : 2 - y;
        vy = -vy;
        impulseY += 2 * abs(vy) * speed;
        hits++;
        marks[o] = x; marks[o + 1] = y < 0.5 ? 0 : 1; marks[o + 3] = abs(vy) * speed; age = 0;
      }
    }
    state[o] = x; state[o + 1] = y; state[o + 2] = vx; state[o + 3] = vy; marks[o + 2] = age;
  }
  tally.hits += hits;
  tally.impulseX += impulseX;
  tally.impulseY += impulseY;
  tally.steps += steps;
}

/** 速度の二乗平均（thermal speed を1とした値）。粒の状態から実際に計算する */
export function meanSquareSpeed(p: Particles): number {
  let sum = 0;
  for (let i = 0; i < p.count; i++) sum += p.state[i * 4 + 2] ** 2 + p.state[i * 4 + 3] ** 2;
  return sum / p.count;
}

/** 粒の状態から、速さの分布を数える */
export function speedHistogram(p: Particles): Uint32Array {
  const bins = new Uint32Array(SPEED_BINS);
  for (let i = 0; i < p.count; i++) {
    const v = sqrt(p.state[i * 4 + 2] ** 2 + p.state[i * 4 + 3] ** 2);
    bins[Math.min(SPEED_BINS - 1, Math.floor(v / SPEED_BIN_WIDTH))]++;
  }
  return bins;
}

/** 二次元のマクスウェル分布で、速さが区間 [from, to) に入る割合（thermal speed を1とした値） */
export function maxwellShare(from: number, to: number): number {
  return Math.exp(-(from ** 2) / 2) - Math.exp(-(to ** 2) / 2);
}

/**
 * 時間 seconds ごとにはかった圧力の、ばらつき（標準偏差 ÷ 平均）の見積もり。
 * どの衝突もたがいに独立で、一度の測定のあいだに同じ粒が何度も当たらない、とみなした近似。
 */
export function pressureSpread(c: GasConditions, seconds: number): number {
  const single = c.distribution === 'single';
  // 単位の長さ・時間あたりに壁へ来る粒の割合と、壁へ来る粒の法線方向の速さの <v²>/<v>²
  const flux = single ? Math.SQRT2 / Math.PI : 1 / Math.sqrt(2 * Math.PI);
  const ratio = single ? 32 / (3 * Math.PI ** 2) : 4 / Math.PI;
  const rate = (c.count / (c.width * c.height)) * c.speed * flux * seconds;
  return Math.sqrt((ratio / 4) * (1 / (rate * 2 * c.height) + 1 / (rate * 2 * c.width)));
}

/** 二次元の理想気体の圧力 P = N kT / A（kT = 質量 × speed²） */
function idealPressure(c: GasConditions): number {
  return (c.count * c.speed * c.speed) / (c.width * c.height);
}

const BASE_PRESSURE = idealPressure(gasConditions(BASE));

/** 理想気体の理論値。基準の条件を1とする */
export function theoryPressure(c: Conditions): number {
  return (c.count / BASE.count) * (c.temperature / BASE.temperature) / c.volume;
}

/**
 * 力積の合計から圧力を求める。圧力 ＝ 力積 ÷（時間 × かべの長さ）。
 * 左右のかべと上下のかべで別々に求めて、平均する。理論値は使わない。
 */
export function sampleFromTally(tally: Tally, c: GasConditions, meanSquare: number, histogram = new Uint32Array(SPEED_BINS)): Sample {
  const seconds = tally.steps * DT;
  const horizontal = tally.impulseX / (seconds * 2 * c.height);
  const vertical = tally.impulseY / (seconds * 2 * c.width);
  return {
    seconds,
    hits: tally.hits,
    hitsPerSecond: tally.hits / seconds,
    pressure: (horizontal + vertical) / 2 / BASE_PRESSURE,
    energy: (meanSquare * c.speed * c.speed) / (2 * THERMAL_SPEED * THERMAL_SPEED),
    histogram,
  };
}
