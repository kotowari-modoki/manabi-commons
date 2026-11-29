// ABOUTME: Client-side interactive logic for the AI-Zemi PoC (grade toggle, local progress, detective, simulator).
// ABOUTME: Uses localStorage only for non-PII mission completion and reflection stamps; no external network calls.

(() => {
  const STORAGE_KEYS = {
    gradeBand: 'ai-zemi:v1:gradeBand',
    progress: 'ai-zemi:v1:progress',
  };

  const VALID_BANDS = new Set(['3-4', '5-6']);
  const VALID_STAMPS = new Set(['wakatta', 'omoshiroi', 'shirabetai']);
  const STAMP_LABELS = {
    wakatta: '💡 わかった！',
    omoshiroi: '✨ おもしろかった！',
    shirabetai: '🔎 もっと調べたい',
  };

  function safeGetItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeSetItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function safeRemoveItem(key) {
    try {
      window.localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function getGradeBand() {
    const saved = safeGetItem(STORAGE_KEYS.gradeBand);
    return saved && VALID_BANDS.has(saved) ? saved : '3-4';
  }

  function setGradeBand(band) {
    if (!VALID_BANDS.has(band)) return;
    safeSetItem(STORAGE_KEYS.gradeBand, band);
    applyGradeBand(band);
  }

  function loadProgress() {
    const raw = safeGetItem(STORAGE_KEYS.progress);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveProgress(progress) {
    safeSetItem(STORAGE_KEYS.progress, JSON.stringify(progress));
  }

  function markMissionComplete(missionId, stamp) {
    if (!missionId) return;
    const progress = loadProgress();
    const today = new Date().toISOString().slice(0, 10);
    const chosenStamp = stamp && VALID_STAMPS.has(stamp) ? stamp : 'wakatta';
    progress[missionId] = {
      completed: true,
      stamp: chosenStamp,
      date: today,
    };
    saveProgress(progress);
    renderProgressWidgets();
  }

  function clearAllProgress() {
    safeRemoveItem(STORAGE_KEYS.progress);
    renderProgressWidgets();
  }

  function applyGradeBand(band) {
    document.querySelectorAll('[data-az-grade-btn]').forEach((btn) => {
      const target = btn.getAttribute('data-az-grade-btn');
      const active = target === band;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('az-grade-btn--active', active);
    });

    document.querySelectorAll('[data-az-band]').forEach((el) => {
      const target = el.getAttribute('data-az-band');
      const visible = target === band || target === 'all';
      el.hidden = !visible;
    });

    document.querySelectorAll('[data-az-band-label]').forEach((el) => {
      el.textContent = band === '3-4' ? '3〜4年生（たんけん）' : '5〜6年生（けんきゅう）';
    });
  }

  function initGradeSwitcher() {
    const band = getGradeBand();
    document.querySelectorAll('[data-az-grade-btn]').forEach((btn) => {
      if (btn.dataset.azBound === 'true') return;
      btn.dataset.azBound = 'true';
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-az-grade-btn');
        if (target) setGradeBand(target);
      });
    });
    applyGradeBand(band);
  }

  function renderProgressWidgets() {
    const progress = loadProgress();
    const missionIds = ['day-1', 'day-2', 'day-3', 'day-4', 'day-5'];
    const completedCount = missionIds.filter((id) => progress[id]?.completed).length;

    document.querySelectorAll('[data-az-progress-count]').forEach((el) => {
      el.textContent = `${completedCount} / ${missionIds.length}`;
    });

    document.querySelectorAll('[data-az-progress-bar]').forEach((el) => {
      const pct = Math.round((completedCount / missionIds.length) * 100);
      el.style.width = `${pct}%`;
    });

    document.querySelectorAll('[data-az-mission-card]').forEach((card) => {
      const id = card.getAttribute('data-az-mission-card');
      const badge = card.querySelector('[data-az-mission-status]');
      const entry = id ? progress[id] : null;
      if (entry?.completed) {
        card.classList.add('az-card--done');
        if (badge) {
          const stampLabel = STAMP_LABELS[entry.stamp] || '✅ 完了';
          badge.textContent = `✓ クリア（${stampLabel}）`;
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

    document.querySelectorAll('[data-az-log-list]').forEach((list) => {
      const items = missionIds
        .filter((id) => progress[id]?.completed)
        .map((id) => {
          const entry = progress[id];
          const titleMap = {
            'day-1': 'Day 1：基礎学力ミッション（暗号をとけ！）',
            'day-2': 'Day 2：AI探偵団（まちがいをさがせ！）',
            'day-3': 'Day 3：ワールドシミュレーター（ジューススタンド経営ラボ）',
            'day-4': 'Day 4：リアルワールドミッション（身近なふしぎ調査）',
            'day-5': 'Day 5：こども未来新聞（AIのしくみと未来）',
          };
          const stampLabel = STAMP_LABELS[entry.stamp] || '✅ クリア';
          return `<li class="az-log-item"><span class="az-log-title">${titleMap[id] || id}</span><span class="az-log-meta">${stampLabel}・${entry.date || ''}</span></li>`;
        });

      if (items.length === 0) {
        list.innerHTML =
          '<li class="az-log-empty">まだ記録はありません。気になったミッションから1つひらいてみよう！</li>';
      } else {
        list.innerHTML = items.join('');
      }
    });

    document.querySelectorAll('[data-az-complete-box]').forEach((box) => {
      const id = box.getAttribute('data-az-complete-box');
      const statusEl = box.querySelector('[data-az-complete-status]');
      const entry = id ? progress[id] : null;
      if (statusEl) {
        if (entry?.completed) {
          const stampLabel = STAMP_LABELS[entry.stamp] || '✅ クリア';
          statusEl.textContent = `✓ このミッションはきろく済みです（${stampLabel}・${entry.date || ''}）`;
          statusEl.classList.add('az-complete-status--done');
        } else {
          statusEl.textContent = 'スタンプを1つえらんで、きろくに残そう！';
          statusEl.classList.remove('az-complete-status--done');
        }
      }
      box.querySelectorAll('[data-az-stamp-btn]').forEach((btn) => {
        const stamp = btn.getAttribute('data-az-stamp-btn');
        const selected = Boolean(entry?.completed && entry.stamp === stamp);
        btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
        btn.classList.toggle('az-stamp-btn--selected', selected);
      });
    });
  }

  function initCompletionBoxes() {
    document.querySelectorAll('[data-az-complete-box]').forEach((box) => {
      const id = box.getAttribute('data-az-complete-box');
      box.querySelectorAll('[data-az-stamp-btn]').forEach((btn) => {
        if (btn.dataset.azBound === 'true') return;
        btn.dataset.azBound = 'true';
        btn.addEventListener('click', () => {
          const stamp = btn.getAttribute('data-az-stamp-btn');
          if (id && stamp) markMissionComplete(id, stamp);
        });
      });
    });

    document.querySelectorAll('[data-az-reset-btn]').forEach((btn) => {
      if (btn.dataset.azBound === 'true') return;
      btn.dataset.azBound = 'true';
      btn.addEventListener('click', () => {
        const confirmBox = document.querySelector('[data-az-reset-confirm]');
        if (confirmBox) {
          confirmBox.hidden = false;
        } else {
          clearAllProgress();
        }
      });
    });

    document.querySelectorAll('[data-az-reset-yes]').forEach((btn) => {
      if (btn.dataset.azBound === 'true') return;
      btn.dataset.azBound = 'true';
      btn.addEventListener('click', () => {
        clearAllProgress();
        const confirmBox = document.querySelector('[data-az-reset-confirm]');
        if (confirmBox) confirmBox.hidden = true;
      });
    });

    document.querySelectorAll('[data-az-reset-no]').forEach((btn) => {
      if (btn.dataset.azBound === 'true') return;
      btn.dataset.azBound = 'true';
      btn.addEventListener('click', () => {
        const confirmBox = document.querySelector('[data-az-reset-confirm]');
        if (confirmBox) confirmBox.hidden = true;
      });
    });
  }

  function initDetectiveCards() {
    document.querySelectorAll('[data-az-detective-case]').forEach((caseEl) => {
      if (caseEl.dataset.azBound === 'true') return;
      caseEl.dataset.azBound = 'true';

      const buttons = caseEl.querySelectorAll('[data-az-claim-btn]');
      const feedback = caseEl.querySelector('[data-az-detective-feedback]');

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

          if (feedback) {
            feedback.hidden = false;
            feedback.className = `az-detective-feedback ${isBug ? 'az-detective-feedback--found' : 'az-detective-feedback--hint'}`;
            const prefix = isBug
              ? '🔍 発見！まちがい（または注意が必要）な文です：'
              : '✓ この文は正しい（または妥当な）説明です：';
            feedback.innerHTML = `<strong>${prefix}</strong><p>${reason}</p>`;
          }
        });
      });
    });
  }

  function initJuiceSimulator() {
    const root = document.querySelector('[data-az-simulator="juice"]');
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
    };

    const priceVal = root.querySelector('[data-sim-price-val]');
    const stockVal = root.querySelector('[data-sim-stock-val]');
    const priceInput = root.querySelector('[data-sim-price-input]');
    const stockInput = root.querySelector('[data-sim-stock-input]');
    const weatherSelect = root.querySelector('[data-sim-weather]');
    const ecoCheckbox = root.querySelector('[data-sim-eco]');
    const runDayBtn = root.querySelector('[data-sim-run-day]');
    const runWeekBtn = root.querySelector('[data-sim-run-week]');
    const resultBox = root.querySelector('[data-sim-result]');
    const barsBox = root.querySelector('[data-sim-bars]');
    const insightBox = root.querySelector('[data-sim-insight]');

    function calcDemand(price, weatherMultiplier, ecoCup) {
      // Deterministic linear demand curve: lower price attracts more customers;
      // eco-cup adds a small community goodwill boost (+3 cups).
      const baseDemand = Math.max(0, Math.round((310 - price) / 5));
      const ecoBonus = ecoCup ? 3 : 0;
      return Math.max(0, Math.round((baseDemand + ecoBonus) * weatherMultiplier));
    }

    function simulateSingleDay(price, stock, weatherMultiplier, ecoCup) {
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

    function syncLabels() {
      if (priceVal) priceVal.textContent = `${state.price}円`;
      if (stockVal) stockVal.textContent = `${state.stock}杯`;
    }

    function renderBars(rows) {
      if (!barsBox) return;
      const maxVal = Math.max(
        1000,
        ...rows.map((r) => Math.max(r.revenue, r.totalCost)),
      );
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

    function runSingle() {
      const multMap = { sunny: 1.2, cloudy: 1.0, rainy: 0.65 };
      const labelMap = { sunny: '晴れ ☀️', cloudy: 'くもり ☁️', rainy: '雨 ☔' };
      const mult = multMap[state.weatherMode] ?? 1.0;
      const res = simulateSingleDay(state.price, state.stock, mult, state.ecoCup);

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

    function runFiveDays() {
      const rows = WEATHER_DAYS.map((w) => ({
        ...simulateSingleDay(state.price, state.stock, w.demandBonus, state.ecoCup),
        label: `${w.day}日目（${w.label}）`,
      }));
      const totalProfit = rows.reduce((acc, r) => acc + r.profit, 0);
      const totalSold = rows.reduce((acc, r) => acc + r.sold, 0);
      const totalLeftover = rows.reduce((acc, r) => acc + r.leftover, 0);
      const totalStock = state.stock * rows.length;
      const lossRate = totalStock > 0 ? Math.round((totalLeftover / totalStock) * 100) : 0;

      if (resultBox) {
        resultBox.hidden = false;
        resultBox.innerHTML = `
          <div class="az-sim-kpis">
            <div class="az-sim-kpi"><span>5日間の合計販売</span><strong>${totalSold}杯</strong></div>
            <div class="az-sim-kpi"><span>5日間の売れ残り</span><strong>${totalLeftover}杯 (${lossRate}%)</strong></div>
            <div class="az-sim-kpi"><span>5日間の合計利益</span><strong>${totalProfit >= 0 ? '+' : ''}${totalProfit}円</strong></div>
            <div class="az-sim-kpi"><span>ロス20%以下チャレンジ</span><strong>${lossRate <= 20 && totalProfit > 0 ? '★ たっせい！' : '○ もう一工夫！'}</strong></div>
          </div>
        `;
      }

      renderBars(rows);

      if (insightBox) {
        insightBox.hidden = false;
        if (totalProfit > 0 && lossRate <= 20) {
          insightBox.textContent =
            'おみごと！天気のへんかがある5日間でも、利益を出しつつ食品ロスを20%以下におさえられたね。「なぜこの数字がうまくいったか」を言葉にしてみよう！';
        } else {
          insightBox.textContent =
            '天気によって買いたい人の数が大きく変わるね。雨の日の売れ残りをへらすには、仕入れ数やねだんをどう調整するとよいかな？';
        }
      }
    }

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
      });
    }
    if (ecoCheckbox) {
      ecoCheckbox.addEventListener('change', () => {
        state.ecoCup = ecoCheckbox.checked;
      });
    }
    if (runDayBtn) runDayBtn.addEventListener('click', runSingle);
    if (runWeekBtn) runWeekBtn.addEventListener('click', runFiveDays);

    syncLabels();
  }

  function initFactCheckers() {
    document.querySelectorAll('[data-az-fact-item]').forEach((item) => {
      if (item.dataset.azBound === 'true') return;
      item.dataset.azBound = 'true';

      const expected = item.getAttribute('data-az-fact-answer');
      const explanation = item.getAttribute('data-az-fact-explain') || '';
      const resultEl = item.querySelector('[data-az-fact-result]');
      const btns = item.querySelectorAll('[data-az-fact-btn]');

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
          if (resultEl) {
            resultEl.hidden = false;
            resultEl.className = `az-fact-result ${ok ? 'az-fact-result--ok' : 'az-fact-result--retry'}`;
            resultEl.textContent = `${ok ? '○ せいかい！' : '△ もういちど考えよう：'} ${explanation}`;
          }
        });
      });
    });
  }

  function boot() {
    initGradeSwitcher();
    initCompletionBoxes();
    renderProgressWidgets();
    initDetectiveCards();
    initJuiceSimulator();
    initFactCheckers();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
  document.addEventListener('astro:page-load', boot);
})();
