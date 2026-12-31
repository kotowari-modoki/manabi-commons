// ABOUTME: Pure logic and time-stepped physics for the 3D base lab: magnets, mirror light, pendulum, moon model and electromagnet.
// ABOUTME: Outcomes follow the site's grade 3, 5 and 6 science pages so play matches what the textbook teaches.
import { moonPhase } from './ai-zemi-space-model';

export type Pole = 'N' | 'S';
export type ExperimentId = 'magnet' | 'light' | 'pendulum' | 'moon' | 'electro';
export type BaseLevel = 1 | 2 | 3 | 4 | 5;

export interface BaseLabExperiment {
  id: ExperimentId;
  title: string;
  minLevel: BaseLevel;
  takeaway: string;
  textbookHref: string;
}

export const BASE_LAB_EXPERIMENTS: readonly BaseLabExperiment[] = [
  {
    id: 'magnet',
    title: 'じしゃくの極',
    minLevel: 1,
    takeaway: '同じ極どうしはしりぞけ合い、ちがう極どうしは引き合う。',
    textbookHref: '/science/grade-3/magnets/',
  },
  {
    id: 'light',
    title: '光を重ねる',
    minLevel: 3,
    takeaway: 'はね返した日光を重ねるほど、的は明るくなり、温まりやすくなる。',
    textbookHref: '/science/grade-3/light/',
  },
  {
    id: 'pendulum',
    title: 'ふりこの1往復',
    minLevel: 3,
    takeaway: 'ふりこの1往復の時間を変えるのは長さ。重さや小さなふれはばでは変わらない。',
    textbookHref: '/science/grade-5/pendulum/',
  },
  {
    id: 'moon',
    title: '月の見え方',
    minLevel: 4,
    takeaway: '月は、いつも太陽の側の半分が照らされている。月と太陽の位置関係が変わると、照らされた面のうち地上から見える広さが変わる。',
    textbookHref: '/science/grade-6/moon-phases/',
  },
  {
    id: 'electro',
    title: '電磁石の強さ',
    minLevel: 5,
    takeaway: '電流を大きくしたり、コイルのまき数をふやしたりすると、電磁石は強くなる。電流の向きを逆にすると、極が入れかわる。',
    textbookHref: '/science/grade-5/electromagnet/',
  },
];

export function unlockedExperiments(level: number): ExperimentId[] {
  return BASE_LAB_EXPERIMENTS.filter((exp) => level >= exp.minLevel).map((exp) => exp.id);
}

export function magnetMeeting(leftFacing: Pole, rightFacing: Pole): 'attract' | 'repel' {
  return leftFacing === rightFacing ? 'repel' : 'attract';
}

export function checkHiddenPoleGuess(hidden: Pole, guess: Pole): boolean {
  return hidden === guess;
}

// Rises for 1 and 2 mirrors come from the grade 3 light page's example record (+2 ℃ and +5 ℃ in 3 minutes).
const MIRROR_RISE_AFTER_3_MIN = [0, 2, 5, 7] as const;

export function mirrorLight(mirrors: number): { mirrors: number; brightness: number; riseAfter3Min: number } {
  const count = Math.min(3, Math.max(0, Math.round(mirrors)));
  return { mirrors: count, brightness: count, riseAfter3Min: MIRROR_RISE_AFTER_3_MIN[count] };
}

export interface PendulumSetup {
  lengthCm: number;
  weightG: number;
  angleDeg: number;
}

const GRAVITY = 9.8;

// Small-swing period 2π√(L/g); weight and small starting angles do not change it.
export function pendulumTenSwings(setup: PendulumSetup): number {
  const period = 2 * Math.PI * Math.sqrt(setup.lengthCm / 100 / GRAVITY);
  return Math.round(period * 10 * 10) / 10;
}

export function changedPendulumConditions(prev: PendulumSetup, next: PendulumSetup): string[] {
  const changed: string[] = [];
  if (prev.lengthCm !== next.lengthCm) changed.push('長さ');
  if (prev.weightG !== next.weightG) changed.push('重さ');
  if (prev.angleDeg !== next.angleDeg) changed.push('ふれはば');
  return changed;
}

// ---------------------------------------------------------------------------
// Hidden-pole challenge
// ---------------------------------------------------------------------------

export interface MysteryState {
  hidden: Pole;
  probes: Pole[];
  solved: boolean;
}

export type MysteryVerdict = 'need-probe' | 'correct' | 'wrong' | 'solved-already';

function rollPole(random: () => number): Pole {
  return random() < 0.5 ? 'N' : 'S';
}

export function startMystery(random: () => number = Math.random): MysteryState {
  return { hidden: rollPole(random), probes: [], solved: false };
}

export function probeMystery(state: MysteryState, probe: Pole): { state: MysteryState; outcome: 'attract' | 'repel' } {
  return { state: { ...state, probes: [...state.probes, probe] }, outcome: magnetMeeting(probe, state.hidden) };
}

// A wrong answer re-tapes the end with a fresh pole, so pressing both answers in turn cannot solve it.
export function guessMystery(
  state: MysteryState,
  guess: Pole,
  random: () => number = Math.random,
): { state: MysteryState; verdict: MysteryVerdict } {
  if (state.solved) return { state, verdict: 'solved-already' };
  if (state.probes.length === 0) return { state, verdict: 'need-probe' };
  if (checkHiddenPoleGuess(state.hidden, guess)) return { state: { ...state, solved: true }, verdict: 'correct' };
  return { state: { hidden: rollPole(random), probes: [], solved: false }, verdict: 'wrong' };
}

// ---------------------------------------------------------------------------
// Pendulum feedback and time-stepped swing
// ---------------------------------------------------------------------------

export type TimeChange = 'same' | 'almost-same' | 'changed';

// Times are shown to 0.1 s, so anything under half a step reads as the same number.
export function compareTenSwingTimes(prev: number, next: number): TimeChange {
  const diff = Math.abs(prev - next);
  if (diff < 0.05) return 'same';
  if (diff < 0.25) return 'almost-same';
  return 'changed';
}

const TIME_WORDS: Record<TimeChange, string> = {
  same: '変わらなかった',
  'almost-same': 'ほとんど変わらなかった',
  changed: '変わった',
};

export function pendulumFeedback(
  prev: { setup: PendulumSetup; time: number } | null,
  setup: PendulumSetup,
  time: number,
): { message: string; fairTest?: { condition: string; changed: boolean } } {
  let message = `10往復 ${time.toFixed(1)} 秒（1往復 約 ${(time / 10).toFixed(1)} 秒）。`;
  if (!prev) return { message: `${message} 次は、条件を1つだけ変えてはかろう。` };
  const changed = changedPendulumConditions(prev.setup, setup);
  if (changed.length === 0) return { message: `${message} 前と同じ条件だね。どれか1つだけ変えてみよう。` };
  if (changed.length > 1) {
    message += ` 前とくらべて「${changed.join('」と「')}」の${changed.length}つを変えたので、どれが時間を変えたのか決められないよ。1つだけ変えよう。`;
    return { message };
  }
  const result = compareTenSwingTimes(prev.time, time);
  message += ` 前とくらべて変えたのは「${changed[0]}」だけ。時間は${TIME_WORDS[result]}ね。`;
  return { message, fairTest: { condition: changed[0], changed: result === 'changed' } };
}

export interface SwingState {
  angle: number;
  velocity: number;
  time: number;
  swings: number;
  lastSwingTime: number;
}

const SWING_SUBSTEP = 1 / 480;

export function startSwing(setup: PendulumSetup): SwingState {
  return { angle: (setup.angleDeg * Math.PI) / 180, velocity: 0, time: 0, swings: 0, lastSwingTime: 0 };
}

// Steps the small-swing equation θ'' = -(g/L)θ, so only the length sets the rhythm, as in the grade 5 textbook.
// A swing is counted each time the bob comes back to the side it started from.
export function stepSwing(state: SwingState, setup: PendulumSetup, dt: number): SwingState {
  const omega2 = GRAVITY / (setup.lengthCm / 100);
  let { angle, velocity, time, swings, lastSwingTime } = state;
  const n = Math.max(1, Math.ceil(dt / SWING_SUBSTEP));
  const h = dt / n;
  for (let i = 0; i < n; i += 1) {
    const before = velocity;
    velocity -= omega2 * angle * h;
    angle += velocity * h;
    if (before > 0 && velocity <= 0) {
      swings += 1;
      lastSwingTime = time + (h * before) / (before - velocity);
    }
    time += h;
  }
  return { angle, velocity, time, swings, lastSwingTime };
}

export function simulateTenSwings(setup: PendulumSetup): number {
  let state = startSwing(setup);
  while (state.swings < 10 && state.time < 120) state = stepSwing(state, setup, 1 / 60);
  return state.lastSwingTime;
}

// ---------------------------------------------------------------------------
// Two bar magnets sliding on a table
// ---------------------------------------------------------------------------

export const MAGNET_LEN = 0.8;
export const TABLE_HALF = 1.6;
const MAGNET_K = 0.02;
const MAGNET_SOFT = 0.05;
const STATIC_FRICTION = 0.08;
const SLIDING_FRICTION = 0.06;

// Bar centers sit on the x axis. The two bars feel equal and opposite pushes, so their middle stays at 0.
export interface MagnetPair {
  left: number;
  right: number;
  speed: number;
}

export function magnetsAtGap(gap: number): MagnetPair {
  const half = MAGNET_LEN / 2 + gap / 2;
  return { left: -half, right: half, speed: 0 };
}

export function magnetGap(pair: MagnetPair): number {
  return pair.right - pair.left - MAGNET_LEN;
}

// The pull or push weakens quickly with distance, so far-apart magnets stay still on a rough table.
export function magnetForce(gap: number): number {
  return MAGNET_K / ((gap + MAGNET_SOFT) * (gap + MAGNET_SOFT));
}

export function magnetsAtRest(pair: MagnetPair, meeting: 'attract' | 'repel'): boolean {
  if (pair.speed !== 0) return false;
  const gap = magnetGap(pair);
  if (meeting === 'attract' && gap <= 1e-9) return true;
  if (meeting === 'repel' && pair.right + MAGNET_LEN / 2 >= TABLE_HALF - 1e-9) return true;
  return magnetForce(gap) <= STATIC_FRICTION;
}

// speed is how fast the gap's half grows (+ apart, - together).
export function stepMagnets(pair: MagnetPair, meeting: 'attract' | 'repel', dt: number): MagnetPair {
  let half = magnetGap(pair) / 2;
  let speed = pair.speed;
  const maxHalf = TABLE_HALF - MAGNET_LEN;
  const n = Math.max(1, Math.ceil(dt / (1 / 480)));
  const h = dt / n;
  for (let i = 0; i < n; i += 1) {
    const push = (meeting === 'repel' ? 1 : -1) * magnetForce(half * 2);
    if (speed === 0 && Math.abs(push) <= STATIC_FRICTION) break;
    const dir = speed !== 0 ? Math.sign(speed) : Math.sign(push);
    const next = speed + (push - dir * SLIDING_FRICTION) * h;
    speed = Math.sign(next) === -dir ? 0 : next;
    half += speed * h;
    if (half <= 0) {
      half = 0;
      speed = 0;
    } else if (half >= maxHalf) {
      half = maxHalf;
      speed = 0;
    }
  }
  const centre = MAGNET_LEN / 2 + half;
  return { left: -centre, right: centre, speed };
}

export function settleMagnets(pair: MagnetPair, meeting: 'attract' | 'repel'): MagnetPair {
  let state = pair;
  for (let i = 0; i < 4000 && !magnetsAtRest(state, meeting); i += 1) state = stepMagnets(state, meeting, 1 / 60);
  return state;
}

// ---------------------------------------------------------------------------
// Mirrors that bounce sunlight onto a board (station-local coordinates)
// ---------------------------------------------------------------------------

export type V3 = [number, number, number];

const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export function norm3(a: V3): V3 {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

export function reflect(d: V3, n: V3): V3 {
  return add3(d, n, -2 * dot3(d, n));
}

export const MIRROR_STEPS = 8;

export const LIGHT_RIG = {
  // The direction sunlight travels: down from the sky behind the shaded board toward the mirrors in front of it.
  sunDir: norm3([0.3, -0.75, 0.6]),
  board: { center: [0, 1.25, -1.0] as V3, halfW: 0.5, halfH: 0.4 },
  mirrors: [
    { position: [-1.15, 0.55, 0.55] as V3, aimStep: 0, startStep: 3 },
    { position: [0, 0.55, 0.85] as V3, aimStep: 0, startStep: 4 },
    { position: [1.15, 0.55, 0.55] as V3, aimStep: 0, startStep: 5 },
  ],
} as const;

function rotateY(v: V3, angle: number): V3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

// Each tap turns a mirror one eighth of a turn. The aiming step faces halfway between the sun and the board.
export function mirrorNormal(index: number, step: number): V3 {
  const mirror = LIGHT_RIG.mirrors[index];
  const toBoard = norm3(sub3(LIGHT_RIG.board.center, mirror.position));
  const aim = norm3(sub3(toBoard, LIGHT_RIG.sunDir));
  return rotateY(aim, ((step - mirror.aimStep) * 2 * Math.PI) / MIRROR_STEPS);
}

export function traceMirror(index: number, step: number): { normal: V3; dir: V3; hit: V3 | null; end: V3 } {
  const { position } = LIGHT_RIG.mirrors[index];
  const normal = mirrorNormal(index, step);
  const dir = norm3(reflect(LIGHT_RIG.sunDir, normal));
  const { center, halfW, halfH } = LIGHT_RIG.board;
  if (dir[2] < -1e-6) {
    const t = (center[2] - position[2]) / dir[2];
    const p = add3(position, dir, t);
    if (t > 0 && Math.abs(p[0] - center[0]) <= halfW && Math.abs(p[1] - center[1]) <= halfH) {
      return { normal, dir, hit: p, end: p };
    }
  }
  const tGround = dir[1] < -1e-6 ? -position[1] / dir[1] : Infinity;
  return { normal, dir, hit: null, end: add3(position, dir, Math.min(2.6, tGround)) };
}

// ---------------------------------------------------------------------------
// Moon model: a ball held around your own head, lit by a wide lamp that plays the sun
// ---------------------------------------------------------------------------

export const MOON_SPOTS = 8;

// Station-local. The lamp stands toward -x and its light travels straight along +x, as sunlight does.
// The ball is held above eye height, so the head never shades it.
export const MOON_RIG = {
  eye: [0.15, 1.25, 0] as V3,
  toLamp: [-1, 0, 0] as V3,
  reach: 0.87,
  lift: (18 * Math.PI) / 180,
  ballRadius: 0.2,
} as const;

/** Spot 0 is on the lamp's side; each spot is an eighth of a turn further to the left of someone facing the lamp. */
export function moonBallAt(spot: number): V3 {
  const a = (spot * 2 * Math.PI) / MOON_SPOTS;
  const flat = MOON_RIG.reach * Math.cos(MOON_RIG.lift);
  return add3(MOON_RIG.eye, [-Math.cos(a) * flat, MOON_RIG.reach * Math.sin(MOON_RIG.lift), Math.sin(a) * flat]);
}

export type MoonLook = 'none' | 'thin' | 'half' | 'most' | 'full';

export const MOON_LOOK_WORDS: Record<MoonLook, string> = {
  none: 'ほとんど見えない',
  thin: '細く見える',
  half: '半分くらい見える',
  most: '半分より多く見える',
  full: 'ほぼ全部見える',
};

export function moonView(spot: number): { look: MoonLook; litSide: 'right' | 'left' | 'none' | 'all'; fraction: number } {
  const { id, litSide, fraction } = moonPhase((spot * 360) / MOON_SPOTS);
  const look: MoonLook = id === 'new' ? 'none'
    : id === 'full' ? 'full'
      : id.endsWith('crescent') ? 'thin'
        : id.endsWith('quarter') ? 'half' : 'most';
  return { look, litSide, fraction };
}

const MOON_PLACES = [
  'ライトと同じ方角', 'ライトの方角から少し左', 'ライトと直角の方角（左）', 'ライトの反対側に近い左',
  'ライトと反対の方角', 'ライトの反対側に近い右', 'ライトと直角の方角（右）', 'ライトの方角から少し右',
];

export function moonPlace(spot: number): string {
  return MOON_PLACES[spot];
}

/** SVG path for the lit part of a disc of radius r around (0, 0), as the observer sees it. */
export function litDiscPath(view: Pick<ReturnType<typeof moonView>, 'litSide' | 'fraction'>, r: number): string {
  if (view.litSide === 'none') return '';
  if (view.litSide === 'all') return `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z`;
  const outer = view.litSide === 'right' ? 1 : 0;
  // The edge between light and dark is half an ellipse: it bulges into the lit side before the half moon and out of it after.
  const inner = view.fraction < 0.5 ? 1 - outer : outer;
  const rx = Math.abs(1 - 2 * view.fraction) * r;
  return `M0 ${-r}A${r} ${r} 0 0 ${outer} 0 ${r}A${rx.toFixed(2)} ${r} 0 0 ${inner} 0 ${-r}Z`;
}

// ---------------------------------------------------------------------------
// Electromagnet lifting paper clips
// ---------------------------------------------------------------------------

export interface ElectroSetup {
  turns: 50 | 100;
  amps: 0.2 | 0.4;
  reversed: boolean;
}

// The first three records are the grade 5 electromagnet page's example. 100 turns at 0.4 A follows their pattern as a guide value.
const CLIP_RECORDS: Record<string, readonly [number, number, number]> = {
  '50/0.2': [3, 4, 3],
  '50/0.4': [7, 6, 7],
  '100/0.2': [6, 7, 6],
  '100/0.4': [13, 12, 13],
};

export function clipsLifted(setup: ElectroSetup): readonly [number, number, number] {
  return CLIP_RECORDS[`${setup.turns}/${setup.amps}`];
}

/** The pole at the marked end ア. */
export function electroPole(setup: ElectroSetup): Pole {
  return setup.reversed ? 'N' : 'S';
}

export type ElectroCondition = 'まき数' | '電流' | '電池の向き';

export function electroFeedback(
  prev: ElectroSetup | null,
  setup: ElectroSetup,
): { message: string; fairTest?: ElectroCondition } {
  const sum = (s: ElectroSetup) => clipsLifted(s).reduce((a, b) => a + b, 0);
  const pole = electroPole(setup);
  const message = `3回の記録は ${clipsLifted(setup).join('、')}個。アのはしは${pole}極だったよ。`;
  if (!prev) return { message: `${message} 次は、条件を1つだけ変えてためそう。` };
  const changed: ElectroCondition[] = [];
  if (prev.turns !== setup.turns) changed.push('まき数');
  if (prev.amps !== setup.amps) changed.push('電流');
  if (prev.reversed !== setup.reversed) changed.push('電池の向き');
  if (changed.length === 0) return { message: `${message} 前と同じ条件だね。どれか1つだけ変えてみよう。` };
  if (changed.length > 1) {
    return { message: `${message} 前とくらべて「${changed.join('」と「')}」の${changed.length}つを変えたので、どれが効いたのか決められないよ。1つだけ変えよう。` };
  }
  const diff = sum(setup) - sum(prev);
  const result = diff === 0 ? '変わらなかった' : diff > 0 ? 'ふえた' : 'へった';
  const flip = changed[0] === '電池の向き' ? ` でも、アのはしは${electroPole(prev)}極から${pole}極に入れかわったよ。` : '';
  return { message: `${message} 前とくらべて変えたのは「${changed[0]}」だけ。持ち上げた数は${result}ね。${flip}`, fairTest: changed[0] };
}

/** Where the electromagnet is at time t (seconds) of one lift: 1 = down in the clips, 0 = raised. */
export const LIFT_SECONDS = 1.7;
export function liftAt(t: number): { down: number; on: boolean; holding: boolean } {
  const ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
  return { down: ease(t / 0.45) - ease((t - 0.7) / 0.5), on: t >= 0.45, holding: t >= 0.6 };
}

// ---------------------------------------------------------------------------
// Tapping things in the 3D scene
// ---------------------------------------------------------------------------

export function pickNearest(points: readonly { id: string; x: number; y: number }[], x: number, y: number, reach: number): string | null {
  let best: string | null = null;
  let bestDist = reach;
  for (const p of points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d <= bestDist) {
      best = p.id;
      bestDist = d;
    }
  }
  return best;
}
