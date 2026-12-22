// ABOUTME: Lab のグラフを SVG の文字列として作ります。線・棒・点・区切り線を、一つの縦軸の上に描きます。
// ABOUTME: 入れるのは数値と決まった名前だけです。色は CSS のクラスに任せ、理論値はいつも破線（theory）にします。

const W = 360;
const H = 190;
const LEFT = 42;
const RIGHT = 10;
const TOP = 12;
const BOTTOM = 34;

export type Point = [number, number];
export type Item =
  | { kind: 'line'; name: string; points: Point[]; end?: boolean }
  | { kind: 'bars'; name: string; width: number; points: Point[] }
  | { kind: 'dot'; name: string; at: Point; text?: string }
  | { kind: 'cut'; x: number };

export interface Plot {
  /** 読み上げ用の説明 */
  label: string;
  x: { min: number; max: number; label: string; ticks: number[]; format?: (v: number) => string };
  y: { min?: number; max: number; format?: (v: number) => string; ticks?: number[] };
  items: Item[];
}

/** 目盛りの上端。区切りのよい数にそろえる */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value * 0.999)! * power;
}

const n = (v: number) => (Math.round(v * 10) / 10).toString();
const tick = (v: number) => (Math.abs(v) >= 10 ? Math.round(v).toLocaleString('ja-JP') : Number(v.toPrecision(2)).toString());

export function plot({ label, x, y, items }: Plot): string {
  const low = y.min ?? 0;
  const px = (v: number) => LEFT + ((v - x.min) / (x.max - x.min)) * (W - LEFT - RIGHT);
  const py = (v: number) => TOP + (1 - (Math.min(Math.max(v, low), y.max) - low) / (y.max - low)) * (H - TOP - BOTTOM);
  const rows = (y.ticks ?? [low, (low + y.max) / 2, y.max]).map((v) =>
    `<path class="grid" d="M${LEFT} ${n(py(v))}H${W - RIGHT}"/><text x="${LEFT - 6}" y="${n(py(v) + 4)}" text-anchor="end">${(y.format ?? tick)(v)}</text>`).join('');
  const columns = x.ticks.map((v) => `<text x="${n(px(v))}" y="${H - BOTTOM + 15}" text-anchor="middle">${(x.format ?? tick)(v)}</text>`).join('');
  const body = items.map((item) => {
    if (item.kind === 'cut') return `<path class="cut" d="M${n(px(item.x))} ${TOP}V${H - BOTTOM}"/>`;
    if (item.kind === 'dot') {
      const [cx, cy] = [px(item.at[0]), py(item.at[1])];
      const text = item.text ? `<text class="on-dot" x="${n(cx)}" y="${n(cy + 4)}" text-anchor="middle">${item.text}</text>` : '';
      return `<circle class="dot-${item.name}" cx="${n(cx)}" cy="${n(cy)}" r="${item.text ? 9 : 5}"/>${text}`;
    }
    const inside = item.points.filter(([v, w]) => v >= x.min - 1e-9 && v <= x.max + 1e-9 && Number.isFinite(w));
    if (item.kind === 'bars') {
      return inside.map(([v, w]) => {
        const left = px(v), right = Math.min(px(v + item.width), W - RIGHT);
        return w > low ? `<rect class="${item.name}" x="${n(left + 0.5)}" y="${n(py(w))}" width="${n(Math.max(1, right - left - 1))}" height="${n(py(low) - py(w))}"/>` : '';
      }).join('');
    }
    if (inside.length < 2) return '';
    const last = inside.at(-1)!;
    return `<path class="${item.name}" d="M${inside.map(([v, w]) => `${n(px(v))} ${n(py(w))}`).join('L')}"/>${item.end ? `<circle class="end-${item.name}" cx="${n(px(last[0]))}" cy="${n(py(last[1]))}" r="4"/>` : ''}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${rows}${columns}<text x="${(W + LEFT) / 2}" y="${H - 3}" text-anchor="middle">${x.label}</text>${body}</svg>`;
}

/** 新しい順に左へ流れる時間のグラフの、横軸の範囲と目盛り */
export function timeAxis(end: number, span: number, label: string): Plot['x'] {
  const max = Math.max(span, end), min = max - span;
  return { min, max, label, ticks: [0, 1, 2, 3].map((i) => min + (span * i) / 3), format: (v) => (span < 3 ? v.toFixed(1) : `${Math.round(v)}`) };
}
