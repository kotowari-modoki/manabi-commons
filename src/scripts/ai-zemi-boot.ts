// ABOUTME: Bundled client runtime for AI-Zemi v2 pages (storage, Manapiko chat, celebration FX, widgets).
// ABOUTME: Uses pure logic from ai-zemi-core.ts; strictly localStorage-only with zero external network calls.

import {
  collectResetQuizKeys,
  createEmptyStore,
  decodeBackup,
  deriveBadges,
  deriveStreakSummary,
  encodeBackup,
  getActiveProfile,
  migrateV1ToV2,
  MISSION_AREAS,
  normalizeStore,
  recordAnswer,
  recordMission,
  recordSimulatorRun,
  settleWeeks,
  STORAGE_KEYS,
  withActiveProfile,
  type AiZemiProfileV2,
  type AiZemiStoreV2,
  type GradeBand,
  type StampId,
  type ThemeId,
} from './ai-zemi-core';

type ManapikoMood = 'normal' | 'happy' | 'spark' | 'surprised' | 'cheer';

const STAMP_LABELS: Record<StampId, string> = {
  wakatta: '💡 わかった！',
  omoshiroi: '✨ おもしろかった！',
  shirabetai: '🔎 もっと調べたい',
};

const AREA_TITLES: Record<string, string> = {
  'day-1': 'Day 1：基礎学力ミッション（暗号をとけ！）',
  'day-2': 'Day 2：AI探偵団（まちがいをさがせ！）',
  'day-3': 'Day 3：ワールドシミュレーター（ジューススタンド経営ラボ）',
  'day-4': 'Day 4：リアルワールドミッション（身近なふしぎ調査）',
  'day-5': 'Day 5：こども未来新聞（AIのしくみと未来）',
};

interface SparkQuestion {
  id: string;
  tag: string;
  tags: string[];
  q: string;
  choices: string[];
  answer: number;
  hint: string;
  explain: string;
}

const SPARK_QUESTIONS: SparkQuestion[] = [
  {
    id: 'az-spark-1',
    tag: 'ひらめき算数',
    tags: ['calc'],
    q: '100円のジュースを2本買って、500円玉を出しました。おつりはいくら？',
    choices: ['200円', '300円', '400円'],
    answer: 1,
    hint: 'まず 100円が2本でいくらになるかを考えてみよう！',
    explain: '100 × 2 ＝ 200円。500 − 200 ＝ 300円！買い物でもすぐ使える計算だね。',
  },
  {
    id: 'az-spark-2',
    tag: 'AIリテラシー',
    tags: ['ai-check'],
    q: 'AIが「月のうさぎは毎月1回パーティーを開く」と答えたよ。どうする？',
    choices: ['AIが言ったから信じる', 'お話（フィクション）か事実か確かめる', '友だちにそのまま広める'],
    answer: 1,
    hint: 'AIの答えには、作り話がまざることがあるよ。探偵ならどうするかな？',
    explain: 'AIはお話と事実をまぜて答えることがあるよ。図鑑や科学の本で確かめるのが探偵のワザ！',
  },
  {
    id: 'az-spark-3',
    tag: 'システム思考',
    tags: ['system'],
    q: '暑い日に冷たいレモネード屋さんを開くよ。いちばん起こりやすいのは？',
    choices: ['買いたい人がふえて早く売り切れる', '買いたい人が0人になる', '氷がぜったいに溶けない'],
    answer: 0,
    hint: '自分が暑い日に外を歩いているとき、冷たい飲みものを買いたくなるかな？',
    explain: '気温が上がると冷たい飲みものの需要（買いたい人）がふえるよ。Day 3 のラボで実験してみよう！',
  },
];

const MANAPIKO_TIPS = [
  'きょうも会えてうれしいな！気になる研究棟をのぞいてみよう。',
  'まちがえてもぜんぜん大丈夫！やり直してわかったら、それが一番のパワーだよ。',
  'おやすみしても大丈夫。じぶんのペースで、週にすこしずつ続けようね。',
  '豆ちしき：AIはときどき「もっともらしいウソ」を言うよ。本や図鑑でたしかめると安心！',
  'Day 3 のジュース屋さんは、実験のまえに「予想」をしてから動かすと発見がふえるよ！',
];

let storageWarningShown = false;
let unknownFutureVersion = false;
let manapikoTapIndex = 0;
let toastTimer: number | null = null;

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    showStorageWarning();
    return false;
  }
}

function safeRemove(key: string): boolean {
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function showStorageWarning(): void {
  if (storageWarningShown) return;
  storageWarningShown = true;
  document.querySelectorAll<HTMLElement>('[data-az-storage-warning]').forEach((el) => {
    el.hidden = false;
    el.textContent =
      '※ このブラウザ設定ではきろくを保存できませんが、教材やクイズはそのまま使えます。';
  });
}

function readV1Snapshot(): {
  hasAny: boolean;
  snapshot: Parameters<typeof migrateV1ToV2>[0];
} {
  const gradeBand = safeGet(STORAGE_KEYS.v1GradeBand);
  const theme = safeGet(STORAGE_KEYS.v1Theme);
  const rawProgress = safeGet(STORAGE_KEYS.v1Progress);
  const rawQuizKeys = safeGet(STORAGE_KEYS.v1QuizKeys);
  const rawSharedQuiz = safeGet(STORAGE_KEYS.sharedQuizProgress);

  let progress: Record<string, { completed?: boolean; stamp?: string; date?: string }> | null = null;
  if (rawProgress) {
    try {
      progress = JSON.parse(rawProgress);
    } catch {
      progress = null;
    }
  }
  let quizKeys: string[] | null = null;
  if (rawQuizKeys) {
    try {
      quizKeys = JSON.parse(rawQuizKeys);
    } catch {
      quizKeys = null;
    }
  }
  let legacyQuizProgress: Record<string, boolean> | null = null;
  if (rawSharedQuiz) {
    try {
      legacyQuizProgress = JSON.parse(rawSharedQuiz);
    } catch {
      legacyQuizProgress = null;
    }
  }

  const hasAny = Boolean(gradeBand || theme || rawProgress || rawQuizKeys);
  return {
    hasAny,
    snapshot: { gradeBand, theme, progress, quizKeys, legacyQuizProgress },
  };
}

function loadStore(): AiZemiStoreV2 {
  const raw = safeGet(STORAGE_KEYS.storeV2);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const { store, unknownVersion, repaired } = normalizeStore(parsed);
      if (unknownVersion) {
        unknownFutureVersion = true;
        return store;
      }
      const active = getActiveProfile(store);
      const settled = settleWeeks(active);
      const nextStore = withActiveProfile(store, settled);
      if (repaired || settled !== active) {
        safeSet(STORAGE_KEYS.storeV2, JSON.stringify(nextStore));
      }
      return nextStore;
    } catch {
      // Preserve corrupted raw string before initializing a fresh store.
      safeSet(STORAGE_KEYS.storeV2Backup, raw);
      const fresh = createEmptyStore();
      safeSet(STORAGE_KEYS.storeV2, JSON.stringify(fresh));
      return fresh;
    }
  }

  if (safeGet(STORAGE_KEYS.v1Migrated) !== '1') {
    const { hasAny, snapshot } = readV1Snapshot();
    if (hasAny) {
      const migrated = migrateV1ToV2(snapshot);
      if (safeSet(STORAGE_KEYS.storeV2, JSON.stringify(migrated))) {
        safeSet(STORAGE_KEYS.v1Migrated, '1');
      }
      return migrated;
    }
  }

  return createEmptyStore();
}

function updateProfile(
  updater: (profile: AiZemiProfileV2) => AiZemiProfileV2,
): { ok: boolean; store: AiZemiStoreV2; profile: AiZemiProfileV2 } {
  const currentStore = loadStore();
  const currentProfile = getActiveProfile(currentStore);
  const nextProfile = updater(currentProfile);
  const nextStore = withActiveProfile(currentStore, nextProfile);
  if (unknownFutureVersion) {
    return { ok: false, store: currentStore, profile: currentProfile };
  }
  const ok = safeSet(STORAGE_KEYS.storeV2, JSON.stringify(nextStore));
  return { ok, store: ok ? nextStore : currentStore, profile: ok ? nextProfile : currentProfile };
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function launchConfetti(): void {
  if (prefersReducedMotion()) return;
  const layer = document.createElement('div');
  layer.className = 'az-confetti-layer';
  layer.setAttribute('aria-hidden', 'true');
  const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6'];
  for (let i = 0; i < 24; i += 1) {
    const piece = document.createElement('span');
    piece.className = 'az-confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.backgroundColor = colors[i % colors.length];
    piece.style.animationDelay = `${(Math.random() * 0.35).toFixed(2)}s`;
    piece.style.setProperty('--az-drift', `${Math.round((Math.random() - 0.5) * 140)}px`);
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1700);
}

function showToast(message: string, options: { celebrate?: boolean } = {}): void {
  let toast = document.querySelector<HTMLElement>('.az-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'az-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('az-toast--visible');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast?.classList.remove('az-toast--visible');
  }, 5200);

  if (options.celebrate) {
    launchConfetti();
  }
}

function renderManapikoFace(mood: ManapikoMood): void {
  const faceSvg: Record<ManapikoMood, string> = {
    normal: `
      <circle cx="25" cy="30" r="3.6" fill="#fef08a"/>
      <circle cx="39" cy="30" r="3.6" fill="#fef08a"/>
      <circle cx="26" cy="29" r="1.2" fill="#0f172a"/>
      <circle cx="40" cy="29" r="1.2" fill="#0f172a"/>
      <circle cx="20" cy="35" r="2.2" fill="#fda4af" opacity="0.7"/>
      <circle cx="44" cy="35" r="2.2" fill="#fda4af" opacity="0.7"/>
      <path d="M27 38 Q32 42 37 38" stroke="#5eead4" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    `,
    happy: `
      <path d="M21 30 Q25 25 29 30" stroke="#fef08a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <path d="M35 30 Q39 25 43 30" stroke="#fef08a" stroke-width="2.8" stroke-linecap="round" fill="none"/>
      <circle cx="20" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <circle cx="44" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <path d="M26 37 Q32 44 38 37" stroke="#5eead4" stroke-width="2.8" stroke-linecap="round" fill="none"/>
    `,
    spark: `
      <polygon points="25,25 26.8,29 31,30 26.8,31.2 25,35 23.2,31.2 19,30 23.2,29" fill="#fde047"/>
      <polygon points="39,25 40.8,29 45,30 40.8,31.2 39,35 37.2,31.2 33,30 37.2,29" fill="#fde047"/>
      <path d="M27 39 Q32 43 37 39" stroke="#5eead4" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    `,
    surprised: `
      <circle cx="25" cy="30" r="4" fill="#fef08a"/>
      <circle cx="39" cy="30" r="4" fill="#fef08a"/>
      <circle cx="32" cy="39" r="3" fill="#5eead4"/>
    `,
    cheer: `
      <circle cx="25" cy="29" r="3.6" fill="#fef08a"/>
      <circle cx="39" cy="29" r="3.6" fill="#fef08a"/>
      <circle cx="20" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <circle cx="44" cy="35" r="2.6" fill="#fda4af" opacity="0.85"/>
      <path d="M25 37 Q32 44 39 37" stroke="#fde047" stroke-width="2.8" stroke-linecap="round" fill="none"/>
    `,
  };

  document.querySelectorAll<SVGElement>('[data-az-manapiko-face]').forEach((g) => {
    g.innerHTML = faceSvg[mood] ?? faceSvg.normal;
  });
}

function getManapikoStatusMessage(profile: AiZemiProfileV2): { text: string; mood: ManapikoMood } {
  const badges = deriveBadges(profile);
  const unlocked = badges.filter((b) => b.level >= 1).length;
  const streak = deriveStreakSummary(profile);
  const isLower = profile.settings.gradeBand === '3-4';

  if (unlocked === 0) {
    return {
      mood: 'normal',
      text: isLower
        ? 'こんにちは、まなピコだよ！きになるけんきゅうとうをタップして、きょうのじっけんをえらぼう！'
        : 'ようこそ探検基地へ！まなピコだよ。気になる研究棟をタップして、きょうの実験をえらぼう。',
    };
  }
  if (unlocked === MISSION_AREAS.length) {
    return {
      mood: 'spark',
      text: 'すごい！5つのエリアをぜんぶ探検したよ！ちがう日にまた挑戦すると、バッジが Lv.2 にレベルアップするよ！',
    };
  }
  if (streak.achievedThisWeek) {
    return {
      mood: 'happy',
      text: `今週は ${streak.activeDaysThisWeek}日 とりくめたね！もう目標クリアだよ。すきな実験をのんびり楽しもう！`,
    };
  }
  return {
    mood: 'cheer',
    text: `いま ${unlocked}つのバッジが光ってるよ！今週は ${streak.activeDaysThisWeek}日 とりくめたね。つぎはどの研究棟にする？`,
  };
}

function applyTheme(theme: ThemeId): void {
  document.querySelectorAll<HTMLElement>('.az-shell').forEach((shell) => {
    shell.setAttribute('data-az-theme', theme);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-az-theme-btn]').forEach((btn) => {
    const active = btn.getAttribute('data-az-theme-btn') === theme;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.classList.toggle('az-theme-btn--active', active);
  });
}

function applyGradeBand(band: GradeBand): void {
  document.querySelectorAll<HTMLButtonElement>('[data-az-grade-btn]').forEach((btn) => {
    const active = btn.getAttribute('data-az-grade-btn') === band;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.classList.toggle('az-grade-btn--active', active);
  });
  document.querySelectorAll<HTMLElement>('[data-az-band]').forEach((el) => {
    const target = el.getAttribute('data-az-band');
    el.hidden = !(target === band || target === 'all');
  });
  document.querySelectorAll<HTMLElement>('[data-az-band-label]').forEach((el) => {
    el.textContent = band === '3-4' ? '3〜4年生（たんけん）' : '5〜6年生（けんきゅう）';
  });
}

function renderAll(profile: AiZemiProfileV2): void {
  applyTheme(profile.settings.theme);
  applyGradeBand(profile.settings.gradeBand);

  const badges = deriveBadges(profile);
  const badgeMap = new Map(badges.map((b) => [b.area, b]));
  const completedCount = badges.filter((b) => b.level >= 1).length;
  const streak = deriveStreakSummary(profile);
  const isLower = profile.settings.gradeBand === '3-4';

  document.querySelectorAll<HTMLElement>('[data-az-progress-count]').forEach((el) => {
    el.textContent = `${completedCount} / ${MISSION_AREAS.length}`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-progress-bar]').forEach((el) => {
    el.style.width = `${Math.round((completedCount / MISSION_AREAS.length) * 100)}%`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-xp-total]').forEach((el) => {
    el.textContent = `${profile.points.totalEarned} XP`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-week-days]').forEach((el) => {
    el.textContent = `${streak.activeDaysThisWeek} / ${streak.goalDays}日`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-week-streak]').forEach((el) => {
    el.textContent = `${streak.consecutiveWeeks}週`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-rest-tickets]').forEach((el) => {
    el.textContent = `${streak.restTickets}枚`;
  });

  const statusMsg = getManapikoStatusMessage(profile);
  document.querySelectorAll<HTMLElement>('[data-az-labot-msg]').forEach((el) => {
    if (el.dataset.azCustomTalk !== 'true') {
      el.textContent = statusMsg.text;
    }
  });
  renderManapikoFace(statusMsg.mood);

  document.querySelectorAll<HTMLElement>('[data-az-map-node]').forEach((node) => {
    const id = node.getAttribute('data-az-map-node');
    const b = id ? badgeMap.get(id) : undefined;
    const done = Boolean(b && b.level >= 1);
    node.classList.toggle('az-map-node--done', done);
    const stateEl = node.querySelector<HTMLElement>('[data-az-map-state]');
    if (stateEl) {
      stateEl.textContent = done ? `★ Lv.${b?.level}` : 'GO →';
    }
  });

  document.querySelectorAll<HTMLElement>('[data-az-badge]').forEach((badgeEl) => {
    const id = badgeEl.getAttribute('data-az-badge');
    const b = id ? badgeMap.get(id) : undefined;
    const level = b?.level ?? 0;
    const done = level >= 1;
    badgeEl.classList.toggle('az-badge--unlocked', done);
    badgeEl.classList.toggle('az-badge--lv2', level >= 2);
    badgeEl.setAttribute('data-unlocked', done ? 'true' : 'false');
    badgeEl.setAttribute('data-level', String(level));
    const statusEl = badgeEl.querySelector<HTMLElement>('[data-az-badge-state]');
    if (statusEl) {
      if (level >= 2) {
        statusEl.textContent = isLower ? '★★ Lv.2 パワーアップ！' : '★★ Lv.2 シルバー';
      } else if (level === 1) {
        statusEl.textContent = isLower ? '★ Lv.1 ゲット！' : '★ Lv.1 獲得ずみ';
      } else {
        statusEl.textContent = isLower ? '○ これから' : '○ 未獲得';
      }
    }
  });

  document.querySelectorAll<HTMLElement>('[data-az-mission-card]').forEach((card) => {
    const id = card.getAttribute('data-az-mission-card');
    const badge = card.querySelector<HTMLElement>('[data-az-mission-status]');
    const entry = id ? profile.missions[id] : undefined;
    const b = id ? badgeMap.get(id) : undefined;
    if (entry && b && b.level >= 1) {
      card.classList.add('az-card--done');
      if (badge) {
        const stampLabel = entry.stamp ? STAMP_LABELS[entry.stamp] : '✅ 完了';
        badge.textContent = `✓ Lv.${b.level}（${stampLabel}）`;
        badge.classList.add('az-status--done');
      }
    } else {
      card.classList.remove('az-card--done');
      if (badge) {
        badge.textContent = '○ まだ挑戦していないよ';
        badge.classList.remove('az-status--done');
      }
    }
  });

  document.querySelectorAll<HTMLElement>('[data-az-log-list]').forEach((list) => {
    list.textContent = '';
    const completedAreas = MISSION_AREAS.filter((id) => {
      const m = profile.missions[id];
      return Boolean(m && (m.completedAt || m.legacyRecordedAt));
    });
    if (completedAreas.length === 0) {
      const li = document.createElement('li');
      li.className = 'az-log-empty';
      li.textContent = 'まだ記録はありません。気になったミッションから1つひらいてみよう！';
      list.appendChild(li);
      return;
    }
    completedAreas.forEach((id) => {
      const entry = profile.missions[id];
      const b = badgeMap.get(id);
      const li = document.createElement('li');
      li.className = 'az-log-item';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'az-log-title';
      titleSpan.textContent = AREA_TITLES[id] ?? id;
      const metaSpan = document.createElement('span');
      metaSpan.className = 'az-log-meta';
      const stampLabel = entry.stamp ? STAMP_LABELS[entry.stamp] : '✅ クリア';
      const dateText =
        entry.completedDates[entry.completedDates.length - 1] ??
        entry.completedAt ??
        entry.legacyRecordedAt ??
        '';
      metaSpan.textContent = `Lv.${b?.level ?? 1}・${stampLabel}${dateText ? `・${dateText}` : ''}`;
      li.append(titleSpan, metaSpan);
      list.appendChild(li);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-az-complete-box]').forEach((box) => {
    const id = box.getAttribute('data-az-complete-box');
    const statusEl = box.querySelector<HTMLElement>('[data-az-complete-status]');
    const entry = id ? profile.missions[id] : undefined;
    const b = id ? badgeMap.get(id) : undefined;
    if (statusEl) {
      if (entry && b && b.level >= 1) {
        const stampLabel = entry.stamp ? STAMP_LABELS[entry.stamp] : '✅ クリア';
        const dateText =
          entry.completedDates[entry.completedDates.length - 1] ??
          entry.completedAt ??
          entry.legacyRecordedAt ??
          '';
        statusEl.textContent = `✓ きろく済み（Lv.${b.level}・${stampLabel}${dateText ? `・${dateText}` : ''}）`;
        statusEl.classList.add('az-complete-status--done');
      } else {
        statusEl.textContent = 'スタンプを1つえらんで、きろくに残そう！';
        statusEl.classList.remove('az-complete-status--done');
      }
    }
    box.querySelectorAll<HTMLButtonElement>('[data-az-stamp-btn]').forEach((btn) => {
      const stamp = btn.getAttribute('data-az-stamp-btn');
      const selected = Boolean(entry && entry.stamp === stamp);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
      btn.classList.toggle('az-stamp-btn--selected', selected);
    });
  });
}

function initControls(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-az-theme-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-az-theme-btn') as ThemeId | null;
      if (!target) return;
      const { profile } = updateProfile((p) => ({
        ...p,
        settings: { ...p.settings, theme: target },
      }));
      renderAll(profile);
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-grade-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-az-grade-btn') as GradeBand | null;
      if (!target) return;
      const { profile } = updateProfile((p) => ({
        ...p,
        settings: { ...p.settings, gradeBand: target },
      }));
      renderAll(profile);
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-manapiko-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const profile = getActiveProfile(loadStore());
      const streak = deriveStreakSummary(profile);
      const dynamicLines = [
        ...MANAPIKO_TIPS,
        `いまのたんけん経験値は ${profile.points.totalEarned} XP だよ！`,
        `おやすみチケットは ${streak.restTickets}枚 もっているよ。休みたいときは休んでOK！`,
      ];
      const msg = dynamicLines[manapikoTapIndex % dynamicLines.length];
      manapikoTapIndex += 1;
      const moods: ManapikoMood[] = ['happy', 'spark', 'cheer', 'surprised', 'normal'];
      renderManapikoFace(moods[manapikoTapIndex % moods.length]);
      document.querySelectorAll<HTMLElement>('[data-az-labot-msg]').forEach((el) => {
        el.dataset.azCustomTalk = 'true';
        el.textContent = msg;
      });
      btn.classList.remove('az-manapiko-bounce');
      void btn.offsetWidth;
      btn.classList.add('az-manapiko-bounce');
    });
  });
}

function initCompletionAndReset(): void {
  document.querySelectorAll<HTMLElement>('[data-az-complete-box]').forEach((box) => {
    const id = box.getAttribute('data-az-complete-box');
    box.querySelectorAll<HTMLButtonElement>('[data-az-stamp-btn]').forEach((btn) => {
      if (btn.dataset.azBound === 'true') return;
      btn.dataset.azBound = 'true';
      btn.addEventListener('click', () => {
        const stamp = btn.getAttribute('data-az-stamp-btn') as StampId | null;
        if (!id || !stamp) return;
        let missionRes: ReturnType<typeof recordMission> | null = null;
        const { ok, profile } = updateProfile((p) => {
          missionRes = recordMission(p, { missionId: id, stamp });
          return missionRes.profile;
        });
        renderAll(profile);
        if (!ok || !missionRes) return;
        const res = missionRes as ReturnType<typeof recordMission>;
        if (res.badgeLeveledUp) {
          const xpText = res.pointsAwarded > 0 ? `（+${res.pointsAwarded} XP）` : '';
          showToast(`🎉 バッジが Lv.${res.newBadgeLevel} にアップしたよ！${xpText}`, { celebrate: true });
        } else {
          showToast('✓ ふりかえりスタンプをきろくしたよ！');
        }
      });
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-reset-btn]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const confirmBox = document.querySelector<HTMLElement>('[data-az-reset-confirm]');
      if (confirmBox) confirmBox.hidden = false;
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-reset-no]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const confirmBox = document.querySelector<HTMLElement>('[data-az-reset-confirm]');
      if (confirmBox) confirmBox.hidden = true;
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-reset-yes]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      // Step 1: Determine all target quiz keys BEFORE deleting v1/v2 stores.
      const store = loadStore();
      const rawShared = safeGet(STORAGE_KEYS.sharedQuizProgress);
      let shared: Record<string, boolean> = {};
      if (rawShared) {
        try {
          const parsed = JSON.parse(rawShared);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            shared = parsed;
          }
        } catch {
          shared = {};
        }
      }
      const targetKeys = collectResetQuizKeys(store, [], Object.keys(shared));

      // Step 2: Remove only AI-Zemi keys from shared quiz progress.
      let sharedChanged = false;
      targetKeys.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(shared, key)) {
          delete shared[key];
          sharedChanged = true;
        }
      });
      const sharedOk = sharedChanged
        ? safeSet(STORAGE_KEYS.sharedQuizProgress, JSON.stringify(shared))
        : true;

      // Step 3: Remove v2 and legacy v1 keys.
      const removeOk =
        safeRemove(STORAGE_KEYS.storeV2) &&
        safeRemove(STORAGE_KEYS.v1Progress) &&
        safeRemove(STORAGE_KEYS.v1QuizKeys) &&
        safeRemove(STORAGE_KEYS.v1Migrated);

      if (sharedOk && removeOk) {
        window.location.reload();
      } else {
        document.querySelectorAll<HTMLElement>('[data-az-reset-status]').forEach((el) => {
          el.hidden = false;
          el.textContent = '⚠ リセットを完了できませんでした。ブラウザの設定を確認してください。';
        });
      }
    });
  });
}

function initBackupWidget(): void {
  const exportBtn = document.querySelector<HTMLButtonElement>('[data-az-backup-export]');
  const codeArea = document.querySelector<HTMLTextAreaElement>('[data-az-backup-code]');
  const copyBtn = document.querySelector<HTMLButtonElement>('[data-az-backup-copy]');
  const importBtn = document.querySelector<HTMLButtonElement>('[data-az-backup-import]');
  const statusEl = document.querySelector<HTMLElement>('[data-az-backup-status]');

  if (exportBtn && exportBtn.dataset.azBound !== 'true') {
    exportBtn.dataset.azBound = 'true';
    exportBtn.addEventListener('click', () => {
      const code = encodeBackup(loadStore());
      if (codeArea) codeArea.value = code;
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = '✓ バックアップコードを作ったよ。メモ帳などに保存しておくと安心！';
      }
    });
  }

  if (copyBtn && copyBtn.dataset.azBound !== 'true') {
    copyBtn.dataset.azBound = 'true';
    copyBtn.addEventListener('click', async () => {
      const code = codeArea?.value.trim() || encodeBackup(loadStore());
      if (codeArea && !codeArea.value.trim()) codeArea.value = code;
      try {
        await navigator.clipboard.writeText(code);
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = '✓ クリップボードにコピーしたよ！';
        }
      } catch {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = 'コードを選択して手動でコピーしてね。';
        }
      }
    });
  }

  if (importBtn && importBtn.dataset.azBound !== 'true') {
    importBtn.dataset.azBound = 'true';
    importBtn.addEventListener('click', () => {
      const input = codeArea?.value ?? '';
      const decoded = decodeBackup(input);
      if (!decoded.ok) {
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `⚠ ${decoded.error}`;
        }
        return;
      }
      if (safeSet(STORAGE_KEYS.storeV2, JSON.stringify(decoded.store))) {
        safeSet(STORAGE_KEYS.v1Migrated, '1');
        window.location.reload();
      }
    });
  }
}

function initQuizEventBridge(): void {
  const win = window as unknown as { __azQuizBridgeBound?: boolean };
  if (win.__azQuizBridgeBound) return;
  win.__azQuizBridgeBound = true;

  document.addEventListener('manabi:quiz-answer', (event) => {
    const detail = (event as CustomEvent).detail as
      | {
          id?: string;
          key?: string;
          area?: string;
          tags?: string[];
          correct?: boolean;
          choiceCount?: number;
        }
      | undefined;
    if (!detail) return;
    const questionId = detail.id ?? detail.key;
    if (!questionId || !questionId.startsWith('az-')) return;

    let res: ReturnType<typeof recordAnswer> | null = null;
    const { ok, profile } = updateProfile((p) => {
      res = recordAnswer(p, {
        questionId,
        band: p.settings.gradeBand,
        area: detail.area || 'day-1',
        tags: detail.tags && detail.tags.length > 0 ? detail.tags : ['general'],
        correct: Boolean(detail.correct),
        choiceCount: detail.choiceCount ?? 4,
      });
      return res.profile;
    });
    renderAll(profile);
    if (ok && res && detail.correct) {
      const answerRes = res as ReturnType<typeof recordAnswer>;
      const suffix = answerRes.pointsAwarded > 0 ? `（+${answerRes.pointsAwarded} XP）` : '';
      showToast(`⭐ ナイス発見！${suffix}`, { celebrate: answerRes.isFirstTry });
    }
  });
}

function initSparkWidget(): void {
  const root = document.querySelector<HTMLElement>('[data-az-spark]');
  if (!root || root.dataset.azBound === 'true') return;
  root.dataset.azBound = 'true';

  let index = 0;
  const tagEl = root.querySelector<HTMLElement>('[data-spark-tag]');
  const qEl = root.querySelector<HTMLElement>('[data-spark-q]');
  const choicesEl = root.querySelector<HTMLElement>('[data-spark-choices]');
  const feedbackEl = root.querySelector<HTMLElement>('[data-spark-feedback]');
  const nextBtn = root.querySelector<HTMLButtonElement>('[data-spark-next]');

  function render(): void {
    const item = SPARK_QUESTIONS[index];
    if (tagEl) tagEl.textContent = `${item.tag}（${index + 1} / ${SPARK_QUESTIONS.length}）`;
    if (qEl) qEl.textContent = item.q;
    if (feedbackEl) {
      feedbackEl.hidden = true;
      feedbackEl.textContent = '';
      feedbackEl.className = 'az-spark-feedback';
    }
    if (choicesEl) {
      choicesEl.textContent = '';
      item.choices.forEach((choice, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'az-spark-choice';
        btn.textContent = choice;
        btn.addEventListener('click', () => {
          const ok = i === item.answer;
          choicesEl.querySelectorAll('button').forEach((b) => {
            b.classList.remove('az-spark-choice--ok', 'az-spark-choice--ng');
          });
          btn.classList.add(ok ? 'az-spark-choice--ok' : 'az-spark-choice--ng');

          let answerRes: ReturnType<typeof recordAnswer> | null = null;
          const { profile } = updateProfile((p) => {
            answerRes = recordAnswer(p, {
              questionId: item.id,
              band: p.settings.gradeBand,
              area: 'spark',
              tags: item.tags,
              correct: ok,
              choiceCount: item.choices.length,
            });
            return answerRes.profile;
          });
          renderAll(profile);

          if (feedbackEl) {
            feedbackEl.hidden = false;
            feedbackEl.className = `az-spark-feedback ${ok ? 'az-spark-feedback--ok' : 'az-spark-feedback--ng'}`;
            if (ok) {
              const pts = (answerRes as ReturnType<typeof recordAnswer> | null)?.pointsAwarded ?? 0;
              const xpNote = pts > 0 ? `（+${pts} XP）` : '';
              // Show explanation BEFORE points to protect intrinsic motivation.
              feedbackEl.textContent = `★ せいかい！ ${item.explain} ${xpNote}`.trim();
              showToast(`✨ ひらめきクリア！${xpNote}`, {
                celebrate: Boolean((answerRes as ReturnType<typeof recordAnswer> | null)?.isFirstTry),
              });
            } else {
              // Show thinking hint rather than giving away the answer immediately.
              feedbackEl.textContent = `△ おしい！ヒント：${item.hint}`;
            }
          }
        });
        choicesEl.appendChild(btn);
      });
    }
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      index = (index + 1) % SPARK_QUESTIONS.length;
      render();
    });
  }
  render();
}

function initDetectiveCards(): void {
  const solvedCases = new Set<string>();

  function updateDetectiveCounter(): void {
    const band = getActiveProfile(loadStore()).settings.gradeBand;
    const visibleCases = document.querySelectorAll<HTMLElement>(`[data-az-band="${band}"] [data-az-detective-case]`);
    const total = visibleCases.length;
    if (total === 0) return;
    let found = 0;
    visibleCases.forEach((el) => {
      const cid = el.getAttribute('data-az-case-id');
      if (cid && solvedCases.has(cid)) found += 1;
    });
    document.querySelectorAll<HTMLElement>('[data-az-detective-score]').forEach((el) => {
      el.textContent =
        found === total
          ? `🎉 事件解決！（${found} / ${total} 発見）`
          : `🔎 まちがい発見：${found} / ${total}`;
      el.classList.toggle('az-detective-score--done', found === total);
    });
  }

  document.querySelectorAll<HTMLElement>('[data-az-detective-case]').forEach((caseEl, idx) => {
    if (caseEl.dataset.azBound === 'true') return;
    caseEl.dataset.azBound = 'true';
    const caseId = caseEl.getAttribute('data-az-case-id') || `case-${idx}`;
    caseEl.setAttribute('data-az-case-id', caseId);

    const buttons = caseEl.querySelectorAll<HTMLButtonElement>('[data-az-claim-btn]');
    const feedback = caseEl.querySelector<HTMLElement>('[data-az-detective-feedback]');

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const isBug = btn.getAttribute('data-az-is-bug') === 'true';
        const reason = btn.getAttribute('data-az-reason') || '';

        buttons.forEach((b) => {
          b.classList.remove('az-claim--selected', 'az-claim--found', 'az-claim--ok');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.setAttribute('aria-pressed', 'true');
        btn.classList.add('az-claim--selected', isBug ? 'az-claim--found' : 'az-claim--ok');

        let answerRes: ReturnType<typeof recordAnswer> | null = null;
        const { profile } = updateProfile((p) => {
          answerRes = recordAnswer(p, {
            questionId: `az-detective-${caseId}`,
            band: p.settings.gradeBand,
            area: 'day-2',
            tags: ['ai-check'],
            correct: isBug,
            choiceCount: buttons.length,
          });
          return answerRes.profile;
        });
        renderAll(profile);

        if (isBug) {
          solvedCases.add(caseId);
          caseEl.classList.add('az-detective-case--solved');
          updateDetectiveCounter();
          const pts = (answerRes as ReturnType<typeof recordAnswer> | null)?.pointsAwarded ?? 0;
          if (pts > 0) {
            showToast(`🔎 まちがい発見！（+${pts} XP）`, {
              celebrate: Boolean((answerRes as ReturnType<typeof recordAnswer> | null)?.isFirstTry),
            });
          }
        }

        if (feedback) {
          feedback.hidden = false;
          feedback.className = `az-detective-feedback ${isBug ? 'az-detective-feedback--found' : 'az-detective-feedback--hint'}`;
          feedback.textContent = '';
          const strong = document.createElement('strong');
          strong.textContent = isBug
            ? '🔍 発見！まちがい（または注意が必要）な文です：'
            : '✓ この文は正しい（または妥当な）説明です：';
          const p = document.createElement('p');
          p.textContent = reason;
          feedback.append(strong, p);
        }
      });
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-grade-btn]').forEach((btn) => {
    if (btn.dataset.azDetectiveBound === 'true') return;
    btn.dataset.azDetectiveBound = 'true';
    btn.addEventListener('click', () => window.setTimeout(updateDetectiveCounter, 0));
  });
  updateDetectiveCounter();
}

function initJuiceSimulator(): void {
  const root = document.querySelector<HTMLElement>('[data-az-simulator="juice"]');
  if (!root || root.dataset.azBound === 'true') return;
  root.dataset.azBound = 'true';

  const UNIT_COST = 80;
  const FIXED_COST = 400;
  const WEATHER_DAYS = [
    { day: 1, label: '晴れ ☀️', demandBonus: 1.2 },
    { day: 2, label: 'くもり ☁️', demandBonus: 1.0 },
    { day: 3, label: 'あつい晴れ ☀️🔥', demandBonus: 1.4 },
    { day: 4, label: '雨 ☔', demandBonus: 0.65 },
    { day: 5, label: '晴れ ☀️', demandBonus: 1.15 },
  ];

  const state = {
    price: 150,
    stock: 30,
    weatherMode: 'sunny',
    ecoCup: false,
    prediction: '' as '' | 'profit' | 'leftover' | 'soldout',
  };

  const priceVal = root.querySelector<HTMLElement>('[data-sim-price-val]');
  const stockVal = root.querySelector<HTMLElement>('[data-sim-stock-val]');
  const priceInput = root.querySelector<HTMLInputElement>('[data-sim-price-input]');
  const stockInput = root.querySelector<HTMLInputElement>('[data-sim-stock-input]');
  const weatherSelect = root.querySelector<HTMLSelectElement>('[data-sim-weather]');
  const ecoCheckbox = root.querySelector<HTMLInputElement>('[data-sim-eco]');
  const runDayBtn = root.querySelector<HTMLButtonElement>('[data-sim-run-day]');
  const runWeekBtn = root.querySelector<HTMLButtonElement>('[data-sim-run-week]');
  const resultBox = root.querySelector<HTMLElement>('[data-sim-result]');
  const barsBox = root.querySelector<HTMLElement>('[data-sim-bars]');
  const insightBox = root.querySelector<HTMLElement>('[data-sim-insight]');
  const predictBtns = root.querySelectorAll<HTMLButtonElement>('[data-sim-predict]');
  const predictResultBox = root.querySelector<HTMLElement>('[data-sim-predict-result]');
  const stageSky = root.querySelector<SVGElement>('[data-sim-stage-sky]');
  const stageWeather = root.querySelector<SVGElement>('[data-sim-stage-weather]');
  const stagePrice = root.querySelector<SVGElement>('[data-sim-stage-price]');
  const stageEco = root.querySelector<SVGElement>('[data-sim-stage-eco]');
  const stageCrowd = root.querySelector<SVGElement>('[data-sim-stage-crowd]');

  function calcDemand(price: number, weatherMultiplier: number, ecoCup: boolean): number {
    const baseDemand = Math.max(0, Math.round((310 - price) / 5));
    const ecoBonus = ecoCup ? 3 : 0;
    return Math.max(0, Math.round((baseDemand + ecoBonus) * weatherMultiplier));
  }

  function simulateSingleDay(price: number, stock: number, weatherMultiplier: number, ecoCup: boolean) {
    const demand = calcDemand(price, weatherMultiplier, ecoCup);
    const sold = Math.min(stock, demand);
    const leftover = stock - sold;
    const missed = Math.max(0, demand - stock);
    const effectiveCost = ecoCup ? UNIT_COST + 10 : UNIT_COST;
    const revenue = sold * price;
    const totalCost = stock * effectiveCost + FIXED_COST;
    const profit = revenue - totalCost;
    const lossRate = stock > 0 ? Math.round((leftover / stock) * 100) : 0;
    return { demand, sold, leftover, missed, revenue, totalCost, profit, lossRate };
  }

  function updateStageVisual(demand?: number): void {
    const skyMap: Record<string, string> = { sunny: '#bae6fd', cloudy: '#cbd5e1', rainy: '#94a3b8' };
    const iconMap: Record<string, string> = { sunny: '☀️ 晴れ', cloudy: '☁️ くもり', rainy: '☔ 雨' };
    if (stageSky) stageSky.setAttribute('fill', skyMap[state.weatherMode] ?? '#bae6fd');
    if (stageWeather) stageWeather.textContent = iconMap[state.weatherMode] ?? '☀️ 晴れ';
    if (stagePrice) stagePrice.textContent = `${state.price}円`;
    if (stageEco) stageEco.textContent = state.ecoCup ? '🌱 エコ容器ON' : '🥤 ふつう容器';
    if (stageCrowd) {
      const mult = state.weatherMode === 'sunny' ? 1.2 : state.weatherMode === 'rainy' ? 0.65 : 1.0;
      const people = typeof demand === 'number' ? demand : calcDemand(state.price, mult, state.ecoCup);
      const icons = Math.max(1, Math.min(8, Math.round(people / 6)));
      stageCrowd.textContent = `${'🧍'.repeat(icons)}（よそう ${people}人）`;
    }
  }

  function syncLabels(): void {
    if (priceVal) priceVal.textContent = `${state.price}円`;
    if (stockVal) stockVal.textContent = `${state.stock}杯`;
    updateStageVisual();
  }

  function renderPredictionFeedback(summary: { profit: number; leftover: number; missed: number }): void {
    if (!predictResultBox) return;
    if (!state.prediction) {
      predictResultBox.hidden = true;
      return;
    }
    const labels: Record<string, string> = {
      profit: '黒字でうまくいく',
      leftover: '売れ残りがふえる',
      soldout: '売り切れになる',
    };
    let actual = '黒字でバランスよく売れた';
    if (summary.leftover > 5) actual = `売れ残りが ${summary.leftover}杯 出た`;
    else if (summary.missed > 0) actual = `売り切れて ${summary.missed}人が買えなかった`;
    else if (summary.profit < 0) actual = `赤字（${summary.profit}円）になった`;

    predictResultBox.hidden = false;
    predictResultBox.textContent = `🧪 あなたの予想「${labels[state.prediction]}」→ じっけん結果：${actual}！（なぜそうなったか条件を1つだけ変えて比べてみよう）`;
  }

  function renderBars(rows: Array<ReturnType<typeof simulateSingleDay> & { label: string }>): void {
    if (!barsBox) return;
    const maxVal = Math.max(1000, ...rows.map((r) => Math.max(r.revenue, r.totalCost)));
    barsBox.innerHTML = rows
      .map((r) => {
        const revW = Math.min(100, Math.round((r.revenue / maxVal) * 100));
        const costW = Math.min(100, Math.round((r.totalCost / maxVal) * 100));
        const profitSign = r.profit >= 0 ? `+${r.profit}` : `${r.profit}`;
        const profitStatus = r.profit >= 0 ? '○ 黒字' : '△ 赤字';
        return `
          <div class="az-sim-row">
            <div class="az-sim-row-head">
              <strong>${r.label}</strong>
              <span>売れた：${r.sold}杯 / 売れ残り：${r.leftover}杯 / 利益：<strong>${profitSign}円（${profitStatus}）</strong></span>
            </div>
            <div class="az-sim-bar-track">
              <span class="az-sim-bar-label">売上 ${r.revenue}円</span>
              <div class="az-sim-bar az-sim-bar--rev" style="width:${revW}%"></div>
            </div>
            <div class="az-sim-bar-track">
              <span class="az-sim-bar-label">費用 ${r.totalCost}円</span>
              <div class="az-sim-bar az-sim-bar--cost" style="width:${costW}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function runSingle(): void {
    const multMap: Record<string, number> = { sunny: 1.2, cloudy: 1.0, rainy: 0.65 };
    const labelMap: Record<string, string> = { sunny: '晴れ ☀️', cloudy: 'くもり ☁️', rainy: '雨 ☔' };
    const res = simulateSingleDay(state.price, state.stock, multMap[state.weatherMode] ?? 1.0, state.ecoCup);

    if (resultBox) {
      resultBox.hidden = false;
      resultBox.innerHTML = `
        <div class="az-sim-kpis">
          <div class="az-sim-kpi"><span>買いたい人</span><strong>${res.demand}人</strong></div>
          <div class="az-sim-kpi"><span>売れた数</span><strong>${res.sold}杯</strong></div>
          <div class="az-sim-kpi"><span>売れ残り（ロス）</span><strong>${res.leftover}杯 (${res.lossRate}%)</strong></div>
          <div class="az-sim-kpi"><span>利益（売上 − 費用）</span><strong>${res.profit >= 0 ? '+' : ''}${res.profit}円</strong></div>
        </div>
      `;
    }
    renderBars([{ ...res, label: `1日テスト（${labelMap[state.weatherMode]}）` }]);
    renderPredictionFeedback(res);

    const { profile } = updateProfile((p) => recordSimulatorRun(p, 'juice-1day', res.profit > 0 && res.lossRate <= 20).profile);
    renderAll(profile);

    if (insightBox) {
      let tip = '';
      if (res.profit < 0) {
        tip = 'ヒント：費用（材料費＋お店代400円）が売上を上回ったよ。ねだんを少し上げるか、売れ残りをへらしてもう一度ためそう！';
      } else if (res.leftover > 5) {
        tip = 'ヒント：黒字になったけれど、売れ残りが多いよ。仕入れの数をお客さんの数に近づけると、利益もふえて食品ロスもへるよ！';
      } else if (res.missed >= 8) {
        tip = `ヒント：売り切れで${res.missed}人が買えなかったよ！もう少し仕入れをふやすとどうなるかな？`;
      } else {
        tip = 'すばらしいバランス！黒字で、売れ残りも少ないね。天気を変えたときも同じ作戦でうまくいくか試してみよう！';
      }
      insightBox.hidden = false;
      insightBox.textContent = tip;
    }
  }

  function runFiveDays(): void {
    const rows = WEATHER_DAYS.map((w) => ({
      ...simulateSingleDay(state.price, state.stock, w.demandBonus, state.ecoCup),
      label: `${w.day}日目（${w.label}）`,
    }));
    const totalProfit = rows.reduce((acc, r) => acc + r.profit, 0);
    const totalSold = rows.reduce((acc, r) => acc + r.sold, 0);
    const totalLeftover = rows.reduce((acc, r) => acc + r.leftover, 0);
    const totalMissed = rows.reduce((acc, r) => acc + r.missed, 0);
    const totalStock = state.stock * rows.length;
    const lossRate = totalStock > 0 ? Math.round((totalLeftover / totalStock) * 100) : 0;
    const achieved = lossRate <= 20 && totalProfit > 0;

    if (resultBox) {
      resultBox.hidden = false;
      resultBox.innerHTML = `
        <div class="az-sim-kpis">
          <div class="az-sim-kpi"><span>5日間の合計販売</span><strong>${totalSold}杯</strong></div>
          <div class="az-sim-kpi"><span>5日間の売れ残り</span><strong>${totalLeftover}杯 (${lossRate}%)</strong></div>
          <div class="az-sim-kpi"><span>5日間の合計利益</span><strong>${totalProfit >= 0 ? '+' : ''}${totalProfit}円</strong></div>
          <div class="az-sim-kpi"><span>ロス20%以下チャレンジ</span><strong>${achieved ? '★ たっせい！' : '○ もう一工夫！'}</strong></div>
        </div>
      `;
    }
    renderBars(rows);
    renderPredictionFeedback({ profit: totalProfit, leftover: totalLeftover, missed: totalMissed });

    let simRes: ReturnType<typeof recordSimulatorRun> | null = null;
    const { ok, profile } = updateProfile((p) => {
      simRes = recordSimulatorRun(p, 'juice-5day', achieved);
      return simRes.profile;
    });
    renderAll(profile);
    if (ok && achieved && simRes && (simRes as ReturnType<typeof recordSimulatorRun>).pointsAwarded > 0) {
      showToast(`🎉 5日間チャレンジたっせい！（+${(simRes as ReturnType<typeof recordSimulatorRun>).pointsAwarded} XP）`, {
        celebrate: true,
      });
    }

    if (insightBox) {
      insightBox.hidden = false;
      insightBox.textContent = achieved
        ? 'おみごと！天気のへんかがある5日間でも、利益を出しつつ食品ロスを20%以下におさえられたね。「なぜこの数字がうまくいったか」を言葉にしてみよう！'
        : '天気によって買いたい人の数が大きく変わるね。雨の日の売れ残りをへらすには、仕入れ数やねだんをどう調整するとよいかな？';
    }
  }

  predictBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = (btn.getAttribute('data-sim-predict') || '') as typeof state.prediction;
      state.prediction = state.prediction === val ? '' : val;
      predictBtns.forEach((b) => {
        const selected = b.getAttribute('data-sim-predict') === state.prediction;
        b.setAttribute('aria-pressed', selected ? 'true' : 'false');
        b.classList.toggle('az-predict-btn--active', selected);
      });
    });
  });

  if (priceInput) {
    priceInput.addEventListener('input', () => {
      state.price = Number(priceInput.value);
      syncLabels();
    });
  }
  if (stockInput) {
    stockInput.addEventListener('input', () => {
      state.stock = Number(stockInput.value);
      syncLabels();
    });
  }
  if (weatherSelect) {
    weatherSelect.addEventListener('change', () => {
      state.weatherMode = weatherSelect.value;
      updateStageVisual();
    });
  }
  if (ecoCheckbox) {
    ecoCheckbox.addEventListener('change', () => {
      state.ecoCup = ecoCheckbox.checked;
      updateStageVisual();
    });
  }
  if (runDayBtn) runDayBtn.addEventListener('click', runSingle);
  if (runWeekBtn) runWeekBtn.addEventListener('click', runFiveDays);

  syncLabels();
}

function initFactCheckers(): void {
  document.querySelectorAll<HTMLElement>('[data-az-fact-item]').forEach((item, idx) => {
    if (item.dataset.azBound === 'true') return;
    item.dataset.azBound = 'true';

    const factId = item.getAttribute('data-az-fact-id') || `fact-${idx + 1}`;
    const expected = item.getAttribute('data-az-fact-answer');
    const explanation = item.getAttribute('data-az-fact-explain') || '';
    const resultEl = item.querySelector<HTMLElement>('[data-az-fact-result]');
    const btns = item.querySelectorAll<HTMLButtonElement>('[data-az-fact-btn]');

    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = btn.getAttribute('data-az-fact-btn');
        const ok = picked === expected;
        btns.forEach((b) => {
          b.classList.remove('az-fact-btn--selected');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('az-fact-btn--selected');
        btn.setAttribute('aria-pressed', 'true');

        let answerRes: ReturnType<typeof recordAnswer> | null = null;
        const { profile } = updateProfile((p) => {
          answerRes = recordAnswer(p, {
            questionId: `az-d5-${factId}`,
            band: p.settings.gradeBand,
            area: 'day-5',
            tags: ['ai-check'],
            correct: ok,
            choiceCount: btns.length,
          });
          return answerRes.profile;
        });
        renderAll(profile);

        if (resultEl) {
          resultEl.hidden = false;
          resultEl.className = `az-fact-result ${ok ? 'az-fact-result--ok' : 'az-fact-result--retry'}`;
          const pts = ok ? ((answerRes as ReturnType<typeof recordAnswer> | null)?.pointsAwarded ?? 0) : 0;
          const xpNote = pts > 0 ? `（+${pts} XP）` : '';
          resultEl.textContent = `${ok ? '○ せいかい！' : '△ もういちど考えよう：'} ${explanation} ${xpNote}`.trim();
          if (ok && pts > 0) {
            showToast(`📰 ファクトチェック成功！${xpNote}`, {
              celebrate: Boolean((answerRes as ReturnType<typeof recordAnswer> | null)?.isFirstTry),
            });
          }
        }
      });
    });
  });
}

export function bootAiZemi(): void {
  // Request persistent storage to mitigate Safari ITP 7-day eviction when supported.
  navigator.storage?.persist?.().catch(() => {});

  initControls();
  initCompletionAndReset();
  initBackupWidget();
  initQuizEventBridge();
  initSparkWidget();
  initDetectiveCards();
  initJuiceSimulator();
  initFactCheckers();
  renderAll(getActiveProfile(loadStore()));

  const win = window as unknown as { __azGlobalListenersBound?: boolean };
  if (!win.__azGlobalListenersBound) {
    win.__azGlobalListenersBound = true;
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEYS.storeV2) {
        renderAll(getActiveProfile(loadStore()));
      }
    });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) {
        renderAll(getActiveProfile(loadStore()));
      }
    });
  }
}
