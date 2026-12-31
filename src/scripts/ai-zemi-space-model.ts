// ABOUTME: Learning model for the space trip: Moon phases from the Sun-Earth-Moon angle, the turning night sky,
// ABOUTME: planet facts for the solar system tour, a comet whose tail points away from the Sun, and the clear rules.
import { normalize, type Vec3 } from './ai-zemi-space-math';

// ---------- Moon (小6「月と太陽」) ----------
// The Moon scene puts Earth at the origin, the Sun far away toward +X and north toward +Y.
// theta is the angle Sun-Earth-Moon measured counter-clockwise seen from the north (0 = new moon, 180 = full moon).

export const SUN_DIRECTION: Vec3 = [1, 0, 0];

export function normalizeDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d;
}

export function moonPosition(thetaDeg: number, radius: number): Vec3 {
  const t = (normalizeDeg(thetaDeg) * Math.PI) / 180;
  return [radius * Math.cos(t), 0, -radius * Math.sin(t)];
}

/** Share of the Moon's face seen from Earth that is lit (0 = new moon, 1 = full moon). */
export function illuminatedFraction(thetaDeg: number): number {
  return (1 - Math.cos((normalizeDeg(thetaDeg) * Math.PI) / 180)) / 2;
}

export type PhaseId =
  | 'new' | 'waxing-crescent' | 'first-quarter' | 'waxing-gibbous'
  | 'full' | 'waning-gibbous' | 'last-quarter' | 'waning-crescent';

export interface MoonPhase {
  id: PhaseId;
  /** Name with {漢字|よみ} ruby markup. */
  name: string;
  /** Which side looks lit from Japan when facing the Moon in the southern sky. */
  litSide: 'right' | 'left' | 'none' | 'all';
  fraction: number;
}

const PHASE_NAMES: Record<PhaseId, string> = {
  new: '{新月|しんげつ}（光っている面が地球から見えない）',
  'waxing-crescent': '{三日月|みかづき}のような細い月',
  'first-quarter': '{上弦|じょうげん}の月（右半分が光る半月）',
  'waxing-gibbous': '半月より太った月',
  full: '{満月|まんげつ}',
  'waning-gibbous': '{満月|まんげつ}から少し{欠|か}けた月',
  'last-quarter': '{下弦|かげん}の月（左半分が光る半月）',
  'waning-crescent': '明け方に見える細い月',
};

export function moonPhase(thetaDeg: number): MoonPhase {
  const t = normalizeDeg(thetaDeg);
  let id: PhaseId;
  if (t < 12 || t > 348) id = 'new';
  else if (t < 67.5) id = 'waxing-crescent';
  else if (t <= 112.5) id = 'first-quarter';
  else if (t < 168) id = 'waxing-gibbous';
  else if (t <= 192) id = 'full';
  else if (t < 247.5) id = 'waning-gibbous';
  else if (t <= 292.5) id = 'last-quarter';
  else id = 'waning-crescent';
  const litSide = t === 0 ? 'none' : t === 180 ? 'all' : t < 180 ? 'right' : 'left';
  return { id, name: PHASE_NAMES[id], litSide, fraction: illuminatedFraction(t) };
}

export type SunSide = 'right' | 'left' | 'behind' | 'same';

/** Where the Sun is for someone in Japan looking at the Moon: the lit side always faces it. */
export function sunSideAsSeen(thetaDeg: number): SunSide {
  const t = normalizeDeg(thetaDeg);
  if (t < 12 || t > 348) return 'same';
  if (Math.abs(t - 180) < 30) return 'behind';
  return t < 180 ? 'right' : 'left';
}

export const SUN_SIDE_CHOICES: Array<{ id: SunSide; label: string }> = [
  { id: 'right', label: '月の右がわ（西）のほう' },
  { id: 'left', label: '月の左がわ（東）のほう' },
  { id: 'behind', label: '月を見ている自分のせなかのほう' },
];

export interface MoonTarget {
  id: 'waxing-crescent' | 'first-quarter' | 'full';
  /** Short label with ruby markup. */
  label: string;
  accepts: (thetaDeg: number) => boolean;
  example: number;
  sunAnswer: SunSide;
}

export const MOON_TARGETS: MoonTarget[] = [
  {
    id: 'waxing-crescent', label: '夕方の{三日月|みかづき}', example: 40, sunAnswer: 'right',
    accepts: (t) => normalizeDeg(t) >= 20 && normalizeDeg(t) <= 65,
  },
  {
    id: 'first-quarter', label: '右が光る半月（{上弦|じょうげん}の月）', example: 90, sunAnswer: 'right',
    accepts: (t) => Math.abs(normalizeDeg(t) - 90) <= 12,
  },
  {
    id: 'full', label: '{満月|まんげつ}', example: 180, sunAnswer: 'behind',
    accepts: (t) => Math.abs(normalizeDeg(t) - 180) <= 12,
  },
];

export function moonCleared(done: ReadonlySet<string>): boolean {
  return MOON_TARGETS.every((t) => done.has(t.id));
}

// ---------- Night sky (小4「月と星」) ----------
// World frame for the ground view: x = east, y = up, z = south. Star catalog in hours (RA) and degrees (Dec).

/** Latitude of the observer: about Tokyo. */
export const OBSERVER_LAT = 35.7;

export interface Star {
  id: string;
  /** Name with {漢字|よみ} ruby markup when needed. */
  name: string;
  ra: number;
  dec: number;
  /** Apparent magnitude (smaller is brighter); only used for dot size. */
  mag: number;
  rgb: Vec3;
  label?: boolean;
}

const WHITE: Vec3 = [0.9, 0.93, 1];
const BLUE_WHITE: Vec3 = [0.72, 0.82, 1];
const ORANGE: Vec3 = [1, 0.78, 0.55];

export const STARS: Star[] = [
  { id: 'betelgeuse', name: 'ベテルギウス', ra: 5.9195, dec: 7.407, mag: 0.5, rgb: [1, 0.5, 0.32], label: true },
  { id: 'rigel', name: 'リゲル', ra: 5.2422, dec: -8.2016, mag: 0.13, rgb: [0.66, 0.78, 1], label: true },
  { id: 'bellatrix', name: 'ベラトリックス', ra: 5.4189, dec: 6.3497, mag: 1.64, rgb: BLUE_WHITE },
  { id: 'saiph', name: 'サイフ', ra: 5.7958, dec: -9.6696, mag: 2.07, rgb: BLUE_WHITE },
  { id: 'alnitak', name: 'アルニタク', ra: 5.6794, dec: -1.9426, mag: 1.77, rgb: BLUE_WHITE },
  { id: 'alnilam', name: 'アルニラム', ra: 5.6036, dec: -1.2019, mag: 1.69, rgb: BLUE_WHITE },
  { id: 'mintaka', name: 'ミンタカ', ra: 5.5334, dec: -0.2991, mag: 2.23, rgb: BLUE_WHITE },
  { id: 'meissa', name: 'メイサ', ra: 5.5856, dec: 9.934, mag: 3.4, rgb: BLUE_WHITE },
  { id: 'sirius', name: 'シリウス', ra: 6.7525, dec: -16.716, mag: -1.46, rgb: [0.86, 0.91, 1], label: true },
  { id: 'procyon', name: 'プロキオン', ra: 7.655, dec: 5.225, mag: 0.34, rgb: [1, 0.97, 0.88], label: true },
  { id: 'polaris', name: '{北極星|ほっきょくせい}', ra: 2.5303, dec: 89.264, mag: 2.0, rgb: [1, 0.95, 0.84], label: true },
  { id: 'dubhe', name: 'ドゥーベ', ra: 11.0621, dec: 61.751, mag: 1.8, rgb: ORANGE },
  { id: 'merak', name: 'メラク', ra: 11.0307, dec: 56.3824, mag: 2.4, rgb: WHITE },
  { id: 'phecda', name: 'フェクダ', ra: 11.8972, dec: 53.6948, mag: 2.4, rgb: WHITE },
  { id: 'megrez', name: 'メグレズ', ra: 12.257, dec: 57.0326, mag: 3.3, rgb: WHITE },
  { id: 'alioth', name: 'アリオト', ra: 12.9004, dec: 55.9598, mag: 1.8, rgb: WHITE },
  { id: 'mizar', name: 'ミザール', ra: 13.3988, dec: 54.9254, mag: 2.2, rgb: WHITE },
  { id: 'alkaid', name: 'アルカイド', ra: 13.7923, dec: 49.3133, mag: 1.9, rgb: BLUE_WHITE },
  { id: 'caph', name: 'カフ', ra: 0.153, dec: 59.15, mag: 2.3, rgb: WHITE },
  { id: 'schedar', name: 'シェダル', ra: 0.6751, dec: 56.537, mag: 2.2, rgb: ORANGE },
  { id: 'navi', name: 'ナビ', ra: 0.9451, dec: 60.717, mag: 2.2, rgb: BLUE_WHITE },
  { id: 'ruchbah', name: 'ルクバー', ra: 1.4303, dec: 60.235, mag: 2.7, rgb: WHITE },
  { id: 'segin', name: 'セギン', ra: 1.9066, dec: 63.67, mag: 3.4, rgb: BLUE_WHITE },
];

export interface Constellation {
  id: string;
  /** Name with ruby markup. */
  name: string;
  view: 'south' | 'north';
  lines: Array<[string, string]>;
  /** Star the name label sits next to. */
  anchor: string;
  dashed?: boolean;
}

export const CONSTELLATIONS: Constellation[] = [
  {
    id: 'orion', name: 'オリオン{座|ざ}', view: 'south', anchor: 'saiph',
    lines: [
      ['meissa', 'betelgeuse'], ['meissa', 'bellatrix'], ['betelgeuse', 'bellatrix'],
      ['betelgeuse', 'alnitak'], ['bellatrix', 'mintaka'],
      ['alnitak', 'alnilam'], ['alnilam', 'mintaka'],
      ['alnitak', 'saiph'], ['mintaka', 'rigel'],
    ],
  },
  {
    id: 'winter-triangle', name: '冬の大三角', view: 'south', anchor: 'procyon', dashed: true,
    lines: [['betelgeuse', 'sirius'], ['sirius', 'procyon'], ['procyon', 'betelgeuse']],
  },
  {
    id: 'big-dipper', name: '{北斗七星|ほくとしちせい}', view: 'north', anchor: 'alkaid',
    lines: [
      ['dubhe', 'merak'], ['merak', 'phecda'], ['phecda', 'megrez'], ['megrez', 'dubhe'],
      ['megrez', 'alioth'], ['alioth', 'mizar'], ['mizar', 'alkaid'],
    ],
  },
  {
    id: 'cassiopeia', name: 'カシオペヤ{座|ざ}', view: 'north', anchor: 'segin',
    lines: [['caph', 'schedar'], ['schedar', 'navi'], ['navi', 'ruchbah'], ['ruchbah', 'segin']],
  },
];

/** Unit vector in the equatorial frame: x toward RA 0h, z toward the north celestial pole. */
export function equatorialVector(raHours: number, decDeg: number): Vec3 {
  const a = (raHours * Math.PI) / 12;
  const d = (decDeg * Math.PI) / 180;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** Column-major 3x3 rotation from the equatorial frame to the ground frame (x east, y up, z south). */
export function skyRotation(lstHours: number, latDeg: number): number[] {
  const l = (lstHours * Math.PI) / 12;
  const p = (latDeg * Math.PI) / 180;
  const cl = Math.cos(l), sl = Math.sin(l), cp = Math.cos(p), sp = Math.sin(p);
  return [
    -sl, cp * cl, sp * cl,
    cl, cp * sl, sp * sl,
    0, sp, -cp,
  ];
}

export function toSky(v: Vec3, m: number[]): Vec3 {
  return [
    m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
    m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
    m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
  ];
}

/** Altitude above the horizon and azimuth from north through east, both in degrees. */
export function altAz(v: Vec3): { altDeg: number; azDeg: number } {
  const n = normalize(v);
  const alt = (Math.asin(Math.max(-1, Math.min(1, n[1]))) * 180) / Math.PI;
  const az = (Math.atan2(n[0], -n[2]) * 180) / Math.PI;
  return { altDeg: alt, azDeg: normalizeDeg(az) };
}

export function angularDistanceDeg(a: Vec3, b: Vec3): number {
  const na = normalize(a);
  const nb = normalize(b);
  const c = Math.max(-1, Math.min(1, na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]));
  return (Math.acos(c) * 180) / Math.PI;
}

/**
 * Local sidereal time for a clock time on a winter night (about mid-January in Japan), when Orion is
 * highest in the south around 22時. Clock times past midnight continue as 24, 25, ... (翌0時, 翌1時).
 */
export function clockToLst(clock: number): number {
  return normalizeDeg(((clock + 7.9) * 15)) / 15;
}

export const CLOCK_RANGE = { min: 18, max: 29 };

export function clockLabel(clock: number): string {
  const h = Math.floor(clock + 1e-6);
  const m = Math.round((clock - h) * 60);
  const shown = h >= 24 ? `{翌|よく}${h - 24}時` : `${h}時`;
  return m ? `${shown}${m}分` : shown;
}

export interface StarsProgress {
  recordedAt: number | null;
  clock: number;
  shapeAnswer: 'same' | 'changed' | null;
  stillAnswer: string | null;
}

export function starsCleared(p: StarsProgress): boolean {
  return p.recordedAt !== null && p.clock - p.recordedAt >= 2 - 1e-6
    && p.shapeAnswer === 'same' && p.stillAnswer === 'polaris';
}

// Galactic plane in the equatorial frame (J2000): columns are the galactic x, y, z axes.
export const GALACTIC_TO_EQUATORIAL = [
  -0.0548755604, -0.8734370902, -0.4838350155,
  0.4941094279, -0.4448296300, 0.7469822445,
  -0.8676661490, -0.1980763734, 0.4559837762,
];

// ---------- Solar system (well-known facts only; every number is marked for review) ----------

export type PlanetKind = 'rocky' | 'gas' | 'ice';

export interface Planet {
  id: 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';
  name: string;
  icon: string;
  order: number;
  kind: PlanetKind;
  /** Diameter compared with Earth. */
  diameter: number;
  /** Average distance from the Sun compared with Earth's (astronomical units). */
  au: number;
  /** Compressed display orbit radius and planet radius in scene units. */
  orbit: number;
  radius: number;
  /** Axis tilt in degrees, for the look of the spin. */
  tilt: number;
  /** Lines of the fact card with {漢字|よみ} ruby markup. */
  facts: string[];
  sizeText: string;
  distanceText: string;
}

export const KIND_LABEL: Record<PlanetKind, string> = {
  rocky: '{岩石|がんせき}でできた{惑星|わくせい}',
  gas: 'おもにガスでできた大きな{惑星|わくせい}',
  ice: 'ガスと{氷|こおり}でできた{惑星|わくせい}',
};

export const PLANETS: Planet[] = [
  {
    id: 'mercury', name: '水星', icon: '☿', order: 1, kind: 'rocky', diameter: 0.38, au: 0.39, orbit: 9, radius: 0.45, tilt: 0,
    sizeText: '地球の半分より小さい（8つの{惑星|わくせい}でいちばん小さい）', distanceText: '地球の約0.4倍',
    facts: [
      '太陽にいちばん近い{惑星|わくせい}だよ。',
      '空気（{大気|たいき}）がほとんどないので、昼はとても暑く、夜はとても寒くなるよ。',
    ],
  },
  {
    id: 'venus', name: '金星', icon: '♀', order: 2, kind: 'rocky', diameter: 0.95, au: 0.72, orbit: 12, radius: 0.85, tilt: 177,
    sizeText: '地球とほぼ同じ', distanceText: '地球の約0.7倍',
    facts: [
      '{厚|あつ}い雲におおわれていて、地面はとても暑いよ。',
      '夕方の西の空や明け方の東の空で、とても明るく見えることがあるよ（よいの{明星|みょうじょう}・明けの{明星|みょうじょう}）。',
    ],
  },
  {
    id: 'earth', name: '地球', icon: '🌍', order: 3, kind: 'rocky', diameter: 1, au: 1, orbit: 15.5, radius: 0.9, tilt: 23.4,
    sizeText: 'くらべるときの「1」', distanceText: 'くらべるときの「1」',
    facts: [
      '表面に海（{液体|えきたい}の水）がある{惑星|わくせい}。わたしたちがくらしているよ。',
      'まわりを月が回っている。月の{直径|ちょっけい}は地球の約4分の1だよ。',
    ],
  },
  {
    id: 'mars', name: '火星', icon: '♂', order: 4, kind: 'rocky', diameter: 0.53, au: 1.52, orbit: 19.5, radius: 0.6, tilt: 25,
    sizeText: '地球の約半分', distanceText: '地球の約1.5倍',
    facts: [
      '赤っぽく見えるのは、地面に鉄さびのような{成分|せいぶん}をふくむ{砂|すな}やちりが多いからだよ。',
      '北と南のはしに、{氷|こおり}がある白い部分が見えるよ。',
    ],
  },
  {
    id: 'jupiter', name: '木星', icon: '♃', order: 5, kind: 'gas', diameter: 11.2, au: 5.2, orbit: 28, radius: 2.8, tilt: 3,
    sizeText: '地球の約11倍（8つの{惑星|わくせい}でいちばん大きい）', distanceText: '地球の約5倍',
    facts: [
      'おもにガスでできていて、かたい地面に立つことはできないよ。',
      'しまもようと、大きなうずまき（{大赤斑|だいせきはん}）が見える。{大赤斑|だいせきはん}は地球が入るほど大きな{嵐|あらし}だよ。',
    ],
  },
  {
    id: 'saturn', name: '土星', icon: '🪐', order: 6, kind: 'gas', diameter: 9.4, au: 9.5, orbit: 38, radius: 2.4, tilt: 27,
    sizeText: '地球の約9倍', distanceText: '地球の約10倍',
    facts: [
      '大きな{環|わ}は、たくさんの{氷|こおり}のつぶや岩のかけらが集まってできているよ。',
      '{環|わ}はとてもうすいので、真横から見るとほとんど見えなくなるよ。',
    ],
  },
  {
    id: 'uranus', name: '天王星', icon: '⛢', order: 7, kind: 'ice', diameter: 4.0, au: 19.2, orbit: 47, radius: 1.5, tilt: 98,
    sizeText: '地球の約4倍', distanceText: '地球の約19倍',
    facts: [
      'こまのように回る{軸|じく}が大きくかたむいていて、横だおしのまま回っているよ。',
      '青緑っぽい色に見えるよ。',
    ],
  },
  {
    id: 'neptune', name: '海王星', icon: '♆', order: 8, kind: 'ice', diameter: 3.9, au: 30.1, orbit: 55, radius: 1.45, tilt: 28,
    sizeText: '地球の約4倍', distanceText: '地球の約30倍（8つの{惑星|わくせい}でいちばん遠い）',
    facts: [
      'こい青色に見える、太陽からいちばん遠い{惑星|わくせい}だよ。',
      'とても遠いので、とどく太陽の光はとても弱いよ。',
    ],
  },
];

export const SUN_FACTS = {
  name: '太陽',
  sizeText: '地球の約109倍',
  facts: [
    '自分で光と熱を出している星（{恒星|こうせい}）だよ。夜空の星の多くも、太陽のなかまだよ。',
    '本物の太陽は目をいためるので、ぜったいに{直接|ちょくせつ}見たり、{双眼鏡|そうがんきょう}を向けたりしないでね。',
  ],
};

export const SUN_DIAMETER_VS_EARTH = 109;

export interface QuizQuestion {
  id: string;
  prompt: string;
  choices: Array<{ id: string; label: string }>;
  answer: string;
  explain: string;
}

export const PLANET_QUIZ: QuizQuestion[] = [
  {
    id: 'third', prompt: '太陽に近いほうから3番目の{惑星|わくせい}は？',
    choices: [{ id: 'venus', label: '金星' }, { id: 'earth', label: '地球' }, { id: 'mars', label: '火星' }],
    answer: 'earth', explain: '水星・金星・地球・火星…の{順|じゅん}。地球は3番目だよ。',
  },
  {
    id: 'biggest', prompt: '8つの{惑星|わくせい}でいちばん大きいのは？',
    choices: [{ id: 'saturn', label: '土星' }, { id: 'jupiter', label: '木星' }, { id: 'earth', label: '地球' }],
    answer: 'jupiter', explain: '木星の{直径|ちょっけい}は地球の約11倍。土星も大きいけれど、木星のほうが大きいよ。',
  },
  {
    id: 'rocky', prompt: '{岩石|がんせき}でできた{惑星|わくせい}はどれ？',
    choices: [{ id: 'mars', label: '火星' }, { id: 'jupiter', label: '木星' }, { id: 'neptune', label: '海王星' }],
    answer: 'mars', explain: '太陽に近い水星・金星・地球・火星は岩石の{惑星|わくせい}。木星と海王星は地面のない{惑星|わくせい}だよ。',
  },
];

export const PLANET_VISITS_TO_CLEAR = 4;

export function planetsCleared(visited: ReadonlySet<string>, quizCorrect: number): boolean {
  return visited.size >= PLANET_VISITS_TO_CLEAR && quizCorrect >= PLANET_QUIZ.length;
}

/** Display angular speed (radians per second) that keeps the real order: nearer planets go round faster. */
export function orbitSpeed(au: number): number {
  return 0.05 / Math.pow(au, 1.5);
}

// ---------- Comet ----------

const COMET = { a: 35, e: 0.77, incline: 0.28 };

export interface CometState {
  pos: Vec3;
  tail: Vec3;
  tailLength: number;
  sunDistance: number;
}

/** Comet on an ellipse with the Sun at one focus; phase runs 0..1 around the orbit. */
export function cometState(phase: number): CometState {
  const m = 2 * Math.PI * (phase - Math.floor(phase));
  let e = m;
  for (let i = 0; i < 8; i += 1) e -= (e - COMET.e * Math.sin(e) - m) / (1 - COMET.e * Math.cos(e));
  const b = COMET.a * Math.sqrt(1 - COMET.e * COMET.e);
  const x = COMET.a * (Math.cos(e) - COMET.e);
  const z = -b * Math.sin(e);
  const ci = Math.cos(COMET.incline), si = Math.sin(COMET.incline);
  // Rotate the orbit plane about the x axis, then turn the long axis away from the planets' start points.
  const p0: Vec3 = [x, z * si, z * ci];
  const turn = 2.2;
  const pos: Vec3 = [p0[0] * Math.cos(turn) - p0[2] * Math.sin(turn), p0[1], p0[0] * Math.sin(turn) + p0[2] * Math.cos(turn)];
  const r = Math.hypot(...pos);
  return { pos, tail: normalize(pos), tailLength: Math.min(16, 220 / (r * r) * 6 + 1.5), sunDistance: r };
}

export const COMET_FACTS = {
  name: 'すい星',
  facts: [
    'すい星は、{氷|こおり}とちりがまざったかたまりだよ。',
    '太陽に近づくと、とけ出したガスやちりが、太陽と反対の向きにのびて長い尾になるよ。',
  ],
};
