// ABOUTME: 勉強タイマーが、ページを移っても隠れていても進み、XPを1回だけ渡すことを確かめます。
// ABOUTME: XPをもらえないときに、理由が画面に出ることも確かめます。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProfile, LIMITS, STORAGE_KEYS, type AiZemiProfileV2 } from './ai-zemi-core';
import { initPhase3Widgets } from './ai-zemi-phase3';
import { createStudyTimer, parseStudyTimer, startStudyTimer, studyTimerRemaining } from './ai-zemi-study-timer';

let profile: AiZemiProfileV2;
const toast = vi.fn();
const $ = (name: string) => document.querySelector<HTMLElement>(`[data-az-timer-${name}]`)!;

function openHome() {
  document.body.innerHTML = `<details><summary>タイマー</summary><section data-az-costudy>
    <button data-az-costudy-tab="battle"></button><button data-az-costudy-tab="timer"></button>
    <div data-az-costudy-panel="battle"></div><div data-az-costudy-panel="timer" hidden>
      <button data-az-timer-min="5"></button><button data-az-timer-min="10"></button>
      <div data-az-timer-display></div><p data-az-timer-status></p>
      <button data-az-timer-start></button><button data-az-timer-stop></button>
    </div></section></details>`;
  initPhase3Widgets(() => profile, (update) => {
    profile = update(profile);
    return { ok: true, profile };
  }, () => {}, toast);
}

function leaveHome() {
  document.body.replaceChildren();
  vi.advanceTimersByTime(300);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 22, 10, 0, 0));
  profile = createEmptyProfile();
  localStorage.clear();
  toast.mockClear();
});

afterEach(() => {
  leaveHome();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('study timer', () => {
  it('keeps counting while the child studies on another page and resumes on return', () => {
    openHome();
    $('start').click();
    vi.advanceTimersByTime(60_000);
    leaveHome();
    vi.advanceTimersByTime(120_000);
    openHome();
    expect($('display').textContent).toBe('02:00');
    expect(document.querySelector('details')!.open).toBe(true);
    expect(document.querySelector<HTMLElement>('[data-az-costudy-panel="timer"]')!.hidden).toBe(false);
  });

  it('awards XP once when the timer ended while away', () => {
    openHome();
    $('start').click();
    leaveHome();
    vi.advanceTimersByTime(20 * 60_000);
    expect(profile.points.balance).toBe(0);
    openHome();
    expect(profile.points.balance).toBe(15);
    expect($('status').textContent).toContain('+15 XP');
    leaveHome();
    openHome();
    expect(profile.points.balance).toBe(15);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('counts time while the tab is hidden', () => {
    openHome();
    $('start').click();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(5 * 60_000);
    expect(profile.points.balance).toBe(15);
  });

  it('keeps a paused timer paused across pages', () => {
    openHome();
    $('start').click();
    vi.advanceTimersByTime(60_000);
    $('stop').click();
    leaveHome();
    vi.advanceTimersByTime(10 * 60_000);
    openHome();
    expect($('display').textContent).toBe('04:00');
    expect(profile.points.balance).toBe(0);
  });

  it('gives XP ten times a day, then says why there is none', () => {
    openHome();
    for (let i = 0; i < 10; i += 1) {
      $('start').click();
      vi.advanceTimersByTime(5 * 60_000 + 300);
    }
    expect(profile.points.balance).toBe(150);
    $('start').click();
    vi.advanceTimersByTime(5 * 60_000 + 300);
    expect(profile.points.balance).toBe(150);
    expect($('status').textContent).toContain('もう10回もらった');
  });

  it('explains the daily XP limit when it cuts the reward', () => {
    openHome();
    $('start').click();
    vi.advanceTimersByTime(5 * 60_000 + 300);
    profile = { ...profile, points: { ...profile.points, todayEarned: LIMITS.dailyTotalPoints - 5 } };
    $('start').click();
    vi.advanceTimersByTime(5 * 60_000 + 300);
    expect($('status').textContent).toContain('+5 XP');
    expect($('status').textContent).toContain('250までたまった');
  });

  it('ignores broken saved data and never waits longer than the set time', () => {
    for (const raw of [null, '{', '{"minutes":999,"endsAt":null,"remainingMs":1}', '{"minutes":5,"endsAt":"x","remainingMs":1}']) {
      expect(parseStudyTimer(raw)).toBeNull();
    }
    const running = startStudyTimer(createStudyTimer(5), 1_000_000);
    expect(studyTimerRemaining(running, 0)).toBe(300_000);
    localStorage.setItem(STORAGE_KEYS.studyTimer, '{');
    openHome();
    expect($('display').textContent).toBe('05:00');
  });
});
