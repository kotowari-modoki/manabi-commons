// ABOUTME: Pure state, progression, streak, migration, and backup logic for AI-Zemi v2.
// ABOUTME: Keeps all storage writes fact-based and derives badges, mastery, and streak summaries deterministically.

import { isQuestionRecordMastered, reviewDueDate, scheduleAfterAnswer } from './ai-zemi-review';

export { isQuestionRecordMastered };

export type GradeBand = '3-4' | '5-6';
export type ThemeId = 'lab' | 'space' | 'nature';
export type StampId = 'wakatta' | 'omoshiroi' | 'shirabetai';
export type ProfileIconId = 'fox' | 'owl' | 'penguin' | 'cat';
export type WeekStatus = 'achieved' | 'protected' | 'rest' | 'missed';

export interface SettledWeek {
  goal: number;
  activeDays: number;
  status: WeekStatus;
  bonusClaimed: boolean;
}

export interface QuestionRecord {
  band: GradeBand;
  area: string;
  tags: string[];
  firstResult: 'correct' | 'wrong' | 'unknown';
  assisted: boolean;
  rewardProtected?: boolean;
  firstAt: string | null;
  lastCorrectAt: string | null;
  reviewCorrectDates: string[];
  lifetimeRewardClaimed: boolean;
  /** Spaced review (T361): correct answers in a row on separate days, the next due date and the last answer date. */
  reviewStep?: number;
  nextReviewAt?: string;
  lastAnsweredAt?: string;
}

export interface MissionRecord {
  completedAt: string | null;
  completedDates: string[];
  stamp?: StampId;
  legacyRecordedAt?: string;
}

/** Sea creatures that can visit the adventure map, with the observation question shown for each. */
export const SEA_VISITOR_CLUES = {
  ラッコ: 'おなかの上に何がある？',
  イルカ: '口の先はどんな形？',
  ジンベイザメ: '白い点はどこにある？',
  クジラ: '頭の上に何が見える？',
  ウミガメ: 'こうらはどんなもよう？',
  タコ: 'うでを数えてみよう。',
  イカ: 'とがったところを探そう。',
  アザラシ: '背中のもようを探そう。',
} as const;
export type SeaVisitor = keyof typeof SEA_VISITOR_CLUES;
export const SEA_VISITORS = Object.keys(SEA_VISITOR_CLUES) as SeaVisitor[];

/** The day a sea creature was first met on the map, and the day it was first observed up close. */
export interface SeaLogEntry {
  firstSeen: string;
  observed?: string;
}

export interface AiZemiProfileV2 {
  id: string;
  icon: ProfileIconId;
  color: string;
  settings: {
    gradeBand: GradeBand;
    theme: ThemeId;
    soundEnabled: boolean;
    weeklyGoalDays: number;
    nextWeeklyGoalDays?: number;
    hidePoints?: boolean;
  };
  points: {
    balance: number;
    totalEarned: number;
    todayKey: string | null;
    todayEarned: number;
    todayReviewEarned: number;
    todayClaimedIds: string[];
  };
  streak: {
    restTickets: number;
    lastSettledWeek: string | null;
    carriedStreak?: number;
    settledWeeks: Record<string, SettledWeek>;
    activityLog: Record<string, string[]>;
  };
  questions: Record<string, QuestionRecord>;
  missions: Record<string, MissionRecord>;
  base: {
    unlockedItems: string[];
    placedItems: string[];
  };
  avatar: {
    equipped: {
      base: string;
      hat: string | null;
      outfit: string;
      item: string | null;
    };
    unlockedParts: string[];
  };
  pet: {
    activePetId: string | null;
    unlockedPets: string[];
    abilityUsedDate: string | null;
    abilityUsedCount: number;
    assistedQuestionIds?: string[];
    foxProtectedQuestionIds?: string[];
  };
  quizTracking: {
    legacyKeys: string[];
  };
  seaLog?: Partial<Record<SeaVisitor, SeaLogEntry>>;
}

export interface AiZemiStoreV2 {
  version: 2;
  activeProfileId: string;
  profiles: Record<string, AiZemiProfileV2>;
}

export interface V1StorageSnapshot {
  gradeBand?: string | null;
  theme?: string | null;
  progress?: Record<string, { completed?: boolean; stamp?: string; date?: string }> | null;
  quizKeys?: string[] | null;
  legacyQuizProgress?: Record<string, boolean> | null;
}

export interface AnswerInput {
  questionId: string;
  band: GradeBand;
  area: string;
  tags: string[];
  correct: boolean;
  choiceCount: number;
  assisted?: boolean;
  rewardProtected?: boolean;
  mode?: 'normal' | 'review' | 'revival';
  now?: Date;
}

export interface AnswerResult {
  profile: AiZemiProfileV2;
  pointsAwarded: number;
  isFirstTry: boolean;
  isReview: boolean;
  cappedByDailyLimit: boolean;
}

export interface MissionInput {
  missionId: string;
  stamp: StampId;
  isReattempt?: boolean;
  now?: Date;
}

export type BadgeLevel = 0 | 1 | 2 | 3 | 4;

export interface MissionResult {
  profile: AiZemiProfileV2;
  pointsAwarded: number;
  isNewCompletion: boolean;
  badgeLeveledUp: boolean;
  newBadgeLevel: BadgeLevel;
}

export interface BadgeState {
  area: string;
  level: BadgeLevel;
  completions: number;
  stamp?: StampId;
}

export type MasteryLevel = 'new' | 'growing' | 'strong' | 'master';

export interface TagMasteryItem {
  tag: string;
  label: string;
  attempted: number;
  solved: number;
  firstTryCorrect: number;
  level: MasteryLevel;
}

export interface TagMasterySummary {
  tags: TagMasteryItem[];
  recommendedTag: string | null;
}

export interface WeeklyChartBar {
  weekKey: string;
  label: string;
  activeDays: number;
  goalDays: number;
  status: WeekStatus | 'current';
  isCurrentWeek: boolean;
}

export interface ReviewQueueItem {
  questionId: string;
  area: string;
  tags: string[];
  reason: 'resurrect' | 'refresh';
  priority: number;
}

export interface MapProgressSummary {
  completedCount: number;
  boatUnlocked: boolean;
  reviewAreas: string[];
}

export interface StreakSummary {
  currentWeekKey: string;
  goalDays: number;
  activeDaysThisWeek: number;
  consecutiveWeeks: number;
  restTickets: number;
  achievedThisWeek: boolean;
}

export const STORAGE_KEYS = {
  storeV2: 'ai-zemi:v2:state',
  storeV2Backup: 'ai-zemi:v2:state:backup',
  studyTimer: 'ai-zemi:v2:studyTimer',
  v1Migrated: 'ai-zemi:v1:migrated',
  v1GradeBand: 'ai-zemi:v1:gradeBand',
  v1Progress: 'ai-zemi:v1:progress',
  v1Theme: 'ai-zemi:v1:theme',
  v1QuizKeys: 'ai-zemi:v1:quizKeys',
  sharedQuizProgress: 'manabi-quiz-progress',
} as const;

export const LIMITS = {
  dailyTotalPoints: 250,
  dailyTimerRewards: 10,
  dailyReviewPoints: 30,
  maxRestTickets: 3,
  maxActivityWeeks: 12,
  maxSettledWeeks: 24,
} as const;

export const MISSION_AREAS = ['day-1', 'day-2', 'day-3', 'day-4', 'day-5'] as const;

export const KNOWN_LEGACY_QUIZ_QUESTIONS = [
  '暗号①：24 × 5 の答えはどれ？（紙に書いて考えてもOK！）',
  '暗号②：毎日15分ずつ、4日間本を読むと、ぜんぶで何分になる？',
  '暗号③：メモに書いてあることから、確実にいえるのはどれ？',
  '暗号①：定価400円のノートが20%引きで売られています。代金はいくら？',
  '暗号②：3.6 ÷ 0.4 の答えはどれ？',
  '暗号③：このメモから読み取れることとして、最も適切なのはどれ？',
  '仕入れ数を多くしすぎると、なぜ利益が減りやすいのかな？',
  'AIが教えてくれたことを使うとき、一番安心できる行動はどれ？',
] as const;

const VALID_BANDS = new Set<GradeBand>(['3-4', '5-6']);
const VALID_THEMES = new Set<ThemeId>(['lab', 'space', 'nature']);
const VALID_STAMPS = new Set<StampId>(['wakatta', 'omoshiroi', 'shirabetai']);
const VALID_ICONS = new Set<ProfileIconId>(['fox', 'owl', 'penguin', 'cat']);
const VALID_AREAS = new Set<string>(MISSION_AREAS);

export function toLegacyQuizKey(question: string): string {
  return `quiz-${question.replace(/[\s？?]/g, '-').toLowerCase().slice(0, 50)}`;
}

export function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysToKey(dateKey: string, deltaDays: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return localDateKey(dt);
}

/**
 * Returns the Monday local date (YYYY-MM-DD) of the week containing `dateOrKey`.
 * Avoids ISO week-number year-boundary pitfalls (e.g. 2027-01-01 -> 2026-W53).
 */
export function weekKeyForDate(dateOrKey: Date | string = new Date()): string {
  const key = typeof dateOrKey === 'string' ? dateOrKey : localDateKey(dateOrKey);
  const dt = parseDateKey(key);
  const day = dt.getDay(); // 0=Sun, 1=Mon, ... 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return localDateKey(dt);
}

export function createEmptyProfile(id = 'default'): AiZemiProfileV2 {
  return {
    id,
    icon: 'fox',
    color: '#0f766e',
    settings: {
      gradeBand: '3-4',
      theme: 'lab',
      soundEnabled: true,
      weeklyGoalDays: 3,
      hidePoints: false,
    },
    points: {
      balance: 0,
      totalEarned: 0,
      todayKey: null,
      todayEarned: 0,
      todayReviewEarned: 0,
      todayClaimedIds: [],
    },
    streak: {
      restTickets: 1,
      lastSettledWeek: null,
      settledWeeks: {},
      activityLog: {},
    },
    questions: {},
    missions: {},
    base: {
      unlockedItems: [],
      placedItems: [],
    },
    avatar: {
      equipped: {
        base: 'explorer',
        hat: null,
        outfit: 'starter',
        item: null,
      },
      unlockedParts: ['explorer', 'starter'],
    },
    pet: {
      activePetId: null,
      unlockedPets: [],
      abilityUsedDate: null,
      abilityUsedCount: 0,
    },
    quizTracking: {
      legacyKeys: [],
    },
  };
}

export function createEmptyStore(): AiZemiStoreV2 {
  return {
    version: 2,
    activeProfileId: 'default',
    profiles: {
      default: createEmptyProfile('default'),
    },
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function asNonNegInt(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}

function asDateKeyOrNull(v: unknown): string | null {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export function normalizeProfile(raw: unknown, id = 'default'): AiZemiProfileV2 {
  const base = createEmptyProfile(id);
  if (!isPlainObject(raw)) return base;

  const icon = VALID_ICONS.has(raw.icon as ProfileIconId) ? (raw.icon as ProfileIconId) : base.icon;
  const color = typeof raw.color === 'string' && raw.color.length > 0 ? raw.color : base.color;

  const rawSettings = isPlainObject(raw.settings) ? raw.settings : {};
  const gradeBand = VALID_BANDS.has(rawSettings.gradeBand as GradeBand)
    ? (rawSettings.gradeBand as GradeBand)
    : base.settings.gradeBand;
  const theme = VALID_THEMES.has(rawSettings.theme as ThemeId)
    ? (rawSettings.theme as ThemeId)
    : base.settings.theme;
  const weeklyGoalDays = Math.min(7, Math.max(1, asNonNegInt(rawSettings.weeklyGoalDays, 3)));
  const nextWeeklyGoalDays =
    typeof rawSettings.nextWeeklyGoalDays === 'number' &&
    rawSettings.nextWeeklyGoalDays >= 1 &&
    rawSettings.nextWeeklyGoalDays <= 7
      ? Math.floor(rawSettings.nextWeeklyGoalDays)
      : undefined;
  const hidePoints = rawSettings.hidePoints === true;

  const rawPoints = isPlainObject(raw.points) ? raw.points : {};
  const points = {
    balance: asNonNegInt(rawPoints.balance, 0),
    totalEarned: asNonNegInt(rawPoints.totalEarned, 0),
    todayKey: asDateKeyOrNull(rawPoints.todayKey),
    todayEarned: asNonNegInt(rawPoints.todayEarned, 0),
    todayReviewEarned: asNonNegInt(rawPoints.todayReviewEarned, 0),
    todayClaimedIds: asStringArray(rawPoints.todayClaimedIds),
  };

  const rawStreak = isPlainObject(raw.streak) ? raw.streak : {};
  const settledWeeks: Record<string, SettledWeek> = {};
  if (isPlainObject(rawStreak.settledWeeks)) {
    for (const [wk, entry] of Object.entries(rawStreak.settledWeeks)) {
      if (!asDateKeyOrNull(wk) || !isPlainObject(entry)) continue;
      const status = entry.status;
      if (status !== 'achieved' && status !== 'protected' && status !== 'rest' && status !== 'missed') {
        continue;
      }
      settledWeeks[wk] = {
        goal: Math.min(7, Math.max(1, asNonNegInt(entry.goal, 3))),
        activeDays: Math.min(7, asNonNegInt(entry.activeDays, 0)),
        status,
        bonusClaimed: entry.bonusClaimed === true,
      };
    }
  }
  const activityLog: Record<string, string[]> = {};
  if (isPlainObject(rawStreak.activityLog)) {
    for (const [dk, actions] of Object.entries(rawStreak.activityLog)) {
      if (!asDateKeyOrNull(dk)) continue;
      const cleaned = asStringArray(actions);
      if (cleaned.length > 0) activityLog[dk] = cleaned;
    }
  }
  const streak = {
    restTickets: Math.min(LIMITS.maxRestTickets, asNonNegInt(rawStreak.restTickets, 1)),
    lastSettledWeek: asDateKeyOrNull(rawStreak.lastSettledWeek),
    ...(typeof rawStreak.carriedStreak === 'number' && rawStreak.carriedStreak > 0
      ? { carriedStreak: Math.floor(rawStreak.carriedStreak) }
      : {}),
    settledWeeks,
    activityLog,
  };

  const questions: Record<string, QuestionRecord> = {};
  if (isPlainObject(raw.questions)) {
    for (const [qid, entry] of Object.entries(raw.questions)) {
      if (!isPlainObject(entry)) continue;
      const firstResult =
        entry.firstResult === 'correct' || entry.firstResult === 'wrong' || entry.firstResult === 'unknown'
          ? entry.firstResult
          : 'unknown';
      questions[qid] = {
        band: VALID_BANDS.has(entry.band as GradeBand) ? (entry.band as GradeBand) : '3-4',
        area: typeof entry.area === 'string' && entry.area.length > 0 ? entry.area : 'spark',
        tags: asStringArray(entry.tags),
        firstResult,
        assisted: entry.assisted === true,
        ...(entry.rewardProtected === true ? { rewardProtected: true } : {}),
        firstAt: asDateKeyOrNull(entry.firstAt),
        lastCorrectAt: asDateKeyOrNull(entry.lastCorrectAt),
        reviewCorrectDates: asStringArray(entry.reviewCorrectDates).filter((d) => Boolean(asDateKeyOrNull(d))),
        lifetimeRewardClaimed: entry.lifetimeRewardClaimed === true,
        ...(typeof entry.reviewStep === 'number' && Number.isInteger(entry.reviewStep) && entry.reviewStep >= 0
          ? { reviewStep: entry.reviewStep }
          : {}),
        ...(asDateKeyOrNull(entry.nextReviewAt) ? { nextReviewAt: asDateKeyOrNull(entry.nextReviewAt)! } : {}),
        ...(asDateKeyOrNull(entry.lastAnsweredAt) ? { lastAnsweredAt: asDateKeyOrNull(entry.lastAnsweredAt)! } : {}),
      };
    }
  }

  const missions: Record<string, MissionRecord> = {};
  if (isPlainObject(raw.missions)) {
    for (const [mid, entry] of Object.entries(raw.missions)) {
      if (!isPlainObject(entry)) continue;
      missions[mid] = {
        completedAt: asDateKeyOrNull(entry.completedAt),
        completedDates: asStringArray(entry.completedDates).filter((d) => Boolean(asDateKeyOrNull(d))),
        stamp: VALID_STAMPS.has(entry.stamp as StampId) ? (entry.stamp as StampId) : undefined,
        legacyRecordedAt: asDateKeyOrNull(entry.legacyRecordedAt) ?? undefined,
      };
    }
  }

  const rawBase = isPlainObject(raw.base) ? raw.base : {};
  const rawAvatar = isPlainObject(raw.avatar) ? raw.avatar : {};
  const rawEquipped = isPlainObject(rawAvatar.equipped) ? rawAvatar.equipped : {};
const rawPet = isPlainObject(raw.pet) ? raw.pet : {};
const seaLog: Partial<Record<SeaVisitor, SeaLogEntry>> = {};
if (isPlainObject(raw.seaLog)) {
  for (const name of SEA_VISITORS) {
    const entry = raw.seaLog[name];
    const firstSeen = isPlainObject(entry) ? asDateKeyOrNull(entry.firstSeen) : null;
    if (!firstSeen || !isPlainObject(entry)) continue;
    const observed = asDateKeyOrNull(entry.observed);
    seaLog[name] = observed ? { firstSeen, observed } : { firstSeen };
  }
}
  const rawTracking = isPlainObject(raw.quizTracking) ? raw.quizTracking : {};

  return {
    id,
    icon,
    color,
    settings: {
      gradeBand,
      theme,
      soundEnabled: rawSettings.soundEnabled !== false,
      weeklyGoalDays,
      ...(nextWeeklyGoalDays !== undefined ? { nextWeeklyGoalDays } : {}),
      hidePoints,
    },
    points,
    streak,
    questions,
    missions,
    base: {
      unlockedItems: asStringArray(rawBase.unlockedItems),
      placedItems: asStringArray(rawBase.placedItems),
    },
    avatar: {
      equipped: {
        base: typeof rawEquipped.base === 'string' ? rawEquipped.base : 'explorer',
        hat: typeof rawEquipped.hat === 'string' ? rawEquipped.hat : null,
        outfit: typeof rawEquipped.outfit === 'string' ? rawEquipped.outfit : 'starter',
        item: typeof rawEquipped.item === 'string' ? rawEquipped.item : null,
      },
      unlockedParts:
        asStringArray(rawAvatar.unlockedParts).length > 0
          ? asStringArray(rawAvatar.unlockedParts)
          : base.avatar.unlockedParts,
    },
    pet: {
      activePetId: typeof rawPet.activePetId === 'string' ? rawPet.activePetId : null,
      unlockedPets: asStringArray(rawPet.unlockedPets),
      abilityUsedDate: asDateKeyOrNull(rawPet.abilityUsedDate),
      abilityUsedCount: asNonNegInt(rawPet.abilityUsedCount, 0),
      ...(Array.isArray(rawPet.assistedQuestionIds)
        ? { assistedQuestionIds: asStringArray(rawPet.assistedQuestionIds) }
        : {}),
      ...(Array.isArray(rawPet.foxProtectedQuestionIds)
        ? { foxProtectedQuestionIds: asStringArray(rawPet.foxProtectedQuestionIds) }
        : {}),
    },
    quizTracking: {
      legacyKeys: asStringArray(rawTracking.legacyKeys),
    },
    ...(Object.keys(seaLog).length > 0 ? { seaLog } : {}),
  };
}

export interface NormalizeStoreResult {
  store: AiZemiStoreV2;
  unknownVersion: boolean;
  repaired: boolean;
}

export function normalizeStore(raw: unknown): NormalizeStoreResult {
  if (!isPlainObject(raw)) {
    return { store: createEmptyStore(), unknownVersion: false, repaired: true };
  }
  if (typeof raw.version === 'number' && raw.version > 2) {
    return { store: createEmptyStore(), unknownVersion: true, repaired: false };
  }

  const profiles: Record<string, AiZemiProfileV2> = {};
  if (isPlainObject(raw.profiles)) {
    for (const [pid, p] of Object.entries(raw.profiles)) {
      if (!pid || pid === '__proto__' || pid === 'constructor' || pid === 'prototype') continue;
      profiles[pid] = normalizeProfile(p, pid);
    }
  }
  if (Object.keys(profiles).length === 0) {
    profiles.default = createEmptyProfile('default');
  }
  const activeProfileId =
    typeof raw.activeProfileId === 'string' &&
    Object.prototype.hasOwnProperty.call(profiles, raw.activeProfileId)
      ? raw.activeProfileId
      : Object.keys(profiles)[0];

  return {
    store: {
      version: 2,
      activeProfileId,
      profiles,
    },
    unknownVersion: false,
    repaired: raw.version !== 2,
  };
}

export function getActiveProfile(store: AiZemiStoreV2): AiZemiProfileV2 {
  if (Object.prototype.hasOwnProperty.call(store.profiles, store.activeProfileId)) {
    return store.profiles[store.activeProfileId];
  }
  return Object.values(store.profiles)[0] ?? createEmptyProfile();
}

export function withActiveProfile(store: AiZemiStoreV2, profile: AiZemiProfileV2): AiZemiStoreV2 {
  return {
    ...store,
    profiles: {
      ...store.profiles,
      [profile.id]: profile,
    },
  };
}

export function migrateV1ToV2(v1: V1StorageSnapshot): AiZemiStoreV2 {
  const store = createEmptyStore();
  const profile = store.profiles.default;

  if (VALID_BANDS.has(v1.gradeBand as GradeBand)) {
    profile.settings.gradeBand = v1.gradeBand as GradeBand;
  }
  if (VALID_THEMES.has(v1.theme as ThemeId)) {
    profile.settings.theme = v1.theme as ThemeId;
  }

  let migratedPoints = 0;
  if (isPlainObject(v1.progress)) {
    for (const [mid, entry] of Object.entries(v1.progress)) {
      if (!VALID_AREAS.has(mid) || !isPlainObject(entry) || entry.completed !== true) continue;
      const stamp = VALID_STAMPS.has(entry.stamp as StampId) ? (entry.stamp as StampId) : 'wakatta';
      const legacyDate = asDateKeyOrNull(entry.date) ?? undefined;
      profile.missions[mid] = {
        completedAt: null, // v1 dates were overwritten on re-stamp; keep as legacyRecordedAt only
        completedDates: [],
        stamp,
        legacyRecordedAt: legacyDate,
      };
      migratedPoints += 30;
    }
  }

  const trackedKeys = new Set<string>([
    ...KNOWN_LEGACY_QUIZ_QUESTIONS.map(toLegacyQuizKey),
    ...asStringArray(v1.quizKeys),
  ]);
  profile.quizTracking.legacyKeys = [...trackedKeys];

  if (isPlainObject(v1.legacyQuizProgress)) {
    for (const key of trackedKeys) {
      if (v1.legacyQuizProgress[key] === true) {
        profile.questions[`legacy:${key}`] = {
          band: profile.settings.gradeBand,
          area: 'day-1',
          tags: [],
          firstResult: 'unknown',
          assisted: false,
          firstAt: null,
          lastCorrectAt: null,
          reviewCorrectDates: [],
          lifetimeRewardClaimed: true,
        };
        migratedPoints += 10;
      }
    }
  }

  profile.points.balance = migratedPoints;
  profile.points.totalEarned = migratedPoints;
  return store;
}

function resetDailyCountersIfNeeded(profile: AiZemiProfileV2, todayKey: string): AiZemiProfileV2 {
  if (profile.points.todayKey === todayKey) return profile;
  return {
    ...profile,
    points: {
      ...profile.points,
      todayKey,
      todayEarned: 0,
      todayReviewEarned: 0,
      todayClaimedIds: [],
    },
  };
}

function pruneOldLogs(profile: AiZemiProfileV2, currentWeekKey: string): AiZemiProfileV2 {
  const minActivityDate = addDaysToKey(currentWeekKey, -(LIMITS.maxActivityWeeks * 7));
  const nextActivity: Record<string, string[]> = {};
  for (const [dk, actions] of Object.entries(profile.streak.activityLog)) {
    if (dk >= minActivityDate) nextActivity[dk] = actions;
  }

  const minSettledWeek = addDaysToKey(currentWeekKey, -(LIMITS.maxSettledWeeks * 7));
  const nextSettled: Record<string, SettledWeek> = {};
  let hasPruned = false;
  for (const [wk, info] of Object.entries(profile.streak.settledWeeks)) {
    if (wk >= minSettledWeek) {
      nextSettled[wk] = info;
    } else {
      hasPruned = true;
    }
  }

  // Preserve consecutive streak earned before the pruning cutoff across long rest gaps;
  // if a missed week broke the streak before cutoff, clear any stale carriedStreak.
  let carriedStreak = profile.streak.carriedStreak ?? 0;
  if (hasPruned) {
    carriedStreak = computeConsecutiveWeeks(profile.streak.settledWeeks, minSettledWeek, carriedStreak);
  }

  const nextStreak: StreakState = {
    ...profile.streak,
    activityLog: nextActivity,
    settledWeeks: nextSettled,
  };
  if (carriedStreak > 0) {
    nextStreak.carriedStreak = carriedStreak;
  } else {
    delete nextStreak.carriedStreak;
  }

  return {
    ...profile,
    streak: nextStreak,
  };
}

function countActiveDaysInWeek(activityLog: Record<string, string[]>, weekKey: string): number {
  let count = 0;
  for (let i = 0; i < 7; i += 1) {
    const dk = addDaysToKey(weekKey, i);
    if (activityLog[dk] && activityLog[dk].length > 0) count += 1;
  }
  return count;
}

function computeConsecutiveWeeks(
  settledWeeks: Record<string, SettledWeek>,
  upToWeekExclusive: string,
  carriedStreak = 0,
): number {
  const keys = Object.keys(settledWeeks)
    .filter((wk) => wk < upToWeekExclusive)
    .sort()
    .reverse();

  let streak = 0;
  let broke = false;
  for (const wk of keys) {
    const status = settledWeeks[wk].status;
    if (status === 'achieved') {
      streak += 1;
    } else if (status === 'protected' || status === 'rest') {
      // Rest weeks and ticket-protected weeks neither increment nor break the streak.
      continue;
    } else {
      broke = true;
      break;
    }
  }
  return broke ? streak : streak + carriedStreak;
}

/**
 * Settles all unsettled weeks strictly before `currentWeekKey` in chronological order.
 * Order per week: 1) evaluate achievement -> 2) consume ticket if active>0 & missed & streak>0
 * -> 3) grant weekly bonus (+50, respecting daily cap) -> 4) refill +1 ticket for the next week only if activeDays > 0.
 */
export function settleWeeks(profile: AiZemiProfileV2, now: Date = new Date()): AiZemiProfileV2 {
  const todayKey = localDateKey(now);
  const currentWeekKey = weekKeyForDate(now);
  const allActivityDates = Object.keys(profile.streak.activityLog).sort();
  const earliestActivityWeek = allActivityDates.length > 0 ? weekKeyForDate(allActivityDates[0]) : null;

  let startWeek: string | null = null;
  if (profile.streak.lastSettledWeek) {
    startWeek = addDaysToKey(profile.streak.lastSettledWeek, 7);
  } else if (earliestActivityWeek && earliestActivityWeek < currentWeekKey) {
    startWeek = earliestActivityWeek;
  }

  if (!startWeek || startWeek >= currentWeekKey) {
    return pruneOldLogs(profile, currentWeekKey);
  }

  let working = resetDailyCountersIfNeeded(profile, todayKey);
  let restTickets = working.streak.restTickets;
  let weeklyGoalDays = working.settings.weeklyGoalDays;
  let nextWeeklyGoalDays = working.settings.nextWeeklyGoalDays;
  const carriedStreak = working.streak.carriedStreak ?? 0;
  const settledWeeks: Record<string, SettledWeek> = { ...working.streak.settledWeeks };

  let wk = startWeek;
  let safetyGuard = 0;
  while (wk < currentWeekKey && safetyGuard < 104) {
    safetyGuard += 1;
    const activeDays = countActiveDaysInWeek(working.streak.activityLog, wk);
    const prevConsecutive = computeConsecutiveWeeks(settledWeeks, wk, carriedStreak);
    let status: WeekStatus;
    let bonusClaimed = false;

    if (activeDays >= weeklyGoalDays) {
      status = 'achieved';
      const bonus = applyPoints(working, 50, { claimId: `week:${wk}` });
      working = bonus.profile;
      bonusClaimed = bonus.awarded > 0;
    } else if (activeDays === 0) {
      status = 'rest';
    } else if (prevConsecutive > 0 && restTickets > 0) {
      status = 'protected';
      restTickets -= 1;
    } else {
      status = 'missed';
    }

    settledWeeks[wk] = {
      goal: weeklyGoalDays,
      activeDays,
      status,
      bonusClaimed,
    };

    // Refill +1 rest ticket for the following week only if the child was active at least 1 day.
    if (activeDays > 0 && restTickets < LIMITS.maxRestTickets) {
      restTickets += 1;
    }

    // Apply any pending weekly goal change starting the next week.
    if (nextWeeklyGoalDays !== undefined) {
      weeklyGoalDays = nextWeeklyGoalDays;
      nextWeeklyGoalDays = undefined;
    }

    wk = addDaysToKey(wk, 7);
  }

  const lastSettledWeek = addDaysToKey(currentWeekKey, -7);
  const { nextWeeklyGoalDays: _droppedPending, ...restSettings } = working.settings;
  const nextProfile: AiZemiProfileV2 = {
    ...working,
    settings: {
      ...restSettings,
      weeklyGoalDays,
      ...(nextWeeklyGoalDays !== undefined ? { nextWeeklyGoalDays } : {}),
    },
    streak: {
      ...working.streak,
      restTickets,
      lastSettledWeek,
      settledWeeks,
    },
  };

  return pruneOldLogs(nextProfile, currentWeekKey);
}

function recordActivityDay(profile: AiZemiProfileV2, dateKey: string, actionId: string): AiZemiProfileV2 {
  const existing = profile.streak.activityLog[dateKey] ?? [];
  if (existing.includes(actionId)) return profile;
  return {
    ...profile,
    streak: {
      ...profile.streak,
      activityLog: {
        ...profile.streak.activityLog,
        [dateKey]: [...existing, actionId],
      },
    },
  };
}

function applyPoints(
  profile: AiZemiProfileV2,
  requested: number,
  options: { isReview?: boolean; claimId?: string } = {},
): { profile: AiZemiProfileV2; awarded: number; capped: boolean } {
  if (requested <= 0) return { profile, awarded: 0, capped: false };

  const remainingDaily = Math.max(0, LIMITS.dailyTotalPoints - profile.points.todayEarned);
  let allowed = Math.min(requested, remainingDaily);

  if (options.isReview) {
    const remainingReview = Math.max(0, LIMITS.dailyReviewPoints - profile.points.todayReviewEarned);
    allowed = Math.min(allowed, remainingReview);
  }

  const nextClaimed =
    options.claimId && !profile.points.todayClaimedIds.includes(options.claimId)
      ? [...profile.points.todayClaimedIds, options.claimId]
      : profile.points.todayClaimedIds;

  return {
    profile: {
      ...profile,
      points: {
        ...profile.points,
        balance: profile.points.balance + allowed,
        totalEarned: profile.points.totalEarned + allowed,
        todayEarned: profile.points.todayEarned + allowed,
        todayReviewEarned: options.isReview
          ? profile.points.todayReviewEarned + allowed
          : profile.points.todayReviewEarned,
        todayClaimedIds: nextClaimed,
      },
    },
    awarded: allowed,
    capped: allowed < requested,
  };
}

export function recordAnswer(rawProfile: AiZemiProfileV2, input: AnswerInput): AnswerResult {
  const now = input.now ?? new Date();
  const todayKey = localDateKey(now);
  let profile = settleWeeks(rawProfile, now);
  profile = resetDailyCountersIfNeeded(profile, todayKey);
  profile = recordActivityDay(profile, todayKey, `q:${input.questionId}`);

  const existing = profile.questions[input.questionId];
  const isFirstTry = !existing;
  const isBinaryChoice = input.choiceCount <= 2;
  const wasAssistedToday =
    input.assisted === true ||
    (profile.pet.abilityUsedDate === todayKey &&
      (profile.pet.assistedQuestionIds ?? []).includes(input.questionId));
  const hasPersistedFox =
    profile.pet.abilityUsedDate === todayKey &&
    (profile.pet.foxProtectedQuestionIds ?? []).includes(input.questionId);
  const wasFoxProtectedToday = input.rewardProtected === true || hasPersistedFox;
  let consumePersistedFox = false;

  let nextRecord: QuestionRecord;
  let requestedPoints = 0;
  let isReview = false;

  if (!existing) {
    // First-ever attempt on this question ID.
    // Assisted answers record honestly as 'wrong' for mastery/badge accuracy;
    // rewardProtected preserves full first-try XP across at most one same-day wrong attempt.
    const honestFirstCorrect = input.correct && !wasAssistedToday;
    consumePersistedFox = hasPersistedFox;
    nextRecord = {
      band: input.band,
      area: input.area,
      tags: [...input.tags],
      firstResult: honestFirstCorrect ? 'correct' : 'wrong',
      assisted: wasAssistedToday,
      ...(wasFoxProtectedToday && !input.correct ? { rewardProtected: true } : {}),
      firstAt: todayKey,
      lastCorrectAt: input.correct ? todayKey : null,
      reviewCorrectDates: [],
      lifetimeRewardClaimed: input.correct,
    };
    if (input.correct) {
      const fullReward = honestFirstCorrect || wasFoxProtectedToday;
      requestedPoints = fullReward ? (isBinaryChoice ? 15 : 30) : (isBinaryChoice ? 3 : 10);
    }
  } else if (!existing.lifetimeRewardClaimed) {
    // Retry after an initial wrong answer; still never deducts points.
    const isDifferentDay = existing.firstAt !== null && existing.firstAt !== todayKey;
    const graduatesRevival = input.correct && isDifferentDay && existing.firstResult === 'wrong';
    const nextReviewDates =
      graduatesRevival && !existing.reviewCorrectDates.includes(todayKey)
        ? [...existing.reviewCorrectDates, todayKey]
        : existing.reviewCorrectDates;
    // Fox protection applies only on the same day for a single retry (consumed on either outcome).
    const protectedActive = !isDifferentDay && (existing.rewardProtected === true || wasFoxProtectedToday);
    consumePersistedFox = hasPersistedFox;

    nextRecord = {
      ...existing,
      assisted: existing.assisted || wasAssistedToday,
      rewardProtected: false,
      lastCorrectAt: input.correct ? todayKey : existing.lastCorrectAt,
      reviewCorrectDates: nextReviewDates,
      lifetimeRewardClaimed: input.correct ? true : existing.lifetimeRewardClaimed,
    };
    if (input.correct) {
      if (protectedActive) {
        requestedPoints = isBinaryChoice ? 15 : 30;
      } else if (graduatesRevival || input.mode === 'revival') {
        isReview = true;
        requestedPoints = 20;
      } else {
        requestedPoints = isBinaryChoice ? 3 : 10;
      }
    }
  } else {
    // Already solved before -> review / revival mode.
    isReview = true;
    const isDifferentDay = existing.lastCorrectAt !== todayKey && existing.firstAt !== todayKey;
    const isFirstRevival =
      input.correct &&
      existing.firstResult === 'wrong' &&
      isDifferentDay &&
      existing.reviewCorrectDates.length === 0;

    const nextReviewDates =
      input.correct && isDifferentDay && !existing.reviewCorrectDates.includes(todayKey)
        ? [...existing.reviewCorrectDates, todayKey]
        : existing.reviewCorrectDates;

    nextRecord = {
      ...existing,
      lastCorrectAt: input.correct ? todayKey : existing.lastCorrectAt,
      reviewCorrectDates: nextReviewDates,
    };

    // Only award review XP on a different day (prevents same-day repeat farming).
    if (input.correct && isDifferentDay && !profile.points.todayClaimedIds.includes(`review:${input.questionId}`)) {
      requestedPoints = isFirstRevival ? 20 : 5;
    }
  }

  nextRecord = { ...nextRecord, ...scheduleAfterAnswer(existing, input.correct, todayKey) };

  const nextPet = consumePersistedFox
    ? {
        ...profile.pet,
        foxProtectedQuestionIds: (profile.pet.foxProtectedQuestionIds ?? []).filter((id) => id !== input.questionId),
      }
    : profile.pet;

  profile = {
    ...profile,
    pet: nextPet,
    questions: {
      ...profile.questions,
      [input.questionId]: nextRecord,
    },
  };

  const { profile: rewardedProfile, awarded, capped } = applyPoints(profile, requestedPoints, {
    isReview,
    claimId: isReview ? `review:${input.questionId}` : undefined,
  });

  return {
    profile: rewardedProfile,
    pointsAwarded: awarded,
    isFirstTry,
    isReview,
    cappedByDailyLimit: capped,
  };
}

export function recordMission(rawProfile: AiZemiProfileV2, input: MissionInput): MissionResult {
  const now = input.now ?? new Date();
  const todayKey = localDateKey(now);
  let profile = settleWeeks(rawProfile, now);
  profile = resetDailyCountersIfNeeded(profile, todayKey);

  const prevBadges = deriveBadges(profile);
  const prevLevel = prevBadges.find((b) => b.area === input.missionId)?.level ?? 0;

  const existing = profile.missions[input.missionId];
  const isNewCompletion = !existing || (!existing.completedAt && !existing.legacyRecordedAt);
  const completedDates = existing?.completedDates ?? [];
  const shouldRecordDate = isNewCompletion || input.isReattempt === true;
  const nextDates =
    shouldRecordDate && !completedDates.includes(todayKey)
      ? [...completedDates, todayKey]
      : completedDates;

  if (shouldRecordDate) {
    profile = recordActivityDay(profile, todayKey, `mission:${input.missionId}`);
  }
  profile = {
    ...profile,
    missions: {
      ...profile.missions,
      [input.missionId]: {
        completedAt: existing?.completedAt ?? todayKey,
        completedDates: nextDates,
        stamp: input.stamp,
        ...(existing?.legacyRecordedAt ? { legacyRecordedAt: existing.legacyRecordedAt } : {}),
      },
    },
  };

  // Award +25 only on first completion; changing stamp later is an edit, not a point farm.
  const { profile: rewardedProfile, awarded } = applyPoints(profile, isNewCompletion ? 25 : 0);

  const nextBadges = deriveBadges(rewardedProfile);
  const newLevel = nextBadges.find((b) => b.area === input.missionId)?.level ?? 0;

  return {
    profile: rewardedProfile,
    pointsAwarded: awarded,
    isNewCompletion,
    badgeLeveledUp: newLevel > prevLevel,
    newBadgeLevel: newLevel,
  };
}

export function recordSimulatorRun(
  rawProfile: AiZemiProfileV2,
  challengeId: string,
  achievedGoal: boolean,
  now: Date = new Date(),
): { profile: AiZemiProfileV2; pointsAwarded: number } {
  const todayKey = localDateKey(now);
  let profile = settleWeeks(rawProfile, now);
  profile = resetDailyCountersIfNeeded(profile, todayKey);
  profile = recordActivityDay(profile, todayKey, `sim:${challengeId}`);

  if (!achievedGoal) return { profile, pointsAwarded: 0 };

  const missionKey = `sim:${challengeId}`;
  const existing = profile.missions[missionKey];
  if (existing?.completedAt) {
    return { profile, pointsAwarded: 0 };
  }

  profile = {
    ...profile,
    missions: {
      ...profile.missions,
      [missionKey]: {
        completedAt: todayKey,
        completedDates: [todayKey],
      },
    },
  };

  const { profile: rewardedProfile, awarded } = applyPoints(profile, 25, { claimId: missionKey });
  return { profile: rewardedProfile, pointsAwarded: awarded };
}

export function deriveBadges(profile: AiZemiProfileV2): BadgeState[] {
  return MISSION_AREAS.map((area) => {
    const mission = profile.missions[area];
    const completed = Boolean(mission && (mission.completedAt || mission.legacyRecordedAt));
    const distinctDates = new Set<string>(mission?.completedDates ?? []);
    if (mission?.legacyRecordedAt) distinctDates.add(mission.legacyRecordedAt);

    const areaQuestions = Object.values(profile.questions).filter(
      (q) => q.area === area && q.firstResult !== 'unknown',
    );
    const solvedCount = areaQuestions.filter((q) => Boolean(q.lastCorrectAt)).length;
    const firstTryCorrectCount = areaQuestions.filter((q) => q.firstResult === 'correct' && !q.assisted).length;
    const reviewDates = areaQuestions.flatMap((q) => q.reviewCorrectDates);
    const reviewDatesCount = reviewDates.length;
    const hasDifferentDayReview = reviewDatesCount > 0;
    const hasSolvedMultipleBands = new Set(areaQuestions.filter((q) => q.lastCorrectAt).map((q) => q.band)).size >= 2;

    const activityWeeks = new Set<string>([
      ...[...distinctDates].map((d) => weekKeyForDate(d)),
      ...reviewDates.map((d) => weekKeyForDate(d)),
    ]);

    const catProgress = deriveCurriculumProgress(profile).categories.find((c) => c.id === area);
    const masteredUnits = catProgress?.masteredCount ?? 0;
    const areaCompleted = completed || masteredUnits >= 1;
    const hasMasteredMultipleSteps = masteredUnits >= 2;

    const meetsGold =
      (areaQuestions.length >= 2 && firstTryCorrectCount / areaQuestions.length >= 0.8) ||
      (area === 'day-4' && distinctDates.size >= 2);
    const meetsRainbow =
      (activityWeeks.size >= 2 && reviewDatesCount >= 2) ||
      (activityWeeks.size >= 2 && distinctDates.size >= 3 && (solvedCount >= 1 || area === 'day-4'));

    let level: BadgeLevel = 0;
    if (areaCompleted) {
      if (meetsRainbow) {
        level = 4;
      } else if (meetsGold) {
        level = 3;
      } else if (
        distinctDates.size >= 2 ||
        hasDifferentDayReview ||
        hasSolvedMultipleBands ||
        hasMasteredMultipleSteps
      ) {
        level = 2;
      } else {
        level = 1;
      }
    }

    return {
      area,
      level,
      completions: distinctDates.size || (areaCompleted ? Math.max(1, masteredUnits) : 0),
      stamp: mission?.stamp,
    };
  });
}

const MASTERY_TAGS: Array<{ tag: string; label: string }> = [
  { tag: 'calc', label: '計算のくふう' },
  { tag: 'ratio', label: '割合・データ' },
  { tag: 'reading', label: 'ことば・根拠' },
  { tag: 'ai-check', label: 'AI見分け力' },
  { tag: 'system', label: 'システム思考' },
];

export function deriveTagMastery(
  profile: AiZemiProfileV2,
  band: GradeBand | 'all' = 'all',
): TagMasterySummary {
  const questions = Object.values(profile.questions).filter(
    (q) => (band === 'all' || q.band === band) && q.firstResult !== 'unknown',
  );
  const tags: TagMasteryItem[] = MASTERY_TAGS.map(({ tag, label }) => {
    const matched = questions.filter((q) => q.tags.includes(tag));
    const attempted = matched.length;
    const solved = matched.filter((q) => Boolean(q.lastCorrectAt)).length;
    const firstTryCorrect = matched.filter((q) => q.firstResult === 'correct' && !q.assisted).length;
    const reviewed = matched.filter((q) => q.reviewCorrectDates.length > 0).length;

    let level: MasteryLevel = 'new';
    if (attempted >= 3) {
      if (solved >= 3 && firstTryCorrect / attempted >= 0.8 && reviewed >= 1) {
        level = 'master';
      } else if (solved >= 2 && firstTryCorrect / attempted >= 0.7) {
        level = 'strong';
      } else {
        level = 'growing';
      }
    } else if (attempted > 0) {
      level = firstTryCorrect === attempted && solved >= 2 ? 'strong' : 'new';
    }

    return { tag, label, attempted, solved, firstTryCorrect, level };
  });

  const growing = tags
    .filter((t) => t.level === 'growing')
    .sort((a, b) => a.firstTryCorrect - b.firstTryCorrect);
  const recommendedTag = growing[0]?.tag ?? tags.find((t) => t.attempted > 0 && t.firstTryCorrect < t.attempted)?.tag ?? tags.find((t) => t.level === 'new')?.tag ?? null;

  return { tags, recommendedTag };
}

export function deriveWeeklyChart(
  rawProfile: AiZemiProfileV2,
  now: Date = new Date(),
  weeks = 4,
): WeeklyChartBar[] {
  const profile = settleWeeks(rawProfile, now);
  const currentWeekKey = weekKeyForDate(now);
  const bars: WeeklyChartBar[] = [];

  for (let i = weeks - 1; i >= 0; i -= 1) {
    const wk = addDaysToKey(currentWeekKey, -(i * 7));
    const isCurrentWeek = i === 0;
    const settled = profile.streak.settledWeeks[wk];
    const activeDays = isCurrentWeek
      ? countActiveDaysInWeek(profile.streak.activityLog, wk)
      : (settled?.activeDays ?? countActiveDaysInWeek(profile.streak.activityLog, wk));
    const goalDays = settled?.goal ?? profile.settings.weeklyGoalDays;
    const status: WeeklyChartBar['status'] = isCurrentWeek
      ? 'current'
      : (settled?.status ?? (activeDays >= goalDays ? 'achieved' : activeDays === 0 ? 'rest' : 'missed'));

    const [, m, d] = wk.split('-');
    const label = isCurrentWeek ? '今週' : `${Number(m)}/${Number(d)}週`;
    bars.push({ weekKey: wk, label, activeDays, goalDays, status, isCurrentWeek });
  }

  return bars;
}

export function deriveReviewQueue(profile: AiZemiProfileV2, now: Date = new Date()): ReviewQueueItem[] {
  const todayKey = localDateKey(now);
  const items: (ReviewQueueItem & { due: string })[] = [];

  for (const [questionId, rec] of Object.entries(profile.questions)) {
    if (questionId.startsWith('legacy:')) continue;
    // Never propose a question on the same day it was first attempted.
    if (rec.firstAt === todayKey) continue;
    // Reviews come back 1, 3, 7, then 14 days after each correct answer, and the next day after a wrong one.
    // A review answered wrong today stays on today's list until it is answered right, then returns tomorrow.
    const due = reviewDueDate(rec);
    const missedToday = rec.lastAnsweredAt === todayKey && rec.reviewStep === 0 && rec.lastCorrectAt !== todayKey;
    if (!due || (due > todayKey && !missedToday)) continue;

    const item = { questionId, area: rec.area, tags: rec.tags, due };
    if (!rec.lastCorrectAt) {
      items.push({ ...item, reason: 'resurrect', priority: 100 });
    } else if (!isQuestionRecordMastered(rec)) {
      // Same-day retries are not mastered yet, so they come back on a later day.
      items.push({ ...item, reason: 'resurrect', priority: 80 });
    } else if (rec.reviewStep === 0) {
      // Mastered before, but the last review was wrong.
      items.push({ ...item, reason: 'resurrect', priority: 60 });
    } else {
      items.push({ ...item, reason: 'refresh', priority: 40 });
    }
  }

  return items
    .sort((a, b) => b.priority - a.priority || a.due.localeCompare(b.due))
    .map(({ due: _due, ...item }) => item);
}

export function deriveMapProgress(profile: AiZemiProfileV2, now: Date = new Date()): MapProgressSummary {
  const badges = deriveBadges(profile);
  const completedCount = badges.filter((b) => b.level >= 1).length;
  const earlyDone = ['day-1', 'day-2', 'day-3'].filter((id) => {
    const b = badges.find((x) => x.area === id);
    return Boolean(b && b.level >= 1);
  }).length;
  const boatUnlocked = earlyDone >= 2;
  const reviewQueue = deriveReviewQueue(profile, now);
  const reviewAreas = [...new Set(reviewQueue.map((q) => q.area).filter((a) => VALID_AREAS.has(a)))];

  return { completedCount, boatUnlocked, reviewAreas };
}

export function deriveStreakSummary(rawProfile: AiZemiProfileV2, now: Date = new Date()): StreakSummary {
  const profile = settleWeeks(rawProfile, now);
  const currentWeekKey = weekKeyForDate(now);
  const activeDaysThisWeek = countActiveDaysInWeek(profile.streak.activityLog, currentWeekKey);
  const goalDays = profile.settings.weeklyGoalDays;
  const achievedThisWeek = activeDaysThisWeek >= goalDays;
  const pastConsecutive = computeConsecutiveWeeks(
    profile.streak.settledWeeks,
    currentWeekKey,
    profile.streak.carriedStreak ?? 0,
  );

  return {
    currentWeekKey,
    goalDays,
    activeDaysThisWeek,
    consecutiveWeeks: pastConsecutive + (achievedThisWeek ? 1 : 0),
    restTickets: profile.streak.restTickets,
    achievedThisWeek,
  };
}

export function createResetStorePreservingSettings(prevStore: AiZemiStoreV2 | null): AiZemiStoreV2 {
  const next = createEmptyStore();
  if (!prevStore) return next;
  const prevProfile = getActiveProfile(prevStore);
  next.profiles.default.settings = {
    gradeBand: prevProfile.settings.gradeBand,
    theme: prevProfile.settings.theme,
    soundEnabled: prevProfile.settings.soundEnabled,
    weeklyGoalDays: prevProfile.settings.weeklyGoalDays,
    hidePoints: prevProfile.settings.hidePoints === true,
  };
  return next;
}

export function collectResetQuizKeys(
  store: AiZemiStoreV2 | null,
  extraLegacyKeys: string[] = [],
  existingSharedKeys: string[] = [],
): string[] {
  const targets = new Set<string>([
    ...KNOWN_LEGACY_QUIZ_QUESTIONS.map(toLegacyQuizKey),
    ...extraLegacyKeys,
  ]);
  if (store) {
    for (const profile of Object.values(store.profiles)) {
      for (const key of profile.quizTracking.legacyKeys) targets.add(key);
      for (const qid of Object.keys(profile.questions)) {
        if (qid.startsWith('az-')) targets.add(qid);
        if (qid.startsWith('legacy:')) targets.add(qid.slice('legacy:'.length));
      }
    }
  }
  for (const key of existingSharedKeys) {
    if (key.startsWith('az-')) targets.add(key);
  }
  return [...targets];
}

export function encodeBackup(store: AiZemiStoreV2): string {
  const json = JSON.stringify(store);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `AZ2:${btoa(binary)}`;
}

export function decodeBackup(code: string): { ok: true; store: AiZemiStoreV2 } | { ok: false; error: string } {
  const trimmed = code.trim();
  if (!trimmed.startsWith('AZ2:')) {
    return { ok: false, error: 'バックアップコードの形式がちがいます（AZ2: で始まるコードを入れてね）。' };
  }
  try {
    const binary = atob(trimmed.slice(4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);
    if (!isPlainObject(parsed)) {
      return { ok: false, error: 'バックアップデータの中身が正しくありません。' };
    }
    if (typeof parsed.version === 'number' && parsed.version > 2) {
      return { ok: false, error: 'あたらしいバージョンのコードのため、このページでは読み込めません。' };
    }
    if (parsed.version !== 2 || !isPlainObject(parsed.profiles) || Object.keys(parsed.profiles).length === 0) {
      return { ok: false, error: 'バックアップデータの中身がたりません。正しいコードか確かめてね。' };
    }
    const { store, unknownVersion } = normalizeStore(parsed);
    if (unknownVersion) {
      return { ok: false, error: 'あたらしいバージョンのコードのため、このページでは読み込めません。' };
    }
    return { ok: true, store };
  } catch {
    return { ok: false, error: 'コードを読み取れませんでした。ぜんぶコピーできているか確かめてね。' };
  }
}

// ============================================================================
// Phase 3: Base 5-stage expansion, Point Shop, Avatar, Pet abilities, Co-study
// ============================================================================

export type ShopCategory = 'base' | 'hat' | 'outfit' | 'item' | 'pet';

export interface ShopItem {
  id: string;
  category: ShopCategory;
  label: string;
  icon: string;
  price: number;
  description: string;
  abilityName?: string;
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  // Base equipment items
  { id: 'base-telescope', category: 'base', label: '天体望遠鏡', icon: '🔭', price: 60, description: '星空や遠い島をかんさつできる！' },
  { id: 'base-bookshelf', category: 'base', label: 'ひらめき図書棚', icon: '📚', price: 70, description: 'ふしぎ辞典がずらりと並ぶよ。' },
  { id: 'base-garden', category: 'base', label: 'ミニ観察畑', icon: '🌱', price: 75, description: '植物の成長を毎日チェック！' },
  { id: 'base-workbench', category: 'base', label: '発明工作台', icon: '🛠️', price: 80, description: '新しい道具をくみたてる作業台。' },
  { id: 'base-music', category: 'base', label: '音楽コーナー', icon: '🎵', price: 90, description: 'リズムとメロディでリフレッシュ！' },
  { id: 'base-dock', category: 'base', label: '探検船着き場', icon: '⛵', price: 100, description: '次の島へこぎ出す小さな港。' },
  { id: 'base-dock-charge', category: 'base', label: 'まなピコ充電ドック', icon: '🔋', price: 110, description: 'まなピコがピカピカに元気になる！' },
  // Avatar hats
  { id: 'hat-explorer', category: 'hat', label: 'たんけんキャップ', icon: '🧢', price: 40, description: 'どんな島でも元気に出発！' },
  { id: 'hat-leaf', category: 'hat', label: '森のリーフ帽', icon: '🍃', price: 50, description: '自然フィールドにぴったり。' },
  { id: 'hat-space', category: 'hat', label: 'うちゅうヘルメット', icon: '🪐', price: 65, description: '星空ミッションのあこがれ装備！' },
  // Avatar outfits
  { id: 'outfit-lab', category: 'outfit', label: 'はかせの白衣', icon: '🥼', price: 55, description: '実験がもっと楽しくなる白衣。' },
  { id: 'outfit-nature', category: 'outfit', label: '探検ベスト', icon: '🦺', price: 60, description: 'ポケットいっぱい、メモも入るよ。' },
  { id: 'outfit-star', category: 'outfit', label: 'スター宇宙服', icon: '✨', price: 85, description: 'きらめく星空パトロール服。' },
  // Avatar handheld items
  { id: 'item-loupe', category: 'item', label: 'ひらめきルーペ', icon: '🔍', price: 45, description: 'ちいさな手がかりも見のがさない！' },
  { id: 'item-compass', category: 'item', label: 'たんけんコンパス', icon: '🧭', price: 55, description: 'まよったときの道しるべ。' },
  { id: 'item-tablet', category: 'item', label: '未来タブレット', icon: '📱', price: 70, description: 'データやグラフをさっと確認！' },
  // Companion pets with special abilities
  {
    id: 'pet-owl',
    category: 'pet',
    label: 'フクロウ博士',
    icon: '🦉',
    price: 120,
    description: '1日2回まで「ヒントをささやく」で選択肢を1つしぼれるよ！',
    abilityName: 'ヒントをささやく',
  },
  {
    id: 'pet-fox',
    category: 'pet',
    label: 'キツネの相棒',
    icon: '🦊',
    price: 140,
    description: '1日2回まで「もう1回チャンス」でXPを守りながら再挑戦！',
    abilityName: 'もう1回チャンス',
  },
  {
    id: 'pet-penguin',
    category: 'pet',
    label: 'ペンギン助手',
    icon: '🐧',
    price: 100,
    description: '1日2回まで「おちつきエール」でヒントと応援を届けるよ！',
    abilityName: 'おちつきエール',
  },
] as const;

export const SHOP_ITEM_MAP: ReadonlyMap<string, ShopItem> = new Map(
  SHOP_ITEMS.map((item) => [item.id, item]),
);

export interface BaseStageInfo {
  level: 1 | 2 | 3 | 4 | 5;
  name: string;
  icon: string;
  minXp: number;
  nextXp: number | null;
  progressPct: number;
}

export const BASE_STAGES: readonly { level: 1 | 2 | 3 | 4 | 5; name: string; icon: string; minXp: number }[] = [
  { level: 1, name: 'はじめてのテント基地', icon: '⛺', minXp: 0 },
  { level: 2, name: '木のひみつ小屋', icon: '🏡', minXp: 100 },
  { level: 3, name: 'ひらめき研究ラボ', icon: '🔬', minXp: 250 },
  { level: 4, name: '天体ドームつき基地', icon: '🔭', minXp: 450 },
  { level: 5, name: '空とぶ探検ベース', icon: '🚀', minXp: 700 },
];

export function deriveBaseLevel(profile: AiZemiProfileV2): BaseStageInfo {
  const xp = profile.points.totalEarned;
  let idx = 0;
  for (let i = BASE_STAGES.length - 1; i >= 0; i -= 1) {
    if (xp >= BASE_STAGES[i].minXp) {
      idx = i;
      break;
    }
  }
  const cur = BASE_STAGES[idx];
  const next = BASE_STAGES[idx + 1] ?? null;
  const progressPct = next
    ? Math.min(100, Math.round(((xp - cur.minXp) / (next.minXp - cur.minXp)) * 100))
    : 100;
  return {
    level: cur.level,
    name: cur.name,
    icon: cur.icon,
    minXp: cur.minXp,
    nextXp: next ? next.minXp : null,
    progressPct,
  };
}

export function isShopItemOwned(profile: AiZemiProfileV2, itemId: string): boolean {
  const item = SHOP_ITEM_MAP.get(itemId);
  if (!item) return false;
  if (item.category === 'base') return profile.base.unlockedItems.includes(itemId);
  if (item.category === 'pet') return profile.pet.unlockedPets.includes(itemId);
  return profile.avatar.unlockedParts.includes(itemId);
}

export function purchaseShopItem(
  profile: AiZemiProfileV2,
  itemId: string,
): { ok: boolean; profile: AiZemiProfileV2; error?: string } {
  const item = SHOP_ITEM_MAP.get(itemId);
  if (!item) return { ok: false, profile, error: 'そのアイテムは見つかりませんでした。' };
  if (isShopItemOwned(profile, itemId)) {
    return { ok: false, profile, error: 'すでにもっているよ！' };
  }
  if (profile.points.balance < item.price) {
    return { ok: false, profile, error: `ポイントがあと ${item.price - profile.points.balance} pt たりないよ。` };
  }

  const nextPoints = {
    ...profile.points,
    balance: profile.points.balance - item.price,
  };

  if (item.category === 'base') {
    const nextPlaced =
      profile.base.placedItems.length < 6
        ? [...profile.base.placedItems, itemId]
        : profile.base.placedItems;
    return {
      ok: true,
      profile: {
        ...profile,
        points: nextPoints,
        base: {
          unlockedItems: [...profile.base.unlockedItems, itemId],
          placedItems: nextPlaced,
        },
      },
    };
  }

  if (item.category === 'pet') {
    return {
      ok: true,
      profile: {
        ...profile,
        points: nextPoints,
        pet: {
          ...profile.pet,
          activePetId: profile.pet.activePetId ?? itemId,
          unlockedPets: [...profile.pet.unlockedPets, itemId],
        },
      },
    };
  }

  // Avatar part: unlock and auto-equip into its slot.
  const nextEquipped = { ...profile.avatar.equipped };
  if (item.category === 'hat') nextEquipped.hat = itemId;
  if (item.category === 'outfit') nextEquipped.outfit = itemId;
  if (item.category === 'item') nextEquipped.item = itemId;

  return {
    ok: true,
    profile: {
      ...profile,
      points: nextPoints,
      avatar: {
        equipped: nextEquipped,
        unlockedParts: [...profile.avatar.unlockedParts, itemId],
      },
    },
  };
}

export function togglePlacedBaseItem(profile: AiZemiProfileV2, itemId: string): AiZemiProfileV2 {
  if (!profile.base.unlockedItems.includes(itemId)) return profile;
  const exists = profile.base.placedItems.includes(itemId);
  const nextPlaced = exists
    ? profile.base.placedItems.filter((id) => id !== itemId)
    : profile.base.placedItems.length < 6
      ? [...profile.base.placedItems, itemId]
      : profile.base.placedItems;
  return {
    ...profile,
    base: {
      ...profile.base,
      placedItems: nextPlaced,
    },
  };
}

export function equipAvatarPart(
  profile: AiZemiProfileV2,
  slot: 'hat' | 'outfit' | 'item',
  partId: string | null,
): AiZemiProfileV2 {
  if (partId === null) {
    if (slot === 'outfit') {
      return {
        ...profile,
        avatar: {
          ...profile.avatar,
          equipped: { ...profile.avatar.equipped, outfit: 'starter' },
        },
      };
    }
    return {
      ...profile,
      avatar: {
        ...profile.avatar,
        equipped: { ...profile.avatar.equipped, [slot]: null },
      },
    };
  }
  if (partId !== 'starter' && !profile.avatar.unlockedParts.includes(partId)) return profile;
  return {
    ...profile,
    avatar: {
      ...profile.avatar,
      equipped: { ...profile.avatar.equipped, [slot]: partId },
    },
  };
}

export function selectActivePet(profile: AiZemiProfileV2, petId: string | null): AiZemiProfileV2 {
  if (petId !== null && !profile.pet.unlockedPets.includes(petId)) return profile;
  return {
    ...profile,
    pet: {
      ...profile.pet,
      activePetId: petId,
    },
  };
}

export const PET_DAILY_ABILITY_LIMIT = 2;

export function getPetRemainingUses(profile: AiZemiProfileV2, now: Date = new Date()): number {
  if (!profile.pet.activePetId) return 0;
  const todayKey = localDateKey(now);
  const used = profile.pet.abilityUsedDate === todayKey ? profile.pet.abilityUsedCount : 0;
  return Math.max(0, PET_DAILY_ABILITY_LIMIT - used);
}

export function usePetAbility(
  profile: AiZemiProfileV2,
  now: Date = new Date(),
  questionId?: string,
): { ok: boolean; profile: AiZemiProfileV2; remaining: number; petId: string | null } {
  const petId = profile.pet.activePetId;
  if (!petId || !profile.pet.unlockedPets.includes(petId)) {
    return { ok: false, profile, remaining: 0, petId: null };
  }
  const todayKey = localDateKey(now);
  const sameDay = profile.pet.abilityUsedDate === todayKey;
  const used = sameDay ? profile.pet.abilityUsedCount : 0;
  const prevIds = sameDay ? (profile.pet.assistedQuestionIds ?? []) : [];
  if (used >= PET_DAILY_ABILITY_LIMIT || (questionId && prevIds.includes(questionId))) {
    return { ok: false, profile, remaining: Math.max(0, PET_DAILY_ABILITY_LIMIT - used), petId };
  }
  const nextUsed = used + 1;
  const nextIds = questionId ? [...prevIds, questionId] : prevIds;
  const prevFoxIds = sameDay ? (profile.pet.foxProtectedQuestionIds ?? []) : [];
  const nextFoxIds =
    petId === 'pet-fox' && questionId && !prevFoxIds.includes(questionId)
      ? [...prevFoxIds, questionId]
      : prevFoxIds;
  return {
    ok: true,
    profile: {
      ...profile,
      pet: {
        ...profile.pet,
        abilityUsedDate: todayKey,
        abilityUsedCount: nextUsed,
        assistedQuestionIds: nextIds,
        ...(nextFoxIds.length > 0 ? { foxProtectedQuestionIds: nextFoxIds } : {}),
      },
    },
    remaining: PET_DAILY_ABILITY_LIMIT - nextUsed,
    petId,
  };
}

export function recordStudyTimerComplete(
  rawProfile: AiZemiProfileV2,
  minutes: number,
  now: Date = new Date(),
): { profile: AiZemiProfileV2; pointsAwarded: number; dailyCount: number; limitedBy?: 'timer' | 'daily' } {
  const todayKey = localDateKey(now);
  let profile = settleWeeks(rawProfile, now);
  profile = resetDailyCountersIfNeeded(profile, todayKey);

  if (minutes < 5) {
    return { profile, pointsAwarded: 0, dailyCount: 0 };
  }

  const claimedTimers = profile.points.todayClaimedIds.filter((id) => id.startsWith('timer:'));
  if (claimedTimers.length >= LIMITS.dailyTimerRewards) {
    return { profile, pointsAwarded: 0, dailyCount: claimedTimers.length, limitedBy: 'timer' };
  }

  const claimId = `timer:${claimedTimers.length + 1}`;
  // Deliberately does NOT add to activityLog so passive timer cannot farm weekly streaks.
  const { profile: rewarded, awarded } = applyPoints(profile, 15, { claimId });
  const limited = awarded < 15 ? { limitedBy: 'daily' as const } : {};
  return {
    profile: rewarded,
    pointsAwarded: awarded,
    dailyCount: claimedTimers.length + 1,
    ...limited,
  };
}

// ============================================================================
// Mastery Curriculum Map (5 categories, Steps 1-4 and optional features)
// ============================================================================

export type CurriculumCategoryId = 'day-1' | 'day-2' | 'day-3' | 'day-4' | 'day-5';
export type MasteryStatus = 'not_started' | 'in_progress' | 'mastered';

export interface CurriculumUnit {
  id: string;
  categoryId: CurriculumCategoryId;
  step: 1 | 2 | 3 | 4 | 'special';
  title: string;
  shortDesc: string;
  href: string | null;
  questionIds?: string[];
  missionId?: string;
}

export interface CurriculumCategory {
  id: CurriculumCategoryId;
  icon: string;
  name: string;
  subtitle: string;
  units: CurriculumUnit[];
}

export interface DerivedCurriculumUnit extends CurriculumUnit {
  status: MasteryStatus;
  solvedCount: number;
  totalQuestions: number;
  nextQuestionId: string | null;
  missionDone: boolean;
  isRecommended: boolean;
}

export interface DerivedCurriculumCategory {
  id: CurriculumCategoryId;
  icon: string;
  name: string;
  subtitle: string;
  masteredCount: number;
  availableCount: number;
  totalCount: number;
  units: DerivedCurriculumUnit[];
}

export interface CurriculumProgressSummary {
  categories: DerivedCurriculumCategory[];
  masteredCount: number;
  availableCount: number;
  totalCount: number;
  recommendedUnit: DerivedCurriculumUnit | null;
}

export const MASTERY_CURRICULUM: CurriculumCategory[] = [
  {
    id: 'day-1',
    icon: '🔐',
    name: '考える力',
    subtitle: '論理・数・ことばの根拠',
    units: [
      {
        id: 'logic-1',
        categoryId: 'day-1',
        step: 1,
        title: '計算のくふう＆文のしょうこ',
        shortDesc: '分解のくふうと、文章から根拠をさがす',
        href: '/manabi-commons/ai-zemi/day-1-foundations/#step-1',
        questionIds: ['az-d1-34-q1', 'az-d1-34-q2', 'az-d1-34-q3'],
      },
      {
        id: 'logic-2',
        categoryId: 'day-1',
        step: 2,
        title: '割合・小数と理由のつながり',
        shortDesc: '割引や小数の計算と、根拠をくみ立てる読解',
        href: '/manabi-commons/ai-zemi/day-1-foundations/#step-2',
        questionIds: ['az-d1-56-q1', 'az-d1-56-q2', 'az-d1-56-q3'],
      },
      {
        id: 'logic-3',
        categoryId: 'day-1',
        step: 3,
        title: '条件を整理する論理パズル',
        shortDesc: '表・順番・ベン図に手がかりを書きこもう',
        href: '/manabi-commons/ai-zemi/unit-logic-puzzle/',
        questionIds: ['az-logic-table', 'az-logic-order', 'az-logic-venn'],
      },
      {
        id: 'logic-4',
        categoryId: 'day-1',
        step: 4,
        title: 'プロンプト思考・つたえる設計図',
        shortDesc: '条件・順番・見本をそろえて正確に伝えよう',
        href: '/manabi-commons/ai-zemi/unit-prompt-design/',
        questionIds: ['az-prompt-condition', 'az-prompt-order', 'az-prompt-example'],
      },
      {
        id: 'words-3', categoryId: 'day-1', step: 'special',
        title: '小3 文章題・何こ分？何時何分？', shortDesc: '1つ分・あまり・時こく・□の式を図で考えよう',
        href: '/manabi-commons/ai-zemi/unit-words-3/',
        questionIds: [
          'az-words-3-1', 'az-words-3-2', 'az-words-3-3', 'az-words-3-4', 'az-words-3-5',
          'az-words-3-6', 'az-words-3-7', 'az-words-3-8', 'az-words-3-9', 'az-words-3-10',
        ],
      },
      {
        id: 'words-4', categoryId: 'day-1', step: 'special',
        title: '小4 文章題・計算の順番・概数・何倍', shortDesc: '計算の順番、見積もり、何倍かを考えよう',
        href: '/manabi-commons/ai-zemi/unit-words-4/',
        questionIds: [
          'az-words-4-1', 'az-words-4-2', 'az-words-4-3', 'az-words-4-4', 'az-words-4-5',
          'az-words-4-6', 'az-words-4-7', 'az-words-4-8', 'az-words-4-9', 'az-words-4-10',
        ],
      },
      {
        id: 'words-5', categoryId: 'day-1', step: 'special',
        title: '小5 文章題・割合', shortDesc: 'もとの量を100％と見て考えよう',
        href: '/manabi-commons/ai-zemi/unit-words-5/',
        questionIds: ['az-words-5-1', 'az-words-5-2', 'az-words-5-3'],
      },
      {
        id: 'words-5-speed', categoryId: 'day-1', step: 'special',
        title: '小5 文章題・速さとこみぐあい', shortDesc: '1あたりの量を二本の数直線で考えよう',
        href: '/manabi-commons/ai-zemi/unit-words-5-speed/',
        questionIds: [
          'az-words-5-speed-1', 'az-words-5-speed-2', 'az-words-5-speed-3', 'az-words-5-speed-4', 'az-words-5-speed-5',
          'az-words-5-speed-6', 'az-words-5-speed-7', 'az-words-5-speed-8', 'az-words-5-speed-9', 'az-words-5-speed-10',
        ],
      },
      {
        id: 'words-6', categoryId: 'day-1', step: 'special',
        title: '小6 文章題・比', shortDesc: '合計やちがいから1つ分を見つけよう',
        href: '/manabi-commons/ai-zemi/unit-words-6/',
        questionIds: ['az-words-6-1', 'az-words-6-2', 'az-words-6-3'],
      },
      {
        id: 'words-6-fraction', categoryId: 'day-1', step: 'special',
        title: '小6 文章題・分数のかけ算わり算', shortDesc: '何をもとにするかを見きわめよう',
        href: '/manabi-commons/ai-zemi/unit-words-6-fraction/',
        questionIds: [
          'az-words-6-fraction-1', 'az-words-6-fraction-2', 'az-words-6-fraction-3', 'az-words-6-fraction-4', 'az-words-6-fraction-5',
          'az-words-6-fraction-6', 'az-words-6-fraction-7', 'az-words-6-fraction-8', 'az-words-6-fraction-9', 'az-words-6-fraction-10',
        ],
      },
      {
        id: 'reading-story', categoryId: 'day-1', step: 'special',
        title: '小3・4 物語の読解・気持ちの根拠', shortDesc: '人物の言葉や行動から、気持ちとその根拠を読もう',
        href: '/manabi-commons/ai-zemi/unit-reading-story/',
        questionIds: [
          'az-reading-story-1', 'az-reading-story-2', 'az-reading-story-3', 'az-reading-story-4', 'az-reading-story-5',
          'az-reading-story-6', 'az-reading-story-7', 'az-reading-story-8', 'az-reading-story-9',
        ],
      },
      {
        id: 'reading-explain', categoryId: 'day-1', step: 'special',
        title: '小5・6 説明文の読解・要約と要旨', shortDesc: '段落の役割を読み、筆者の主張と例を見分けよう',
        href: '/manabi-commons/ai-zemi/unit-reading-explain/',
        questionIds: [
          'az-reading-explain-1', 'az-reading-explain-2', 'az-reading-explain-3', 'az-reading-explain-4', 'az-reading-explain-5',
          'az-reading-explain-6', 'az-reading-explain-7', 'az-reading-explain-8', 'az-reading-explain-9',
        ],
      },
    ],
  },
  {
    id: 'day-2',
    icon: '🕵️',
    name: '見ぬく力',
    subtitle: 'AI探偵・データ・批判的思考',
    units: [
      {
        id: 'detective-1',
        categoryId: 'day-2',
        step: 1,
        title: '計算・事実・写真や日付のチェック',
        shortDesc: '計算ミス・決めつけ・写真や日付のわなを発見',
        href: '/manabi-commons/ai-zemi/day-2-ai-detective/#step-1',
        questionIds: ['az-detective-34-1', 'az-detective-34-2', 'az-detective-34-3', 'az-detective-34-4', 'az-detective-34-5', 'az-detective-34-6'],
      },
      {
        id: 'detective-2',
        categoryId: 'day-2',
        step: 2,
        title: '割合・広告・グラフの言いすぎ',
        shortDesc: '割合・平均・目もり・原因の言いすぎを見ぬく',
        href: '/manabi-commons/ai-zemi/day-2-ai-detective/#step-2',
        questionIds: ['az-detective-56-1', 'az-detective-56-2', 'az-detective-56-3', 'az-detective-56-4', 'az-detective-56-5', 'az-detective-56-6'],
      },
      {
        id: 'detective-3',
        categoryId: 'day-2',
        step: 3,
        title: 'グラフ探偵・データのトリック',
        shortDesc: '目もり・真ん中の値・もとの人数を調べよう',
        href: '/manabi-commons/ai-zemi/unit-graph-detective/',
        questionIds: ['az-graph-axis', 'az-graph-median', 'az-graph-ratio'],
      },
      {
        id: 'detective-4',
        categoryId: 'day-2',
        step: 4,
        title: '情報源くらべとAIの限界',
        shortDesc: '一次情報・複数照合・AIの弱点を見わけよう',
        href: '/manabi-commons/ai-zemi/unit-source-check/',
        questionIds: ['az-source-primary', 'az-source-cross', 'az-source-ai-limit'],
      },
      {
        id: 'research-skills', categoryId: 'day-2', step: 'special',
        title: '調べるワザ', shortDesc: '図書館・辞典・検索語・公式ページ・引用を使い分けよう',
        href: '/manabi-commons/ai-zemi/unit-research-skills/',
        questionIds: [
          'az-research-shelf', 'az-research-dictionary', 'az-research-search-words',
          'az-research-official', 'az-research-quote', 'az-research-web-source',
        ],
        missionId: 'day-2-research-skills',
      },
    ],
  },
  {
    id: 'day-3',
    icon: '🧪',
    name: 'しくみ実験',
    subtitle: 'システム思考・シミュレーター',
    units: [
      {
        id: 'sim-1',
        categoryId: 'day-3',
        step: 1,
        title: '1日テスト：うりあげと利益',
        shortDesc: 'ねだん・仕入れ・コストのつながりを実験',
        href: '/manabi-commons/ai-zemi/day-3-world-simulator/#step-1',
        questionIds: ['az-d3-q1'],
        missionId: 'sim:juice-1day',
      },
      {
        id: 'sim-2',
        categoryId: 'day-3',
        step: 2,
        title: '5日間実験：天気と食品ロス',
        shortDesc: '天気の変化とロス率20%以下に挑戦',
        href: '/manabi-commons/ai-zemi/day-3-world-simulator/#step-2',
        missionId: 'sim:juice-5day',
      },
      {
        id: 'sim-3',
        categoryId: 'day-3',
        step: 3,
        title: 'まちのエコ発電ラボ',
        shortDesc: '太陽・風・電池を組み合わせて夜も明るいまちに',
        href: '/manabi-commons/ai-zemi/unit-eco-power-lab/',
        missionId: 'sim:eco-power',
        questionIds: ['az-sim-eco-q1'],
      },
      {
        id: 'sim-4',
        categoryId: 'day-3',
        step: 4,
        title: '生態系バランス実験室',
        shortDesc: '草・ウサギ・キツネの20ターンをたどろう',
        href: '/manabi-commons/ai-zemi/unit-ecosystem-lab/',
        missionId: 'sim:ecosystem',
        questionIds: ['az-sim-eco-balance-q1'],
      },
      {
        id: 'sim-garden', categoryId: 'day-3', step: 'special',
        title: '花だんの広さくらべ', shortDesc: 'さくが同じ長さでも、広さは変わる？',
        href: '/manabi-commons/ai-zemi/unit-garden-lab/',
        missionId: 'sim:garden', questionIds: ['az-sim-garden-q1'],
      },
      {
        id: 'sim-lever', categoryId: 'day-3', step: 'special',
        title: 'てこのつり合い', shortDesc: '少ないおもりでつり合う場所をさがそう',
        href: '/manabi-commons/ai-zemi/unit-lever-lab/',
        missionId: 'sim:lever', questionIds: ['az-sim-lever-q1'],
      },
      {
        id: 'sim-town-systems', categoryId: 'day-3', step: 'special',
        title: 'まちのくらしを支えるしくみ', shortDesc: '水とごみの行き先をたどり、雨が少ない夏をのりこえよう',
        href: '/manabi-commons/ai-zemi/unit-town-systems-lab/',
        missionId: 'sim:town-systems', questionIds: ['az-sim-town-q1'],
      },
      {
        id: 'sim-pattern', categoryId: 'day-3', step: 'special',
        title: 'きまり発見ラボ', shortDesc: '一方をふやすと、もう一方はどう変わる？ 表から式を見つけよう',
        href: '/manabi-commons/ai-zemi/unit-pattern-lab/',
        missionId: 'sim:pattern', questionIds: ['az-sim-pattern-q1', 'az-sim-pattern-q2'],
      },
    ],
  },
  {
    id: 'day-4',
    icon: '🌿',
    name: 'リアル探究',
    subtitle: '観察・調査・インタビュー',
    units: [
      {
        id: 'real-1',
        categoryId: 'day-4',
        step: 1,
        title: '身近なねだん・量・道具の観察',
        shortDesc: '紙とえんぴつで買い物・道具を調査スケッチ',
        href: '/manabi-commons/ai-zemi/day-4-real-world/#step-1',
        missionId: 'day-4-step-1',
      },
      {
        id: 'real-2',
        categoryId: 'day-4',
        step: 2,
        title: 'インタビューとまとめ',
        shortDesc: '質問と「どうして？」の深掘りメモ',
        href: '/manabi-commons/ai-zemi/day-4-real-world/#step-2',
        missionId: 'day-4-step-2',
      },
      {
        id: 'real-3',
        categoryId: 'day-4',
        step: 3,
        title: 'ちいさな仮説と実験ノート',
        shortDesc: '予想→観察→わかったことを紙に記録しよう',
        href: '/manabi-commons/ai-zemi/unit-hypothesis-lab/',
        missionId: 'day-4-step-3',
      },
      {
        id: 'real-4',
        categoryId: 'day-4',
        step: 4,
        title: 'くらしの困りごと解決アイデア',
        shortDesc: '紙プロトタイプを作って家族と試そう',
        href: '/manabi-commons/ai-zemi/unit-design-solution/',
        missionId: 'day-4-step-4',
      },
      {
        id: 'real-adult-check', categoryId: 'day-4', step: 'special',
        title: '大人がまちがえているかも？', shortDesc: 'たしかめる・自分も見直す・ていねいに聞く',
        href: '/manabi-commons/ai-zemi/unit-adult-check/',
        questionIds: ['az-adult-check-first', 'az-adult-check-self', 'az-adult-check-ask'],
        missionId: 'day-4-adult-check',
      },
    ],
  },
  {
    id: 'day-5',
    icon: '📰',
    name: '世界と未来',
    subtitle: 'こども新聞・事実と問い',
    units: [
      {
        id: 'news-1',
        categoryId: 'day-5',
        step: 1,
        title: 'AIのしくみ：事実と問いを分ける',
        shortDesc: '生成AIの仕組みとハルシネーションを学ぶ',
        href: '/manabi-commons/ai-zemi/day-5-future-news/#step-1',
        questionIds: ['az-d5-fact-1', 'az-d5-fact-2', 'az-d5-q1'],
        missionId: 'day-5',
      },
      {
        id: 'news-2',
        categoryId: 'day-5',
        step: 2,
        title: 'ほんとうのニュース①：宇宙・自然・エネルギー',
        shortDesc: '火星の飛行記録から事実と意見を読み分けよう',
        href: '/manabi-commons/ai-zemi/unit-real-news-1/',
        questionIds: ['az-d5-news1-fact-1', 'az-d5-news1-fact-2', 'az-news1-source'],
        missionId: 'day-5-step-2',
      },
      {
        id: 'news-3',
        categoryId: 'day-5',
        step: 3,
        title: 'ほんとうのニュース②：くらしと技術',
        shortDesc: '点字ブロックや字幕・翻訳の工夫を学ぼう',
        href: '/manabi-commons/ai-zemi/unit-real-news-2/',
        questionIds: ['az-d5-news2-fact-1', 'az-d5-news2-fact-2', 'az-news2-design'],
        missionId: 'day-5-step-3',
      },
      {
        id: 'news-4',
        categoryId: 'day-5',
        step: 4,
        title: 'わたしの未来レポート',
        shortDesc: '事実・意見・ちがう視点の3本柱でまとめよう',
        href: '/manabi-commons/ai-zemi/unit-future-report/',
        questionIds: ['az-report-claim', 'az-report-other-view'],
        missionId: 'day-5-step-4',
      },
      {
        id: 'news-real-3', categoryId: 'day-5', step: 'special',
        title: 'ほんとうのニュース③：防災と天気', shortDesc: '降水確率・警報・ハザードマップと、災害のときのうわさ',
        href: '/manabi-commons/ai-zemi/unit-real-news-3/',
        questionIds: [
          'az-d5-news3-fact-1', 'az-d5-news3-fact-2',
          'az-news3-chance', 'az-news3-warning', 'az-news3-hazard', 'az-news3-rumor',
        ],
        missionId: 'day-5-real-news-3',
      },
      {
        id: 'news-real-4', categoryId: 'day-5', step: 'special',
        title: 'ほんとうのニュース④：食べ物と自給率', shortDesc: 'カロリーと金額で変わる自給率と、グラフの読み方',
        href: '/manabi-commons/ai-zemi/unit-real-news-4/',
        questionIds: [
          'az-d5-news4-fact-1', 'az-d5-news4-fact-2',
          'az-news4-rice', 'az-news4-graph', 'az-news4-headline',
        ],
        missionId: 'day-5-real-news-4',
      },
    ],
  },
];

const CURRENT_ID_TO_LEGACY_KEY: Record<string, string> = {
  'az-d1-34-q1': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[0]),
  'az-d1-34-q2': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[1]),
  'az-d1-34-q3': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[2]),
  'az-d1-56-q1': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[3]),
  'az-d1-56-q2': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[4]),
  'az-d1-56-q3': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[5]),
  'az-d3-q1': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[6]),
  'az-d5-q1': toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[7]),
};

function findQuestionRecord(profile: AiZemiProfileV2, qid: string) {
  const direct = profile.questions[qid];
  if (direct) return direct;
  const legacyKey = CURRENT_ID_TO_LEGACY_KEY[qid];
  if (!legacyKey) return undefined;
  return profile.questions[`legacy:${legacyKey}`] ?? profile.questions[legacyKey];
}

export function hasSolvedQuestion(profile: AiZemiProfileV2, id: string): boolean {
  const rec = findQuestionRecord(profile, id);
  return isQuestionRecordMastered(rec);
}

export function deriveCurriculumProgress(profile: AiZemiProfileV2): CurriculumProgressSummary {
  let masteredCount = 0;
  let availableCount = 0;
  let totalCount = 0;
  let globalRecommended: DerivedCurriculumUnit | null = null;

  const categories: DerivedCurriculumCategory[] = MASTERY_CURRICULUM.map((cat) => {
    let catMastered = 0;
    let catAvailable = 0;
    let recommendedAssignedInCat = false;

    const units: DerivedCurriculumUnit[] = cat.units.map((unit) => {
      totalCount += 1;
      const isAvailable = unit.href !== null;
      if (isAvailable) catAvailable += 1;

      const qIds = unit.questionIds ?? [];
      const totalQuestions = qIds.length;
      const remaining = qIds.filter((qid) => !hasSolvedQuestion(profile, qid));
      const solvedCount = totalQuestions - remaining.length;
      const attemptedCount = qIds.filter((qid) => Boolean(findQuestionRecord(profile, qid))).length;
      const missionDone = unit.missionId
        ? Boolean(profile.missions[unit.missionId]?.completedAt || profile.missions[unit.missionId]?.legacyRecordedAt)
        : false;
      const missionAttempted = unit.missionId
        ? Object.values(profile.streak.activityLog).some((actions) => actions.includes(unit.missionId!))
        : false;

      let status: MasteryStatus = 'not_started';
      if (isAvailable) {
        if (totalQuestions > 0 && unit.missionId) {
          if (solvedCount >= totalQuestions && missionDone) status = 'mastered';
          else if (attemptedCount > 0 || missionDone || missionAttempted) status = 'in_progress';
        } else if (totalQuestions > 0) {
          if (solvedCount >= totalQuestions) status = 'mastered';
          else if (attemptedCount > 0) status = 'in_progress';
        } else if (unit.missionId) {
          if (missionDone) status = 'mastered';
          else if (missionAttempted) status = 'in_progress';
        }
      }

      if (status === 'mastered') {
        catMastered += 1;
      }

      const isRecommended = isAvailable && status !== 'mastered' && !recommendedAssignedInCat;
      if (isRecommended) {
        recommendedAssignedInCat = true;
      }

      const derived: DerivedCurriculumUnit = {
        ...unit,
        status,
        solvedCount,
        totalQuestions,
        nextQuestionId: remaining[0] ?? null,
        missionDone,
        isRecommended,
      };
      if (isRecommended && !globalRecommended) {
        globalRecommended = derived;
      }
      return derived;
    });

    masteredCount += catMastered;
    availableCount += catAvailable;
    return {
      id: cat.id,
      icon: cat.icon,
      name: cat.name,
      subtitle: cat.subtitle,
      masteredCount: catMastered,
      availableCount: catAvailable,
      totalCount: cat.units.length,
      units,
    };
  });

  return {
    categories,
    masteredCount,
    availableCount,
    totalCount,
    recommendedUnit: globalRecommended,
  };
}

// The daily log orders distinct activities within each day. Older answers
// can outlive that log, so use their dates to find an unfinished unit too.
export function deriveStudySuggestion(
  profile: AiZemiProfileV2,
  scope: CurriculumProgressSummary | DerivedCurriculumCategory,
) {
  const units = 'units' in scope ? scope.units : scope.categories.flatMap(category => category.units);
  const unfinished = units.filter(unit => unit.href && unit.status === 'in_progress');
  if (!unfinished.length) {
    return 'units' in scope
      ? units.find(unit => unit.href && unit.status === 'not_started') ?? null
      : scope.recommendedUnit;
  }

  const byActivity = new Map<string, DerivedCurriculumUnit>();
  let latest = unfinished[0];
  let latestDay = '';
  for (const unit of unfinished) {
    const dates = [];
    for (const id of unit.questionIds ?? []) {
      byActivity.set(`q:${id}`, unit);
      const answer = findQuestionRecord(profile, id);
      dates.push(answer?.firstAt, answer?.lastCorrectAt);
    }
    const mission = unit.missionId;
    if (mission) {
      byActivity.set(mission.startsWith('sim:') ? mission : `mission:${mission}`, unit);
      dates.push(profile.missions[mission]?.completedAt);
    }
    for (const day of dates) {
      if (day && day > latestDay) {
        latestDay = day;
        latest = unit;
      }
    }
  }
  for (const [day, actions] of Object.entries(profile.streak.activityLog)) {
    if (day < latestDay) continue;
    for (const action of actions) {
      const unit = byActivity.get(action);
      if (unit) {
        latestDay = day;
        latest = unit;
      }
    }
  }
  return latest;
}

export const MANAPIKO_STAGES = [
  { min: 0, name: 'たね', line: '頭の上に、小さなたねをのせたよ。何が出てくるかな？' },
  { min: 1, name: 'ふたば', line: 'ぴょこっ！ きみが考えたら、ふたばが出たよ。' },
  { min: 5, name: 'つぼみ', line: 'つぼみがふくらんだよ。どんな色の花がさくと思う？' },
  { min: 15, name: '花', line: 'いっしょに考えてきたことが、お花になったよ！' },
  { min: 35, name: '星の花', line: '星の花が光ってる！ きみのいちばんの発見は何だった？' },
];

export function deriveManapikoGrowth(profile: AiZemiProfileV2, curriculum = deriveCurriculumProgress(profile)) {
  // The same quiz can have both an imported key and its current ID.
  const tried = new Set(Object.keys(profile.questions).map(id => id.replace(/^legacy:/, '')));
  for (const [id, legacy] of Object.entries(CURRENT_ID_TO_LEGACY_KEY)) {
    if (tried.has(id)) tried.delete(legacy);
  }
  const stars = tried.size + 2 * curriculum.masteredCount;
  const stage = MANAPIKO_STAGES.filter(s => stars >= s.min).length;
  return { stage, stars, ...MANAPIKO_STAGES[stage - 1], next: MANAPIKO_STAGES[stage] ?? null };
}

export function simulateGarden(height: number, width: number) {
  const perimeter = 2 * (height + width);
  const area = height * width;
  return { perimeter, area, cleared: perimeter === 20 && area === 25 };
}

export function simulateLever(weights: number, arm: number) {
  const left = 3 * 2;
  const right = weights * arm;
  const down = left === right ? 'level' : left > right ? 'left' : 'right';
  return { left, right, down, cleared: down === 'level' && weights < 3 };
}

export const TOWN_BUDGET = 28;
export const POWER_PERIODS = ['朝', '昼', '夕方', '夜'] as const;
const TOWN_DEMAND = [4, 5, 6, 5];
const POWER_WEATHER = {
  sunny: { solar: [2, 4, 1, 0], wind: 1 },
  windy: { solar: [1, 2, 1, 0], wind: 3 },
  cloudy: { solar: [1, 2, 0, 0], wind: 2 },
};

export interface TownPlan {
  panels: number;
  turbines: number;
  capacity: number;
  weather: keyof typeof POWER_WEATHER;
}

/**
 * Each period: the town first uses what it generates, charges the battery with the surplus
 * (any surplus beyond the free space is wasted), then takes the rest it needs from the battery.
 * Per period, generated + fromBattery = used + toBattery + wasted, and used + unmet = demand.
 */
export function simulateEcoPowerTown(plan: TownPlan) {
  const sky = POWER_WEATHER[plan.weather];
  let stored = 0;
  const periods = TOWN_DEMAND.map((demand, i) => {
    const generated = plan.panels * sky.solar[i] + plan.turbines * sky.wind;
    const direct = Math.min(generated, demand);
    const surplus = generated - direct;
    const toBattery = Math.min(surplus, Math.max(0, plan.capacity - stored));
    const wasted = surplus - toBattery;
    const fromBattery = Math.min(demand - direct, stored);
    const used = direct + fromBattery;
    stored += toBattery - fromBattery;
    return { generated, demand, fromBattery, toBattery, wasted, used, stored, unmet: demand - used };
  });
  const total = (key: 'generated' | 'demand' | 'unmet' | 'wasted') => periods.reduce((sum, period) => sum + period[key], 0);
  const unmet = total('unmet');
  const demand = total('demand');
  const cost = plan.panels * 4 + plan.turbines * 7 + plan.capacity;
  return {
    periods, generated: total('generated'), demand, unmet, wasted: total('wasted'),
    co2Saved: demand - unmet, cost, cleared: unmet === 0 && cost <= TOWN_BUDGET,
  };
}

export interface MeadowPopulation {
  grass: number;
  rabbits: number;
  foxes: number;
}

export type MeadowRain = 'regular' | 'dry';
export type MeadowKind = keyof MeadowPopulation;

/** What happened during one turn, so each rule can be followed with whole numbers. */
export interface MeadowTurn {
  grown: number;
  eatenGrass: number;
  hungryRabbits: number;
  caught: number;
  rabbitBabies: number;
  hungryFoxes: number;
  foxBabies: number;
}

export const ECOSYSTEM_TURNS = 20;
export const MEADOW_RULES = {
  maxGrass: 40,
  grassGrowth: { regular: 14, dry: 8 },
  burrowRabbits: 3,
  foxCatchDivisor: 8,
  maxCatchPerFox: 2,
} as const;

// One turn: grass grows from roots and seeds; each rabbit eats one plot or leaves; foxes catch rabbits
// outside the burrow (more foxes and more rabbits mean more meetings); fed foxes stay and have one baby each;
// rabbits have one baby each only while enough grass is left for every remaining rabbit.
function stepMeadow(state: MeadowPopulation, rain: MeadowRain): { next: MeadowPopulation; turn: MeadowTurn } {
  const grown = Math.min(MEADOW_RULES.maxGrass, state.grass + MEADOW_RULES.grassGrowth[rain]) - state.grass;
  const fedRabbits = Math.min(state.rabbits, state.grass + grown);
  const grass = state.grass + grown - fedRabbits;
  const outside = Math.max(0, fedRabbits - MEADOW_RULES.burrowRabbits);
  const caught = Math.min(
    outside,
    state.foxes * MEADOW_RULES.maxCatchPerFox,
    Math.floor(state.foxes * outside / MEADOW_RULES.foxCatchDivisor),
  );
  const rabbitsLeft = fedRabbits - caught;
  const rabbitBabies = grass >= rabbitsLeft ? rabbitsLeft : 0;
  const fedFoxes = Math.min(state.foxes, caught);
  return {
    next: { grass, rabbits: rabbitsLeft + rabbitBabies, foxes: fedFoxes * 2 },
    turn: {
      grown, eatenGrass: fedRabbits, hungryRabbits: state.rabbits - fedRabbits, caught,
      rabbitBabies, hungryFoxes: state.foxes - fedFoxes, foxBabies: fedFoxes,
    },
  };
}

const risesAndFalls = (counts: number[]) =>
  counts.some((n, i) => i > 0 && n > counts[i - 1]) && counts.some((n, i) => i > 0 && n < counts[i - 1]);

export function simulateEcosystemCycles(plan: MeadowPopulation & { rain: MeadowRain }, turns = ECOSYSTEM_TURNS) {
  const history: MeadowPopulation[] = [{ grass: plan.grass, rabbits: plan.rabbits, foxes: plan.foxes }];
  const steps: MeadowTurn[] = [];
  for (let turn = 1; turn <= turns; turn++) {
    const { next, turn: happened } = stepMeadow(history[turn - 1], plan.rain);
    history.push(next);
    steps.push(happened);
  }
  let firstZero: { kind: MeadowKind; turn: number } | null = null;
  for (let turn = 0; turn < history.length && !firstZero; turn++) {
    const kind = (['grass', 'rabbits', 'foxes'] as const).find(k => history[turn][k] === 0);
    if (kind) firstZero = { kind, turn };
  }
  const survived = firstZero === null;
  const changed = risesAndFalls(history.map(s => s.rabbits)) && risesAndFalls(history.map(s => s.foxes));
  return { history, steps, firstZero, survived, changed, cleared: survived && changed };
}
