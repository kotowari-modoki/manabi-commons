// ABOUTME: Exercises shared AI-Zemi controls on a small DOM without loading individual articles.
// ABOUTME: Checks visible feedback, keyboard-compatible buttons and local settings across boots.

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyStore, MANAPIKO_STAGES, MASTERY_CURRICULUM, recordAnswer, recordMission, recordSimulatorRun, STORAGE_KEYS,
} from './ai-zemi-core';
import { bindMapControls } from './ai-zemi-map-controls';
import { bootAiZemi } from './ai-zemi-boot';

type TestProfile = ReturnType<typeof createEmptyStore>['profiles'][string];
function finishAdultCheck(profile: TestProfile): TestProfile {
  for (const questionId of ['az-adult-check-first', 'az-adult-check-self', 'az-adult-check-ask']) {
    profile = recordAnswer(profile, {
      questionId, area: 'day-4', band: '3-4', tags: ['reading'], correct: true, choiceCount: 3,
    }).profile;
  }
  return recordMission(profile, { missionId: 'day-4-adult-check', stamp: 'wakatta' }).profile;
}

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('practice navigation', () => {
  function mount() {
    document.body.innerHTML = `
      <div class="az-shell"><div class="az-practice">
        <div class="az-problem">
          <details class="az-hint"><summary>ヒント</summary><p>手がかり</p></details>
          <div class="quiz-container" data-quiz-id="az-test">
            <p class="quiz-question">問題文</p>
            <div class="quiz-choices"><button class="quiz-choice">答え</button></div>
            <div class="quiz-explanation" hidden>解説</div>
            <div class="quiz-feedback" hidden></div>
          </div>
        </div>
        <div class="az-problem" data-az-fact-item data-az-fact-id="test" data-az-fact-answer="fact">
          <h2 id="メモ">資料</h2><p>問題文</p>
          <button data-az-fact-btn="fact">事実</button>
          <div data-az-fact-result hidden></div>
        </div>
        <div class="az-problem" data-az-detective-case data-az-case-id="test">
          <button data-az-claim-btn data-az-is-bug="true">文</button>
          <div data-az-detective-feedback hidden></div>
        </div>
      </div></div>`;
    return Array.from(document.querySelectorAll<HTMLElement>('.az-problem'));
  }

  function button(selector: string) {
    return document.querySelector<HTMLButtonElement>(selector)!;
  }

  it('keeps hints and attempts in place, allows skipping and shows all without recording answers', () => {
    const [one, two, three] = mount();
    bootAiZemi();
    const initial = localStorage.getItem(STORAGE_KEYS.storeV2);
    expect([one.hidden, two.hidden, three.hidden]).toEqual([false, true, true]);
    const hint = one.querySelector<HTMLDetailsElement>('.quiz-question + .az-hint')!;
    hint.open = true;
    button('.az-practice-next').click();
    bootAiZemi();
    expect(document.querySelectorAll('.az-practice-nav')).toHaveLength(1);
    expect(two.hidden).toBe(false);
    expect(document.activeElement).toBe(button('[aria-current="step"]'));
    button('.az-practice-prev').click();
    expect(one.hidden).toBe(false);
    expect(one.querySelector('details')?.open).toBe(true);
    button('.az-practice-toggle').click();
    expect([one.hidden, two.hidden, three.hidden]).toEqual([false, false, false]);
    expect(button('.az-practice-next').hidden).toBe(true);
    button('.az-practice-toggle').click();
    expect(three.hidden).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(initial);
  });

  it('marks solved questions without advancing and resumes at the first unsolved item across formats', () => {
    const [one] = mount();
    bootAiZemi();
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: true } }));
    expect(one.hidden).toBe(false);
    expect(document.querySelector('.az-toast--visible')).toBeTruthy();
    button('.az-practice-next').click();
    expect(document.querySelector('.az-toast--visible')).toBeNull();
    button('[data-az-fact-btn]').click();
    expect(document.querySelectorAll('.az-practice-number.is-solved')).toHaveLength(2);
    const problems = mount();
    bootAiZemi();
    expect(problems.map(p => p.hidden)).toEqual([true, true, false]);
    button('[data-az-claim-btn]').click();
    expect(document.querySelectorAll('.az-practice-number.is-solved')).toHaveLength(3);
    const review = mount();
    bootAiZemi();
    expect(review.map(p => p.hidden)).toEqual([false, true, true]);
  });

  it('gently says that a same-day retry counts after a review on another day, and not after a first-try correct', () => {
    const [one] = mount();
    bootAiZemi();
    const feedback = one.querySelector<HTMLElement>('.quiz-feedback')!;
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: false } }));
    feedback.hidden = false;
    feedback.textContent = '正解！';
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: true } }));
    expect(feedback.querySelector('.az-review-later')?.textContent).toContain('べつの日の復習');
    expect(feedback.textContent).not.toMatch(/まちがえた|ざんねん/);
    expect(document.querySelector('.az-practice-number.is-solved')).toBeNull();
    button('[data-az-fact-btn]').click();
    expect(document.querySelector('[data-az-fact-result] .az-review-later')).toBeNull();
  });

  it('keeps points with each answer instead of covering the next controls, including in expanded mode', () => {
    const [one, two, three] = mount();
    bootAiZemi();
    button('.az-practice-toggle').click();
    const feedback = one.querySelector<HTMLElement>('.quiz-feedback')!;
    feedback.hidden = false;
    feedback.textContent = '正解！';
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: true } }));
    button('[data-az-fact-btn]').click();
    button('[data-az-claim-btn]').click();
    expect(feedback.textContent).toMatch(/正解！.*\+\d+ XP/);
    expect(two.querySelector('[data-az-fact-result]')?.textContent).toMatch(/せいかい！.*\+\d+ XP/);
    expect(three.querySelector('[data-az-detective-feedback]')?.textContent).toMatch(/正解！.*\+\d+ XP/);
    expect(document.querySelector('.az-toast--visible')).toBeNull();
    button('[data-az-fact-btn]').click();
    button('[data-az-claim-btn]').click();
    expect(two.textContent).not.toContain('XP');
    expect(three.textContent).not.toContain('XP');
  });

  it('offers the earliest skipped problem after the last answer, without duplicating the previous button', () => {
    const [one, two, three] = mount();
    bootAiZemi();
    const next = button('.az-practice-next');
    const prev = button('.az-practice-prev');
    button('[data-az-question-id="az-detective-test"]').click();
    expect(next.hidden).toBe(true);
    button('[data-az-claim-btn]').click();
    expect(three.hidden).toBe(false);
    expect(next.hidden).toBe(false);
    expect(next.textContent).toContain('1問目にもどる');
    expect(prev.hidden).toBe(false);
    next.click();
    expect(one.hidden).toBe(false);
    expect(next.textContent).toContain('次の問題');
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: true } }));
    button('[data-az-question-id="az-detective-test"]').click();
    expect(prev.hidden).toBe(true);
    expect(next.textContent).toContain('2問目にもどる');
    next.click();
    expect(two.hidden).toBe(false);
    button('[data-az-fact-btn]').click();
    next.click();
    expect(next.hidden).toBe(true);
    expect(prev.hidden).toBe(false);
  });

  it('goes past solved questions and returns to earlier gaps without advancing on an answer', () => {
    const [one, two, three] = mount();
    bootAiZemi();
    const next = button('.az-practice-next');
    button('[data-az-question-id="az-d5-test"]').click();
    button('[data-az-fact-btn]').click();
    expect(two.hidden).toBe(false);
    button('.az-practice-prev').click();
    expect(next.textContent).toContain('3問目へ');
    next.click();
    expect(three.hidden).toBe(false);
    button('[data-az-claim-btn]').click();
    button('.az-practice-prev').click();
    expect(two.hidden).toBe(false);
    expect(next.textContent).toContain('1問目にもどる');
    expect(button('.az-practice-prev').hidden).toBe(true);
    next.click();
    expect(one.hidden).toBe(false);
    expect(document.activeElement).toBe(button('[data-az-question-id="az-test"]'));
  });

  it('shows the record and the paper activity after filling a middle gap, with review still available', () => {
    const [, two] = mount();
    const paper = document.createElement('section');
    paper.setAttribute('data-az-reflection', '');
    document.querySelector('.az-shell')!.append(paper);
    bootAiZemi();
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: true } }));
    button('[data-az-question-id="az-detective-test"]').click();
    button('[data-az-claim-btn]').click();
    button('.az-practice-next').click();
    const finish = document.querySelector<HTMLElement>('.az-practice-finish')!;
    expect(finish.hidden).toBe(true);
    button('[data-az-fact-btn]').click();
    expect(two.hidden).toBe(false);
    expect(finish.hidden).toBe(false);
    expect(finish.textContent).toContain('全3問正解');
    expect(button('.az-practice-next').textContent).toContain('見直す');
    const saved = localStorage.getItem(STORAGE_KEYS.storeV2);
    const jump = button('.az-practice-finish button');
    expect(jump.textContent).toContain('紙');
    jump.click();
    expect(document.activeElement).toBe(paper);
    button('.az-practice-next').click();
    expect(button('[aria-current="step"]').textContent).toBe('3');
    button('.az-practice-toggle').click();
    bootAiZemi();
    expect(document.querySelectorAll('.az-practice-finish')).toHaveLength(1);
    expect(finish.hidden).toBe(false);
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(saved);
    localStorage.clear();
    bootAiZemi();
    expect(finish.hidden).toBe(true);
    expect(button('.az-practice-next').textContent).toContain('次の問題');
  });

  it.each([
    ['Step 2', '<div class="az-step-section" id="step-2"><h2>つぎのステップ</h2></div>'],
    ['ふり返り', '<section data-az-complete-box="day-1"></section>'],
  ])('offers %s after a completed step without skipping ahead automatically', (label, content) => {
    mount();
    const group = document.querySelector<HTMLElement>('.az-practice')!;
    const step = document.createElement('div');
    step.className = 'az-step-section';
    group.before(step);
    step.append(group);
    step.insertAdjacentHTML('afterend', content);
    bootAiZemi();
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: true } }));
    button('[data-az-fact-btn]').click();
    button('[data-az-claim-btn]').click();
    const jump = button('.az-practice-finish button');
    expect(jump.textContent).toContain(label);
    expect(document.activeElement).not.toBe(step.nextElementSibling);
    jump.click();
    expect(document.activeElement).toBe(step.nextElementSibling);
  });

  it('honors links to headings on entry and on hash change', () => {
    const [one, two] = mount();
    window.history.replaceState(null, '', '#メモ');
    try {
      bootAiZemi();
      expect(one.hidden).toBe(true);
      expect(two.hidden).toBe(false);
      button('.az-practice-prev').click();
      bootAiZemi();
      expect(two.hidden).toBe(true);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(two.hidden).toBe(false);
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });

  it('keeps a fresh solution on navigation and lets the learner retry without reloading or scoring again', () => {
    const [one] = mount();
    one.insertAdjacentHTML('afterbegin', `
      <details open><summary>資料</summary></details>
      <div class="az-word"><details open><summary>図のヒント</summary></details></div>`);
    bootAiZemi();
    const feedback = one.querySelector<HTMLElement>('.quiz-feedback')!;
    const explanation = one.querySelector<HTMLElement>('.quiz-explanation')!;
    const choice = button('.quiz-choice');
    const hint = one.querySelector<HTMLDetailsElement>('.az-hint')!;
    hint.innerHTML += '<details open><summary>もう一つのヒント</summary></details>';
    hint.open = true;
    const solve = () => {
      choice.disabled = true;
      choice.classList.add('correct');
      feedback.hidden = explanation.hidden = false;
      feedback.textContent = '正解！';
      document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: true } }));
    };
    solve();
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    button('.az-practice-next').click();
    button('.az-practice-prev').click();
    expect(explanation.hidden).toBe(false);
    expect(hint.open).toBe(true);
    expect(button('.az-redo').textContent).toContain('もう一度とく');
    button('.az-redo').click();
    expect(choice.disabled).toBe(false);
    expect(choice.classList.contains('correct')).toBe(false);
    expect(feedback.hidden && explanation.hidden).toBe(true);
    expect(one.querySelector('.az-redo, .az-practice-points, .az-hint[open], .az-hint [open], .az-word [open]')).toBeNull();
    expect(one.querySelector(':scope > details[open]')).toBeTruthy();
    expect(document.activeElement).toBe(one.querySelector('.az-redo-note'));
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    solve();
    expect(one.querySelector('.az-redo-note, .az-practice-points')).toBeNull();
    expect(one.querySelectorAll('.az-redo')).toHaveLength(1);
    expect(explanation.hidden).toBe(false);
  });

  it('clears only the selected fact or detective problem, keeping the other answer and earned progress', () => {
    const [, fact, detective] = mount();
    bootAiZemi();
    button('.az-practice-toggle').click();
    const factChoice = button('[data-az-fact-btn]');
    const claim = button('[data-az-claim-btn]');
    factChoice.click();
    claim.click();
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    button('[data-az-fact-item] .az-redo').click();
    expect(factChoice.getAttribute('aria-pressed')).toBe('false');
    expect(fact.querySelector('.az-fact-btn--selected, .az-practice-points')).toBeNull();
    expect(fact.querySelector('[data-az-fact-result]')?.hasAttribute('hidden')).toBe(true);
    expect(claim.getAttribute('aria-pressed')).toBe('true');
    expect(detective.querySelector('.az-claim-label')).toBeTruthy();
    button('[data-az-detective-case] .az-redo').click();
    expect(claim.getAttribute('aria-pressed')).toBe('false');
    expect(detective.querySelector('.az-claim-label, .az-claim--found, .az-practice-points')).toBeNull();
    expect(detective.querySelector('[data-az-detective-feedback]')?.hasAttribute('hidden')).toBe(true);
    expect(document.querySelectorAll('.is-solved')).toHaveLength(2);
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    factChoice.click();
    claim.click();
    expect(document.querySelector('.az-practice-points, .az-redo-note')).toBeNull();
  });

  it('lets a learner reread a restored explanation and hides it for another try', () => {
    const store = createEmptyStore();
    store.profiles.default = recordAnswer(store.profiles.default, {
      questionId: 'az-test', band: '3-4', area: 'day-1', tags: [], correct: true, choiceCount: 2,
    }).profile;
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
    const [one] = mount();
    one.querySelector('.quiz-feedback')!.innerHTML = '<button class="quiz-retry">復習</button>';
    const explanation = one.querySelector<HTMLElement>('.quiz-explanation')!;
    bootAiZemi();
    expect(one.querySelectorAll('.az-redo')).toHaveLength(1);
    expect(explanation.hidden).toBe(false);
    button('.quiz-retry').click();
    expect(explanation.hidden).toBe(true);
    bootAiZemi();
    expect(explanation.hidden).toBe(true);
  });
});

describe('learning records', () => {
  function mountRecords() {
    document.body.innerHTML = `
      <strong data-az-week-total></strong><span data-az-week-goal></span>
      <ol data-az-week-calendar></ol><strong data-az-mastered-total></strong>
      <div data-az-weekly-chart></div><div data-az-mastery-grid></div>
      <h3 id="az-review-title" data-az-review-heading tabindex="-1"></h3>
      <div data-az-review-result hidden tabindex="-1"></div>
      <details data-az-review-recap hidden><summary><strong></strong></summary><ul></ul></details>
      <ul data-az-review-list></ul>`;
    bootAiZemi();
    return document.querySelector<HTMLElement>('[data-az-review-list]')!;
  }

  function saveQuestions(...ids: string[]) {
    const store = createEmptyStore();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    for (const questionId of ids) {
      store.profiles.default = recordAnswer(store.profiles.default, {
        questionId, area: 'day-1', band: '3-4', tags: ['calc'], correct: false,
        choiceCount: 4, now: yesterday,
      }).profile;
    }
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
  }

  it('places each active day once on a Monday to Sunday calendar across the new year', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2027, 0, 1, 12));
      const store = createEmptyStore();
      store.profiles.default.streak.activityLog = {
        '2026-12-27': ['before'], '2026-12-28': ['a', 'b'], '2026-12-31': ['c'], '2027-01-01': ['d'],
      };
      localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
      mountRecords();
      const days = document.querySelectorAll('[data-az-week-calendar] li');
      expect(days).toHaveLength(7);
      expect(days[0].textContent).toContain('月');
      expect(days[6].textContent).toContain('日');
      expect(days[4].getAttribute('aria-current')).toBe('date');
      expect(days[4].getAttribute('aria-label')).toContain('1月1日');
      expect(Array.from(days).filter(d => d.classList.contains('is-active'))).toHaveLength(3);
      expect(document.querySelector('[data-az-week-total]')?.textContent).toContain('3日');
      expect(document.querySelector('[data-az-week-goal]')?.textContent).toContain('クリア');
      const fills = document.querySelectorAll<HTMLElement>('.az-chart-fill');
      expect(fills[0].style.height).toBe('0%');
      expect(fills[3].style.height).toBe('43%');
    } finally {
      vi.useRealTimers();
    }
  });

  it('links to the next unit when no review is due and counts mastered units separately from stamps', () => {
    const list = mountRecords();
    expect(list.querySelector('a')?.hash).toBe('#step-1');
    for (const id of ['az-d1-34-q1', 'az-d1-34-q2', 'az-d1-34-q3']) {
      document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, correct: true } }));
      if (id === 'az-d1-34-q1') expect(list.querySelector('a')?.hash).toBe('#resume-logic-1');
    }
    expect(document.querySelector('[data-az-mastered-total]')?.textContent).toMatch(/^1 /);
    expect(list.querySelector('a')?.hash).toBe('#step-2');
    expect(document.querySelectorAll('[data-az-week-calendar] .is-active')).toHaveLength(1);
    expect(document.querySelector('[data-az-review-recap]')?.hasAttribute('hidden')).toBe(true);
  });

  it('groups today’s successful reviews by unit, including retries past the XP limit, without counting a question twice', () => {
    saveQuestions('az-d1-34-q1', 'az-d1-34-q3', 'az-d1-56-q2', 'az-spark-34-1');
    const list = mountRecords();
    const recap = document.querySelector<HTMLDetailsElement>('[data-az-review-recap]')!;
    const answer = (id: string, correct = true) => document.dispatchEvent(
      new CustomEvent('manabi:quiz-answer', { detail: { id, correct } }));
    answer('az-d1-34-q1', false);
    expect(recap.hidden).toBe(true);
    answer('az-d1-34-q1');
    answer('az-d1-34-q1');
    answer('az-d1-34-q3');
    answer('az-d1-56-q2');
    expect(recap.hidden).toBe(false);
    expect(recap.querySelector('strong')?.textContent).toBe('3問');
    expect(recap.querySelectorAll('li')).toHaveLength(2);
    expect(recap.querySelector('li')?.textContent).toContain('計算のくふう＆文のしょうこ');
    expect(recap.querySelector('li')?.textContent).toContain('2問');
    expect(list.children).toHaveLength(1);
    list.querySelector('button')!.click();
    list.querySelectorAll<HTMLButtonElement>('.az-spark-choice')[1].click();
    expect(recap.querySelector('strong')?.textContent).toBe('4問');
    expect(recap.querySelector('li:last-child')?.textContent).toContain('ひらめき算数');
    expect(document.querySelector('[data-az-review-result]')?.textContent).not.toContain('XP');
    expect(list.textContent).toContain('1問目から');
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    recap.querySelector('summary')!.click();
    expect(recap.open).toBe(true);
    bootAiZemi();
    expect(recap.querySelectorAll('li')).toHaveLength(3);
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.storeV2 }));
    expect(recap.hidden).toBe(true);
    expect(recap.open).toBe(false);
    expect(recap.textContent).not.toContain('ひらめき算数');
  });

  it('counts a review on its local date only and keeps the first gap as the next step', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 31, 23, 58));
      saveQuestions('az-d1-34-q1', 'az-d1-34-q3');
      const list = mountRecords();
      const recap = document.querySelector<HTMLDetailsElement>('[data-az-review-recap]')!;
      for (const id of ['az-d1-34-q1', 'az-d1-34-q3']) {
        document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, correct: true } }));
      }
      expect(recap.querySelector('strong')?.textContent).toBe('2問');
      expect(list.textContent).toContain('2問目から');
      expect(list.querySelector('a')?.hash).toBe('#resume-logic-1');
      vi.setSystemTime(new Date(2027, 0, 1, 0, 1));
      bootAiZemi();
      expect(recap.hidden).toBe(true);
      // Spaced review (T361): a question answered right on review comes back 1 day later.
      expect(list.textContent).toContain('おさらい');
      expect(list.textContent).not.toContain('2問目から');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [['az-sim-eco-q1'], '実験', '#resume-sim-3'],
    [['az-report-claim', 'az-report-other-view'], 'ふり返り', '#resume-news-4'],
  ] as const)('names the activity at the resume link after reviewing %s', (ids, label, hash) => {
    saveQuestions(...ids);
    const list = mountRecords();
    for (const id of ids) {
      document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, correct: true } }));
    }
    expect(list.textContent).toContain(label);
    expect(list.querySelector('a')?.hash).toBe(hash);
  });

  it('offers at most three reviews and opens the requested problem ahead of the first unfinished one', () => {
    saveQuestions('az-d1-34-q2', 'az-d1-34-q3', 'az-d1-56-q1', 'az-d1-56-q2');
    const list = mountRecords();
    expect(list.children).toHaveLength(3);
    const link = list.querySelector('a')!;
    expect(link.hash).toBe('#review-az-d1-34-q2');
    expect(list.children[0].textContent).toContain('2問目');
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    window.history.replaceState(null, '', link.hash);
    try {
      document.body.innerHTML = `<div class="az-shell"><div class="az-practice">
        <div class="az-problem"><div class="quiz-container" data-quiz-id="az-d1-34-q1"></div></div>
        <div class="az-problem"><div class="quiz-container" data-quiz-id="az-d1-34-q2"></div></div>
      </div></div>`;
      bootAiZemi();
      expect(document.querySelector('[aria-current="step"]')?.textContent).toBe('2');
      expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });

  it('keeps a solved inline review explanation available when the queue refreshes', () => {
    saveQuestions('az-spark-34-1');
    const list = mountRecords();
    const open = list.querySelector('button')!;
    open.click();
    expect(open.getAttribute('aria-expanded')).toBe('true');
    const choices = list.querySelectorAll<HTMLButtonElement>('.az-spark-choice');
    choices[0].click();
    expect(list.textContent).toContain('ヒント');
    expect(choices[0].getAttribute('aria-pressed')).toBe('true');
    choices[2].click();
    expect(choices[0].getAttribute('aria-pressed')).toBe('false');
    expect(choices[2].getAttribute('aria-pressed')).toBe('true');
    choices[1].click();
    const result = document.querySelector<HTMLElement>('[data-az-review-result]')!;
    expect(result.hidden).toBe(false);
    expect(result.textContent).toContain('おつりはいくら？');
    expect(result.querySelector('strong')?.textContent).toContain('140円');
    expect(result.textContent).toContain('500 − 360');
    expect(document.activeElement).toBe(result);
    expect(list.querySelector('.az-review-inline')).toBeNull();
    expect(document.querySelector('.az-mastery-card')?.textContent).toContain('1問');
  });

  it('opens the linked mini quiz by ID even when two topics have the same name, without submitting an answer', () => {
    saveQuestions('az-spark-34-3', 'az-spark-56-3', 'az-ox-1', 'az-d1-34-q1');
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    window.history.replaceState(null, '', '#review-az-spark-56-3');
    try {
      const list = mountRecords();
      const opened = () => list.querySelectorAll('.az-review-inline:not([hidden])');
      expect(list.children).toHaveLength(3);
      expect(opened()).toHaveLength(1);
      expect(opened()[0].textContent).toContain('材料費80円');
      expect(document.activeElement).toBe(opened()[0].querySelector('.az-spark-q'));
      expect(document.activeElement?.id).toBe(location.hash.slice(1));
      expect(list.querySelectorAll('[aria-expanded="true"]')).toHaveLength(1);
      window.history.replaceState(null, '', '#review-az-ox-1');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(opened()).toHaveLength(1);
      expect(opened()[0].textContent).toContain('○か×か');
      expect(list.querySelectorAll('[aria-expanded="true"]')).toHaveLength(1);
      expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
      const selected = list.querySelector<HTMLButtonElement>('[aria-expanded="true"]')!;
      selected.click();
      expect(opened()).toHaveLength(0);
      expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });

  it('keeps the question in focus when switching between mini quizzes from the list', () => {
    saveQuestions('az-spark-34-2', 'az-spark-34-3');
    const list = mountRecords();
    const toggles = list.querySelectorAll<HTMLButtonElement>('[aria-expanded]');
    toggles[0].click();
    toggles[1].click();
    expect(toggles[0].getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement?.id).toBe('review-az-spark-34-3');
  });

  it('explains a correct answer without promising saved progress if storage is unavailable', () => {
    saveQuestions('az-spark-34-1');
    const list = mountRecords();
    list.querySelector('button')!.click();
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    try {
      list.querySelectorAll<HTMLButtonElement>('.az-spark-choice')[1].click();
      const feedback = list.querySelector('.az-spark-feedback--ok')!;
      expect(feedback.textContent).toContain('140円');
      expect(feedback.textContent).toContain('保存できなかった');
      expect(feedback.textContent).not.toContain('XP');
      expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    } finally {
      write.mockRestore();
    }
  });

  it('returns a stale mini quiz link to the list without opening an unrelated question at its old position', () => {
    saveQuestions('az-ox-1');
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    window.history.replaceState(null, '', '#review-az-spark-34-1');
    try {
      const list = mountRecords();
      expect(document.activeElement).toBe(document.querySelector('[data-az-review-heading]'));
      expect(list.querySelector('[aria-expanded="true"]')).toBeNull();
      expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });

  it('shows a word problem due for review with new numbers and a recomputed answer, and the original otherwise', () => {
    const wordHtml = (id: string) => `<div class="az-shell"><div class="az-problem" id="review-${id}"><section class="az-word">
      <p>1ふくろにクッキーが6こずつ入っています。4ふくろでは、全部で何こありますか。</p>
      <details><summary>ヒント1</summary><p>4ふくろ</p></details>
      <details><summary>ヒント2</summary><p>4つに分けよう</p>
        <div class="az-strip" role="img" aria-label="old"><div class="az-strip-whole">全部で ？こ</div>
        <div class="az-strip-parts"><span>6こ</span><span>6こ</span><span>6こ</span><span>6こ</span></div></div></details>
      <details><summary>ヒント3</summary><p>6×4</p></details>
      <div class="quiz-container" data-answer="1" data-quiz-id="${id}">
        <p class="quiz-question">クッキーは全部で何こ？</p>
        <div class="quiz-choices"><button class="quiz-choice">10こ</button><button class="quiz-choice">24こ</button><button class="quiz-choice">18こ</button></div>
        <div class="quiz-explanation" hidden>6×4＝24</div><div class="quiz-feedback" hidden></div>
      </div></section></div></div>`;
    saveQuestions('az-words-3-1');
    window.history.replaceState(null, '', '#review-az-words-3-1');
    try {
      document.body.innerHTML = wordHtml('az-words-3-1');
      bootAiZemi();
      const word = document.querySelector<HTMLElement>('.az-word')!;
      const quiz = word.querySelector<HTMLElement>('.quiz-container')!;
      const body = word.querySelector(':scope > p:not(.az-variant-note)')!.textContent!;
      const [perBag, bags] = body.match(/\d+/g)!.slice(1).map(Number);
      expect(word.querySelector('.az-variant-note')?.textContent).toContain('数字をかえた');
      expect(`${perBag}x${bags}`).not.toBe('6x4');
      const choices = Array.from(quiz.querySelectorAll('.quiz-choice'), b => b.textContent);
      expect(choices[Number(quiz.dataset.answer)]).toBe(`${perBag * bags}こ`);
      expect(word.querySelectorAll('.az-strip-parts span')).toHaveLength(bags);
      expect(quiz.querySelector('.quiz-explanation')?.textContent).toContain(`${perBag}×${bags}＝${perBag * bags}`);
      bootAiZemi();
      expect(word.querySelectorAll('.az-variant-note')).toHaveLength(1);
      // Not due for review: the original problem stays.
      localStorage.clear();
      document.body.innerHTML = wordHtml('az-words-3-1');
      bootAiZemi();
      expect(document.querySelector('.az-variant-note')).toBeNull();
      expect(document.querySelector<HTMLElement>('.quiz-container')!.dataset.answer).toBe('1');
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });

  it('keeps a way back to the list and follows the review queue only after the linked problem is solved', () => {
    saveQuestions('az-d1-34-q2', 'az-d1-56-q1', 'az-logic-order');
    const links = mountRecords().querySelectorAll('a');
    window.history.replaceState(null, '', links[0].hash);
    try {
      document.body.innerHTML = `<div class="az-shell"><div class="az-practice">
        ${['az-d1-34-q2', 'az-d1-34-q3', 'az-d1-56-q1'].map(id =>
          `<div class="az-problem"><div class="quiz-container" data-quiz-id="${id}"></div></div>`).join('')}
      </div></div>`;
      bootAiZemi();
      const answer = (id: string, correct: boolean) => document.dispatchEvent(
        new CustomEvent('manabi:quiz-answer', { detail: { id, correct } }));
      const route = () => document.querySelector<HTMLElement>('.az-review-route')!;
      const next = () => route().querySelector<HTMLAnchorElement>('.az-review-next');
      expect(route().querySelector('a')?.getAttribute('href')).toBe('/ai-zemi/#az-review-title');
      answer('az-d1-34-q2', false);
      expect(next()).toBeNull();
      answer('az-d1-34-q2', true);
      expect(next()?.href).toBe(links[1].href);
      expect(next()?.textContent).toContain('1問目');
      expect(document.querySelector('[aria-current="step"]')?.textContent).toBe('1');
      const saved = localStorage.getItem(STORAGE_KEYS.storeV2);
      window.history.replaceState(null, '', links[1].hash);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(document.querySelectorAll('.az-review-route')).toHaveLength(1);
      expect(route().parentElement?.id).toBe('review-az-d1-56-q1');
      expect(next()).toBeNull();
      expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(saved);
      answer('az-d1-56-q1', true);
      expect(next()?.href).toBe(links[2].href);
      expect(next()?.textContent).toContain('2問目');
      window.history.replaceState(null, '', '#step-1');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      expect(route()).toBeNull();
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });

  it.each([true, false])('returns to the right home section after a standalone review (mini quiz left: %s)', pending => {
    saveQuestions('az-sim-eco-q1', ...(pending ? ['az-spark-34-1'] : []));
    document.body.innerHTML = '<div class="az-shell"><div class="quiz-container" data-quiz-id="az-sim-eco-q1"></div></div>';
    window.history.replaceState(null, '', '#review-az-sim-eco-q1');
    try {
      bootAiZemi();
      document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-sim-eco-q1', correct: true } }));
      const route = document.querySelector<HTMLElement>('.quiz-container .az-review-route')!;
      expect(route.querySelectorAll('a')).toHaveLength(pending ? 2 : 1);
      expect(route.querySelector('a')?.hash).toBe('#az-review-title');
      if (pending) {
        expect(route.querySelector('.az-review-next')?.getAttribute('href')).toBe('/ai-zemi/#review-az-spark-34-1');
      } else {
        expect(route.textContent).toContain('1問');
      }
      expect(route.textContent).toContain(pending ? 'ひらめき算数' : 'つぎの一歩');
      localStorage.clear();
      bootAiZemi();
      expect(document.querySelector('.az-review-route')).toBeNull();
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });

  it('starts a new attempt only on the linked standalone quiz without revealing its solution', () => {
    document.body.innerHTML = `<div class="az-shell">
      <div class="quiz-container" data-quiz-id="az-test">
        <div class="quiz-explanation" hidden>解説</div>
        <div class="quiz-feedback"><button class="quiz-retry">復習</button></div>
      </div>
    </div>`;
    const retry = vi.fn();
    document.querySelector('.quiz-retry')!.addEventListener('click', retry);
    window.history.replaceState(null, '', '#review-az-test');
    try {
      bootAiZemi();
      bootAiZemi();
      expect(retry).toHaveBeenCalledTimes(1);
      expect(document.querySelector<HTMLElement>('.quiz-explanation')?.hidden).toBe(true);
      expect(document.activeElement).toBe(document.querySelector('.quiz-container'));
    } finally {
      window.history.replaceState(null, '', location.pathname);
    }
  });
});

describe('detective choices', () => {
  it('distinguishes a successful find from a retry and clears the previous label', () => {
    document.body.innerHTML = `
      <section data-az-detective-case>
        <button data-az-claim-btn data-az-is-bug="false">文A</button>
        <button data-az-claim-btn data-az-is-bug="true" data-az-reason="理由">文B</button>
        <div data-az-detective-feedback hidden></div>
      </section>`;
    bootAiZemi();
    const [retry, found] = document.querySelectorAll('button');
    const feedback = document.querySelector('[data-az-detective-feedback]')!;
    retry.click();
    expect(retry.textContent).toContain('正しい文');
    expect(retry.textContent).not.toContain('まちがい');
    expect(feedback.textContent).toContain('これは正しい文だよ');
    expect(feedback.textContent).toContain('まちがいはほかにある');
    found.click();
    expect(retry.textContent).toBe('文A');
    expect(retry.getAttribute('aria-pressed')).toBe('false');
    expect(found.getAttribute('aria-pressed')).toBe('true');
    expect(found.textContent).toContain('正解');
    expect(found.textContent).toContain('AIのまちがい');
    expect(feedback.textContent).toMatch(/正解.*理由/);
    found.click();
    expect(found.querySelectorAll('.az-claim-label')).toHaveLength(1);
  });
});

describe('Manapiko conversations', () => {
  function mount() {
    document.body.innerHTML = `
      <button data-az-manapiko-btn></button>
      <span data-az-labot-msg></span><a data-az-talk-link hidden></a>
      <button data-az-topic="next"></button><button data-az-topic="tip"></button>
      <button data-az-topic="rest"></button>
      <ol>${MANAPIKO_STAGES.map(() => '<li data-az-growth-step></li>').join('')}</ol>`;
    bootAiZemi();
    return {
      robot: document.querySelector<HTMLButtonElement>('[data-az-manapiko-btn]')!,
      message: document.querySelector('[data-az-labot-msg]')!,
      link: document.querySelector<HTMLAnchorElement>('[data-az-talk-link]')!,
      topics: document.querySelectorAll<HTMLButtonElement>('[data-az-topic]'),
      steps: document.querySelectorAll<HTMLElement>('[data-az-growth-step]'),
    };
  }

  function answer(id: string, correct: boolean) {
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, correct } }));
  }

  it('offers a first activity, a thinking prompt or a break without saving a conversation', () => {
    const { robot, message, link, topics: [next, tip, rest] } = mount();
    const before = { ...localStorage };
    next.click();
    expect(link.hidden).toBe(false);
    expect(link.hash).toBe('#step-1');
    expect(link.textContent).toContain('計算');
    tip.click();
    expect(message.textContent).toContain('問題');
    expect(next.getAttribute('aria-pressed')).toBe('false');
    expect(tip.getAttribute('aria-pressed')).toBe('true');
    rest.click();
    expect(link.hidden).toBe(true);
    expect(message.textContent).toContain('星はへらない');
    robot.click();
    expect(rest.getAttribute('aria-pressed')).toBe('false');
    expect(message.textContent).not.toContain('星はへらない');
    expect({ ...localStorage }).toEqual(before);
  });

  it('matches the current island and updates the next destination when the unit is finished', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(2026, 11, 7, 10));
      const { link, message, topics: [next, tip] } = mount();
      tip.click();
      answer('az-detective-56-1', false);
      expect(message.textContent).toContain('文');
      expect(link.pathname).toContain('day-2-ai-detective');
      expect(link.hash).toBe('#resume-detective-2');
      next.click();
      expect(link.textContent).toContain('つづき');
      answer('az-detective-56-1', true);
      MASTERY_CURRICULUM[1].units[1].questionIds!.slice(1).forEach(id => answer(id, true));
      // The question solved only after a wrong try today counts after a correct review on another day.
      expect(link.pathname).toContain('day-2-ai-detective');
      vi.setSystemTime(new Date(2026, 11, 8, 10));
      answer('az-detective-56-1', true);
      expect(link.pathname).toContain('day-1-foundations');
      expect(link.hash).toBe('#step-1');
      expect(link.textContent).not.toContain('つづき');
    } finally {
      vi.useRealTimers();
    }
  });

  it('explains the remaining task when a quiz alone does not finish a unit', () => {
    const { message, topics: [next] } = mount();
    answer('az-sim-lever-q1', true);
    next.click();
    expect(message.textContent).toContain('実験');
    for (const id of ['az-d5-fact-1', 'az-d5-fact-2', 'az-d5-q1']) answer(id, true);
    expect(message.textContent).toContain('スタンプ');
  });

  it('marks a first attempt as growth and restores the unfinished step on return', () => {
    const { steps } = mount();
    expect(steps[0].getAttribute('aria-current')).toBe('step');
    answer('az-d1-56-q1', false);
    expect(steps[0].hasAttribute('aria-current')).toBe(false);
    expect(steps[1].getAttribute('aria-current')).toBe('step');
    const resumed = mount();
    expect(resumed.link.hash).toBe('#resume-logic-2');
    expect(resumed.link.hidden).toBe(false);
    expect(resumed.steps[1].getAttribute('aria-current')).toBe('step');
  });

  it('offers a choice of units for review after mastery and marks only the final growth step', () => {
    const store = createEmptyStore();
    let profile = store.profiles.default;
    for (const unit of MASTERY_CURRICULUM.flatMap(category => category.units)) {
      if (unit.missionId) profile = recordMission(profile, { missionId: unit.missionId, stamp: 'wakatta' }).profile;
      for (const questionId of unit.questionIds ?? []) {
        profile = recordAnswer(profile, {
          questionId, band: '3-4', area: unit.categoryId, tags: [], correct: true, choiceCount: 2,
        }).profile;
      }
    }
    store.profiles.default = profile;
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
    const { steps, link, topics: [next, tip] } = mount();
    expect(document.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(steps[4].getAttribute('aria-current')).toBe('step');
    next.click();
    expect(link.hash).toBe('#az-all');
    tip.click();
    expect(link.hash).toBe('#az-all');
  });
});

describe('Manapiko sound', () => {
  function mount() {
    document.body.innerHTML = `
      <button data-az-manapiko-btn></button><button data-az-sound></button>
      <span data-az-labot-msg></span>`;
    bootAiZemi();
    return document.querySelectorAll('button');
  }

  it('plays a quiet short tone on tap only, remembers mute and can unmute', () => {
    const stop = vi.fn();
    const ramp = vi.fn();
    const param = { setValueAtTime: vi.fn(), linearRampToValueAtTime: ramp };
    vi.stubGlobal('AudioContext', class {
      currentTime = 0;
      createOscillator() { return { frequency: param, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop }; }
      createGain() { return { gain: param, connect: vi.fn() }; }
    });
    const [talk, toggle] = mount();
    expect(stop).not.toHaveBeenCalled();
    talk.click();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(stop.mock.calls[0][0]).toBeLessThan(0.4);
    expect(ramp.mock.calls[0][0]).toBeGreaterThan(0);
    expect(ramp.mock.calls[0][0]).toBeLessThanOrEqual(0.05);
    toggle.click();
    const [again, sound] = mount();
    expect(sound.getAttribute('aria-pressed')).toBe('false');
    again.click();
    expect(stop).toHaveBeenCalledTimes(1);
    sound.click();
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    again.click();
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('still talks if audio is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined);
    const [talk] = mount();
    const line = document.querySelector('[data-az-labot-msg]')!;
    const previous = line.textContent;
    talk.click();
    expect(line.textContent).not.toBe(previous);
  });
});

it('refreshes the study link, including the step, as an attempt is saved and completed', () => {
  document.body.innerHTML = `
    <div data-az-study>
      <span data-az-study-label></span><h2></h2><p></p>
      <a data-az-study-link><span></span></a>
    </div>
    <article data-az-mission-card="day-1"><span data-az-mission-status></span></article>
    <article data-az-mission-card="day-2"><span data-az-mission-status></span></article>`;
  bootAiZemi();
  const link = document.querySelector('a')!;
  expect(link.hash).toBe('#step-1');
  expect(link.textContent).toBe('はじめる');
  function solve(id: string) {
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, correct: true } }));
  }
  solve('az-d1-56-q1');
  expect(link.hash).toBe('#resume-logic-2');
  expect(link.search).toBe('');
  expect(link.textContent).toBe('つづきから');
  expect(document.querySelector('[data-az-mission-card="day-1"]')!.textContent).toContain('とちゅう');
  expect(document.querySelector('[data-az-mission-card="day-2"]')!.textContent).not.toContain('とちゅう');
  expect(document.querySelector('h2')!.textContent).toContain('割合');
  expect(document.querySelector('[data-az-study-label]')!.textContent).toContain('1 / 3問');
  solve('az-d1-56-q2');
  solve('az-d1-56-q3');
  expect(link.hash).toBe('#step-1');
  expect(link.textContent).toBe('はじめる');
  expect(document.querySelector('[data-az-mission-card="day-1"]')!.textContent).toContain('単元マスター');
});

describe('lesson navigation', () => {
  const home = '/ai-zemi/';
  afterEach(() => window.history.replaceState(null, '', '/'));

  function mount(path: string, lesson = '') {
    window.history.replaceState(null, '', home + path);
    document.body.innerHTML = `
      <div class="az-shell">
        <nav class="az-topbar"><a class="az-back-link" href="${home}">探検基地</a></nav>
        ${lesson}
        <a class="az-cta" href="${home}">探検基地</a>
        <a class="az-cta az-cta--secondary" href="${home}day-2-ai-detective/">Day 2 へ →</a>
      </div>`;
    bootAiZemi();
    return document.querySelector<HTMLElement>('.az-lesson-route')!;
  }

  function saveAnswers(...questions: string[]) {
    const store = createEmptyStore();
    for (const questionId of questions) {
      store.profiles.default = recordAnswer(store.profiles.default, {
        questionId, area: 'day-1', correct: true, band: '3-4', choiceCount: 3, tags: [],
      }).profile;
    }
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
  }

  it('resumes the first gap on this device, keeping the introduction and manual navigation available', () => {
    saveAnswers('az-d1-56-q1', 'az-d1-56-q3');
    const html = MASTERY_CURRICULUM[0].units.slice(0, 2).map(unit => `
      <section id="step-${unit.step}"><div class="az-practice">
        ${unit.questionIds!.map(id => `<div class="az-problem"><div data-quiz-id="${id}"></div></div>`).join('')}
      </div></section>`).join('');
    mount('day-1-foundations/#resume-logic-2', html);
    const banner = document.querySelector<HTMLElement>('#step-2 .az-resume')!;
    expect(document.activeElement).toBe(banner);
    expect(banner.nextElementSibling?.classList.contains('az-practice')).toBe(true);
    expect(banner.querySelector('a')?.hash).toBe('#step-2');
    expect(document.querySelector('#step-2 [aria-current]')?.textContent).toBe('2');
    const selected = document.querySelector<HTMLButtonElement>('[data-az-question-id="az-d1-56-q3"]')!;
    selected.click();
    bootAiZemi();
    expect(document.activeElement).toBe(selected);
    expect(selected.hasAttribute('aria-current')).toBe(true);
    expect(document.querySelectorAll('.az-resume')).toHaveLength(1);
  });

  it('opens the experiment before its quiz and returns to the quiz once the lab is clear', () => {
    const store = createEmptyStore();
    const html = `<ol><li>実験の手順とクリアの条件</li></ol>
      <section data-az-lab="eco-power" data-az-bound="true"></section>
      <div class="quiz-container" data-quiz-id="az-sim-eco-q1"></div>`;
    for (const cleared of [false, true]) {
      store.profiles.default = recordSimulatorRun(store.profiles.default, 'eco-power', cleared).profile;
      localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
      mount('unit-eco-power-lab/#resume-sim-3', html);
      const banner = document.querySelector('.az-resume')!;
      expect(banner.nextElementSibling?.matches(cleared ? '.quiz-container' : 'ol')).toBe(true);
      expect(banner.querySelector('a')?.hash).toBe('#_top');
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.storeV2)!).profiles.default.points.totalEarned)
        .toBe(store.profiles.default.points.totalEarned);
    }
  });

  it('opens the activity before a reflection stamp, without stamping it or retrying the quiz', () => {
    saveAnswers('az-report-claim', 'az-report-other-view');
    mount('unit-future-report/#resume-news-4', `
      <div class="quiz-container" data-quiz-id="az-report-claim">
        <div class="quiz-feedback"><button class="quiz-retry">復習</button></div>
        <p class="quiz-explanation" hidden>解説</p>
      </div>
      <section data-az-reflection>紙で考える</section>
      <section data-az-complete-box="day-5-step-4"><button data-az-stamp-btn="wakatta">わかった</button></section>`);
    expect(document.querySelector('.az-resume + [data-az-reflection]')).toBeTruthy();
    expect(document.querySelector('.quiz-explanation[hidden]')).toBeNull();
    expect(document.querySelector('[data-az-stamp-btn]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('preserves each original reflection prompt, including when a saved stamp is cleared', () => {
    saveAnswers('az-d5-news1-fact-1', 'az-d5-news1-fact-2', 'az-news1-source');
    mount('unit-real-news-1/#resume-news-2', `
      <section data-az-complete-box="day-5-step-2">
        <p data-az-complete-status>たしかめ方を思い出そう。</p>
        <button data-az-stamp-btn="wakatta">わかった</button>
      </section>`);
    const status = document.querySelector('.az-resume + section [data-az-complete-status]')!;
    expect(status.textContent).toBe('たしかめ方を思い出そう。');
    document.querySelector<HTMLButtonElement>('[data-az-stamp-btn]')!.click();
    expect(status.textContent).toContain('きろく済み');
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(createEmptyStore()));
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.storeV2 }));
    expect(status.textContent).toBe('たしかめ方を思い出そう。');
  });

  it('does not jump to the wrong lesson or skip a fresh or completed unit on a stale link', () => {
    const lesson = '<section id="step-2"><div class="quiz-container" data-quiz-id="az-d1-56-q1"></div></section>';
    mount('day-1-foundations/#resume-logic-2', lesson);
    expect(document.querySelector('.az-resume')).toBeNull();
    saveAnswers('az-d1-56-q2');
    mount('unit-logic-puzzle/#resume-logic-2', lesson);
    expect(document.querySelector('.az-resume')).toBeNull();
    saveAnswers('az-d1-56-q1', 'az-d1-56-q2', 'az-d1-56-q3');
    mount('day-1-foundations/#resume-logic-2', lesson);
    expect(document.querySelector('.az-resume')).toBeNull();
  });

  it('returns to the first unfinished question in each step without submitting or resetting an answer', () => {
    const route = mount('day-1-foundations/#step-2', MASTERY_CURRICULUM[0].units.slice(0, 2).map(unit => `
      <div id="step-${unit.step}" class="az-step-section"><div class="az-practice">
        ${unit.questionIds!.map(id => `<div class="az-problem"><div data-quiz-id="${id}"></div></div>`).join('')}
      </div></div>`).join(''));
    const solve = (id: string) => document.dispatchEvent(new CustomEvent('manabi:quiz-answer', {
      detail: { id, area: 'day-1', correct: true },
    }));
    solve('az-d1-34-q1');
    solve('az-d1-34-q3');
    expect(document.querySelectorAll('.az-lesson-notice + .az-lesson-route')).toHaveLength(1);
    expect(document.querySelector('.az-lesson-notice [role="status"]')?.textContent).toContain('ナイス発見');
    const rows = () => route.querySelectorAll('.az-lesson-checks [role="group"]');
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('2問目へ');
    expect(rows()[1].textContent).toContain('1問目へ');
    const before = localStorage.getItem(STORAGE_KEYS.storeV2);
    rows()[0].querySelector('button')!.click();
    expect(document.activeElement).toBe(document.querySelector('[data-az-question-id="az-d1-34-q2"]'));
    expect(document.querySelector('#step-2 [aria-current]')?.textContent).toBe('1');
    document.querySelector<HTMLButtonElement>('#step-1 .az-practice-toggle')!.click();
    rows()[0].querySelector('button')!.click();
    expect(document.activeElement).toBe(document.getElementById('review-az-d1-34-q2'));
    expect(document.querySelectorAll('#step-1 .az-problem:not([hidden])')).toHaveLength(3);
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(before);
    solve('az-d1-34-q2');
    expect(rows()[0].querySelector('button')).toBeNull();
    expect(rows()[0].textContent).toContain('マスター');
    expect(rows()[1].querySelector('button')).toBeTruthy();
  });

  it('points to the reflection when all the questions are solved, then clears the action after stamping', () => {
    const route = mount('day-5-future-news/', `
      <section data-az-complete-box="day-5"><button data-az-stamp-btn="wakatta">わかった</button></section>
      <div data-az-curriculum-map></div>
      <div data-az-study><span data-az-study-label></span><h2></h2><p></p><a data-az-study-link><span></span></a></div>`);
    for (const id of ['az-d5-fact-1', 'az-d5-fact-2', 'az-d5-q1']) {
      document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, area: 'day-5', correct: true } }));
    }
    const action = route.querySelector<HTMLButtonElement>('.az-lesson-checks button')!;
    expect(action.textContent).toContain('ふり返り');
    expect(document.querySelector('[data-az-study-label]')?.textContent).toContain('スタンプ');
    expect(document.querySelector('#island-day-5 .az-unit-state')?.textContent).toContain('スタンプ');
    action.click();
    expect(document.activeElement).toBe(document.querySelector('[data-az-complete-box]'));
    document.querySelector<HTMLButtonElement>('[data-az-stamp-btn]')!.click();
    expect(route.querySelector('.az-lesson-checks button')).toBeNull();
    expect(route.querySelector('.az-lesson-checks')?.textContent).toContain('マスター');
  });

  it('separates the standalone quiz from the experiment and never runs a simulation on navigation', () => {
    const route = mount('unit-eco-power-lab/', `
      <section data-az-lab="eco-power" data-az-bound="true"></section>
      <div class="quiz-container" data-quiz-id="az-sim-eco-q1"></div>
      <div data-az-curriculum-map></div>`);
    const checks = route.querySelector('.az-lesson-checks')!;
    const quiz = Array.from(checks.querySelectorAll('button')).find(el => el.textContent?.includes('クイズ'));
    quiz!.click();
    expect(document.activeElement).toBe(document.querySelector('.quiz-container'));
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', {
      detail: { id: 'az-sim-eco-q1', area: 'day-3', correct: true },
    }));
    expect(checks.querySelectorAll('button')).toHaveLength(1);
    expect(document.querySelector('#island-day-3 .az-unit-card--in_progress .az-unit-state')?.textContent).toContain('実験');
    const saved = localStorage.getItem(STORAGE_KEYS.storeV2);
    checks.querySelector('button')!.click();
    expect(document.activeElement).toBe(document.querySelector('[data-az-lab]'));
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(saved);
  });

  it('offers another lesson on the island without repeating either step on the current page', () => {
    const route = mount('day-1-foundations/#step-1');
    bootAiZemi();
    expect(document.querySelectorAll('.az-lesson-route')).toHaveLength(1);
    expect(route.querySelector<HTMLAnchorElement>('.az-island-goal')?.pathname).toBe(home + 'unit-logic-puzzle/');
    expect(route.querySelector(`a[href="${home}#island-day-1"]`)).toBeTruthy();
    expect(route.querySelector(`a[href="${home}#az-atlas"]`)).toBeTruthy();
    expect(route.querySelector(`a[href="${home}day-2-ai-detective/"]`)).toBeTruthy();
    expect(route.querySelectorAll('a')).toHaveLength(4);
    expect(route.textContent).toContain('考える力');
    expect(route.textContent).toContain('0 / 12');
  });

  it('resumes another unfinished unit first and advances past mastered units without losing focus', () => {
    const route = mount('unit-logic-puzzle/');
    const goal = route.querySelector<HTMLAnchorElement>('.az-island-goal')!;
    expect(goal.pathname).toBe(home + 'unit-prompt-design/');
    goal.focus();
    const solve = (id: string) => document.dispatchEvent(new CustomEvent('manabi:quiz-answer', {
      detail: { id, area: 'day-1', correct: true },
    }));
    solve('az-d1-56-q1');
    solve('az-logic-order');
    expect(goal.hash).toBe('#resume-logic-2');
    expect(goal.textContent).toContain('つづき');
    solve('az-d1-56-q2');
    solve('az-d1-56-q3');
    expect(goal.pathname).toBe(home + 'unit-prompt-design/');
    for (const id of ['az-prompt-condition', 'az-prompt-order', 'az-prompt-example']) solve(id);
    expect(goal.pathname).toBe(home + 'unit-words-3/');
    expect(route.textContent).toContain('2 / 12');
    expect(document.activeElement).toBe(goal);
  });

  it('keeps the list available when only this lesson remains and after the final stamp', () => {
    const store = createEmptyStore();
    for (const n of [1, 2, 3]) {
      store.profiles.default = recordMission(store.profiles.default, {
        missionId: 'day-4-step-' + n, stamp: 'wakatta',
      }).profile;
    }
    store.profiles.default = finishAdultCheck(store.profiles.default);
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
    const route = mount('unit-design-solution/');
    expect(route.textContent).toContain('4 / 5');
    expect(route.querySelector('p:not([hidden])')?.textContent).toContain('このページ');
    expect(route.querySelector('.az-island-goal[href]')).toBeNull();
    expect(route.textContent).not.toContain('全単元マスター');
    store.profiles.default = recordMission(store.profiles.default, {
      missionId: 'day-4-step-4', stamp: 'wakatta',
    }).profile;
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.storeV2 }));
    expect(route.textContent).toContain('全単元マスター');
    expect(route.querySelector('p')?.hidden).toBe(true);
    expect(route.querySelector('.az-island-goal[href]')).toBeNull();
    expect(route.querySelector(`a[href="${home}#island-day-4"]`)).toBeTruthy();
  });

  it('leaves non-lesson links intact', () => {
    expect(mount('parent-guide/')).toBeNull();
    expect(document.querySelector('.az-shell > .az-cta')?.textContent).toBe('探検基地');
  });
});

describe('island navigation', () => {
  it('filters remaining units per island, keeping unfinished work and reopening the list at mastery', () => {
    document.body.innerHTML = `<div data-az-curriculum-map></div>
      <section data-az-complete-box="day-2-research-skills"><button data-az-stamp-btn="wakatta"></button></section>`;
    bootAiZemi();
    const island = document.getElementById('island-day-2')!;
    const toggle = () => island.querySelector<HTMLInputElement>('.az-remaining input');
    const visible = () => island.querySelectorAll('.az-unit-card:not([hidden])');
    const solve = (id: string) => document.dispatchEvent(new CustomEvent('manabi:quiz-answer', {
      detail: { id, area: 'day-2', correct: true },
    }));
    expect(toggle()).toBeNull();
    MASTERY_CURRICULUM[1].units[0].questionIds!.forEach(id => solve(id));
    solve('az-detective-56-1');
    expect(visible()).toHaveLength(5);
    expect(island.querySelector('.az-remaining')?.textContent).toContain('のこり4単元');
    const saved = localStorage.getItem(STORAGE_KEYS.storeV2);
    toggle()!.click();
    expect(visible()).toHaveLength(4);
    expect(visible()[0].classList.contains('az-unit-card--in_progress')).toBe(true);
    expect(document.querySelectorAll('#island-day-1 .az-unit-card:not([hidden])')).toHaveLength(12);
    toggle()!.click();
    expect(visible()).toHaveLength(5);
    expect(localStorage.getItem(STORAGE_KEYS.storeV2)).toBe(saved);
    toggle()!.click();
    MASTERY_CURRICULUM[1].units[1].questionIds!.slice(1).forEach(id => solve(id));
    expect(toggle()?.checked).toBe(true);
    expect(visible()).toHaveLength(3);
    for (const unit of MASTERY_CURRICULUM[1].units.slice(2)) {
      unit.questionIds?.forEach(solve);
    }
    // The research skills feature also needs its paper mission stamp.
    expect(visible()).toHaveLength(1);
    document.querySelector<HTMLButtonElement>('[data-az-stamp-btn]')!.click();
    expect(toggle()).toBeNull();
    expect(visible()).toHaveLength(5);
  });

  it('links directly to each island’s next unit, keeping the full island list one tap away', () => {
    document.body.innerHTML = MASTERY_CURRICULUM.map(cat => `
      <a data-az-island="${cat.id}" href="#island-${cat.id}"></a>
      <a data-az-island-next="${cat.id}" hidden></a>
    `).join('') + '<div data-az-curriculum-map></div>';
    bootAiZemi();
    const shortcuts = document.querySelectorAll<HTMLAnchorElement>('[data-az-island-next]');
    expect(shortcuts).toHaveLength(5);
    const checkRoutes = () => {
      shortcuts.forEach(link => {
        const id = link.dataset.azIslandNext;
        const card = document.querySelector<HTMLAnchorElement>(`#island-${id} .az-unit-card--recommended`)!;
        expect(link.hidden).toBe(false);
        expect(link.href).toBe(card.href);
        expect(link.textContent).toContain(card.querySelector('.az-unit-title')!.textContent);
        expect(document.querySelector(`[data-az-island="${id}"]`)?.getAttribute('href')).toBe(`#island-${id}`);
      });
    };
    checkRoutes();
    const solve = (id: string, area: string) =>
      document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, area, correct: true } }));
    solve('az-detective-56-1', 'day-2');
    solve('az-d1-34-q1', 'day-1');
    checkRoutes();
    expect(shortcuts[1].hash).toBe('#resume-detective-2');
    expect(shortcuts[1].getAttribute('aria-label')).toContain('つづき');
    MASTERY_CURRICULUM[1].units[1].questionIds!.slice(1).forEach(id => solve(id, 'day-2'));
    checkRoutes();
    expect(shortcuts[1].hash).toBe('#step-1');
    expect(shortcuts[1].getAttribute('aria-label')).not.toContain('つづき');
  });

  it('shows progress and points to the same unfinished unit on the island and the map', () => {
    document.body.innerHTML = `
      <a data-az-island="day-1"><span data-az-island-count></span><span data-az-island-guide></span></a>
      <a data-az-island="day-2"><span data-az-island-count></span><span data-az-island-guide></span></a>
      <span data-az-pin="day-1"></span><span data-az-pin="day-2"></span>
      <div data-az-curriculum-map></div>`;
    bootAiZemi();
    const [first, second] = document.querySelectorAll('[data-az-island]');
    expect(first.textContent).toContain('0 / 12');
    expect(second.textContent).toContain('0 / 5');
    expect(first.textContent).toContain('おすすめ');
    function solve(id: string) {
      document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id, area: 'day-2', correct: true } }));
    }
    solve('az-detective-56-1');
    expect(first.textContent).not.toContain('おすすめ');
    expect(second.textContent).toContain('つづき');
    expect(document.querySelector('[data-az-pin][data-suggested]')?.getAttribute('data-az-pin')).toBe('day-2');
    const island = document.getElementById('island-day-2')!;
    const next = () => island.querySelector<HTMLAnchorElement>('.az-unit-card--recommended');
    expect(next()?.hash).toBe('#resume-detective-2');
    expect(island.querySelector<HTMLAnchorElement>('.az-island-goal')?.href).toBe(next()?.href);
    expect(next()?.textContent).toContain('1/6');
    MASTERY_CURRICULUM[1].units[1].questionIds!.slice(1).forEach(id => solve(id));
    expect(second.textContent).toContain('1 / 5');
    expect(next()?.hash).toBe('#step-1');
    expect(first.textContent).toContain('おすすめ');
    expect(island.querySelectorAll('a.az-unit-card')).toHaveLength(5);
  });

  it('keeps completed islands open for review and links both ends of the route', () => {
    document.body.innerHTML = `
      <a data-az-island="day-4"><span data-az-island-count></span><span data-az-map-status></span></a>
      <a data-az-island-next="day-4" href="#old">以前の単元</a>
      <div data-az-curriculum-map></div>`;
    const store = createEmptyStore();
    for (const n of [1, 2, 3, 4]) {
      store.profiles.default = recordMission(store.profiles.default, { missionId: 'day-4-step-' + n, stamp: 'wakatta' }).profile;
    }
    store.profiles.default = finishAdultCheck(store.profiles.default);
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
    bootAiZemi();
    expect(document.querySelector('[data-az-island]')?.textContent).toContain('5 / 5');
    expect(document.querySelector('[data-az-map-status]')?.textContent).toContain('全単元マスター');
    expect(document.querySelector('#island-day-4 .az-island-goal')).toBeNull();
    const shortcut = document.querySelector<HTMLAnchorElement>('[data-az-island-next]')!;
    expect(shortcut.hidden).toBe(true);
    expect(shortcut.hasAttribute('href')).toBe(false);
    expect(document.querySelectorAll('#island-day-4 a.az-unit-card--mastered')).toHaveLength(5);
    expect(document.querySelector('#island-day-1 a[href="#island-day-5"]')).toBeTruthy();
    expect(document.querySelector('#island-day-5 a[href="#island-day-1"]')).toBeTruthy();
  });

  it('preserves the selected island from the static list through boot and progress updates', () => {
    document.body.innerHTML = `<div data-az-curriculum-map>
      <div id="island-day-1" class="az-curriculum-cat" tabindex="-1">
        <ul><li><a href="lesson/">単元</a></li></ul>
      </div>
    </div>`;
    const first = document.getElementById('island-day-1')!;
    first.focus();
    bootAiZemi();
    expect(first.querySelector('ul')).toBeNull();
    document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-d1-34-q1', correct: true } }));
    expect(document.getElementById('island-day-1')).toBe(first);
    expect(document.activeElement).toBe(first);
    expect(first.querySelector('.az-unit-card--in_progress')).toBeTruthy();
    expect(document.querySelectorAll('.az-curriculum-cat')).toHaveLength(5);
  });

  it('targets each group without WebGL and marks islands with mastered units', () => {
    document.body.innerHTML = `
      <a data-az-island="day-1" href="#island-day-1"></a>
      <a data-az-island="day-4" href="#island-day-4"><small data-az-map-status></small></a>
      <div data-az-curriculum-map></div>`;
    const store = createEmptyStore();
    store.profiles.default = recordMission(store.profiles.default, { missionId: 'day-4-step-1', stamp: 'wakatta' }).profile;
    store.profiles.default.questions['az-review'] = {
      area: 'day-4', band: '3-4', firstAt: '2025-01-01', firstResult: 'wrong', assisted: false,
      lastCorrectAt: null, reviewCorrectDates: [], lifetimeRewardClaimed: false, tags: [],
    };
    localStorage.setItem(STORAGE_KEYS.storeV2, JSON.stringify(store));
    bootAiZemi();
    const [first, fourth] = document.querySelectorAll('a[data-az-island]');
    for (const link of [first, fourth]) {
      const target = document.querySelector(link.getAttribute('href')!);
      expect(target?.querySelector('a.az-unit-card')).toBeTruthy();
    }
    expect(first.hasAttribute('data-mastered')).toBe(false);
    expect(fourth.hasAttribute('data-mastered')).toBe(true);
    expect(fourth.textContent).toContain('クリア・復習');
  });
});

it('shows Manapiko growing after an answer and on return, without tapping to farm rewards', () => {
  document.body.innerHTML = '<button data-az-manapiko-btn></button><span data-az-growth></span>';
  bootAiZemi();
  const robot = document.querySelector('button')!;
  expect(robot.dataset.stage).toBe('1');
  document.dispatchEvent(new CustomEvent('manabi:quiz-answer', { detail: { id: 'az-test', correct: false } }));
  expect(robot.dataset.stage).toBe('2');
  const grown = document.querySelector('[data-az-growth]')!.textContent;
  expect(grown).toContain('ふたば');
  robot.click();
  bootAiZemi();
  expect(document.querySelector('[data-az-growth]')!.textContent).toBe(grown);
});

describe('adventure map input', () => {
  function mount() {
    document.body.innerHTML = `<div>
      <canvas></canvas><button data-map-action="Home"></button>
      <button data-map-action="-"></button><span data-az-zoom></span><button data-map-action="+"></button>
    </div>`;
    const canvas = document.querySelector('canvas')!;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 10, 300, 200));
    // テストの指はブラウザーが追っている指ではないため、本物の setPointerCapture はエラーになる。
    canvas.setPointerCapture = vi.fn();
    const change = vi.fn(), tap = vi.fn(), pause = vi.fn();
    const controller = new AbortController();
    const setView = bindMapControls(canvas, change, tap, pause, controller.signal);
    function pointer(type: string, id: number, x: number, y = 60, pointerType = 'touch', shiftKey = false) {
      const event = new MouseEvent(type, { clientX: x, clientY: y, shiftKey });
      Object.defineProperty(event, 'pointerId', { value: id });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      canvas.dispatchEvent(event);
    }
    return { canvas, change, tap, pause, pointer, controller, setView };
  }

  it('leaves a vertical swipe to the page without rotating or opening an island', () => {
    const { canvas, pointer, change, tap } = mount();
    pointer('pointerdown', 1, 80);
    pointer('pointermove', 1, 84, 90);
    pointer('pointermove', 1, 90, 130);
    pointer('pointerup', 1, 90, 130);
    canvas.click();
    expect(change).not.toHaveBeenCalled();
    expect(tap).not.toHaveBeenCalled();
    pointer('pointerdown', 2, 80, 60, 'mouse');
    pointer('pointermove', 2, 80, 105, 'mouse');
    expect(change.mock.lastCall![0].pitch).toBeGreaterThan(0.65);
  });

  it('follows both fingers during pan and pinch and ignores the last finger until release', () => {
    const { canvas, pointer, change, tap } = mount();
    const key = (key: string) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key }));
    key('+');
    key('+');
    pointer('pointerdown', 1, 100, 110);
    pointer('pointerdown', 2, 240, 110);
    pointer('pointermove', 1, 130, 130);
    pointer('pointermove', 2, 270, 130);
    const moved = change.mock.lastCall![0];
    expect(moved.zoom).toBeCloseTo(1.5625);
    expect(moved.offsetX).toBeCloseTo(0.2);
    expect(moved.offsetY).toBeCloseTo(-0.2);
    pointer('pointermove', 1, 102, 130);
    pointer('pointermove', 2, 298, 130);
    const pinched = change.mock.lastCall![0];
    expect(pinched.zoom).toBeCloseTo(1.5625 * 1.4);
    expect(pinched.offsetX).toBeCloseTo(0.2);
    expect(pinched.offsetY).toBeCloseTo(-0.2);
    pointer('pointerup', 2, 298, 130);
    pointer('pointermove', 1, 140, 130);
    pointer('pointerup', 1, 140, 130);
    canvas.click();
    expect(change.mock.lastCall![0]).toBe(pinched);
    expect(tap).not.toHaveBeenCalled();
  });

  it('pans with Shift and keeps the zoom readout and button limits in sync', () => {
    const { canvas, pointer, change } = mount();
    const zoom = document.querySelector('[data-az-zoom]')!;
    const plus = document.querySelector<HTMLButtonElement>('[data-map-action="+"]')!;
    const minus = document.querySelector<HTMLButtonElement>('[data-map-action="-"]')!;
    expect(zoom.textContent).toBe('100%');
    plus.click();
    expect(zoom.textContent).toBe('125%');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true }));
    expect(change.mock.lastCall![0].offsetX).toBeGreaterThan(0);
    expect(change.mock.lastCall![0].yaw).toBe(0);
    pointer('pointerdown', 1, 110, 100, 'mouse', true);
    pointer('pointermove', 1, 110, 85, 'mouse', true);
    expect(change.mock.lastCall![0].offsetY).toBeCloseTo(0.15);
    pointer('pointerup', 1, 110, 85, 'mouse', true);
    for (let i = 0; i < 6; i++) plus.click();
    expect(zoom.textContent).toBe('250%');
    expect(plus.disabled).toBe(true);
    for (let i = 0; i < 8; i++) minus.click();
    expect(zoom.textContent).toBe('80%');
    expect(minus.disabled).toBe(true);
    expect(change.mock.lastCall![0]).toMatchObject({ offsetX: 0, offsetY: 0 });
    document.querySelector<HTMLButtonElement>('[data-map-action="Home"]')!.click();
    expect(zoom.textContent).toBe('100%');
    expect(minus.disabled).toBe(false);
  });

  it('restores the previous camera and discards taps from the other view', () => {
    const { canvas, change, tap, pointer, setView } = mount();
    const key = (key: string) => canvas.dispatchEvent(new KeyboardEvent('keydown', { key }));
    key('+');
    key('ArrowRight');
    const map = change.mock.lastCall![0];
    document.querySelector('button')!.click();
    key('ArrowLeft');
    pointer('pointerdown', 1, 94);
    pointer('pointerup', 1, 94);
    setView(map);
    canvas.click();
    expect(tap).not.toHaveBeenCalled();
    key('ArrowLeft');
    expect(change.mock.lastCall![0]).toMatchObject({ yaw: 0, zoom: 1.25 });
  });

  it('accepts a slightly wobbly tap but never a drag, cancel or remaining finger of a pinch', () => {
    const { canvas, pointer, change, tap } = mount();
    pointer('pointerdown', 1, 94);
    pointer('pointermove', 1, 95);
    pointer('pointerup', 1, 95);
    expect(tap).not.toHaveBeenCalled();
    canvas.click();
    expect(tap).toHaveBeenCalledWith(-0.5, 0.5);
    expect(change).not.toHaveBeenCalled();
    pointer('pointerdown', 2, 30);
    pointer('pointermove', 2, 75);
    pointer('pointerup', 2, 30);
    canvas.click();
    expect(change.mock.lastCall![0].yaw).not.toBe(0);
    pointer('pointerdown', 3, 90);
    pointer('pointerdown', 4, 190);
    pointer('pointermove', 4, 240);
    expect(change.mock.lastCall![0].zoom).toBeCloseTo(1.5);
    pointer('pointerup', 4, 240);
    pointer('pointerup', 3, 90);
    canvas.click();
    pointer('pointerdown', 5, 45);
    pointer('pointercancel', 5, 45);
    pointer('pointerup', 5, 45);
    canvas.click();
    pointer('pointerdown', 6, 60);
    pointer('pointerup', 6, 160);
    canvas.click();
    expect(tap).toHaveBeenCalledTimes(1);
  });

  it('supports wheel, keyboard and reset, and releases controls on context loss', () => {
    const { canvas, controller, change, pause } = mount();
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -80, clientX: 170, clientY: 110 }));
    expect(change.mock.lastCall![0].zoom).toBeGreaterThan(1);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(change.mock.lastCall![0].yaw).toBeGreaterThan(0);
    document.querySelector('button')!.click();
    expect(change.mock.lastCall![0]).toMatchObject({ zoom: 1, yaw: 0 });
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    controller.abort();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

describe('record printing', () => {
  it('prints from a page that has the print button but no mini challenge', () => {
    document.body.innerHTML = `
      <div class="az-shell az-records-page">
        <button type="button" data-az-print-card>この記録を印刷する</button>
      </div>`;
    const print = vi.fn();
    vi.stubGlobal('print', print);
    bootAiZemi();
    document.querySelector<HTMLButtonElement>('[data-az-print-card]')!.click();
    expect(print).toHaveBeenCalledTimes(1);
  });
});
