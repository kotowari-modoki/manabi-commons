// ABOUTME: 波の世界が使う、水面の波のモデルです。二次元の波動方程式を、格子の上で一歩ずつ計算します。
// ABOUTME: 答え合わせに使う理論値（点の波源から広がる波の重ね合わせ）も持ちます。長さは cm、時間は秒です。

/** 計算する水面の一辺（cm）。ふちの EDGE は波を吸いこむところ */
export const SIZE = 160;
export const EDGE = 26;
/** 波の進む速さ（cm/s） */
export const SPEED = 20;
/** 波源のひろがり（cm） */
const SPREAD = 1.2;
/** 高さの基準。一つの波源から、この距離（cm）の振幅を1とする */
export const REFERENCE = 20;
export const GRID = 512;
export const LIGHT_GRID = 256;
/** 振幅は、この数の周期ごとに求める */
export const PERIODS = 2;

const { abs, exp, fround, hypot, max, sin, cos, sqrt, PI } = Math;

export interface Source { x: number; z: number; /** 位相（ラジアン） */ phase: number }
export interface Setup { wavelength: number; sources: Source[]; probe: { x: number; z: number } }

export interface Timing { dt: number; stepsPerPeriod: number; omega: number; k: number; /** 波源の強さ */ strength: number }

/** 一つの周期がちょうど整数回の計算になるように、時間の刻みを決める */
export function timing(wavelength: number, grid: number): Timing {
  const period = wavelength / SPEED, dx = SIZE / grid;
  const stepsPerPeriod = Math.ceil(period / ((0.68 * dx) / SPEED));
  const k = (2 * PI) / wavelength;
  const [re, im] = hankel(k * REFERENCE);
  return { dt: period / stepsPerPeriod, stepsPerPeriod, omega: (2 * PI) / period, k, strength: (4 * SPEED ** 2 * exp((k * SPREAD) ** 2 / 2)) / hypot(re, im) };
}

/** 第一種ハンケル関数 H0(x)。x が3以上で使える展開式 */
export function hankel(x: number): [number, number] {
  const size = sqrt(2 / (PI * x)), angle = x - PI / 4;
  const re = 1 - 9 / (128 * x * x) + 11025 / (98304 * x ** 4), im = -1 / (8 * x) + 225 / (3072 * x ** 3);
  return [size * (re * cos(angle) - im * sin(angle)), size * (re * sin(angle) + im * cos(angle))];
}

/** 波源の重ね合わせで決まる、場所 (x, z) の振幅。波源に近すぎるところは式が使えないので null */
export function theoryAmplitude({ wavelength, sources }: Setup, x: number, z: number): number | null {
  const k = (2 * PI) / wavelength, unit = hypot(...hankel(k * REFERENCE));
  let re = 0, im = 0;
  for (const s of sources) {
    const kr = k * hypot(x - s.x, z - s.z);
    if (kr < 3) return null;
    const [a, b] = hankel(kr);
    // 波源の振動は sin(ωt + φ)。進む波では時間と位相の向きが逆になる。
    re += a * cos(s.phase) + b * sin(s.phase);
    im += b * cos(s.phase) - a * sin(s.phase);
  }
  return hypot(re, im) / unit;
}

export const cellOf = (grid: number, v: number) => Math.min(grid - 1, max(0, Math.floor((v / SIZE + 0.5) * grid)));
export const placeOf = (grid: number, i: number) => ((i + 0.5) / grid - 0.5) * SIZE;

/** ふちで波を弱める強さ。GPU 版の damping と同じ式 */
export function damping(x: number, z: number): number {
  const depth = max(0, max(abs(x), abs(z)) - (SIZE / 2 - EDGE)) / EDGE;
  return 18 * depth * depth;
}

/** 波源を中心とする、なめらかな山の形。面積の合計は1 */
export const bump = (r2: number) => exp(-r2 / (2 * SPREAD * SPREAD)) / (2 * PI * SPREAD * SPREAD);
export const SPREAD_CM = SPREAD;

/** 一回の計算に使う、波源の動きと、振幅を求めるための sin・cos */
export interface Drive { drives: [number, number, number]; cos: number; sin: number; /** この計算のあとで振幅をまとめる */ latch: boolean }

/** 決まった刻みで時間を進め、各回の Drive を作る */
export class Metronome {
  step = 0;
  timing!: Timing;
  private left = 0;
  constructor(private grid: number) {}
  restart(wavelength: number): void {
    this.timing = timing(wavelength, this.grid);
    this.step = 0;
    this.left = 0;
  }
  get time(): number { return this.step * this.timing.dt; }
  get window(): number { return this.timing.stepsPerPeriod * PERIODS; }
  advance(seconds: number, sources: Source[], limit = 24): Drive[] {
    const { dt, omega, strength, stepsPerPeriod } = this.timing;
    this.left += seconds / dt;
    const count = Math.min(limit, Math.floor(this.left + 1e-6));
    this.left = Math.min(1, this.left - count);
    return Array.from({ length: count }, () => {
      const angle = omega * dt * (this.step % stepsPerPeriod), grow = Math.min(1, this.step / stepsPerPeriod);
      const next = (2 * PI * ((this.step + 1) % stepsPerPeriod)) / stepsPerPeriod;
      this.step++;
      const drives = [0, 1, 2].map((i) => (sources[i] ? strength * grow * sin(angle + sources[i].phase) : 0)) as Drive['drives'];
      return { drives, cos: cos(next), sin: sin(next), latch: this.step % this.window === 0 };
    });
  }
}

/** CPU で計算する水面 */
export class Water {
  readonly cells: number;
  height: Float32Array;
  private before: Float32Array;
  private readonly waves: Float32Array;
  readonly amplitude: Float32Array;
  private readonly calm: Float32Array;
  private bumps: { index: number; weights: [number, number, number] }[] = [];

  constructor(readonly grid: number) {
    this.cells = grid * grid;
    this.height = new Float32Array(this.cells);
    this.before = new Float32Array(this.cells);
    this.waves = new Float32Array(this.cells * 2);
    this.amplitude = new Float32Array(this.cells);
    this.calm = Float32Array.from({ length: this.cells }, (_, i) => damping(placeOf(grid, i % grid), placeOf(grid, Math.floor(i / grid))));
  }

  clear(): void {
    for (const a of [this.height, this.before, this.waves, this.amplitude]) a.fill(0);
  }

  setSources(sources: Source[]): void {
    this.bumps = [];
    this.waves.fill(0);
    for (let i = 0; i < this.cells; i++) {
      const x = placeOf(this.grid, i % this.grid), z = placeOf(this.grid, Math.floor(i / this.grid));
      const weights = [0, 1, 2].map((n) => (sources[n] ? bump((x - sources[n].x) ** 2 + (z - sources[n].z) ** 2) : 0)) as [number, number, number];
      if (max(...weights) > 1e-7) this.bumps.push({ index: i, weights });
    }
  }

  /** WGSL 版（webgpu.ts の step）と同じ式。前の高さの配列に、次の高さを上書きする */
  step({ drives, cos: c, sin: s, latch }: Drive, dt: number, window: number): void {
    const { grid, height: u, before: b, calm, waves } = this;
    const courant = ((SPEED * dt * grid) / SIZE) ** 2;
    for (let z = 1; z < grid - 1; z++) {
      for (let i = z * grid + 1, end = i + grid - 2; i < end; i++) {
        const g = (calm[i] * dt) / 2;
        b[i] = fround((2 * u[i] - (1 - g) * b[i] + courant * (u[i - 1] + u[i + 1] + u[i - grid] + u[i + grid] - 4 * u[i])) / (1 + g));
      }
    }
    for (const { index, weights } of this.bumps) b[index] += dt * dt * (drives[0] * weights[0] + drives[1] * weights[1] + drives[2] * weights[2]);
    this.height = b;
    this.before = u;
    for (let i = 0; i < this.cells; i++) {
      waves[i * 2] += b[i] * c;
      waves[i * 2 + 1] += b[i] * s;
    }
    if (!latch) return;
    for (let i = 0; i < this.cells; i++) this.amplitude[i] = (2 * sqrt(waves[i * 2] ** 2 + waves[i * 2 + 1] ** 2)) / window;
    waves.fill(0);
  }
}
