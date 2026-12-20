// ABOUTME: Pure logic for the base-lab play window: magnet poles, overlapping mirror light, and pendulum timing.
// ABOUTME: Outcomes follow the site's grade 3 and grade 5 science pages so play matches what the textbook teaches.

export type Pole = 'N' | 'S';
export type ExperimentId = 'magnet' | 'light' | 'pendulum';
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
    textbookHref: '/manabi-commons/science/grade-3/magnets/',
  },
  {
    id: 'light',
    title: '光を重ねる',
    minLevel: 3,
    takeaway: 'はね返した日光を重ねるほど、的は明るくなり、温まりやすくなる。',
    textbookHref: '/manabi-commons/science/grade-3/light/',
  },
  {
    id: 'pendulum',
    title: 'ふりこの1往復',
    minLevel: 3,
    takeaway: 'ふりこの1往復の時間を変えるのは長さ。重さや小さなふれはばでは変わらない。',
    textbookHref: '/manabi-commons/science/grade-5/pendulum/',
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
