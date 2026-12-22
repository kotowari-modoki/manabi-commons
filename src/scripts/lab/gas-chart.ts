// ABOUTME: 気体の実験のグラフ（圧力の時間変化・大きさと圧力・速さの分布）を SVG の文字列として作ります。
// ABOUTME: 入れるのは数値だけです。色は CSS のクラスに任せ、理論値はいつも破線にして、はかった値と見分けます。
import { SPEED_BINS, SPEED_BIN_WIDTH, VOLUME, BASE, maxwellShare, type Conditions } from './gas-model';
import type { GasRecord, Point, Summary } from './gas-observation';

const W = 360;
const H = 190;
const LEFT = 40;
const RIGHT = 10;
const TOP = 12;
const BOTTOM = 34;

/** 目盛りの上端。1・2・5 の倍数にそろえる */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value * 0.999)!;
  return step * power;
}

const n = (v: number) => (Math.round(v * 10) / 10).toString();
const tick = (v: number) => (v >= 10 ? Math.round(v).toString() : Number(v.toPrecision(2)).toString());
const scaleX = (from: number, to: number) => (v: number) => LEFT + ((v - from) / (to - from)) * (W - LEFT - RIGHT);
const scaleY = (max: number) => (v: number) => TOP + (1 - Math.min(v, max) / max) * (H - TOP - BOTTOM);
const line = (points: [number, number][], name: string) =>
  points.length < 2 ? '' : `<path class="${name}" d="M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}"/>`;

function frame(label: string, xLabel: string, xTicks: [number, string][], x: (v: number) => number, yMax: number, body: string): string {
  const y = scaleY(yMax);
  const rows = [0, yMax / 2, yMax]
    .map((v) => `<path class="grid" d="M${LEFT} ${n(y(v))}H${W - RIGHT}"/><text x="${LEFT - 6}" y="${n(y(v) + 4)}" text-anchor="end">${tick(v)}</text>`)
    .join('');
  const columns = xTicks.map(([v, text]) => `<text x="${n(x(v))}" y="${H - BOTTOM + 15}" text-anchor="middle">${text}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${rows}${columns}<text x="${(W + LEFT) / 2}" y="${H - 3}" text-anchor="middle">${xLabel}</text>${body}</svg>`;
}

export const TIME_SPAN = 30;

/** 圧力の時間変化。細い線は0.5秒ごと、太い線はその条件にしてからの平均 */
export function pressureChart(points: Point[], theory: number | null): { svg: string; xToIndex(ratio: number): number } {
  const end = Math.max(TIME_SPAN, points.at(-1)?.time ?? 0);
  const start = end - TIME_SPAN;
  const x = scaleX(start, end);
  const yMax = niceMax(Math.max(theory ?? 0, 0.1, ...points.map((p) => p.pressure)) * 1.08);
  const y = scaleY(yMax);
  const visible = points.filter((p) => p.time >= start);
  const segments = [...new Set(visible.map((p) => p.segment))].map((s) => visible.filter((p) => p.segment === s));
  const body = segments.map((s, i) => {
    const change = i > 0 ? `<path class="change" d="M${n(x(s[0].time - 0.5))} ${TOP}V${H - BOTTOM}"/>` : '';
    const dot = i === segments.length - 1 ? `<circle class="average-end" cx="${n(x(s.at(-1)!.time))}" cy="${n(y(s.at(-1)!.average))}" r="4"/>` : '';
    return change + line(s.map((p) => [x(p.time), y(p.pressure)]), 'each') + line(s.map((p) => [x(p.time), y(p.average)]), 'average') + dot;
  }).join('');
  const last = segments.at(-1);
  const from = segments.length > 1 && last ? x(last[0].time - 0.5) : LEFT;
  const rule = theory === null ? '' : `<path class="theory" d="M${n(from)} ${n(y(theory))}H${W - RIGHT}"/>`;
  const ticks = [0, 10, 20, 30].map((t): [number, string] => [start + t, `${Math.round(start + t)}`]);
  return {
    svg: frame('圧力の時間変化のグラフ。数値は「はかった値」にもあります。', '実験の時間（秒）', ticks, x, yMax, rule + body),
    xToIndex(ratio) {
      const time = start + ((ratio * W - LEFT) / (W - LEFT - RIGHT)) * TIME_SPAN;
      let best = -1;
      points.forEach((p, i) => { if (best < 0 || Math.abs(p.time - time) < Math.abs(points[best].time - time)) best = i; });
      return best;
    },
  };
}

/** 圧力を粒の数と絶対温度でわった値。理想気体なら、どの条件でも 1/V の一本の曲線にのる */
export const reducedPressure = (c: Conditions, pressure: number) =>
  pressure / ((c.count / BASE.count) * (c.temperature / BASE.temperature));

export function volumeChart(marks: { name: string; record: GasRecord }[]): string {
  const x = scaleX(0.4, 1.6);
  const yMax = 2.5;
  const y = scaleY(yMax);
  const curve = Array.from({ length: 41 }, (_, i) => VOLUME.min + ((VOLUME.max - VOLUME.min) * i) / 40)
    .map((v): [number, number] => [x(v), y(1 / v)]);
  const dots = marks.map(({ name, record }) => {
    const cx = x(record.conditions.volume);
    const cy = y(reducedPressure(record.conditions, record.summary.pressure));
    const kind = name === 'いま' ? 'now' : name.toLowerCase();
    const label = name === 'いま'
      ? `<text x="${n(cx)}" y="${n(cy + 21)}" text-anchor="middle">${name}</text>`
      : `<text class="on-dot" x="${n(cx)}" y="${n(cy + 4)}" text-anchor="middle">${name}</text>`;
    return `<circle class="dot-${kind}" cx="${n(cx)}" cy="${n(cy)}" r="${name === 'いま' ? 5 : 9}"/>${label}`;
  }).join('');
  return frame(
    '入れ物の大きさと圧力のグラフ。破線は理論値、点ははかった値です。', '入れ物の大きさ（%）',
    [[0.5, '50'], [1, '100'], [1.5, '150']], x, yMax, line(curve, 'theory') + dots,
  );
}

/** 速さの分布。棒は数えた割合、破線は二次元のマクスウェル分布 */
export function speedChart(summary: Summary | null, conditions: Conditions): string {
  const speed = Math.sqrt(conditions.temperature / BASE.temperature);
  // 横軸は基準の温度での速さにそろえ、温度を変えると山が動くのが見えるようにする。
  const x = scaleX(0, 6.4);
  const density = (share: number) => share / (SPEED_BIN_WIDTH * speed);
  const total = summary?.histogram.reduce((a, b) => a + b, 0) ?? 0;
  const values = Array.from(summary?.histogram ?? [], (count) => density(count / (total || 1)));
  const curve = Array.from({ length: SPEED_BINS * 2 }, (_, i) => {
    const v = (i * SPEED_BIN_WIDTH) / 2;
    return [v * speed, density(maxwellShare(v, v + SPEED_BIN_WIDTH))] as const;
  });
  const yMax = niceMax(Math.max(...curve.map(([, d]) => d), ...values) * 1.05);
  const y = scaleY(yMax);
  const bars = values.map((d, i) => {
    const left = x(i * SPEED_BIN_WIDTH * speed), right = x((i + 1) * SPEED_BIN_WIDTH * speed);
    return d > 0 && right <= W ? `<rect class="bar" x="${n(left + 0.5)}" y="${n(y(d))}" width="${n(Math.max(1, right - left - 1))}" height="${n(y(0) - y(d))}"/>` : '';
  }).join('');
  const theory = line(curve.map(([v, d]): [number, number] => [x(v + (SPEED_BIN_WIDTH * speed) / 2), y(d)]).filter(([px]) => px <= W - RIGHT), 'theory');
  return frame(
    '粒の速さの分布のグラフ。棒は数えた割合、破線は理論の分布です。', '粒の速さ（基準の温度での √(kT/m) を1）',
    [0, 2, 4, 6].map((v): [number, string] => [v, `${v}`]), x, yMax, bars + theory,
  );
}

