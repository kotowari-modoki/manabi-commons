// ABOUTME: Unit tests for AI-Zemi v2 core progression, weekly streak, migration, and backup logic.
// ABOUTME: Verifies date boundaries, non-punitive scoring, ticket ordering, corruption recovery, and safe resets.

import { describe, expect, it } from 'vitest';
import {
  collectResetQuizKeys,
  createEmptyProfile,
  createEmptyStore,
  decodeBackup,
  deriveBadges,
  deriveBaseLevel,
  deriveCurriculumProgress,
  deriveManapikoGrowth,
  deriveMapProgress,
  deriveReviewQueue,
  deriveStreakSummary,
  deriveStudySuggestion,
  deriveTagMastery,
  deriveWeeklyChart,
  encodeBackup,
  equipAvatarPart,
  getPetRemainingUses,
  hasSolvedQuestion,
  KNOWN_LEGACY_QUIZ_QUESTIONS,
  localDateKey,
  migrateV1ToV2,
  normalizeStore,
  purchaseShopItem,
  recordAnswer,
  recordMission,
  recordSimulatorRun,
  recordStudyTimerComplete,
  selectActivePet,
  settleWeeks,
  simulateEcoPowerTown,
  ECOSYSTEM_TURNS,
  simulateEcosystemCycles,
  simulateGarden,
  simulateLever,
  togglePlacedBaseItem,
  toLegacyQuizKey,
  usePetAbility,
  weekKeyForDate,
} from './ai-zemi-core';

describe('study suggestion', () => {
  const answer = (profile: ReturnType<typeof createEmptyProfile>, questionId: string, day: number) =>
    recordAnswer(profile, {
      questionId, band: '3-4', area: 'day-1', tags: [], correct: false,
      choiceCount: 3, now: new Date(2026, 11, day),
    }).profile;
  const suggest = (profile: ReturnType<typeof createEmptyProfile>) =>
    deriveStudySuggestion(profile, deriveCurriculumProgress(profile));

  it('uses the map recommendation on first visit and offers free choice after completion', () => {
    const profile = createEmptyProfile();
    expect(suggest(profile)?.id).toBe('logic-1');
    const done = deriveCurriculumProgress(profile);
    for (const category of done.categories) {
      for (const unit of category.units) unit.status = 'mastered';
    }
    done.recommendedUnit = null;
    expect(deriveStudySuggestion(profile, done)).toBeNull();
  });

  it('prefers a recent unfinished unit, ignoring unrelated activity and completed units', () => {
    let profile = answer(createEmptyProfile(), 'az-logic-table', 7);
    profile = answer(profile, 'az-words-3-1', 8);
    profile = recordSimulatorRun(profile, 'juice-5day', false, new Date(2026, 11, 8)).profile;
    expect(suggest(profile)?.href).toContain('day-3-world-simulator/#step-2');
    profile = recordSimulatorRun(profile, 'juice-5day', true, new Date(2026, 11, 9)).profile;
    profile = answer(profile, 'unrelated', 9);
    const before = JSON.stringify(profile);
    expect(suggest(profile)?.id).toBe('words-3');
    expect(JSON.stringify(profile)).toBe(before);
    profile.streak.activityLog = {};
    expect(suggest(profile)?.id).toBe('words-3');
  });

  it('includes a newly stamped unit that still has questions to finish', () => {
    const profile = answer(createEmptyProfile(), 'az-logic-table', 7);
    const next = recordMission(profile, {
      missionId: 'day-5-step-2', stamp: 'wakatta', now: new Date(2026, 11, 7),
    }).profile;
    expect(suggest(next)?.id).toBe('news-2');
  });

  it('keeps each island’s own latest attempt and skips unavailable or finished units', () => {
    let profile = answer(createEmptyProfile(), 'az-logic-table', 7);
    profile = answer(profile, 'az-words-3-1', 8);
    profile = recordSimulatorRun(profile, 'juice-5day', false, new Date(2026, 11, 9)).profile;
    const curriculum = deriveCurriculumProgress(profile);
    const [logic, detective, lab] = curriculum.categories;
    expect(deriveStudySuggestion(profile, logic)?.id).toBe('words-3');
    expect(deriveStudySuggestion(profile, detective)?.id).toBe('detective-1');
    expect(deriveStudySuggestion(profile, lab)).toBe(deriveStudySuggestion(profile, curriculum));
    for (const unit of logic.units) unit.status = 'mastered';
    logic.units[0].href = null;
    logic.units[0].status = 'not_started';
    expect(deriveStudySuggestion(profile, logic)).toBeNull();
  });
});

describe('localDateKey & weekKeyForDate', () => {
  it('uses local calendar date rather than UTC date across early morning hours', () => {
    const earlyMorning = new Date(2026, 11, 7, 0, 30, 0); // 2026-12-07 00:30 local
    const beforeNine = new Date(2026, 11, 7, 8, 59, 0);
    const afterNine = new Date(2026, 11, 7, 9, 0, 0);

    expect(localDateKey(earlyMorning)).toBe('2026-12-07');
    expect(localDateKey(beforeNine)).toBe('2026-12-07');
    expect(localDateKey(afterNine)).toBe('2026-12-07');
  });

  it('uses Monday local date as week key cleanly across year boundaries', () => {
    expect(weekKeyForDate('2026-12-28')).toBe('2026-12-28'); // Monday
    expect(weekKeyForDate('2026-12-31')).toBe('2026-12-28'); // Thursday
    expect(weekKeyForDate('2027-01-01')).toBe('2026-12-28'); // Friday
    expect(weekKeyForDate('2027-01-03')).toBe('2026-12-28'); // Sunday
    expect(weekKeyForDate('2027-01-04')).toBe('2027-01-04'); // Next Monday
  });
});

describe('migrateV1ToV2 & normalizeStore', () => {
  it('migrates v1 progress, stamps, legacy dates, and solved quizzes without polluting weekly streaks', () => {
    const legacyKey = toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[0]);
    const store = migrateV1ToV2({
      gradeBand: '5-6',
      theme: 'space',
      progress: {
        'day-1': { completed: true, stamp: 'omoshiroi', date: '2026-12-01' },
        invalid: { completed: true, stamp: 'wakatta', date: '2026-12-01' },
      },
      quizKeys: [legacyKey],
      legacyQuizProgress: {
        [legacyKey]: true,
        'quiz-other-subject-math': true,
      },
    });

    const p = store.profiles.default;
    expect(p.settings.gradeBand).toBe('5-6');
    expect(p.settings.theme).toBe('space');
    expect(p.missions['day-1']?.stamp).toBe('omoshiroi');
    expect(p.missions['day-1']?.legacyRecordedAt).toBe('2026-12-01');
    expect(p.missions['invalid']).toBeUndefined();
    expect(p.points.balance).toBe(40); // 30 (day-1) + 10 (legacy quiz)
    expect(p.points.totalEarned).toBe(40);
    expect(Object.keys(p.streak.activityLog)).toHaveLength(0);
    expect(p.questions[`legacy:${legacyKey}`]?.firstResult).toBe('unknown');
    expect(deriveBadges(p).find((b) => b.area === 'day-1')?.level).toBe(1);
  });

  it('repairs only corrupted fields while preserving intact points and protects unknown future versions', () => {
    const partial = normalizeStore({
      version: 2,
      activeProfileId: 'default',
      profiles: {
        default: {
          points: { balance: 120, totalEarned: 200, todayEarned: 'broken' },
          badges: ['corrupted'],
        },
      },
    });
    expect(partial.unknownVersion).toBe(false);
    expect(partial.store.profiles.default.points.balance).toBe(120);
    expect(partial.store.profiles.default.points.todayEarned).toBe(0);

    const future = normalizeStore({ version: 99, activeProfileId: 'default', profiles: {} });
    expect(future.unknownVersion).toBe(true);
  });
});

describe('recordAnswer (non-punitive points, lifetime guard, daily caps)', () => {
  it('awards +30 on first-try 4-choice, +10 on retry, and never deducts points', () => {
    const day1 = new Date(2026, 11, 7, 10, 0, 0);
    let profile = createEmptyProfile();

    // First-try correct on 4-choice
    const r1 = recordAnswer(profile, {
      questionId: 'az-d1-34-q1',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: true,
      choiceCount: 4,
      now: day1,
    });
    expect(r1.pointsAwarded).toBe(30);
    expect(r1.isFirstTry).toBe(true);
    profile = r1.profile;

    // Wrong first try on another question -> 0pt, recorded immediately so reload cannot reset it
    const r2Wrong = recordAnswer(profile, {
      questionId: 'az-d1-34-q2',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: false,
      choiceCount: 4,
      now: day1,
    });
    expect(r2Wrong.pointsAwarded).toBe(0);
    expect(r2Wrong.profile.questions['az-d1-34-q2'].firstResult).toBe('wrong');
    profile = r2Wrong.profile;

    // Retry correct -> +10pt (no deduction)
    const r2Retry = recordAnswer(profile, {
      questionId: 'az-d1-34-q2',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: true,
      choiceCount: 4,
      now: day1,
    });
    expect(r2Retry.pointsAwarded).toBe(10);
    expect(r2Retry.profile.points.balance).toBe(40);
    expect(r2Retry.profile.questions['az-d1-34-q2'].firstResult).toBe('wrong');

    // Re-answering the same solved question on a different day awards +20 resurrection bonus once
    const day2 = new Date(2026, 11, 8, 10, 0, 0);
    const r2Rev = recordAnswer(r2Retry.profile, {
      questionId: 'az-d1-34-q2',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: true,
      choiceCount: 4,
      now: day2,
    });
    expect(r2Rev.isReview).toBe(true);
    expect(r2Rev.pointsAwarded).toBe(20);
  });

  it('scales binary-choice rewards down and enforces the 250pt daily total cap', () => {
    const day = new Date(2026, 11, 7, 15, 0, 0);
    let profile = createEmptyProfile();

    const bin = recordAnswer(profile, {
      questionId: 'az-bin-1',
      band: '3-4',
      area: 'spark',
      tags: ['riddle'],
      correct: true,
      choiceCount: 2,
      now: day,
    });
    expect(bin.pointsAwarded).toBe(15);
    profile = bin.profile;

    for (let i = 1; i <= 9; i += 1) {
      profile = recordAnswer(profile, {
        questionId: `az-cap-${i}`,
        band: '3-4',
        area: 'day-1',
        tags: ['calc'],
        correct: true,
        choiceCount: 4,
        now: day,
      }).profile;
    }
    expect(profile.points.todayEarned).toBe(250);
    expect(profile.points.balance).toBe(250);
  });
});

describe('settleWeeks & gentle weekly streak with rest tickets', () => {
  it('processes unsettled weeks chronologically: evaluate -> ticket -> bonus -> refill, and treats 0-day weeks as rest', () => {
    let profile = createEmptyProfile();
    profile.streak.restTickets = 1;

    // Week 1 (2026-11-09): active 3 days -> achieved (+50pt), refill +1 ticket -> 2 tickets
    profile.streak.activityLog['2026-11-09'] = ['q:1'];
    profile.streak.activityLog['2026-11-10'] = ['q:2'];
    profile.streak.activityLog['2026-11-11'] = ['q:3'];

    // Week 2 (2026-11-16): active 1 day (< 3) -> protected (consumes 1 ticket -> 1), then refill +1 -> 2 tickets
    profile.streak.activityLog['2026-11-17'] = ['q:4'];

    // Week 3 (2026-11-23): active 0 days -> rest week (no ticket consumed, no refill)
    // Week 4 (2026-11-30): active 3 days -> achieved (+50pt), refill +1 -> 3 tickets (capped at 3)
    profile.streak.activityLog['2026-11-30'] = ['q:5'];
    profile.streak.activityLog['2026-12-01'] = ['q:6'];
    profile.streak.activityLog['2026-12-02'] = ['q:7'];

    // Open app in Week 5 (2026-12-07)
    const settled = settleWeeks(profile, new Date(2026, 11, 7, 10, 0, 0));
    expect(settled.streak.settledWeeks['2026-11-09'].status).toBe('achieved');
    expect(settled.streak.settledWeeks['2026-11-16'].status).toBe('protected');
    expect(settled.streak.settledWeeks['2026-11-23'].status).toBe('rest');
    expect(settled.streak.settledWeeks['2026-11-30'].status).toBe('achieved');
    expect(settled.points.balance).toBe(100); // 2 achieved weeks * 50pt
    expect(settled.streak.restTickets).toBe(3);

    const summary = deriveStreakSummary(settled, new Date(2026, 11, 7, 10, 0, 0));
    expect(summary.consecutiveWeeks).toBe(2); // 2 achieved weeks preserved across protected & rest
  });

  it('does not allow refilling before consuming when restTickets is 0', () => {
    const profile = createEmptyProfile();
    profile.streak.restTickets = 0;
    profile.streak.lastSettledWeek = '2026-11-09';
    profile.streak.settledWeeks['2026-11-09'] = {
      goal: 3,
      activeDays: 3,
      status: 'achieved',
      bonusClaimed: true,
    };
    // Week of 2026-11-16: active 1 day with 0 tickets -> missed, then refills 1 ticket for next week
    profile.streak.activityLog['2026-11-17'] = ['q:1'];

    const settled = settleWeeks(profile, new Date(2026, 11, 23, 10, 0, 0));
    expect(settled.streak.settledWeeks['2026-11-16'].status).toBe('missed');
    expect(settled.streak.restTickets).toBe(1);
  });
});

describe('recordMission, badges, simulator, backup, and reset keys', () => {
  it('awards +25 once on first mission completion, ignores stamp re-edits, and levels badge to Lv.2 on a different day', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    const d2 = new Date(2026, 11, 8, 10, 0, 0);

    const m1 = recordMission(createEmptyProfile(), { missionId: 'day-1', stamp: 'wakatta', now: d1 });
    expect(m1.pointsAwarded).toBe(25);
    expect(m1.newBadgeLevel).toBe(1);
    expect(m1.badgeLeveledUp).toBe(true);

    // Changing stamp same day -> edit only, 0pt
    const mEdit = recordMission(m1.profile, { missionId: 'day-1', stamp: 'omoshiroi', now: d1 });
    expect(mEdit.pointsAwarded).toBe(0);
    expect(mEdit.newBadgeLevel).toBe(1);

    // Editing stamp on a different day without isReattempt does NOT level up
    const mEditNextDay = recordMission(mEdit.profile, { missionId: 'day-1', stamp: 'shirabetai', now: d2 });
    expect(mEditNextDay.newBadgeLevel).toBe(1);

    // Explicit re-attempt on a different day -> Lv.2
    const m2 = recordMission(mEditNextDay.profile, {
      missionId: 'day-1',
      stamp: 'shirabetai',
      isReattempt: true,
      now: d2,
    });
    expect(m2.newBadgeLevel).toBe(2);
    expect(m2.badgeLeveledUp).toBe(true);
  });

  it('caps simulator goal bonus to once per challenge lifetime across days', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    const d2 = new Date(2026, 11, 8, 10, 0, 0);
    const s1 = recordSimulatorRun(createEmptyProfile(), 'juice-5day', true, d1);
    expect(s1.pointsAwarded).toBe(25);
    const s2 = recordSimulatorRun(s1.profile, 'juice-5day', true, d1);
    expect(s2.pointsAwarded).toBe(0);
    const s3 = recordSimulatorRun(s2.profile, 'juice-5day', true, d2);
    expect(s3.pointsAwarded).toBe(0);
  });

  it('round-trips backup codes, rejects empty JSON objects, and collects only AI-Zemi quiz keys for reset', () => {
    const store = createEmptyStore();
    store.profiles.default.points.balance = 75;
    store.profiles.default.missions['day-2'] = {
      completedAt: '2026-12-07',
      completedDates: ['2026-12-07'],
      stamp: 'wakatta',
    };

    const code = encodeBackup(store);
    const decoded = decodeBackup(code);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.store.profiles.default.points.balance).toBe(75);
      expect(decoded.store.profiles.default.missions['day-2']?.stamp).toBe('wakatta');
    }
    expect(decodeBackup('invalid-code').ok).toBe(false);
    expect(decodeBackup(`AZ2:${btoa('{}')}`).ok).toBe(false);

    const keys = collectResetQuizKeys(store, [], ['az-d1-34-q1', 'quiz-normal-math-1']);
    expect(keys).toContain('az-d1-34-q1');
    expect(keys).not.toContain('quiz-normal-math-1');
  });
});

describe('Phase 2: mastery, weekly chart, review queue, map progress, and Lv.3-4 badges', () => {
  it('derives Lv.3 from >=80% first-try accuracy (>=2 questions) and Lv.4 from multi-week review', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    const d2 = new Date(2026, 11, 8, 10, 0, 0);
    const dNextWeek = new Date(2026, 11, 15, 10, 0, 0);

    let p = createEmptyProfile();
    p = recordMission(p, { missionId: 'day-1', stamp: 'wakatta', now: d1 }).profile;
    p = recordAnswer(p, {
      questionId: 'az-d1-34-q1',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: true,
      choiceCount: 4,
      now: d1,
    }).profile;
    p = recordAnswer(p, {
      questionId: 'az-d1-34-q2',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: true,
      choiceCount: 4,
      now: d1,
    }).profile;
    // Completed + 2/2 first-try correct (100% >= 80%) => Lv.3
    expect(deriveBadges(p).find((b) => b.area === 'day-1')?.level).toBe(3);

    // Multi-week review (2 review dates spanning 2 weeks) => Lv.4
    p = recordAnswer(p, {
      questionId: 'az-d1-34-q1',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: true,
      choiceCount: 4,
      now: d2,
    }).profile;
    p = recordAnswer(p, {
      questionId: 'az-d1-34-q2',
      band: '3-4',
      area: 'day-1',
      tags: ['calc'],
      correct: true,
      choiceCount: 4,
      now: dNextWeek,
    }).profile;
    expect(deriveBadges(p).find((b) => b.area === 'day-1')?.level).toBe(4);
  });

  it('derives tag mastery scoped by gradeBand and avoids labeling <3 attempts as weak', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    let p = createEmptyProfile();
    // calc: 2 first-try correct in 3-4 -> strong
    p = recordAnswer(p, { questionId: 'az-q1', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 }).profile;
    p = recordAnswer(p, { questionId: 'az-q2', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 }).profile;
    // ai-check: 1 wrong in 3-4 -> stays 'new' (<3 attempts), still recommended for retry
    p = recordAnswer(p, { questionId: 'az-q3', band: '3-4', area: 'day-2', tags: ['ai-check'], correct: false, choiceCount: 3, now: d1 }).profile;
    // 5-6 answer should not bleed into 3-4 mastery
    p = recordAnswer(p, { questionId: 'az-q4', band: '5-6', area: 'day-2', tags: ['ratio'], correct: true, choiceCount: 4, now: d1 }).profile;

    const mastery = deriveTagMastery(p, '3-4');
    const calc = mastery.tags.find((t) => t.tag === 'calc');
    const aiCheck = mastery.tags.find((t) => t.tag === 'ai-check');
    const ratio = mastery.tags.find((t) => t.tag === 'ratio');
    expect(calc?.level).toBe('strong');
    expect(aiCheck?.level).toBe('new');
    expect(ratio?.attempted).toBe(0);
    expect(mastery.recommendedTag).toBe('ai-check');
  });

  it('prevents same-day review farming, excludes same-day wrong from review queue, and preserves streak across 26 rest weeks', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    const d2 = new Date(2026, 11, 8, 10, 0, 0);

    let p = createEmptyProfile();
    // First-try correct, then same-day repeat -> 0pt
    const first = recordAnswer(p, { questionId: 'az-q10', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 });
    expect(first.pointsAwarded).toBe(30);
    const sameDayRepeat = recordAnswer(first.profile, { questionId: 'az-q10', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 });
    expect(sameDayRepeat.pointsAwarded).toBe(0);

    // Wrong today -> NOT queued today, queued tomorrow, graduates tomorrow on correct
    const wrong = recordAnswer(sameDayRepeat.profile, { questionId: 'az-q11', band: '3-4', area: 'day-1', tags: ['calc'], correct: false, choiceCount: 4, now: d1 });
    expect(deriveReviewQueue(wrong.profile, d1).some((q) => q.questionId === 'az-q11')).toBe(false);
    expect(deriveReviewQueue(wrong.profile, d2).some((q) => q.questionId === 'az-q11')).toBe(true);
    const revived = recordAnswer(wrong.profile, { questionId: 'az-q11', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, mode: 'revival', now: d2 });
    expect(revived.pointsAwarded).toBe(20);
    expect(deriveReviewQueue(revived.profile, d2).some((q) => q.questionId === 'az-q11')).toBe(false);

    // Assisted first-try records honestly as wrong for mastery
    const assisted = recordAnswer(revived.profile, { questionId: 'az-q12', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, assisted: true, rewardProtected: true, now: d1 });
    expect(assisted.profile.questions['az-q12'].firstResult).toBe('wrong');
    expect(assisted.pointsAwarded).toBe(30);

    // Fox rewardProtected: wrong first try followed by same-day correct still awards full 30 XP (even after normalizeStore reload),
    // while a second wrong attempt consumes protection and a different-day retry uses review scoring.
    const foxWrong = recordAnswer(assisted.profile, { questionId: 'az-q13', band: '3-4', area: 'day-1', tags: ['calc'], correct: false, choiceCount: 4, assisted: true, rewardProtected: true, now: d1 });
    expect(foxWrong.pointsAwarded).toBe(0);
    const reloaded = normalizeStore({ version: 2, activeProfileId: 'default', profiles: { default: foxWrong.profile } }).store.profiles.default;
    expect(reloaded.questions['az-q13'].rewardProtected).toBe(true);
    const foxRetryOk = recordAnswer(reloaded, { questionId: 'az-q13', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, assisted: true, rewardProtected: true, now: d1 });
    expect(foxRetryOk.pointsAwarded).toBe(30);
    expect(foxRetryOk.profile.questions['az-q13'].firstResult).toBe('wrong');

    // Second wrong attempt consumes Fox protection -> subsequent correct gets regular retry 10 XP
    const fox2Wrong1 = recordAnswer(foxRetryOk.profile, { questionId: 'az-q14', band: '3-4', area: 'day-1', tags: ['calc'], correct: false, choiceCount: 4, assisted: true, rewardProtected: true, now: d1 });
    const fox2Wrong2 = recordAnswer(fox2Wrong1.profile, { questionId: 'az-q14', band: '3-4', area: 'day-1', tags: ['calc'], correct: false, choiceCount: 4, assisted: true, now: d1 });
    const fox2Correct = recordAnswer(fox2Wrong2.profile, { questionId: 'az-q14', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, assisted: true, now: d1 });
    expect(fox2Correct.pointsAwarded).toBe(10);

    // Fox activated before answer survives reload (still awards 30 XP) and blocks duplicate charge on same question
    let foxProf = createEmptyProfile();
    foxProf.pet.unlockedPets.push('pet-fox');
    foxProf.pet.activePetId = 'pet-fox';
    const foxAct = usePetAbility(foxProf, d1, 'az-q16');
    expect(foxAct.ok).toBe(true);
    const foxDup = usePetAbility(foxAct.profile, d1, 'az-q16');
    expect(foxDup.ok).toBe(false);
    const foxReloaded = normalizeStore({ version: 2, activeProfileId: 'default', profiles: { default: foxAct.profile } }).store.profiles.default;
    const foxFirstAfterReload = recordAnswer(foxReloaded, { questionId: 'az-q16', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 });
    expect(foxFirstAfterReload.pointsAwarded).toBe(30);

    // Fox activated AFTER an initial wrong answer still protects the same-day retry
    const wrongBeforeFox = recordAnswer(foxFirstAfterReload.profile, { questionId: 'az-q17', band: '3-4', area: 'day-1', tags: ['calc'], correct: false, choiceCount: 4, now: d1 });
    const foxAfterWrong = usePetAbility(wrongBeforeFox.profile, d1, 'az-q17');
    expect(foxAfterWrong.ok).toBe(true);
    const retryAfterFox = recordAnswer(foxAfterWrong.profile, { questionId: 'az-q17', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 });
    expect(retryAfterFox.pointsAwarded).toBe(30);

    // Pet ability persists assistedQuestionIds across reloads
    let petProf = createEmptyProfile();
    petProf.pet.unlockedPets.push('pet-penguin');
    petProf.pet.activePetId = 'pet-penguin';
    const petUsed = usePetAbility(petProf, d1, 'az-q15');
    expect(petUsed.ok).toBe(true);
    const petReloaded = normalizeStore({ version: 2, activeProfileId: 'default', profiles: { default: petUsed.profile } }).store.profiles.default;
    const afterReloadAns = recordAnswer(petReloaded, { questionId: 'az-q15', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 });
    expect(afterReloadAns.profile.questions['az-q15'].firstResult).toBe('wrong');
    expect(afterReloadAns.pointsAwarded).toBe(10);

    // Inherited prototype property names like "toString" must not be accepted as activeProfileId
    const badProto = normalizeStore({ version: 2, activeProfileId: 'toString', profiles: { default: createEmptyProfile() } });
    expect(badProto.store.activeProfileId).toBe('default');

    // Pending goal clears after week settles, and 26 weeks of rest preserves streak
    let sp = createEmptyProfile();
    sp.settings.nextWeeklyGoalDays = 2;
    sp.streak.activityLog['2026-01-05'] = ['q:1'];
    sp.streak.activityLog['2026-01-06'] = ['q:2'];
    sp.streak.activityLog['2026-01-07'] = ['q:3'];
    const after26Weeks = settleWeeks(sp, new Date(2026, 6, 20, 10, 0, 0));
    expect(after26Weeks.settings.weeklyGoalDays).toBe(2);
    expect(after26Weeks.settings.nextWeeklyGoalDays).toBeUndefined();
    expect(deriveStreakSummary(after26Weeks, new Date(2026, 6, 20, 10, 0, 0)).consecutiveWeeks).toBe(1);

    // Broken streak (missed week) must NOT resurrect stale carriedStreak after pruning
    let broken = createEmptyProfile();
    broken.streak.carriedStreak = 5;
    broken.streak.settledWeeks['2025-11-03'] = { goal: 3, activeDays: 1, status: 'missed', bonusClaimed: false };
    const afterPrune = settleWeeks(broken, new Date(2026, 6, 20, 10, 0, 0));
    expect(afterPrune.streak.carriedStreak).toBeUndefined();
    expect(deriveStreakSummary(afterPrune, new Date(2026, 6, 20, 10, 0, 0)).consecutiveWeeks).toBe(0);
  });

  it('builds a 4-week activity chart ordered oldest to newest', () => {
    const p = createEmptyProfile();
    p.streak.activityLog['2026-11-16'] = ['q:1'];
    p.streak.activityLog['2026-11-17'] = ['q:2'];
    p.streak.activityLog['2026-11-18'] = ['q:3'];
    p.streak.activityLog['2026-12-07'] = ['q:4'];

    const chart = deriveWeeklyChart(p, new Date(2026, 11, 7, 10, 0, 0), 4);
    expect(chart).toHaveLength(4);
    expect(chart[0].weekKey).toBe('2026-11-16');
    expect(chart[0].activeDays).toBe(3);
    expect(chart[0].status).toBe('achieved');
    expect(chart[3].weekKey).toBe('2026-12-07');
    expect(chart[3].activeDays).toBe(1);
    expect(chart[3].isCurrentWeek).toBe(true);
  });

  it('prioritizes wrong-first questions in deriveReviewQueue and unlocks boat in deriveMapProgress', () => {
    const d1 = new Date(2026, 11, 1, 10, 0, 0);
    const dNow = new Date(2026, 11, 7, 10, 0, 0);

    let p = createEmptyProfile();
    p = recordAnswer(p, { questionId: 'az-d1-34-q1', band: '3-4', area: 'day-1', tags: ['calc'], correct: false, choiceCount: 4, now: d1 }).profile;
    p = recordAnswer(p, { questionId: 'az-d1-34-q2', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 }).profile;
    p = recordMission(p, { missionId: 'day-1', stamp: 'wakatta', now: d1 }).profile;
    p = recordMission(p, { missionId: 'day-2', stamp: 'omoshiroi', now: d1 }).profile;

    const queue = deriveReviewQueue(p, dNow);
    expect(queue[0]?.questionId).toBe('az-d1-34-q1');
    expect(queue[0]?.reason).toBe('resurrect');

    const map = deriveMapProgress(p, dNow);
    expect(map.boatUnlocked).toBe(true);
    expect(map.reviewAreas).toContain('day-1');
  });
});

describe('Phase 3: base level, point shop, avatar, pet abilities, and co-study timer', () => {
  it('derives 5 base stages strictly from totalEarned so spending balance never downgrades base', () => {
    let p = createEmptyProfile();
    expect(deriveBaseLevel(p).level).toBe(1);
    p.points.balance = 300;
    p.points.totalEarned = 300;
    expect(deriveBaseLevel(p).level).toBe(3);

    const bought = purchaseShopItem(p, 'base-telescope');
    expect(bought.ok).toBe(true);
    expect(bought.profile.points.balance).toBe(240);
    expect(bought.profile.points.totalEarned).toBe(300);
    expect(deriveBaseLevel(bought.profile).level).toBe(3);
    expect(bought.profile.base.placedItems).toContain('base-telescope');

    // Duplicate purchase and insufficient balance are rejected
    expect(purchaseShopItem(bought.profile, 'base-telescope').ok).toBe(false);
    const poor = createEmptyProfile();
    expect(purchaseShopItem(poor, 'pet-fox').ok).toBe(false);
  });

  it('toggles placed base items, equips avatar parts, and limits pet abilities to 2 uses/day', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    const d2 = new Date(2026, 11, 8, 10, 0, 0);
    let p = createEmptyProfile();
    p.points.balance = 500;
    p.points.totalEarned = 500;

    p = purchaseShopItem(p, 'base-telescope').profile;
    p = togglePlacedBaseItem(p, 'base-telescope');
    expect(p.base.placedItems).not.toContain('base-telescope');
    p = togglePlacedBaseItem(p, 'base-telescope');
    expect(p.base.placedItems).toContain('base-telescope');

    p = purchaseShopItem(p, 'hat-space').profile;
    expect(p.avatar.equipped.hat).toBe('hat-space');
    p = equipAvatarPart(p, 'hat', null);
    expect(p.avatar.equipped.hat).toBeNull();
    // Cannot equip unowned part
    p = equipAvatarPart(p, 'hat', 'hat-leaf');
    expect(p.avatar.equipped.hat).toBeNull();

    p = purchaseShopItem(p, 'pet-owl').profile;
    p = selectActivePet(p, 'pet-owl');
    expect(getPetRemainingUses(p, d1)).toBe(2);
    const u1 = usePetAbility(p, d1);
    const u2 = usePetAbility(u1.profile, d1);
    const u3 = usePetAbility(u2.profile, d1);
    expect(u1.ok).toBe(true);
    expect(u2.ok).toBe(true);
    expect(u3.ok).toBe(false);
    // Resets next day
    expect(getPetRemainingUses(u2.profile, d2)).toBe(2);
  });

  it('caps co-study timer rewards at 10/day without polluting streak activityLog', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    let profile = createEmptyProfile();
    for (let i = 0; i < 10; i += 1) {
      const r = recordStudyTimerComplete(profile, 5, d1);
      expect(r.pointsAwarded).toBe(15);
      profile = r.profile;
    }
    expect(recordStudyTimerComplete(profile, 15, d1)).toMatchObject({ pointsAwarded: 0, limitedBy: 'timer' });
    expect(Object.keys(profile.streak.activityLog)).toHaveLength(0);
  });

  it('distinguishes skipped questions from a pending experiment or reflection without saving derived state', () => {
    let profile = createEmptyProfile();
    const news = () => deriveCurriculumProgress(profile).categories[4].units[0];
    const lab = () => deriveCurriculumProgress(profile).categories[2].units[2];
    function solve(questionId: string, area: string) {
      profile = recordAnswer(profile, {
        questionId, area, correct: true, band: '3-4', choiceCount: 3, tags: [],
      }).profile;
    }
    solve('az-d5-q1', 'day-5');
    solve('az-d5-fact-1', 'day-5');
    expect(news()).toMatchObject({ nextQuestionId: 'az-d5-fact-2', missionDone: false });
    solve('az-d5-fact-2', 'day-5');
    expect(news()).toMatchObject({ nextQuestionId: null, missionDone: false, status: 'in_progress' });
    profile.missions['day-5'] = { completedAt: null, completedDates: [], legacyRecordedAt: '2026-12-01' };
    expect(news()).toMatchObject({ nextQuestionId: null, missionDone: true, status: 'mastered' });

    profile = recordSimulatorRun(profile, 'eco-power', false).profile;
    expect(lab().missionDone).toBe(false);
    profile = recordSimulatorRun(profile, 'eco-power', true).profile;
    expect(lab()).toMatchObject({ nextQuestionId: 'az-sim-eco-q1', missionDone: true, status: 'in_progress' });
    solve('az-sim-eco-q1', 'day-3');
    const before = JSON.stringify(profile);
    expect(lab()).toMatchObject({ nextQuestionId: null, missionDone: true, status: 'mastered' });
    expect(JSON.stringify(profile)).toBe(before);
  });

  it('derives mastery curriculum progress across 5 categories and advances recommendation after mastering Step 1', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);
    let p = createEmptyProfile();
    const initial = deriveCurriculumProgress(p);
    expect(initial.categories).toHaveLength(5);
    expect(initial.totalCount).toBe(36);
    expect(initial.availableCount).toBe(36);
    expect(initial.categories.map((category) => category.availableCount)).toEqual([12, 5, 8, 5, 6]);
    expect(initial.masteredCount).toBe(0);
    expect(initial.categories[0].units[0].isRecommended).toBe(true);
    expect(initial.categories[0].units[1].isRecommended).toBe(false);

    // Partial progress in logic-1 -> in_progress, still recommended
    p = recordAnswer(p, { questionId: 'az-d1-34-q1', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 }).profile;
    const partial = deriveCurriculumProgress(p);
    expect(partial.categories[0].units[0].status).toBe('in_progress');
    expect(partial.categories[0].units[0].solvedCount).toBe(1);

    // Master all 3 questions in logic-1 -> mastered, recommendation moves to logic-2
    p = recordAnswer(p, { questionId: 'az-d1-34-q2', band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 }).profile;
    p = recordAnswer(p, { questionId: 'az-d1-34-q3', band: '3-4', area: 'day-1', tags: ['reading'], correct: true, choiceCount: 4, now: d1 }).profile;
    const mastered1 = deriveCurriculumProgress(p);
    expect(mastered1.categories[0].units[0].status).toBe('mastered');
    expect(mastered1.categories[0].units[1].isRecommended).toBe(true);
    expect(mastered1.masteredCount).toBe(1);
    expect(mastered1.recommendedUnit?.id).toBe('logic-2');
  });

  it.each([
    ['day-1', 'logic-3', ['az-logic-table', 'az-logic-order', 'az-logic-venn'], null],
    ['day-1', 'logic-4', ['az-prompt-condition', 'az-prompt-order', 'az-prompt-example'], null],
    ['day-2', 'detective-1', ['az-detective-34-1', 'az-detective-34-2', 'az-detective-34-3', 'az-detective-34-4', 'az-detective-34-5', 'az-detective-34-6'], null],
    ['day-2', 'detective-2', ['az-detective-56-1', 'az-detective-56-2', 'az-detective-56-3', 'az-detective-56-4', 'az-detective-56-5', 'az-detective-56-6'], null],
    ['day-2', 'detective-3', ['az-graph-axis', 'az-graph-median', 'az-graph-ratio'], null],
    ['day-2', 'detective-4', ['az-source-primary', 'az-source-cross', 'az-source-ai-limit'], null],
    ['day-5', 'news-2', ['az-d5-news1-fact-1', 'az-d5-news1-fact-2', 'az-news1-source'], 'day-5-step-2'],
    ['day-5', 'news-3', ['az-d5-news2-fact-1', 'az-d5-news2-fact-2', 'az-news2-design'], 'day-5-step-3'],
    ['day-5', 'news-4', ['az-report-claim', 'az-report-other-view'], 'day-5-step-4'],
    ['day-5', 'news-real-3', [
      'az-d5-news3-fact-1', 'az-d5-news3-fact-2', 'az-news3-chance', 'az-news3-warning', 'az-news3-hazard', 'az-news3-rumor',
    ], 'day-5-real-news-3'],
    ['day-5', 'news-real-4', [
      'az-d5-news4-fact-1', 'az-d5-news4-fact-2', 'az-news4-rice', 'az-news4-graph', 'az-news4-headline',
    ], 'day-5-real-news-4'],
  ] as const)('tracks the questions of %s unit %s independently', (area, unitId, ids, requiredMissionId) => {
    let profile = createEmptyProfile();
    const unit = () => deriveCurriculumProgress(profile).categories
      .find((category) => category.id === area)?.units.find((entry) => entry.id === unitId);
    expect(unit()?.status).toBe('not_started');
    for (const [index, questionId] of ids.entries()) {
      profile = recordAnswer(profile, {
        questionId, area, band: '3-4', tags: [], correct: true, choiceCount: 3,
      }).profile;
      expect(unit()?.solvedCount).toBe(index + 1);
      if (index < ids.length - 1) expect(unit()?.status).toBe('in_progress');
    }
    if (requiredMissionId) {
      profile = recordMission(profile, { missionId: 'day-5', stamp: 'wakatta' }).profile;
      expect(unit()?.status).toBe('in_progress');
      profile = recordMission(profile, { missionId: requiredMissionId, stamp: 'wakatta' }).profile;
    }
    expect(unit()?.status).toBe('mastered');
    expect(deriveCurriculumProgress(profile).masteredCount).toBe(1);
  });

  it('tracks word problem sets independently and keeps the four original steps available', () => {
    let profile = createEmptyProfile();
    const units = () => deriveCurriculumProgress(profile).categories[0].units;
    expect(units().slice(0, 4).map(unit => unit.step)).toEqual([1, 2, 3, 4]);
    const sets = units().filter(unit => unit.step === 'special' && unit.id.startsWith('words-'));
    expect(sets.map(unit => unit.id)).toEqual(['words-3', 'words-4', 'words-5', 'words-5-speed', 'words-6', 'words-6-fraction']);
    expect(sets.map(unit => unit.totalQuestions)).toEqual([10, 10, 3, 10, 3, 10]);
    expect(new Set(sets.flatMap(unit => unit.questionIds)).size).toBe(46);
    for (const [index, unit] of sets.entries()) {
      for (const [i, questionId] of unit.questionIds!.entries()) {
        profile = recordAnswer(profile, {
          questionId, area: 'day-1', band: '3-4', tags: ['calc'], correct: true, choiceCount: 3,
        }).profile;
        expect(units().find(u => u.id === unit.id)?.status).toBe(i === unit.totalQuestions - 1 ? 'mastered' : 'in_progress');
      }
      expect(deriveCurriculumProgress(profile).masteredCount).toBe(index + 1);
    }
  });

  it('lists the reading features after the word problems and masters each one only after all nine questions', () => {
    let profile = createEmptyProfile();
    const units = () => deriveCurriculumProgress(profile).categories[0].units;
    const specials = units().filter(unit => unit.step === 'special').map(unit => unit.id);
    expect(specials.slice(-2)).toEqual(['reading-story', 'reading-explain']);
    for (const [index, id] of ['reading-story', 'reading-explain'].entries()) {
      const unit = () => units().find(u => u.id === id)!;
      expect(unit().href).toBe(`/manabi-commons/ai-zemi/unit-${id}/`);
      expect(unit().questionIds).toEqual(Array.from({ length: 9 }, (_, i) => `az-${id}-${i + 1}`));
      for (const [i, questionId] of unit().questionIds!.entries()) {
        profile = recordAnswer(profile, {
          questionId, area: 'day-1', band: index === 0 ? '3-4' : '5-6', tags: ['reading'], correct: true, choiceCount: 3,
        }).profile;
        expect(unit().status).toBe(i === 8 ? 'mastered' : 'in_progress');
      }
      expect(deriveCurriculumProgress(profile).masteredCount).toBe(index + 1);
    }
  });

  it('masters the research skills feature only after every choice question and the paper mission', () => {
    let profile = createEmptyProfile();
    const unit = () => deriveCurriculumProgress(profile).categories[1].units.find(u => u.id === 'research-skills');
    expect(unit()?.step).toBe('special');
    expect(unit()?.href).toBe('/manabi-commons/ai-zemi/unit-research-skills/');
    expect(unit()?.totalQuestions).toBe(6);
    for (const questionId of unit()!.questionIds!) {
      profile = recordAnswer(profile, {
        questionId, area: 'day-2', band: '3-4', tags: ['reading'], correct: true, choiceCount: 3,
      }).profile;
    }
    expect(unit()?.status).toBe('in_progress');
    profile = recordMission(profile, { missionId: 'day-2-research-skills', stamp: 'wakatta' }).profile;
    expect(unit()?.status).toBe('mastered');
  });

  it('keeps the four world-and-future steps and adds the disaster and food news as features after them', () => {
    const units = deriveCurriculumProgress(createEmptyProfile()).categories[4].units;
    expect(units.map(unit => unit.step)).toEqual([1, 2, 3, 4, 'special', 'special']);
    expect(units.slice(4).map(unit => unit.href)).toEqual([
      '/manabi-commons/ai-zemi/unit-real-news-3/',
      '/manabi-commons/ai-zemi/unit-real-news-4/',
    ]);
  });

  it('masters the adult-mistake inquiry only after its three questions and the paper check note', () => {
    let profile = createEmptyProfile();
    const unit = () => deriveCurriculumProgress(profile).categories[3].units.find(u => u.id === 'real-adult-check');
    expect(unit()?.step).toBe('special');
    expect(unit()?.href).toBe('/manabi-commons/ai-zemi/unit-adult-check/');
    expect(unit()?.questionIds).toEqual(['az-adult-check-first', 'az-adult-check-self', 'az-adult-check-ask']);
    profile = recordMission(profile, { missionId: 'day-4-adult-check', stamp: 'wakatta' }).profile;
    expect(unit()?.status).toBe('in_progress');
    for (const questionId of unit()!.questionIds!) {
      profile = recordAnswer(profile, {
        questionId, area: 'day-4', band: '3-4', tags: ['reading'], correct: true, choiceCount: 3,
      }).profile;
    }
    expect(unit()?.status).toBe('mastered');
  });

  it('keeps the experiment notebook and paper prototype stamps independent of earlier fieldwork', () => {
    let profile = recordMission(createEmptyProfile(), { missionId: 'day-4', stamp: 'wakatta' }).profile;
    const fieldwork = () => deriveCurriculumProgress(profile).categories[3].units;
    expect(fieldwork()[2].status).toBe('not_started');
    expect(fieldwork()[3].status).toBe('not_started');
    profile = recordMission(profile, { missionId: 'day-4-step-3', stamp: 'wakatta' }).profile;
    expect(fieldwork().map((unit) => unit.status)).toEqual(['not_started', 'not_started', 'mastered', 'not_started', 'not_started']);
    profile = recordMission(profile, { missionId: 'day-4-step-4', stamp: 'wakatta' }).profile;
    expect(fieldwork().map((unit) => unit.status)).toEqual(['not_started', 'not_started', 'mastered', 'mastered', 'not_started']);
  });

  it('tracks simulator goals, separated Day 4 steps, Day 5 fact checks, legacy migrated quizzes, and Lv.2 badge upgrade via 2 mastered steps', () => {
    const d1 = new Date(2026, 11, 7, 10, 0, 0);

    // 1. Legacy v1 migrated quizzes count toward Step 1 mastery
    const legacyQuizProgress = Object.fromEntries(
      KNOWN_LEGACY_QUIZ_QUESTIONS.slice(0, 3).map((q) => [toLegacyQuizKey(q), true]),
    );
    const migrated = migrateV1ToV2({ legacyQuizProgress }).profiles.default;
    const migStep1 = deriveCurriculumProgress(migrated).categories[0].units[0];
    expect(migStep1.status).toBe('mastered');
    expect(migStep1.solvedCount).toBe(3);

    // 2. Day 3 Step 2 requires sim:juice-5day (not just day-3 reflection stamp)
    let p = createEmptyProfile();
    p = recordMission(p, { missionId: 'day-3', stamp: 'wakatta', now: d1 }).profile;
    expect(deriveCurriculumProgress(p).categories[2].units[1].status).toBe('not_started');
    p = recordSimulatorRun(p, 'juice-5day', true, d1).profile;
    expect(deriveCurriculumProgress(p).categories[2].units[1].status).toBe('mastered');

    // 3. Day 4 Step 1 and Step 2 are independently tracked
    p = recordMission(p, { missionId: 'day-4-step-1', stamp: 'wakatta', now: d1 }).profile;
    expect(deriveCurriculumProgress(p).categories[3].units[0].status).toBe('mastered');
    expect(deriveCurriculumProgress(p).categories[3].units[1].status).toBe('not_started');

    // 4. Day 5 Step 1 requires both fact checks + quiz + stamp
    p = recordAnswer(p, { questionId: 'az-d5-q1', band: '3-4', area: 'day-5', tags: ['ai-check'], correct: true, choiceCount: 3, now: d1 }).profile;
    p = recordMission(p, { missionId: 'day-5', stamp: 'wakatta', now: d1 }).profile;
    expect(deriveCurriculumProgress(p).categories[4].units[0].status).toBe('in_progress');
    p = recordAnswer(p, { questionId: 'az-d5-fact-1', band: '3-4', area: 'day-5', tags: ['ai-check'], correct: true, choiceCount: 2, now: d1 }).profile;
    p = recordAnswer(p, { questionId: 'az-d5-fact-2', band: '3-4', area: 'day-5', tags: ['ai-check'], correct: true, choiceCount: 2, now: d1 }).profile;
    expect(deriveCurriculumProgress(p).categories[4].units[0].status).toBe('mastered');

    // 5. Same-day retries do not master steps (T368); reviewing them correctly on another day upgrades Day 1 badge to Lv.2
    const day1Ids = ['az-d1-34-q1', 'az-d1-34-q2', 'az-d1-34-q3', 'az-d1-56-q1', 'az-d1-56-q2', 'az-d1-56-q3'];
    let sameDay = createEmptyProfile();
    for (const qid of day1Ids) {
      sameDay = recordAnswer(sameDay, { questionId: qid, band: '3-4', area: 'day-1', tags: ['calc'], correct: false, choiceCount: 4, now: d1 }).profile;
      sameDay = recordAnswer(sameDay, { questionId: qid, band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d1 }).profile;
    }
    sameDay = recordMission(sameDay, { missionId: 'day-1', stamp: 'wakatta', now: d1 }).profile;
    expect(deriveBadges(sameDay).find((b) => b.area === 'day-1')?.level).toBe(1);
    const d2 = new Date(2026, 11, 8, 10, 0, 0);
    for (const qid of day1Ids) {
      sameDay = recordAnswer(sameDay, { questionId: qid, band: '3-4', area: 'day-1', tags: ['calc'], correct: true, choiceCount: 4, now: d2 }).profile;
    }
    const day1Badge = deriveBadges(sameDay).find((b) => b.area === 'day-1');
    expect(day1Badge?.level).toBe(2);
    // 6. Mastering Day 5 Step 3 directly earns the Day 5 badge without marking Step 1 complete
    let directDay5 = createEmptyProfile();
    for (const qid of ['az-d5-news2-fact-1', 'az-d5-news2-fact-2', 'az-news2-design']) {
      directDay5 = recordAnswer(directDay5, { questionId: qid, band: '5-6', area: 'day-5', tags: ['news'], correct: true, choiceCount: 3, now: d1 }).profile;
    }
    directDay5 = recordMission(directDay5, { missionId: 'day-5-step-3', stamp: 'wakatta', now: d1 }).profile;
    const directDay5Progress = deriveCurriculumProgress(directDay5).categories[4];
    expect(directDay5Progress.units[0].status).toBe('not_started');
    expect(directDay5Progress.units[2].status).toBe('mastered');
    expect(deriveBadges(directDay5).find((b) => b.area === 'day-5')?.level).toBeGreaterThanOrEqual(1);
  });
});


describe('Day 3 lab models', () => {
  const town = { panels: 3, turbines: 1, capacity: 8, weather: 'sunny' } as const;

  it('uses stored surplus after sunset and counts only energy delivered for CO₂ savings', () => {
    const run = simulateEcoPowerTown(town);
    expect(run).toEqual(simulateEcoPowerTown(town));
    expect(run.periods.map(p => p.generated)).toEqual([7, 13, 4, 1]);
    expect(run.periods.map(p => p.stored)).toEqual([3, 8, 6, 2]);
    expect(run).toMatchObject({ generated: 25, demand: 20, unmet: 0, co2Saved: 20, cost: 27, cleared: true });
    const empty = simulateEcoPowerTown({ ...town, capacity: 0 });
    expect(empty).toMatchObject({ unmet: 6, co2Saved: 14, cleared: false });
  });

it('shows where every unit of electricity came from and went in each period', () => {
  const run = simulateEcoPowerTown({ ...town, capacity: 6 });
  expect(run.periods.map(p => p.fromBattery)).toEqual([0, 0, 2, 4]);
  expect(run.periods.map(p => p.toBattery)).toEqual([3, 3, 0, 0]);
  expect(run.periods.map(p => p.wasted)).toEqual([0, 5, 0, 0]);
  expect(run.periods[3]).toMatchObject({ generated: 1, demand: 5, fromBattery: 4, used: 5, unmet: 0, stored: 0 });
  expect(run.wasted).toBe(5);
  for (const plan of [town, { ...town, capacity: 0 }, { ...town, weather: 'cloudy' as const }, { panels: 6, turbines: 4, capacity: 12, weather: 'windy' as const }]) {
    for (const p of simulateEcoPowerTown(plan).periods) {
      expect(p.generated + p.fromBattery).toBe(p.used + p.toBattery + p.wasted);
      expect(p.used + p.unmet).toBe(p.demand);
    }
  }
});

  it('requires both a reliable supply and an affordable town, including on windy and cloudy days', () => {
    expect(simulateEcoPowerTown({ ...town, weather: 'cloudy' }).unmet).toBeGreaterThan(0);
    expect(simulateEcoPowerTown({ panels: 2, turbines: 2, capacity: 3, weather: 'cloudy' }).cleared).toBe(true);
    expect(simulateEcoPowerTown({ ...town, panels: 0, turbines: 2, capacity: 0, weather: 'windy' }).cleared).toBe(true);
    expect(simulateEcoPowerTown({ ...town, turbines: 3 })).toMatchObject({ unmet: 0, cleared: false });
    expect(simulateEcoPowerTown({ ...town, panels: 0, turbines: 0 })).toMatchObject({ generated: 0, unmet: 20, co2Saved: 0 });
  });

  const meadow = { grass: 30, rabbits: 6, foxes: 2, rain: 'regular' } as const;
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const everyStart = range(0, 40).flatMap(grass => range(0, 16).flatMap(rabbits => range(0, 8).map(foxes => ({ grass, rabbits, foxes }))));

  it('keeps the initial state and twenty reproducible turns, and the default island does not clear', () => {
    const run = simulateEcosystemCycles(meadow);
    expect(run).toEqual(simulateEcosystemCycles(meadow));
    expect(ECOSYSTEM_TURNS).toBe(20);
    expect(run.history).toHaveLength(21);
    expect(run.history[0]).toEqual({ grass: 30, rabbits: 6, foxes: 2 });
    // Two foxes find none of the three rabbits outside the burrow, so they leave; the rabbits then eat the grass bare.
    expect(run.history.slice(1, 7)).toEqual([
      { grass: 34, rabbits: 12, foxes: 0 },
      { grass: 28, rabbits: 24, foxes: 0 },
      { grass: 16, rabbits: 24, foxes: 0 },
      { grass: 6, rabbits: 24, foxes: 0 },
      { grass: 0, rabbits: 20, foxes: 0 },
      { grass: 0, rabbits: 14, foxes: 0 },
    ]);
    expect(run).toMatchObject({ cleared: false, survived: false, firstZero: { kind: 'foxes', turn: 1 } });
  });

  it('records what happened in each turn so the rules can be followed with whole numbers', () => {
    const run = simulateEcosystemCycles({ ...meadow, rabbits: 10, foxes: 3 });
    expect(run.history.slice(0, 6)).toEqual([
      { grass: 30, rabbits: 10, foxes: 3 },
      { grass: 30, rabbits: 16, foxes: 4 },
      { grass: 24, rabbits: 20, foxes: 8 },
      { grass: 18, rabbits: 8, foxes: 16 },
      { grass: 24, rabbits: 6, foxes: 10 },
      { grass: 32, rabbits: 6, foxes: 6 },
    ]);
    expect(run.steps).toHaveLength(20);
    // Turn 1: grass grows to the 40-plot limit, 10 rabbits eat 10 plots, 3 foxes × 7 rabbits outside ÷ 8 = 2 caught.
    expect(run.steps[0]).toEqual({ grown: 10, eatenGrass: 10, hungryRabbits: 0, caught: 2, rabbitBabies: 8, hungryFoxes: 1, foxBabies: 2 });
    expect(run).toMatchObject({ cleared: true, survived: true, changed: true, firstZero: null });
  });

  it('regrows grass from roots and seeds even after it was eaten bare, up to 40 plots', () => {
    const empty = { grass: 0, rabbits: 0, foxes: 0 };
    expect(simulateEcosystemCycles({ ...empty, rain: 'regular' }).history.slice(1, 5).map(s => s.grass)).toEqual([14, 28, 40, 40]);
    expect(simulateEcosystemCycles({ ...empty, rain: 'dry' }).history.slice(1, 6).map(s => s.grass)).toEqual([8, 16, 24, 32, 40]);
  });

  it('never creates animals from an extinct population', () => {
    expect(simulateEcosystemCycles({ ...meadow, foxes: 0 }).history.every(s => s.foxes === 0)).toBe(true);
    expect(simulateEcosystemCycles({ ...meadow, rabbits: 0 }).history.slice(1).every(s => s.rabbits === 0 && s.foxes === 0)).toBe(true);
  });

  it('lets too many foxes for the rabbits starve out', () => {
    const run = simulateEcosystemCycles({ grass: 30, rabbits: 4, foxes: 8, rain: 'regular' });
    expect(run.cleared).toBe(false);
    expect(run.firstZero?.kind).toBe('foxes');
  });

  it('shows the food chain under little rain: grass runs out first, then the foxes disappear', () => {
    const start = { grass: 30, rabbits: 10, foxes: 3 };
    expect(simulateEcosystemCycles({ ...start, rain: 'regular' }).cleared).toBe(true);
    const dry = simulateEcosystemCycles({ ...start, rain: 'dry' });
    expect(dry.history[9]).toEqual({ grass: 0, rabbits: 3, foxes: 16 });
    expect(dry.history[10]).toEqual({ grass: 5, rabbits: 6, foxes: 0 });
    expect(dry).toMatchObject({ cleared: false, firstZero: { kind: 'grass', turn: 9 } });
  });

  it('clears only runs where all three last and both animals rise and fall, and never a slow extinction', () => {
    for (const rain of ['regular', 'dry'] as const) {
      let clearedCount = 0;
      for (const start of everyStart) {
        const run = simulateEcosystemCycles({ ...start, rain });
        if (!run.cleared) continue;
        clearedCount++;
        const rabbits = run.history.map(s => s.rabbits);
        const foxes = run.history.map(s => s.foxes);
        expect(new Set(rabbits).size).toBeGreaterThan(1);
        expect(new Set(foxes).size).toBeGreaterThan(1);
        expect(simulateEcosystemCycles({ ...start, rain }, 200).survived).toBe(true);
      }
      expect(clearedCount).toBeGreaterThan(everyStart.length / 10);
    }
  });

  it('always shows foxes increasing the turn after the rabbits are at their highest in a cleared run', () => {
    // The reflection quiz az-sim-eco-balance-q2 relies on this.
    for (const rain of ['regular', 'dry'] as const) {
      for (const start of everyStart) {
        const run = simulateEcosystemCycles({ ...start, rain });
        if (!run.cleared) continue;
        const rabbits = run.history.map(s => s.rabbits);
        const most = Math.max(...rabbits);
        rabbits.forEach((count, turn) => {
          if (count === most && turn < ECOSYSTEM_TURNS) {
            expect(run.history[turn + 1].foxes).toBeGreaterThan(run.history[turn].foxes);
          }
        });
      }
    }
  });

  it.each([
    ['eco-power', 'az-sim-eco-q1', 'sim-3'],
    ['ecosystem', 'az-sim-eco-balance-q1', 'sim-4'],
    ['garden', 'az-sim-garden-q1', 'sim-garden'],
    ['lever', 'az-sim-lever-q1', 'sim-lever'],
    ['town-systems', 'az-sim-town-q1', 'sim-town-systems'],
  ])('requires a successful %s experiment and its own quiz', (lab, questionId, unitId) => {
    let profile = recordSimulatorRun(createEmptyProfile(), lab, false).profile;
    const unit = () => deriveCurriculumProgress(profile).categories[2].units.find(u => u.id === unitId);
    expect(unit()?.status).toBe('in_progress');
    profile = recordAnswer(profile, { questionId, area: 'day-3', band: '3-4', tags: ['system'], correct: true, choiceCount: 3 }).profile;
    expect(unit()?.status).toBe('in_progress');
    profile = recordSimulatorRun(profile, lab, true).profile;
    expect(unit()?.status).toBe('mastered');
    expect(deriveCurriculumProgress(profile).masteredCount).toBe(1);
  });

  it('requires the pattern experiment and both of its quizzes', () => {
    const unit = (p: ReturnType<typeof createEmptyProfile>) =>
      deriveCurriculumProgress(p).categories[2].units.find(u => u.id === 'sim-pattern');
    let profile = recordSimulatorRun(createEmptyProfile(), 'pattern', true).profile;
    const answer = (questionId: string) => {
      profile = recordAnswer(profile, { questionId, area: 'day-3', band: '3-4', tags: ['system'], correct: true, choiceCount: 3 }).profile;
    };
    answer('az-sim-pattern-q1');
    expect(unit(profile)?.status).toBe('in_progress');
    answer('az-sim-pattern-q2');
    expect(unit(profile)?.status).toBe('mastered');
  });
});

describe('geometry and balance simulations', () => {
  it('compares area with a fixed 20 m fence and accepts only the largest garden', () => {
    expect(simulateGarden(2, 8)).toEqual({ perimeter: 20, area: 16, cleared: false });
    expect(simulateGarden(8, 2)).toEqual(simulateGarden(2, 8));
    expect(simulateGarden(6, 6)).toEqual({ perimeter: 24, area: 36, cleared: false });
    expect(simulateGarden(5, 5)).toEqual({ perimeter: 20, area: 25, cleared: true });
  });

  it('compares turns around the pivot and rewards balancing with fewer weights', () => {
    expect(simulateLever(2, 2)).toMatchObject({ down: 'left', cleared: false });
    expect(simulateLever(2, 4)).toMatchObject({ down: 'right', cleared: false });
    expect(simulateLever(3, 2)).toMatchObject({ down: 'level', cleared: false });
    for (const [weights, arm] of [[1, 6], [2, 3]]) {
      expect(simulateLever(weights, arm)).toEqual({ left: 6, right: 6, down: 'level', cleared: true });
    }
  });
});

describe('Manapiko growth', () => {
  const attempt = {
    questionId: 'az-spark-34-1', band: '3-4', area: 'spark',
    correct: false, choiceCount: 3, now: new Date(2026, 11, 14),
  } as const;

  it('counts trying each problem once, even on a miss, and never decays with time', () => {
    const initial = createEmptyProfile();
    expect(deriveManapikoGrowth(initial)).toMatchObject({ stage: 1, stars: 0 });
    const started = recordAnswer(initial, { ...attempt, tags: [] }).profile;
    expect(deriveManapikoGrowth(started)).toMatchObject({ stage: 2, stars: 1 });
    const retried = recordAnswer(started, { ...attempt, tags: [], correct: true }).profile;
    expect(deriveManapikoGrowth(settleWeeks(retried, new Date(2027, 2, 1))))
      .toEqual(deriveManapikoGrowth(started));
  });

  it('rewards each mastered unit once, survives backup and stays local to the learner', () => {
    const store = createEmptyStore();
    let p = store.profiles.default;
    for (let i = 0; i < 3; i++) {
      p = recordAnswer(p, { ...attempt, tags: [], questionId: 'new-' + i }).profile;
    }
    expect(deriveManapikoGrowth(p).stars).toBe(3);
    p = recordSimulatorRun(p, 'juice-5day', true).profile;
    store.profiles.default = recordSimulatorRun(p, 'juice-5day', true).profile;
    expect(deriveManapikoGrowth(store.profiles.default)).toMatchObject({ stage: 3, stars: 5 });
    const restored = decodeBackup(encodeBackup(store));
    if (!restored.ok) throw new Error(restored.error);
    expect(deriveManapikoGrowth(restored.store.profiles.default)).toEqual(deriveManapikoGrowth(p));
    expect(deriveManapikoGrowth(createEmptyProfile('second')).stars).toBe(0);
    for (let i = 0; i < 60; i++) {
      p = recordAnswer(p, { ...attempt, tags: [], questionId: 'new-' + i }).profile;
    }
    expect(deriveManapikoGrowth(p)).toMatchObject({ stage: 5, next: null });
  });
});

describe('mastery rule: first-try correct or a correct review on another day', () => {
  const base = { band: '3-4', area: 'day-1', tags: ['calc'], choiceCount: 3 } as const;
  const day1 = new Date(2026, 11, 7, 10, 0, 0);
  const day2 = new Date(2026, 11, 8, 10, 0, 0);

  it('does not master a question that was retried until correct on the same day', () => {
    let p = createEmptyProfile();
    p = recordAnswer(p, { ...base, questionId: 'az-words-3-1', correct: false, now: day1 }).profile;
    p = recordAnswer(p, { ...base, questionId: 'az-words-3-1', correct: true, now: day1 }).profile;
    expect(hasSolvedQuestion(p, 'az-words-3-1')).toBe(false);
    // It is offered for review the next day, and a correct review there masters it.
    expect(deriveReviewQueue(p, day2).some((q) => q.questionId === 'az-words-3-1')).toBe(true);
    p = recordAnswer(p, { ...base, questionId: 'az-words-3-1', correct: true, now: day2 }).profile;
    expect(hasSolvedQuestion(p, 'az-words-3-1')).toBe(true);
  });

  it('masters a first-try correct answer and a correct answer on a later day after a wrong one', () => {
    let p = createEmptyProfile();
    p = recordAnswer(p, { ...base, questionId: 'az-words-3-2', correct: true, now: day1 }).profile;
    expect(hasSolvedQuestion(p, 'az-words-3-2')).toBe(true);
    p = recordAnswer(p, { ...base, questionId: 'az-words-3-3', correct: false, now: day1 }).profile;
    expect(hasSolvedQuestion(p, 'az-words-3-3')).toBe(false);
    p = recordAnswer(p, { ...base, questionId: 'az-words-3-3', correct: true, now: day2 }).profile;
    expect(hasSolvedQuestion(p, 'az-words-3-3')).toBe(true);
  });

  it('keeps a unit in progress until every same-day retry is reviewed on another day', () => {
    let p = createEmptyProfile();
    const unit = () => deriveCurriculumProgress(p).categories[0].units[0];
    p = recordAnswer(p, { ...base, questionId: 'az-d1-34-q1', correct: true, now: day1 }).profile;
    p = recordAnswer(p, { ...base, questionId: 'az-d1-34-q2', correct: true, now: day1 }).profile;
    p = recordAnswer(p, { ...base, questionId: 'az-d1-34-q3', correct: false, now: day1 }).profile;
    p = recordAnswer(p, { ...base, questionId: 'az-d1-34-q3', correct: true, now: day1 }).profile;
    expect(unit().status).toBe('in_progress');
    expect(unit().nextQuestionId).toBe('az-d1-34-q3');
    p = recordAnswer(p, { ...base, questionId: 'az-d1-34-q3', correct: true, now: day2 }).profile;
    expect(unit().status).toBe('mastered');
  });

  it('keeps legacy migrated answers counted as solved', () => {
    const store = migrateV1ToV2({ legacyQuizProgress: { [toLegacyQuizKey(KNOWN_LEGACY_QUIZ_QUESTIONS[0])]: true } });
    const profile = store.profiles.default;
    const legacyIds = Object.keys(profile.questions);
    expect(legacyIds.length).toBeGreaterThan(0);
    expect(Object.values(profile.questions).every((q) => q.firstResult === 'unknown' && q.lifetimeRewardClaimed)).toBe(true);
    expect(deriveCurriculumProgress(profile).categories[0].units[0].solvedCount).toBeGreaterThan(0);
  });
});

describe('review queue spacing 1 -> 3 -> 7 -> 14 days (T361)', () => {
  const base = { band: '3-4', area: 'day-1', tags: ['calc'], choiceCount: 3, questionId: 'az-words-3-1' } as const;
  const at = (day: number) => new Date(2026, 11, day, 10, 0, 0);
  const queued = (p: ReturnType<typeof createEmptyProfile>, day: number) =>
    deriveReviewQueue(p, at(day)).some((q) => q.questionId === base.questionId);

  it('offers a review 1, 3, 7 and then 14 days after each correct answer', () => {
    let p = recordAnswer(createEmptyProfile(), { ...base, correct: true, now: at(1) }).profile;
    expect(queued(p, 1)).toBe(false);
    expect(queued(p, 2)).toBe(true);
    p = recordAnswer(p, { ...base, correct: true, now: at(2) }).profile;
    expect([3, 4].map((d) => queued(p, d))).toEqual([false, false]);
    expect(queued(p, 5)).toBe(true);
    p = recordAnswer(p, { ...base, correct: true, now: at(5) }).profile;
    expect(queued(p, 11)).toBe(false);
    expect(queued(p, 12)).toBe(true);
    p = recordAnswer(p, { ...base, correct: true, now: at(12) }).profile;
    expect(queued(p, 25)).toBe(false);
    expect(queued(p, 26)).toBe(true);
    expect(p.questions[base.questionId]).toMatchObject({ reviewStep: 4, nextReviewAt: '2026-12-26' });
  });

  it('brings the question back the next day after a wrong review', () => {
    let p = recordAnswer(createEmptyProfile(), { ...base, correct: true, now: at(1) }).profile;
    p = recordAnswer(p, { ...base, correct: true, now: at(2) }).profile;
    p = recordAnswer(p, { ...base, correct: false, now: at(5) }).profile;
    // It stays on today's list so the child can try again, and comes back tomorrow either way.
    expect(queued(p, 5)).toBe(true);
    expect(queued(p, 6)).toBe(true);
    const retried = recordAnswer(p, { ...base, correct: true, now: at(5) }).profile;
    expect(queued(retried, 5)).toBe(false);
    expect(queued(retried, 6)).toBe(true);
    p = recordAnswer(p, { ...base, correct: true, now: at(6) }).profile;
    expect(queued(p, 7)).toBe(true);
  });

  it('keeps the schedule through save and load', () => {
    const store = createEmptyStore();
    store.profiles.default = recordAnswer(store.profiles.default, { ...base, correct: true, now: at(1) }).profile;
    const { store: loaded } = normalizeStore(JSON.parse(JSON.stringify(store)));
    expect(loaded.profiles.default.questions[base.questionId]).toMatchObject({
      reviewStep: 1, nextReviewAt: '2026-12-02', lastAnsweredAt: '2026-12-01',
    });
  });
});
