// ABOUTME: 実験の画面の寸法と色、そして CPU 版と GPU 版が共通に守る計算・描画の約束を定めます。
// ABOUTME: 画面の大きさが変わっても、ここで変わるのは見た目だけで、物理の条件は変わりません。
import { BASE_WIDTH, THERMAL_SPEED, VOLUME, type GasConditions, type Particles, type Sample } from './gas-model';

/** 入れ物のまわりの余白と、画面全体の広さ（入れ物の高さを1とする） */
export const MARGIN = 0.07;
export const VIEW_WIDTH = BASE_WIDTH * VOLUME.max + MARGIN * 2;
export const VIEW_HEIGHT = 1 + MARGIN * 2;

export interface ViewStyle {
  slow: Rgb;
  fast: Rgb;
  mark: Rgb;
  ink: Rgb;
  showMarks: boolean;
}
export type Rgb = [number, number, number];

/** 粒を描く半径。多いときは小さくする。計算上の粒には大きさがない */
export const drawRadius = (count: number) => Math.min(0.022, Math.max(0.0022, 0.26 / Math.sqrt(count)));
/** 壁の印のこさ。粒が多いときは一つずつをうすくする */
export const markAlpha = (count: number) => Math.min(0.6, 8 / Math.sqrt(count));
/** この速さのとき、いちばん速い色になる */
export const FASTEST_COLOR = THERMAL_SPEED * 3.2;

export interface BackendEvents {
  /** はかり終えた値。条件が変わる前の古い値は届けない */
  onSample(sample: Sample): void;
  /** 計算を続けられなくなった */
  onFailure(reason: string): void;
}

/** 計算と描画を受け持つ部分。WebGPU 版と CPU 版が同じ形で用意する */
export interface GasBackend {
  readonly kind: 'webgpu' | 'cpu';
  /** 粒と条件を入れかえ、はかりかけの値を捨てる */
  reset(particles: Particles, conditions: GasConditions): void;
  /** 粒はそのままで条件だけを変え、はかりかけの値を捨てる */
  setConditions(conditions: GasConditions): void;
  step(steps: number): void;
  /** ここまでにはかった値を onSample へ送り、次の測定を始める */
  sample(): void;
  draw(style: ViewStyle): void;
  destroy(): void;
}

/** 表示の大きさに合わせて、canvas の画素数をそろえる */
export function fitCanvas(canvas: HTMLCanvasElement): void {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.round((width * VIEW_HEIGHT) / VIEW_WIDTH));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}
