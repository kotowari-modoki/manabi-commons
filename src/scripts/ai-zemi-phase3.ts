// ABOUTME: Phase 3 interactive UI modules for AI-Zemi (5-stage base, point shop, avatar, pet, and Manapiko co-study).
// ABOUTME: Keeps SVG layers static and resolves saved IDs strictly through SHOP_ITEM_MAP without external network calls.

import {
  deriveBaseLevel,
  equipAvatarPart,
  getPetRemainingUses,
  isShopItemOwned,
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

const OUTFIT_PIXEL_PALETTE: Record<string, { main: string; trim: string }> = {
  starter: { main: '#0f766e', trim: '#5eead4' },
  'outfit-lab': { main: '#f8fafc', trim: '#0ea5e9' },
  'outfit-nature': { main: '#15803d', trim: '#facc15' },
  'outfit-star': { main: '#4338ca', trim: '#fde047' },
};

function px(x: number, y: number, w: number, h: number, fill: string): string {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
}

// 20x16 crisp pixel-art explorer avatar (+ side pixel pet when selected)
function buildAvatarSvg(profile: AiZemiProfileV2): string {
  const { hat, outfit, item } = profile.avatar.equipped;
  const pal = OUTFIT_PIXEL_PALETTE[outfit] ?? OUTFIT_PIXEL_PALETTE.starter;
  const petId = profile.pet.activePetId;

  const layers: string[] = [
    // Background checkerboard tint
    px(0, 0, 20, 16, '#e0f2fe'),
    px(0, 13, 20, 3, '#bae6fd'),
    // Hair & head outline
    px(5, 3, 6, 1, '#451a03'),
    px(4, 4, 8, 5, '#fde68a'),
    px(4, 4, 1, 2, '#451a03'),
    px(11, 4, 1, 2, '#451a03'),
    // Eyes & blush & smile
    px(6, 6, 1, 1, '#0f172a'),
    px(9, 6, 1, 1, '#0f172a'),
    px(5, 7, 1, 1, '#fda4af'),
    px(10, 7, 1, 1, '#fda4af'),
    px(7, 8, 2, 1, '#b45309'),
    // Outfit body & arms
    px(4, 9, 8, 4, pal.main),
    px(7, 9, 2, 4, pal.trim),
    px(3, 10, 1, 2, '#fde68a'),
    px(12, 10, 1, 2, '#fde68a'),
    // Boots
    px(5, 13, 2, 2, '#334155'),
    px(9, 13, 2, 2, '#334155'),
  ];

  // Pixel Hats
  if (hat === 'hat-explorer') {
    layers.push(px(4, 2, 8, 2, '#2563eb'), px(3, 3, 10, 1, '#1d4ed8'), px(7, 2, 2, 1, '#facc15'));
  } else if (hat === 'hat-leaf') {
    layers.push(px(5, 2, 6, 2, '#16a34a'), px(4, 3, 8, 1, '#15803d'), px(9, 1, 3, 1, '#4ade80'));
  } else if (hat === 'hat-space') {
    layers.push(
      px(3, 2, 10, 1, '#818cf8'),
      px(3, 3, 1, 6, '#818cf8'),
      px(12, 3, 1, 6, '#818cf8'),
      px(7, 1, 2, 1, '#fde047'),
    );
  }

  // Pixel Held Items (left hand)
  if (item === 'item-loupe') {
    layers.push(px(1, 8, 2, 2, '#38bdf8'), px(2, 10, 1, 2, '#0f172a'));
  } else if (item === 'item-compass') {
    layers.push(px(1, 9, 2, 2, '#fef08a'), px(1, 9, 1, 1, '#ef4444'));
  } else if (item === 'item-tablet') {
    layers.push(px(1, 8, 2, 3, '#0f172a'), px(1, 9, 2, 1, '#38bdf8'));
  }

  // Pixel Companion Pet (right side)
  if (petId === 'pet-owl') {
    layers.push(
      px(14, 9, 4, 4, '#92400e'),
      px(15, 10, 2, 2, '#fef3c7'),
      px(15, 10, 1, 1, '#0f172a'),
      px(17, 10, 1, 1, '#0f172a'),
      px(16, 11, 1, 1, '#f59e0b'),
    );
  } else if (petId === 'pet-penguin') {
    layers.push(
      px(14, 9, 4, 5, '#1e293b'),
      px(15, 11, 2, 3, '#ffffff'),
      px(15, 10, 1, 1, '#ffffff'),
      px(17, 10, 1, 1, '#ffffff'),
      px(16, 11, 1, 1, '#f97316'),
    );
  } else if (petId === 'pet-fox') {
    layers.push(
      px(14, 9, 1, 1, '#ea580c'),
      px(17, 9, 1, 1, '#ea580c'),
      px(14, 10, 4, 4, '#f97316'),
      px(15, 12, 2, 2, '#fff7ed'),
      px(15, 11, 1, 1, '#0f172a'),
      px(17, 11, 1, 1, '#0f172a'),
    );
  }

  return `<svg viewBox="0 0 20 16" class="az-pixel-avatar" shape-rendering="crispEdges" role="img" aria-label="ドット絵アバター">${layers.join('')}</svg>`;
}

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
    el.innerHTML = buildAvatarSvg(profile);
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

const BATTLE_QUESTIONS = [
  { q: '25 × 4 はいくつ？', choices: ['80', '100', '120'], answer: 1 },
  { q: 'AIが作った文章は、そのまま信じてよい？', choices: ['かならず正しい', '事実か確かめる', '長いほど正しい'], answer: 1 },
  { q: '500円の20%引きはいくら？', choices: ['400円', '420円', '350円'], answer: 0 },
  { q: '雨の日にジュース屋さんの仕入れを多くしすぎると？', choices: ['売れ残りがふえる', 'かならず黒字になる', 'お客さんが2倍になる'], answer: 0 },
  { q: '1時間は何秒？', choices: ['600秒', '3600秒', '1200秒'], answer: 1 },
] as const;

const TEACH_PROMPTS = [
  {
    q: 'まなピコ：「ねえねえ！どうして『25 × 8』は『25 × 4 × 2』に分けると計算しやすいの？」',
    choices: [
      { label: '25 × 4 = 100 になって、あと2倍するだけで 200 とすぐわかるから！', good: true },
      { label: '数字がたくさん並んでいるほうがかっこよく見えるから！', good: false },
      { label: 'かけ算はいつも2でわると決まっているから！', good: false },
    ],
    praise: 'わあ、なるほど！100のかたまりを作るとスッキリするんだね。ぼくのメモ帳に書いておくよ！',
  },
  {
    q: 'まなピコ：「AIがすごくじょうずに説明してくれたら、調べ直さなくても大丈夫だよね？」',
    choices: [
      { label: 'AIはそれっぽい文章を作るのが得意だから、数字や事実は本や公式情報で確かめるのが安心だよ！', good: true },
      { label: 'ていねいな敬語なら100%正しいから大丈夫だよ！', good: false },
      { label: '短い答えならまちがえないよ！', good: false },
    ],
    praise: 'そうか！「じょうずな文章」と「ほんとうの事実」は別なんだね。教えてくれてありがとう！',
  },
  {
    q: 'まなピコ：「ジュース屋さんで、とにかくたくさん仕入れれば一番もうかるよね？」',
    choices: [
      { label: '売れ残ると材料費だけかかって赤字になりやすいから、天気やお客さんの数に合わせて調整するんだよ！', good: true },
      { label: 'たくさんあるほど1杯の材料費がタダになるからだよ！', good: false },
      { label: '売れ残ってもお金はへらないからだよ！', good: false },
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
  if (battleStartBtn && battleBox) {
    battleStartBtn.addEventListener('click', () => {
      const diff = battleDiffSel?.value ?? 'normal';
      const botAccuracy = diff === 'easy' ? 0.45 : diff === 'hard' ? 0.85 : 0.65;
      const picked = [...BATTLE_QUESTIONS].sort(() => Math.random() - 0.5).slice(0, 3);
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

  // 3) Co-Study Timer (5/10/15 min, pauses when tab is hidden via visibilitychange)
  const timerDisplay = costudyRoot.querySelector<HTMLElement>('[data-az-timer-display]');
  const timerStatus = costudyRoot.querySelector<HTMLElement>('[data-az-timer-status]');
  const timerMinBtns = costudyRoot.querySelectorAll<HTMLButtonElement>('[data-az-timer-min]');
  const timerStartBtn = costudyRoot.querySelector<HTMLButtonElement>('[data-az-timer-start]');
  const timerStopBtn = costudyRoot.querySelector<HTMLButtonElement>('[data-az-timer-stop]');

  let selectedMinutes = 5;
  let remainingMs = selectedMinutes * 60 * 1000;
  let intervalId: number | null = null;
  let lastTickAt: number | null = null;
  let pausedByVisibility = false;

  function formatSec(sec: number): string {
    const clamped = Math.max(0, sec);
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateTimerDisplay(): void {
    if (timerDisplay) timerDisplay.textContent = formatSec(Math.ceil(remainingMs / 1000));
  }

  function stopTimer(): void {
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
    lastTickAt = null;
    pausedByVisibility = false;
  }

  function monotonicNow(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  function tickTimer(): void {
    if (intervalId === null || document.hidden || lastTickAt === null) return;
    const now = monotonicNow();
    remainingMs = Math.max(0, remainingMs - Math.max(0, now - lastTickAt));
    lastTickAt = now;
    updateTimerDisplay();

    if (remainingMs <= 0) {
      stopTimer();
      let pts = 0;
      const res = updateProfile((p) => {
        const r = recordStudyTimerComplete(p, selectedMinutes);
        pts = r.pointsAwarded;
        return r.profile;
      });
      renderAll(res.profile);
      const xpText = res.ok && pts > 0 ? `（+${pts} XP）` : '';
      if (timerStatus) {
        timerStatus.textContent = `🎉 ${selectedMinutes}分間おつかれさま！まなピコも応援してるよ！${xpText}`;
      }
      showToast(`⏱️ いっしょに勉強タイマー完了！${xpText}`, { celebrate: true });
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (intervalId === null) return;
    if (document.hidden) {
      // Bank elapsed active time right as the tab hides, then pause.
      if (lastTickAt !== null) {
        remainingMs = Math.max(0, remainingMs - Math.max(0, monotonicNow() - lastTickAt));
        updateTimerDisplay();
      }
      lastTickAt = null;
      pausedByVisibility = true;
    } else if (pausedByVisibility) {
      pausedByVisibility = false;
      lastTickAt = monotonicNow();
      if (timerStatus) timerStatus.textContent = '🤖 おかえり！タイマーを再開したよ。';
    }
  });

  timerMinBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopTimer();
      selectedMinutes = Number(btn.getAttribute('data-az-timer-min') || 5);
      remainingMs = selectedMinutes * 60 * 1000;
      timerMinBtns.forEach((b) => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      updateTimerDisplay();
      if (timerStatus) timerStatus.textContent = `${selectedMinutes}分タイマーをセットしたよ。準備できたらスタート！`;
    });
  });

  timerStartBtn?.addEventListener('click', () => {
    if (intervalId !== null) return;
    if (remainingMs <= 0) remainingMs = selectedMinutes * 60 * 1000;
    lastTickAt = document.hidden ? null : monotonicNow();
    pausedByVisibility = document.hidden;
    if (timerStatus) timerStatus.textContent = '🤖 まなピコも横でいっしょに勉強してるよ！集中タイムスタート！';
    intervalId = window.setInterval(tickTimer, 250);
  });

  timerStopBtn?.addEventListener('click', () => {
    tickTimer();
    stopTimer();
    if (timerStatus) timerStatus.textContent = '⏸️ タイマーを一時停止したよ。';
  });

  updateTimerDisplay();
}
