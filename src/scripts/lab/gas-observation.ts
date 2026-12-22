// ABOUTME: 気体の実験で、はかった値をためて平均・ゆらぎを出し、二つの記録を比べます。
// ABOUTME: 画面の更新と物理の時間刻みを切りはなす時計も、ここで受け持ちます。
import { DT, type Conditions, type Sample } from './gas-model';

/** 一回の測定にまとめる計算の回数。1/120 秒 × 60 ＝ 0.5 秒 */
export const STEPS_PER_SAMPLE = 60;
/** 記録に残せるようになるまでの測定時間（秒） */
export const SECONDS_TO_RECORD = 4;
const MAX_POINTS = 60;
const MIN_SAMPLES_FOR_SPREAD = 8;
/** 一度の画面更新で進める計算の上限。止まっていたあとに一気に進むのを防ぐ */
const MAX_STEPS_PER_FRAME = 12;

export interface Point {
  /** はかり終えた時刻（実験の中の秒） */
  time: number;
  pressure: number;
  /** その条件にしてからの平均 */
  average: number;
  /** 条件を変えるたびに1ふえる番号 */
  segment: number;
}

export interface Summary {
  seconds: number;
  hitsPerSecond: number;
  pressure: number;
  energy: number;
  /** 0.5秒ごとの圧力の、標準偏差 ÷ 平均。回数が足りないうちは null */
  spread: number | null;
  histogram: Uint32Array;
}

export interface GasRecord {
  conditions: Conditions;
  summary: Summary;
}

export class Observation {
  points: Point[] = [];
  private samples: Sample[] = [];
  private time = 0;
  private segment = 0;

  add(sample: Sample): void {
    this.samples.push(sample);
    this.time += sample.seconds;
    this.points.push({ time: this.time, pressure: sample.pressure, average: this.summary()!.pressure, segment: this.segment });
    if (this.points.length > MAX_POINTS) this.points.shift();
  }

  /** 条件が変わったので、平均をやり直す */
  startSegment(): void {
    if (this.samples.length) this.segment++;
    this.samples = [];
  }

  clear(): void {
    this.points = [];
    this.samples = [];
    this.time = 0;
    this.segment = 0;
  }

  summary(): Summary | null {
    if (!this.samples.length) return null;
    const sum = (pick: (s: Sample) => number) => this.samples.reduce((total, s) => total + pick(s), 0);
    const seconds = sum((s) => s.seconds);
    const pressure = sum((s) => s.pressure * s.seconds) / seconds;
    const n = this.samples.length;
    const spread = n < MIN_SAMPLES_FOR_SPREAD || pressure === 0
      ? null
      : Math.sqrt(sum((s) => (s.pressure - pressure) ** 2) / (n - 1)) / pressure;
    return {
      seconds,
      hitsPerSecond: sum((s) => s.hits) / seconds,
      pressure,
      energy: sum((s) => s.energy * s.seconds) / seconds,
      spread,
      histogram: this.samples[n - 1].histogram,
    };
  }
}

export interface StepPart {
  steps: number;
  /** この計算のあとに測定を区切る */
  sample: boolean;
}

export class StepClock {
  private rest = 0;
  private sinceSample = 0;

  /** 実際にたった時間から、計算する回数を決める。rate はスロー再生の倍率 */
  advance(elapsed: number, rate: number): StepPart[] {
    this.rest += elapsed * rate;
    // 1/120 秒のわずかな丸めで一回ぶん遅れないように、ごく小さい値を足す。
    let steps = Math.floor(this.rest / DT + 1e-6);
    this.rest = Math.max(0, this.rest - steps * DT);
    steps = Math.min(steps, MAX_STEPS_PER_FRAME);
    const parts: StepPart[] = [];
    while (steps > 0) {
      const part = Math.min(steps, STEPS_PER_SAMPLE - this.sinceSample);
      this.sinceSample += part;
      steps -= part;
      const sample = this.sinceSample === STEPS_PER_SAMPLE;
      if (sample) this.sinceSample = 0;
      parts.push({ steps: part, sample });
    }
    return parts;
  }

  /** 条件が変わったとき、測定の区切りを合わせ直す */
  restartSample(): void {
    this.sinceSample = 0;
  }
}

export const CONDITION_NAMES: Record<keyof Conditions, string> = {
  temperature: '温度',
  volume: '大きさ',
  count: '粒の数',
  distribution: '速さの決め方',
};

export interface Comparison {
  changed: (keyof Conditions)[];
  hitsPerSecond: number;
  energy: number;
  pressure: number;
}

/** B が A の何倍かを求める */
export function compareRecords(a: GasRecord, b: GasRecord): Comparison {
  const keys = Object.keys(CONDITION_NAMES) as (keyof Conditions)[];
  return {
    changed: keys.filter((key) => a.conditions[key] !== b.conditions[key]),
    hitsPerSecond: b.summary.hitsPerSecond / a.summary.hitsPerSecond,
    energy: b.summary.energy / a.summary.energy,
    pressure: b.summary.pressure / a.summary.pressure,
  };
}

export function describeComparison({ changed }: Comparison): string {
  if (changed.length === 0) return 'AとBは同じ条件です。値の差は、測定のたびに出るばらつきです。';
  const names = changed.map((key) => `「${CONDITION_NAMES[key]}」`).join('と');
  return changed.length === 1
    ? `変えたのは${names}だけです。値のちがいを、この条件と結びつけて考えられます。`
    : `${names}の二つ以上が変わっています。どちらの影響かを確かめるには、一つだけ変えて比べましょう。`;
}
