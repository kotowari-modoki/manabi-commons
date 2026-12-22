// ABOUTME: Lab の四つの世界が守る約束です。条件・はかった値・グラフ・問いを、共通の画面（shell.ts と LabWorld.astro）へ渡します。
// ABOUTME: 物理や生き物の決まりは各世界が持ち、共通の画面はその中身を知りません。
import type { CameraOptions, OrbitCamera, Vec3 } from './camera';
import type { Gpu } from './gpu';

export type Value = number | string;
export type Conditions = Record<string, Value>;

/** 0: 中学生、1: 高校生、2: 大学生、3: 大学院生 */
export type LevelIndex = 0 | 1 | 2 | 3;

export interface Level {
  id: 'junior' | 'high' | 'undergraduate' | 'graduate';
  label: string;
  question: string;
  choices: string[];
  /** 予想・実験・観察・説明・もう一度試す、の五つ */
  steps: string[][];
  hints: string[];
}

export interface Control {
  key: string;
  label: string;
  base: Value;
  range?: { min: number; max: number; step: number };
  options?: { value: Value; label: string; /** 軽量版では選べない */ heavy?: boolean }[];
  format?: (value: number) => string;
  /** 画面の上で動かして決める値。操作欄には、もとの値から変わったときだけ、いまの様子を出す */
  touched?: (value: Value) => string;
  /** 見方や進み方だけを変える操作。結果の条件としては数えない */
  aside?: boolean;
  /** 最初から見せる操作。ほかは「ほかの条件」を押すと出る */
  lead?: boolean;
  /** このレベルから出す。自由に試すときも同じ */
  from?: LevelIndex;
  /** 案内つきでは、このレベルから出す */
  guidedFrom?: LevelIndex;
}

export interface Reading {
  key: string;
  label: string;
  note?: string;
  from?: LevelIndex;
  format: (value: number) => string;
  /** 3D 画面の上にも大きく出す */
  main?: boolean;
  /** A と B の倍率を出す。はかった値だけに付ける */
  ratio?: boolean;
}

export interface ChartInfo {
  id: string;
  title: string;
  note?: string;
  from?: LevelIndex;
  keys: { name: string; kind: string }[];
}

/** 画面の中で寄って見られるもの */
export interface PlaceInfo { id: string; label: string; /** 寄ったときの短い説明 */ text: string }
/** 実験を始める前の画面。主役に寄った所から始まる */
export interface Opening { place: string; yaw: number; pitch: number; distance: number; shift: number; lead: string; /** 始まりの画面でも計算を進める */ live?: boolean }

export interface WorldInfo {
  id: string;
  title: string;
  /** 3D 画面を読み上げソフトに伝える文 */
  scene: string;
  /** 画面の見方 */
  legend: string;
  /** 値の基準の説明 */
  basis: string;
  levels: Level[];
  controls: Control[];
  readings: Reading[];
  charts: ChartInfo[];
  /** 点滅や光を消すための切りかえ */
  effect: string;
  camera: CameraOptions;
  opening?: Opening;
  places?: PlaceInfo[];
  /** 寄っているあいだの時間の進み方（もとの速さに対する割合） */
  closePace?: number;
  /** 記録に残せるまでの条件の説明 */
  waiting: string;
  /** 軽量版でちがうところ */
  light: string;
}

export interface Measured {
  /** 記録に残せるだけはかったか */
  ready: boolean;
  /** 「12.5秒間の平均」など */
  span: string;
  values: Record<string, number | null>;
  /** 数だけでは分からない様子（「だ円の軌道」など） */
  state?: string;
}

export interface Records { a?: { conditions: Conditions; measured: Measured }; b?: { conditions: Conditions; measured: Measured } }

export interface Runtime {
  readonly kind: 'webgpu' | 'cpu';
  /** 最初の状態から始める */
  restart(conditions: Conditions): void;
  /** 続きのまま条件だけを変える。できない条件なら内部で最初からやり直す */
  change(conditions: Conditions): void;
  /** 実際の時間で seconds 秒ぶん進める */
  advance(seconds: number): void;
  /** bare なら、線や矢印を出さずに世界だけを描く */
  draw(seconds: number, effect: boolean, bare: boolean): void;
  /** 寄って見られるものの、いまの場所と大きさ */
  places?(): { id: string; at: Vec3; size: number; /** 寄る距離。大きさの何倍か */ wide?: number }[];
  measure(): Measured | null;
  charts(level: LevelIndex, records: Records): Record<string, string>;
  /** 画面をさわったとき。使ったら true（カメラは動かさない）。change で条件を画面へ返せる */
  touch?(point: { u: number; v: number; phase: 'down' | 'move' | 'up' }, change: (conditions: Conditions) => void): boolean;
  destroy(): void;
}

export interface Host {
  canvas: HTMLCanvasElement;
  camera: OrbitCamera;
  onFailure(reason: string): void;
}

export interface World {
  info: WorldInfo;
  /** 一つの条件を変えると、ほかの条件も変わるときに使う */
  adjust?(before: Conditions, after: Conditions): Conditions;
  open(host: Host): Promise<Runtime>;
  openLight(host: Host): Runtime;
}
export type { Gpu, OrbitCamera, Vec3 };

export const baseConditions = (info: WorldInfo): Conditions =>
  Object.fromEntries(info.controls.map((c) => [c.key, c.base]));

export const showValue = (control: Control, value: Value): string =>
  control.touched?.(value) ?? control.options?.find((o) => o.value === value)?.label ?? control.format?.(value as number) ?? String(value);
