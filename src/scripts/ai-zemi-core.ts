// ABOUTME: Pure state, progression, streak, migration, and backup logic for AI-Zemi v2.
// ABOUTME: Keeps all storage writes fact-based and derives badges, mastery, and streak summaries deterministically.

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
  firstAt: string | null;
  lastCorrectAt: string | null;
  reviewCorrectDates: string[];
  lifetimeRewardClaimed: boolean;
}

export interface MissionRecord {
  completedAt: string | null;
  completedDates: string[];
  stamp?: StampId;
  legacyRecordedAt?: string;
}

export interface AiZemiProfileV2 {
  id: string;
  icon: ProfileIconId;
  color: string;
  settings: {
    gradeBand: GradeBand;
    theme: ThemeId;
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
  };
  quizTracking: {
    legacyKeys: string[];
  };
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
  v1Migrated: 'ai-zemi:v1:migrated',
  v1GradeBand: 'ai-zemi:v1:gradeBand',
  v1Progress: 'ai-zemi:v1:progress',
  v1Theme: 'ai-zemi:v1:theme',
  v1QuizKeys: 'ai-zemi:v1:quizKeys',
  sharedQuizProgress: 'manabi-quiz-progress',
} as const;

export const LIMITS = {
  dailyTotalPoints: 150,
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
        firstAt: asDateKeyOrNull(entry.firstAt),
        lastCorrectAt: asDateKeyOrNull(entry.lastCorrectAt),
        reviewCorrectDates: asStringArray(entry.reviewCorrectDates).filter((d) => Boolean(asDateKeyOrNull(d))),
        lifetimeRewardClaimed: entry.lifetimeRewardClaimed === true,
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
  const rawTracking = isPlainObject(raw.quizTracking) ? raw.quizTracking : {};

  return {
    id,
    icon,
    color,
    settings: {
      gradeBand,
      theme,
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
    },
    quizTracking: {
      legacyKeys: asStringArray(rawTracking.legacyKeys),
    },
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
      if (!pid) continue;
      profiles[pid] = normalizeProfile(p, pid);
    }
  }
  if (Object.keys(profiles).length === 0) {
    profiles.default = createEmptyProfile('default');
  }
  const activeProfileId =
    typeof raw.activeProfileId === 'string' && profiles[raw.activeProfileId]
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
  return store.profiles[store.activeProfileId] ?? Object.values(store.profiles)[0] ?? createEmptyProfile();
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

  // Preserve consecutive streak earned before the pruning cutoff across long rest gaps.
  let carriedStreak = profile.streak.carriedStreak ?? 0;
  if (hasPruned) {
    carriedStreak = computeConsecutiveWeeks(profile.streak.settledWeeks, minSettledWeek, carriedStreak);
  }

  return {
    ...profile,
    streak: {
      ...profile.streak,
      ...(carriedStreak > 0 ? { carriedStreak } : {}),
      activityLog: nextActivity,
      settledWeeks: nextSettled,
    },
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

  let nextRecord: QuestionRecord;
  let requestedPoints = 0;
  let isReview = false;

  if (!existing) {
    // First-ever attempt on this question ID.
    // Assisted answers record honestly as 'wrong' for mastery/badge accuracy;
    // rewardProtected may still grant full first-try XP when a pet ability is active.
    const honestFirstCorrect = input.correct && input.assisted !== true;
    nextRecord = {
      band: input.band,
      area: input.area,
      tags: [...input.tags],
      firstResult: honestFirstCorrect ? 'correct' : 'wrong',
      assisted: input.assisted === true,
      firstAt: todayKey,
      lastCorrectAt: input.correct ? todayKey : null,
      reviewCorrectDates: [],
      lifetimeRewardClaimed: input.correct,
    };
    if (input.correct) {
      const fullReward = honestFirstCorrect || input.rewardProtected === true;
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

    nextRecord = {
      ...existing,
      assisted: existing.assisted || input.assisted === true,
      lastCorrectAt: input.correct ? todayKey : existing.lastCorrectAt,
      reviewCorrectDates: nextReviewDates,
      lifetimeRewardClaimed: input.correct ? true : existing.lifetimeRewardClaimed,
    };
    if (input.correct) {
      if (graduatesRevival || input.mode === 'revival') {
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

  profile = {
    ...profile,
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

    const meetsGold =
      (areaQuestions.length >= 2 && firstTryCorrectCount / areaQuestions.length >= 0.8) ||
      (area === 'day-4' && distinctDates.size >= 2);
    const meetsRainbow =
      (activityWeeks.size >= 2 && reviewDatesCount >= 2) ||
      (activityWeeks.size >= 2 && distinctDates.size >= 3 && (solvedCount >= 1 || area === 'day-4'));

    let level: BadgeLevel = 0;
    if (completed) {
      if (meetsRainbow) {
        level = 4;
      } else if (meetsGold) {
        level = 3;
      } else if (distinctDates.size >= 2 || hasDifferentDayReview || hasSolvedMultipleBands) {
        level = 2;
      } else {
        level = 1;
      }
    }

    return {
      area,
      level,
      completions: distinctDates.size || (completed ? 1 : 0),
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
  band: GradeBand = profile.settings.gradeBand,
): TagMasterySummary {
  const questions = Object.values(profile.questions).filter(
    (q) => q.band === band && q.firstResult !== 'unknown',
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
  const refreshCutoff = addDaysToKey(todayKey, -3);
  const items: ReviewQueueItem[] = [];

  for (const [questionId, rec] of Object.entries(profile.questions)) {
    if (questionId.startsWith('legacy:')) continue;
    // Never propose a question on the same day it was first attempted.
    if (rec.firstAt === todayKey) continue;

    const notSolvedYet = !rec.lastCorrectAt;
    const needsResurrect = rec.firstResult === 'wrong' && rec.reviewCorrectDates.length === 0;
    const needsRefresh = Boolean(rec.lastCorrectAt && rec.lastCorrectAt <= refreshCutoff);

    if (notSolvedYet) {
      items.push({ questionId, area: rec.area, tags: rec.tags, reason: 'resurrect', priority: 100 });
    } else if (needsResurrect) {
      items.push({ questionId, area: rec.area, tags: rec.tags, reason: 'resurrect', priority: 80 });
    } else if (needsRefresh) {
      items.push({ questionId, area: rec.area, tags: rec.tags, reason: 'refresh', priority: 40 });
    }
  }

  return items.sort((a, b) => b.priority - a.priority);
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
