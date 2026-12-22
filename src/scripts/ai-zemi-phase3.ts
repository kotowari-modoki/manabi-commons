// ABOUTME: Phase 3 interactive UI modules for AI-Zemi (5-stage base, point shop, avatar, pet, and Manapiko co-study).
// ABOUTME: Keeps SVG layers static and resolves saved IDs strictly through SHOP_ITEM_MAP without external network calls.

import {
  deriveBaseLevel,
  equipAvatarPart,
  getPetRemainingUses,
  isShopItemOwned,
  LIMITS,
  localDateKey,
  purchaseShopItem,
  recordStudyTimerComplete,
  selectActivePet,
  SHOP_ITEM_MAP,
  SHOP_ITEMS,
  togglePlacedBaseItem,
  type AiZemiProfileV2,
  type ShopCategory,
  type ThemeId,
} from './ai-zemi-core';
import { renderWebGLBaseScene } from './ai-zemi-webgl';
import { battleQuestionIndexes } from './ai-zemi-rotation';
import { buildAvatarSvg } from './ai-zemi-avatar';
import { renderAvatarScene } from './ai-zemi-avatar-scene';
import {
  createStudyTimer,
  loadStudyTimer,
  pauseStudyTimer,
  saveStudyTimer,
  startStudyTimer,
  studyTimerRemaining,
} from './ai-zemi-study-timer';

type UpdateProfileFn = (
  updater: (profile: AiZemiProfileV2) => AiZemiProfileV2,
) => { ok: boolean; profile: AiZemiProfileV2 };

type ShowToastFn = (message: string, options?: { celebrate?: boolean }) => void;

const BASE_BG_SVG: Record<ThemeId, string> = {
  lab: `<rect width="320" height="150" rx="14" fill="#e0f2fe"/><circle cx="275" cy="32" r="18" fill="#fde047" opacity="0.85"/><path d="M0 112 Q80 98 160 110 T320 106 L320 150 L0 150 Z" fill="#99f6e4"/>`,
  space: `<rect width="320" height="150" rx="14" fill="#1e1b4b"/><circle cx="52" cy="28" r="2" fill="#fff"/><circle cx="110" cy="20" r="2.5" fill="#fde68a"/><circle cx="240" cy="36" r="2" fill="#fff"/><circle cx="285" cy="24" r="14" fill="#c4b5fd" opacity="0.85"/><path d="M0 116 Q160 94 320 116 L320 150 L0 150 Z" fill="#4338ca"/>`,
  nature: `<rect width="320" height="150" rx="14" fill="#dcfce7"/><circle cx="272" cy="30" r="16" fill="#fbbf24" opacity="0.9"/><path d="M0 108 Q90 86 180 104 T320 100 L320 150 L0 150 Z" fill="#86efac"/>`,
};

const BASE_BUILDING_SVG: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: `<polygon points="110,120 160,64 210,120" fill="#f97316" stroke="#9a3412" stroke-width="3"/><polygon points="145,120 160,88 175,120" fill="#fed7aa"/><line x1="160" y1="64" x2="160" y2="48" stroke="#9a3412" stroke-width="3"/><polygon points="160,48 182,54 160,60" fill="#facc15"/>`,
  2: `<rect x="112" y="76" width="96" height="46" rx="6" fill="#d97706" stroke="#78350f" stroke-width="3"/><polygon points="102,78 160,42 218,78" fill="#b45309" stroke="#78350f" stroke-width="3"/><rect x="148" y="94" width="24" height="28" rx="4" fill="#fef3c7"/><rect x="122" y="88" width="16" height="14" rx="2" fill="#bae6fd"/><rect x="182" y="88" width="16" height="14" rx="2" fill="#bae6fd"/>`,
  3: `<rect x="96" y="66" width="128" height="56" rx="10" fill="#f8fafc" stroke="#0f766e" stroke-width="3"/><rect x="114" y="48" width="92" height="20" rx="6" fill="#0f766e"/><rect x="144" y="90" width="32" height="32" rx="4" fill="#ccfbf1"/><rect x="108" y="80" width="24" height="18" rx="4" fill="#38bdf8"/><rect x="188" y="80" width="24" height="18" rx="4" fill="#38bdf8"/><circle cx="160" cy="58" r="5" fill="#fde047"/>`,
  4: `<rect x="92" y="72" width="136" height="50" rx="10" fill="#f8fafc" stroke="#1d4ed8" stroke-width="3"/><path d="M116 72 A44 40 0 0 1 204 72 Z" fill="#dbeafe" stroke="#1d4ed8" stroke-width="3"/><line x1="160" y1="32" x2="160" y2="20" stroke="#1d4ed8" stroke-width="3"/><circle cx="160" cy="18" r="5" fill="#f59e0b"/><rect x="145" y="92" width="30" height="30" rx="5" fill="#bfdbfe"/><circle cx="118" cy="96" r="9" fill="#38bdf8"/><circle cx="202" cy="96" r="9" fill="#38bdf8"/>`,
  5: `<ellipse cx="160" cy="128" rx="66" ry="8" fill="#0ea5e9" opacity="0.35"/><path d="M84 86 Q160 58 236 86 L220 112 Q160 122 100 112 Z" fill="#f8fafc" stroke="#4f46e5" stroke-width="3"/><path d="M120 74 A40 34 0 0 1 200 74 Z" fill="#a5f3fc" stroke="#4f46e5" stroke-width="3"/><circle cx="122" cy="96" r="7" fill="#fbbf24"/><circle cx="160" cy="98" r="8" fill="#34d399"/><circle cx="198" cy="96" r="7" fill="#fbbf24"/>`,
};

export function renderPhase3BaseAndAvatar(profile: AiZemiProfileV2): void {
  const stage = deriveBaseLevel(profile);
  const bgSvg = BASE_BG_SVG[profile.settings.theme] ?? BASE_BG_SVG.lab;
  const buildingSvg = BASE_BUILDING_SVG[stage.level];

  document.querySelectorAll<HTMLElement>('[data-az-base-stage]').forEach((el) => {
    const renderSvgFallback = () => {
      el.innerHTML = `<svg viewBox="0 0 320 150" class="az-base-svg" role="img" aria-label="基地レベル${stage.level} ${stage.name}">${bgSvg}${buildingSvg}</svg>`;
    };
    const renderedWebGL = renderWebGLBaseScene(
      el,
      {
        theme: profile.settings.theme,
        level: stage.level,
        placedItems: profile.base.placedItems,
      },
      renderSvgFallback,
    );
    if (!renderedWebGL) {
      renderSvgFallback();
    }
  });

  document.querySelectorAll<HTMLElement>('[data-az-base-title]').forEach((el) => {
    el.textContent = `${stage.icon} Lv.${stage.level}：${stage.name}`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-base-next]').forEach((el) => {
    el.textContent =
      stage.nextXp !== null
        ? `つぎの拡張まで あと ${Math.max(0, stage.nextXp - profile.points.totalEarned)} 累計XP（${stage.progressPct}%）`
        : '✨ 最高ランクの探検ベースに成長したよ！';
  });

  document.querySelectorAll<HTMLElement>('[data-az-base-fill]').forEach((el) => {
    el.style.width = `${stage.progressPct}%`;
  });

  document.querySelectorAll<HTMLElement>('[data-az-base-placed]').forEach((el) => {
    el.textContent = '';
    if (profile.base.placedItems.length === 0) {
      const span = document.createElement('span');
      span.className = 'az-base-placed-empty';
      span.textContent = 'ショップで設備アイテムをゲットするとここに並ぶよ！';
      el.appendChild(span);
      return;
    }
    profile.base.placedItems.forEach((id) => {
      const item = SHOP_ITEM_MAP.get(id);
      if (!item) return;
      const chip = document.createElement('span');
      chip.className = 'az-base-placed-chip';
      chip.textContent = `${item.icon} ${item.label}`;
      el.appendChild(chip);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-az-avatar-preview]').forEach((el) => {
    const drawing = () => { el.innerHTML = buildAvatarSvg(profile.avatar.equipped, profile.pet.activePetId); };
    const state = { equipped: profile.avatar.equipped, petId: profile.pet.activePetId, theme: profile.settings.theme };
    if (!renderAvatarScene(el, state, drawing)) drawing();
  });

  document.querySelectorAll<HTMLElement>('[data-az-avatar-equip]').forEach((el) => {
    el.textContent = '';
    const equippedItems = [
      profile.avatar.equipped.outfit,
      profile.avatar.equipped.hat,
      profile.avatar.equipped.item,
      profile.pet.activePetId,
    ]
      .filter((id): id is string => Boolean(id))
      .map((id) => SHOP_ITEM_MAP.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (equippedItems.length === 0) {
      const hint = document.createElement('span');
      hint.className = 'az-base-placed-empty';
      hint.textContent = 'ショップで帽子や持ちものをゲットしてきせかえよう！';
      el.appendChild(hint);
      return;
    }
    equippedItems.forEach((item) => {
      const chip = document.createElement('span');
      chip.className = 'az-base-placed-chip';
      chip.textContent = `${item.icon} ${item.label}`;
      el.appendChild(chip);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-az-pet-status]').forEach((el) => {
    const pet = profile.pet.activePetId ? SHOP_ITEM_MAP.get(profile.pet.activePetId) : null;
    if (!pet) {
      el.textContent = '🐾 相棒ペット：まだいません（ショップで仲間にしよう！）';
      return;
    }
    const rem = getPetRemainingUses(profile);
    el.textContent = `${pet.icon} 相棒：${pet.label}（${pet.abilityName ?? 'とくぎ'}・きょう残り ${rem} 回）`;
  });
}

let activeShopTab: 'base' | 'avatar' | 'pet' = 'base';

export function renderPhase3Shop(
  profile: AiZemiProfileV2,
  updateProfile: UpdateProfileFn,
  renderAll: (p: AiZemiProfileV2) => void,
  showToast: ShowToastFn,
): void {
  const balanceEls = document.querySelectorAll<HTMLElement>('[data-az-shop-balance]');
  balanceEls.forEach((el) => {
    el.textContent = `${profile.points.balance} pt`;
  });

  document.querySelectorAll<HTMLButtonElement>('[data-az-shop-tab]').forEach((btn) => {
    const active = btn.getAttribute('data-az-shop-tab') === activeShopTab;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.classList.toggle('az-spark-tab--active', active);
  });

  const targetCategories: ShopCategory[] =
    activeShopTab === 'base' ? ['base'] : activeShopTab === 'pet' ? ['pet'] : ['hat', 'outfit', 'item'];

  const items = SHOP_ITEMS.filter((item) => targetCategories.includes(item.category));

  document.querySelectorAll<HTMLElement>('[data-az-shop-grid]').forEach((grid) => {
    const focusedItemId =
      document.activeElement instanceof HTMLElement
        ? document.activeElement.getAttribute('data-shop-item-id')
        : null;
    grid.textContent = '';
    items.forEach((item) => {
      const owned = isShopItemOwned(profile, item.id);
      const card = document.createElement('div');
      card.className = `az-shop-card${owned ? ' az-shop-card--owned' : ''}`;

      const head = document.createElement('div');
      head.className = 'az-shop-head';
      const icon = document.createElement('span');
      icon.className = 'az-shop-icon';
      icon.textContent = item.icon;
      const title = document.createElement('strong');
      title.textContent = item.label;
      head.append(icon, title);

      const desc = document.createElement('p');
      desc.className = 'az-shop-desc';
      desc.textContent = item.description;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'az-shop-btn';
      btn.setAttribute('data-shop-item-id', item.id);

      if (!owned) {
        const canAfford = profile.points.balance >= item.price;
        btn.textContent = canAfford ? `交換する（${item.price} pt）` : `あと ${item.price - profile.points.balance} pt`;
        btn.disabled = !canAfford;
        btn.addEventListener('click', () => {
          let buyOk = false;
          let errMsg = '';
          const res = updateProfile((p) => {
            const bought = purchaseShopItem(p, item.id);
            buyOk = bought.ok;
            errMsg = bought.error ?? '';
            return bought.profile;
          });
          renderAll(res.profile);
          if (res.ok && buyOk) {
            showToast(`🛍️ 「${item.label}」をゲットしたよ！`, { celebrate: true });
          } else if (errMsg) {
            showToast(`⚠ ${errMsg}`);
          }
        });
      } else if (item.category === 'base') {
        const placed = profile.base.placedItems.includes(item.id);
        const atLimit = !placed && profile.base.placedItems.length >= 6;
        btn.textContent = placed
          ? '✓ 基地に配置中（はずす）'
          : atLimit
            ? '上限6個（どれか外してね）'
            : '基地におく';
        btn.disabled = atLimit;
        btn.classList.toggle('az-shop-btn--active', placed);
        btn.addEventListener('click', () => {
          const res = updateProfile((p) => togglePlacedBaseItem(p, item.id));
          renderAll(res.profile);
        });
      } else if (item.category === 'pet') {
        const active = profile.pet.activePetId === item.id;
        btn.textContent = active ? '★ いっしょに探検中' : '相棒にする';
        btn.classList.toggle('az-shop-btn--active', active);
        btn.addEventListener('click', () => {
          const res = updateProfile((p) => selectActivePet(p, active ? null : item.id));
          renderAll(res.profile);
        });
      } else {
        const slot = item.category;
        const equipped = profile.avatar.equipped[slot] === item.id;
        btn.textContent = equipped ? '✓ そうび中（はずす）' : 'そうびする';
        btn.classList.toggle('az-shop-btn--active', equipped);
        btn.addEventListener('click', () => {
          const res = updateProfile((p) => equipAvatarPart(p, slot, equipped ? null : item.id));
          renderAll(res.profile);
        });
      }

      card.append(head, desc, btn);
      grid.appendChild(card);
    });
    if (focusedItemId) {
      const nextBtn = grid.querySelector<HTMLButtonElement>(`button[data-shop-item-id="${focusedItemId}"]`);
      if (nextBtn && !nextBtn.disabled) {
        nextBtn.focus();
      } else {
        const fallback =
          grid.querySelector<HTMLButtonElement>('button:not(:disabled)') ??
          document.querySelector<HTMLButtonElement>('[data-az-shop-tab][aria-selected="true"]');
        fallback?.focus();
      }
    }
  });
}

// ============================================================================
// Manapiko Co-Study Room: Quiz Battle / Teach Manapiko / Co-Study Timer
// ============================================================================

export const BATTLE_QUESTIONS = [
  { q: '25 × 4 はいくつ？', choices: ['80', '100', '120'], answer: 1 },
  { q: 'AIが作った文章は、そのまま信じてよい？', choices: ['かならず正しい', '事実か確かめる', '長いほど正しい'], answer: 1 },
  { q: '500円の20%引きはいくら？', choices: ['400円', '420円', '350円'], answer: 0 },
  { q: '雨の日にジュース屋さんの仕入れを多くしすぎると？', choices: ['売れ残りがふえる', 'かならず黒字になる', 'お客さんが2倍になる'], answer: 0 },
  { q: '1時間は何秒？', choices: ['600秒', '3600秒', '1200秒'], answer: 1 },
  { q: '36 ÷ 4 はいくつ？', choices: ['8', '32', '9'], answer: 2 },
  { q: '1 mは何cm？', choices: ['10 cm', '1000 cm', '100 cm'], answer: 2 },
  { q: '正方形で、同じ長さの辺はいくつ？', choices: ['4つ', '2つ', '3つ'], answer: 0 },
  { q: '「〜と思う」で終わる文は、ふつう何を表す？', choices: ['だれでも同じ事実', '書いた人の考え', 'だれかから聞いた話'], answer: 1 },
  { q: '3/5 と 4/5 では、どちらが大きい？', choices: ['3/5', 'どちらも同じ', '4/5'], answer: 2 },
  { q: '0.3 ＋ 0.5 はいくつ？', choices: ['0.8', '0.08', '8'], answer: 0 },
  { q: '直角は何度？', choices: ['180度', '90度', '60度'], answer: 1 },
  { q: '知らない人からのメッセージに、リンクがついていたら？', choices: ['すぐに開いてみる', '友だちにも送ってあげる', 'おうちの人に相談する'], answer: 2 },
  { q: '1日は何時間？', choices: ['24時間', '12時間', '60時間'], answer: 0 },
  { q: '7 × 8 はいくつ？', choices: ['54', '63', '56'], answer: 2 },
] as const;

const TEACH_PROMPTS = [
  {
    q: 'まなピコ：「ねえねえ！どうして『25 × 8』は『25 × 4 × 2』に分けると計算しやすいの？」',
    choices: [
      { label: '8 を 4 と 2 に分けると、数が小さくなるので答えも小さくなるから！', good: false },
      { label: '25 × 4 = 100 だから、2倍するだけで 200 とすぐわかるから！', good: true },
      { label: '25 × 8 は 25 × 4 + 2 と同じだから、たし算でできるから！', good: false },
    ],
    praise: 'わあ、なるほど！100のかたまりを作るとスッキリするんだね。ぼくのメモ帳に書いておくよ！',
  },
  {
    q: 'まなピコ：「AIがすごくじょうずに説明してくれたら、調べ直さなくても大丈夫だよね？」',
    choices: [
      { label: 'ていねいな言葉で答えるAIは、正しいことしか言わないから大丈夫だよ！', good: false },
      { label: 'くわしくて長い説明なら、よく調べて書いているはずだから大丈夫だよ！', good: false },
      { label: 'じょうずな文でもまちがうから、数字や事実は本や公式情報で確かめよう！', good: true },
    ],
    praise: 'そうか！「じょうずな文章」と「ほんとうの事実」は別なんだね。教えてくれてありがとう！',
  },
  {
    q: 'まなピコ：「ジュース屋さんで、とにかくたくさん仕入れれば一番もうかるよね？」',
    choices: [
      { label: '売れ残ると材料費だけかかるから、天気や来る人の数に合わせるんだよ！', good: true },
      { label: 'うん、たくさん仕入れれば、そのぶん全部売れるから一番もうかるよ！', good: false },
      { label: '売れ残っても、次の日に売れば、かならず材料費を全部取りもどせるよ！', good: false },
    ],
    praise: 'おお〜！材料費と売れ残りのバランスが大事なんだね。つぎの作戦会議が楽しみだ！',
  },
] as const;

export function initPhase3Widgets(
  getProfile: () => AiZemiProfileV2,
  updateProfile: UpdateProfileFn,
  renderAll: (p: AiZemiProfileV2) => void,
  showToast: ShowToastFn,
): void {
  // Shop tabs
  document.querySelectorAll<HTMLButtonElement>('[data-az-shop-tab]').forEach((btn) => {
    if (btn.dataset.azBound === 'true') return;
    btn.dataset.azBound = 'true';
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-az-shop-tab') as 'base' | 'avatar' | 'pet' | null;
      if (!tab) return;
      activeShopTab = tab;
      renderPhase3Shop(getProfile(), updateProfile, renderAll, showToast);
    });
  });

  // Co-study room tabs
  const costudyRoot = document.querySelector<HTMLElement>('[data-az-costudy]');
  if (!costudyRoot || costudyRoot.dataset.azBound === 'true') return;
  costudyRoot.dataset.azBound = 'true';

  const tabBtns = costudyRoot.querySelectorAll<HTMLButtonElement>('[data-az-costudy-tab]');
  const panels = costudyRoot.querySelectorAll<HTMLElement>('[data-az-costudy-panel]');

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-az-costudy-tab');
      tabBtns.forEach((b) => {
        const active = b.getAttribute('data-az-costudy-tab') === target;
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        b.classList.toggle('az-spark-tab--active', active);
      });
      panels.forEach((panel) => {
        panel.hidden = panel.getAttribute('data-az-costudy-panel') !== target;
      });
    });
  });

  // 1) Quiz Battle vs Manapiko (3 rounds)
  const battleStartBtn = costudyRoot.querySelector<HTMLButtonElement>('[data-az-battle-start]');
  const battleDiffSel = costudyRoot.querySelector<HTMLSelectElement>('[data-az-battle-diff]');
  const battleBox = costudyRoot.querySelector<HTMLElement>('[data-az-battle-box]');
  let battleGamesToday = 0;
  if (battleStartBtn && battleBox) {
    battleStartBtn.addEventListener('click', () => {
      const diff = battleDiffSel?.value ?? 'normal';
      const botAccuracy = diff === 'easy' ? 0.45 : diff === 'hard' ? 0.85 : 0.65;
      const picked = battleQuestionIndexes(localDateKey(), battleGamesToday++, BATTLE_QUESTIONS.length)
        .map(i => BATTLE_QUESTIONS[i]);
      let round = 0;
      let playerScore = 0;
      let botScore = 0;

      function renderRound(moveFocus = false): void {
        if (!battleBox) return;
        battleBox.textContent = '';
        if (round >= picked.length) {
          const summary = document.createElement('p');
          summary.className = 'az-spark-feedback az-spark-feedback--ok';
          summary.setAttribute('aria-live', 'polite');
          summary.setAttribute('role', 'status');
          summary.tabIndex = -1;
          const outcome =
            playerScore > botScore
              ? '🏆 きみの勝ち！すごいひらめきだ！'
              : playerScore === botScore
                ? '🤝 ひきわけ！いい勝負だったね！'
                : '🤖 まなピコの勝ち！またいつでも挑戦してね！';
          summary.textContent = `結果：きみ ${playerScore}点 vs まなピコ ${botScore}点 — ${outcome}`;
          battleBox.appendChild(summary);
          if (moveFocus) summary.focus();
          return;
        }
        const q = picked[round];
        const status = document.createElement('p');
        status.className = 'az-spark-tag';
        status.textContent = `第 ${round + 1} / ${picked.length} 問（きみ ${playerScore} − ${botScore} まなピコ）`;
        const qText = document.createElement('p');
        qText.className = 'az-spark-q';
        qText.id = `az-battle-q-${round}`;
        qText.tabIndex = -1;
        qText.textContent = q.q;
        const choicesWrap = document.createElement('div');
        choicesWrap.className = 'az-spark-choices';
        choicesWrap.setAttribute('role', 'group');
        choicesWrap.setAttribute('aria-labelledby', qText.id);

        q.choices.forEach((choice, idx) => {
          const cBtn = document.createElement('button');
          cBtn.type = 'button';
          cBtn.className = 'az-spark-choice';
          cBtn.textContent = choice;
          cBtn.addEventListener('click', () => {
            if (idx === q.answer) playerScore += 1;
            if (Math.random() < botAccuracy) botScore += 1;
            round += 1;
            renderRound(true);
          });
          choicesWrap.appendChild(cBtn);
        });
        battleBox.append(status, qText, choicesWrap);
        if (moveFocus) qText.focus();
      }
      renderRound(true);
    });
  }

  // 2) Teach Manapiko (intrinsic explanation learning, 0pt)
  const teachQEl = costudyRoot.querySelector<HTMLElement>('[data-az-teach-q]');
  const teachChoicesEl = costudyRoot.querySelector<HTMLElement>('[data-az-teach-choices]');
  const teachFbEl = costudyRoot.querySelector<HTMLElement>('[data-az-teach-fb]');
  const teachNextBtn = costudyRoot.querySelector<HTMLButtonElement>('[data-az-teach-next]');
  let teachIdx = 0;

  function renderTeach(): void {
    const item = TEACH_PROMPTS[teachIdx % TEACH_PROMPTS.length];
    if (teachQEl) teachQEl.textContent = item.q;
    if (teachFbEl) {
      teachFbEl.hidden = true;
      teachFbEl.textContent = '';
    }
    if (teachChoicesEl) {
      teachChoicesEl.textContent = '';
      item.choices.forEach((c) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'az-spark-choice';
        btn.textContent = c.label;
        btn.addEventListener('click', () => {
          if (!teachFbEl) return;
          teachFbEl.hidden = false;
          teachFbEl.className = `az-spark-feedback ${c.good ? 'az-spark-feedback--ok' : 'az-spark-feedback--ng'}`;
          teachFbEl.textContent = c.good
            ? `🤖 ${item.praise}`
            : '🤖 うーん、ほんとうにそうかな？もう一つの説明も見てみよう！';
        });
        teachChoicesEl.appendChild(btn);
      });
    }
  }
  teachNextBtn?.addEventListener('click', () => {
    teachIdx += 1;
    renderTeach();
  });
  renderTeach();

  // 3) Co-Study Timer (5/10/15 min). The saved end time is the source of truth, so it keeps
  // counting while the tab is hidden or the child studies on another page.
  const timerDisplay = costudyRoot.querySelector<HTMLElement>('[data-az-timer-display]');
  const timerStatus = costudyRoot.querySelector<HTMLElement>('[data-az-timer-status]');
  const timerMinBtns = costudyRoot.querySelectorAll<HTMLButtonElement>('[data-az-timer-min]');
  const timerStartBtn = costudyRoot.querySelector<HTMLButtonElement>('[data-az-timer-start]');
  const timerStopBtn = costudyRoot.querySelector<HTMLButtonElement>('[data-az-timer-stop]');
  let intervalId: number | null = null;

  function formatSec(sec: number): string {
    return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  }

  function setTimerStatus(message: string): void {
    if (timerStatus) timerStatus.textContent = message;
  }

  function updateTimerDisplay(): void {
    const timer = loadStudyTimer();
    const remaining = studyTimerRemaining(timer, Date.now());
    if (timerDisplay) timerDisplay.textContent = formatSec(Math.ceil(remaining / 1000));
    timerMinBtns.forEach((b) => {
      b.setAttribute('aria-pressed', Number(b.getAttribute('data-az-timer-min')) === timer.minutes ? 'true' : 'false');
    });
  }

  function stopTicking(): void {
    if (intervalId !== null) window.clearInterval(intervalId);
    intervalId = null;
  }

  function finishTimer(minutes: number): void {
    // Clear the saved timer first so another open tab cannot award the same run again.
    saveStudyTimer({ ...createStudyTimer(minutes), remainingMs: 0 });
    stopTicking();
    updateTimerDisplay();
    let points = 0;
    let limitedBy: 'timer' | 'daily' | undefined;
    const res = updateProfile((p) => {
      const r = recordStudyTimerComplete(p, minutes);
      points = r.pointsAwarded;
      limitedBy = r.limitedBy;
      return r.profile;
    });
    renderAll(res.profile);
    const xpText = res.ok && points > 0 ? `（+${points} XP）` : '';
    let reason = '';
    if (!res.ok) reason = 'きろくを保存できなかったので、XPは入っていないよ。';
    else if (limitedBy === 'timer') reason = `今日のタイマーのXPは、もう${LIMITS.dailyTimerRewards}回もらったよ。また明日ね！`;
    else if (limitedBy === 'daily') reason = `今日のXPは、1日にもらえる${LIMITS.dailyTotalPoints}までたまったよ。また明日ね！`;
    setTimerStatus(`🎉 ${minutes}分間おつかれさま！まなピコも応援してるよ！${xpText}${reason}`);
    showToast(`⏱️ いっしょに勉強タイマー完了！${xpText}${reason}`, { celebrate: true });
  }

  function tickTimer(): void {
    if (!costudyRoot?.isConnected) return stopTicking();
    const timer = loadStudyTimer();
    if (timer.endsAt === null) {
      // Paused or finished in another tab.
      stopTicking();
      updateTimerDisplay();
      return;
    }
    if (studyTimerRemaining(timer, Date.now()) <= 0) finishTimer(timer.minutes);
    else updateTimerDisplay();
  }

  function startTicking(): void {
    if (intervalId === null) intervalId = window.setInterval(tickTimer, 250);
    tickTimer();
  }

  timerMinBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopTicking();
      const minutes = Number(btn.getAttribute('data-az-timer-min') || 5);
      saveStudyTimer(createStudyTimer(minutes));
      updateTimerDisplay();
      setTimerStatus(`${minutes}分タイマーをセットしたよ。準備できたらスタート！`);
    });
  });

  timerStartBtn?.addEventListener('click', () => {
    saveStudyTimer(startStudyTimer(loadStudyTimer(), Date.now()));
    setTimerStatus('🤖 まなピコも横でいっしょに勉強してるよ！集中タイムスタート！');
    startTicking();
  });

  timerStopBtn?.addEventListener('click', () => {
    tickTimer();
    const timer = loadStudyTimer();
    if (timer.endsAt === null) return;
    stopTicking();
    saveStudyTimer(pauseStudyTimer(timer, Date.now()));
    updateTimerDisplay();
    setTimerStatus('⏸️ タイマーを一時停止したよ。');
  });

  updateTimerDisplay();
  if (loadStudyTimer().endsAt !== null) {
    // Coming back to a running or finished timer: bring it into view instead of hiding it in the drawer.
    const drawer = costudyRoot.closest('details');
    if (drawer) drawer.open = true;
    costudyRoot.querySelector<HTMLButtonElement>('[data-az-costudy-tab="timer"]')?.click();
    setTimerStatus('🤖 おかえり！タイマーは、そのまま進んでいるよ。');
    startTicking();
  }
}
