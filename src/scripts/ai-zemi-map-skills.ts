// ABOUTME: Pure logic for the island map window: 方位, 地図記号, 縮尺 and 等高線 activities on the 3D map.
// ABOUTME: Shares the 3D map's island positions; north is toward smaller z and 1 map unit is 1 cm.
import { homeView, islands, project } from './ai-zemi-islands';
import { band, createBuilder, ring, rgb, type MeshBuilder } from './ai-zemi-mesh';
import { MASTERY_CURRICULUM } from './ai-zemi-core';

export interface MapXZ { x: number; z: number }

export type SymbolId = 'school' | 'post' | 'library' | 'port' | 'onsen' | 'shrine' | 'fire' | 'orchard';

export interface MapSymbol {
  id: SymbolId;
  label: string;
  /** Why the symbol has its shape, in grade 3–4 words. */
  origin: string;
}

export interface MapPoint extends MapXZ {
  id: string;
  kind: 'island' | 'facility';
  label: string;
  islandId: string;
  symbol?: SymbolId;
}

// Shapes follow 国土地理院「地図記号一覧」; the drawings live in the UI module.
// Labels and origins may carry {漢字|よみ} ruby markup; render them with parseRuby, compare them as raw strings.
export const MAP_SYMBOLS: MapSymbol[] = [
  { id: 'school', label: '学校（小・中学校）', origin: '漢字の「文」の形。文字や学問を学ぶところだよ。' },
  { id: 'post', label: '{郵便局|ゆうびんきょく}', origin: '「〒」を丸でかこんだ形。〒は、むかし{郵便|ゆうびん}の仕事をしていた「{逓信省|ていしんしょう}」の「テ」をもとにしたしるしだよ。' },
  { id: 'library', label: '図書館', origin: '本を開いた形だよ。' },
  { id: 'port', label: '港', origin: '船をとめておく「いかり」の形だよ。' },
  { id: 'onsen', label: '{温泉|おんせん}', origin: 'お湯がわき出る「湯つぼ」と、立ちのぼる湯気の形だよ。' },
  { id: 'shrine', label: '神社', origin: '神社の入り口に立つ「{鳥居|とりい}」の形だよ。' },
  { id: 'fire', label: '{消防署|しょうぼうしょ}', origin: 'むかしの火消しが、火事のときに使った道具「さすまた」の形だよ。' },
  { id: 'orchard', label: '{果樹園|かじゅえん}', origin: 'りんごやなしなどの{果実|かじつ}を、横から見た形だよ。' },
];

export const SYMBOL_MAP = new Map(MAP_SYMBOLS.map(s => [s.id, s]));

const ISLAND_LABELS = new Map(MASTERY_CURRICULUM.map(cat => [cat.id as string, `${cat.name}の島`]));

// Two symbols on one island sit apart east-west, so their pins do not overlap on a tilted 3D view.
const FACILITIES: { symbol: SymbolId; islandId: string; x: number; z: number }[] = [
  { symbol: 'school', islandId: 'day-1', x: -3.55, z: 0.55 },
  { symbol: 'orchard', islandId: 'day-1', x: -2.45, z: 0.95 },
  { symbol: 'library', islandId: 'day-2', x: -2.2, z: -2.2 },
  { symbol: 'post', islandId: 'day-3', x: -0.55, z: 1.0 },
  { symbol: 'port', islandId: 'day-3', x: 0.6, z: 2.2 },
  { symbol: 'fire', islandId: 'day-4', x: 1.2, z: -1.2 },
  { symbol: 'onsen', islandId: 'day-4', x: 2.2, z: -2.2 },
  { symbol: 'shrine', islandId: 'day-5', x: 3.2, z: 1.2 },
];

export const MAP_POINTS: MapPoint[] = [
  ...islands.map(i => ({ id: i.id, kind: 'island' as const, label: ISLAND_LABELS.get(i.id)!, islandId: i.id, x: i.x, z: i.z })),
  ...FACILITIES.map(f => ({
    id: f.symbol, kind: 'facility' as const, label: SYMBOL_MAP.get(f.symbol)!.label,
    islandId: f.islandId, symbol: f.symbol, x: f.x, z: f.z,
  })),
];

const POINT_MAP = new Map(MAP_POINTS.map(p => [p.id, p]));
export const mapPoint = (id: string) => POINT_MAP.get(id)!;

/** Degrees clockwise from north (north = smaller z, east = larger x). */
export function bearingDeg(from: MapXZ, to: MapXZ): number {
  const deg = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export const DIRECTIONS_8 = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
export const DIRECTIONS_4 = ['北', '東', '南', '西'];

export function directionName(deg: number, mode: 4 | 8): string {
  const names = mode === 8 ? DIRECTIONS_8 : DIRECTIONS_4;
  const width = 360 / mode;
  return names[Math.floor((((deg + width / 2) % 360) + 360) % 360 / width) % mode];
}

function borderMargin(deg: number, mode: 4 | 8) {
  const width = 360 / mode;
  const offset = (((deg + width / 2) % width) + width) % width;
  return Math.min(offset, width - offset);
}

function pairs() {
  const out: [MapPoint, MapPoint][] = [];
  for (const a of MAP_POINTS) for (const b of MAP_POINTS) {
    if (a === b || a.islandId === b.islandId) continue;
    out.push([a, b]);
  }
  return out;
}

export interface DirectionTapQuestion {
  fromId: string;
  /** The direction to look in, from the facility. */
  answer: string;
  /** Every island that lies in that direction; tapping any of them is right. */
  islandIds: string[];
}

/**
 * "From this symbol, tap an island to the (direction)." Only facilities whose view of every other
 * island is clearly inside one sector are used, so no island sits on a border between two answers.
 */
export function directionTapQuestions(mode: 4 | 8): DirectionTapQuestion[] {
  const margin = mode === 8 ? 6 : 12;
  const out: DirectionTapQuestion[] = [];
  for (const from of MAP_POINTS.filter(p => p.kind === 'facility')) {
    const others = MAP_POINTS.filter(p => p.kind === 'island' && p.id !== from.islandId);
    if (others.some(o => borderMargin(bearingDeg(from, o), mode) < margin)) continue;
    const byDirection = new Map<string, string[]>();
    for (const o of others) {
      const dir = directionName(bearingDeg(from, o), mode);
      byDirection.set(dir, [...(byDirection.get(dir) ?? []), o.id]);
    }
    for (const [answer, islandIds] of byDirection) out.push({ fromId: from.id, answer, islandIds });
  }
  return interleaveByAnswer(out);
}

// Deal questions out one answer at a time so the same direction is not asked twice in a row.
function interleaveByAnswer<T extends { answer: string }>(questions: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const q of questions) groups.set(q.answer, [...(groups.get(q.answer) ?? []), q]);
  const out: T[] = [];
  while (out.length < questions.length) {
    for (const group of groups.values()) {
      const next = group.shift();
      if (next) out.push(next);
    }
  }
  return out;
}

export interface SymbolQuestion {
  symbol: SymbolId;
  answer: string;
  choices: string[];
}

/** One question per facility; distractors are the next two symbols in the list. */
export function symbolQuestions(): SymbolQuestion[] {
  return FACILITIES.map((f, i) => {
    const others = MAP_SYMBOLS.filter(s => s.id !== f.symbol);
    const picks = [others[i % others.length], others[(i + 3) % others.length]];
    const answer = SYMBOL_MAP.get(f.symbol)!.label;
    const choices = [answer, ...picks.map(s => s.label)];
    // Rotate so the correct answer is not always first.
    const shift = i % 3;
    return { symbol: f.symbol, answer, choices: [...choices.slice(shift), ...choices.slice(0, shift)] };
  });
}

export function mapDistanceCm(a: MapXZ, b: MapXZ): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** Real distance in meters: map cm × scale gives cm on the ground, and 100 cm = 1 m. */
export function realDistanceM(cm: number, scale: number): number {
  return Math.round((cm * scale) / 100);
}

export const SCALES = [10000, 25000, 50000];

export interface ScaleQuestion {
  fromId: string;
  toId: string;
  cm: number;
  scale: number;
  answerM: number;
  choicesM: number[];
}

/** Pairs whose ruler reading lands near a half centimeter, between 1 and 6 cm. */
export function scaleQuestions(): ScaleQuestion[] {
  const seen = new Set<string>();
  const out: ScaleQuestion[] = [];
  for (const [a, b] of pairs()) {
    const key = [a.id, b.id].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const measured = mapDistanceCm(a, b);
    const cm = Math.round(measured * 2) / 2;
    if (cm < 1 || cm > 6 || Math.abs(measured - cm) > 0.12) continue;
    const scale = SCALES[out.length % SCALES.length];
    const answerM = realDistanceM(cm, scale);
    // Distractors are the usual unit slips (a wrong number of zeros), always whole numbers.
    const smaller = Number.isInteger(answerM / 10) ? answerM / 10 : answerM * 100;
    const choices = [answerM, answerM * 10, smaller];
    const shift = out.length % 3;
    out.push({ fromId: a.id, toId: b.id, cm, scale, answerM, choicesM: [...choices.slice(shift), ...choices.slice(0, shift)] });
  }
  return out;
}

/** Scale questions between two map symbols, so both ends are pins that can be tapped on the 3D map. */
export function facilityScaleQuestions(): ScaleQuestion[] {
  return scaleQuestions().filter(q => mapPoint(q.fromId).kind === 'facility' && mapPoint(q.toId).kind === 'facility');
}

export interface ContourRing { height: number; west: number; east: number }

/**
 * Rings around a summit at x = 0, one per height; the top level shrinks to the summit itself.
 * Each step outward is `gentle` cm on the west side and `steep` cm on the east side,
 * so the lines crowd together on the steep side.
 */
export function contourRings({ levels, gentle, steep }: { levels: number[]; gentle: number; steep: number }): ContourRing[] {
  const top = levels.length - 1;
  return levels.map((height, i) => ({ height, west: -gentle * (top - i), east: steep * (top - i) }));
}


export type RubyPart = string | { base: string; rt: string };

/** Splits text with {漢字|よみ} markup into plain strings and ruby pairs. */
export function parseRuby(text: string): RubyPart[] {
  const parts: RubyPart[] = [];
  let last = 0;
  for (const m of text.matchAll(/\{([^{}|]+)\|([^{}|]+)\}/g)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    parts.push({ base: m[1], rt: m[2] });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** The same text without readings, for SVG labels and screen-reader names. */
export const plainText = (text: string) => parseRuby(text).map(p => (typeof p === 'string' ? p : p.base)).join('');

/** Questions in one round; finishing a round records the activity once. */
export const ACTIVITY_GOALS = { direction: 4, symbol: 4, scale: 4, contour: 3 } as const;
export type ActivityKey = keyof typeof ACTIVITY_GOALS;

// --- 等高線 model hill: a stack of layers, like the cardboard contour models made in class ---

/** A small hill in the open sea north of しくみ実験の島. Heights are exaggerated so the steps show. */
export const HILL = {
  x: 0.1, z: -0.9,
  levels: [0, 10, 20, 30, 40, 50],
  gentle: 0.12, steep: 0.05,
  depthRatio: 0.9,
  yPerMeter: 0.012,
};

// Height tints like a relief map: green lowlands to brown highlands.
const HILL_COLORS = [0x7cc576, 0xb5d96b, 0xf2df7a, 0xe8b264, 0xc98a52];

export interface HillLayer { height: number; bottom: number; top: number; cx: number; rx: number; rz: number; color: number }
export interface HillContour { height: number; y: number; cx: number; rx: number; rz: number }

/** Each contour line as an ellipse in map units, from the shore (0 m) to the last line below the summit. */
export function hillContours(): HillContour[] {
  const rings = contourRings({ levels: HILL.levels, gentle: HILL.gentle, steep: HILL.steep });
  return rings.slice(0, -1).map((r) => {
    const rx = (r.east - r.west) / 2;
    return { height: r.height, y: r.height * HILL.yPerMeter, cx: HILL.x + (r.west + r.east) / 2, rx, rz: rx * HILL.depthRatio };
  });
}

/** One layer per contour interval: the sheet cut along an h m line rises from h m to the next line. */
export function hillLayers(): HillLayer[] {
  const step = HILL.levels[1] - HILL.levels[0];
  return hillContours().map((c, i) => ({
    height: c.height,
    // The lowest layer reaches below the sea surface like the islands' sand.
    bottom: i === 0 ? -0.14 : c.y,
    top: (c.height + step) * HILL.yPerMeter,
    cx: c.cx, rx: c.rx, rz: c.rz,
    color: HILL_COLORS[i % HILL_COLORS.length],
  }));
}

export function hillMesh(): MeshBuilder {
  const mesh = createBuilder();
  const sides = 28;
  for (const layer of hillLayers()) {
    const lower = ring(layer.cx, layer.bottom, HILL.z, layer.rx, layer.rz, sides);
    const upper = ring(layer.cx, layer.top, HILL.z, layer.rx, layer.rz, sides);
    band(mesh, lower, upper, rgb(layer.color));
    band(mesh, upper, ring(layer.cx, layer.top, HILL.z, 0, 0, sides), rgb(layer.color));
  }
  return mesh;
}

// --- Camera helpers for the 3D map ---

/** Screen angle of north, in degrees clockwise from straight up, for a map camera matrix. */
export function northAngleDeg(matrix: Float32Array, aspect: number): number {
  const [u0, v0] = project(matrix, 0, 0, 0);
  const [u1, v1] = project(matrix, 0, 0, -1);
  return (Math.atan2((u1 - u0) * aspect, v1 - v0) * 180) / Math.PI;
}

/**
 * A view at `zoom` that puts the point found at clip (u, v) — measured with zoom 1 and no offset —
 * in the middle, as far as the map's pan limit allows.
 */
export function centerOn(view: typeof homeView, u: number, v: number, zoom: number): typeof homeView {
  const limit = Math.max(0, zoom - 1);
  const clamp = (n: number) => Math.max(-limit, Math.min(limit, n));
  return { ...view, zoom, offsetX: clamp(-zoom * u), offsetY: clamp(-zoom * v) };
}
