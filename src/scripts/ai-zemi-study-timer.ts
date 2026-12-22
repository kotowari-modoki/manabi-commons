// ABOUTME: 「いっしょに勉強タイマー」の残り時間を、実際の時刻から計算して端末に保存します。
// ABOUTME: 画面を隠しても、ほかのページへ移っても時間が進み、ホームに戻ると続きから表示できます。

import { STORAGE_KEYS } from './ai-zemi-core';

export const STUDY_TIMER_MINUTES = [5, 10, 15] as const;

export interface StudyTimer {
  minutes: number;
  /** 動いているあいだだけ入る、終わりの時刻（epoch ms）。 */
  endsAt: number | null;
  /** 止まっているときの残り時間。 */
  remainingMs: number;
}

export function createStudyTimer(minutes = 5): StudyTimer {
  return { minutes, endsAt: null, remainingMs: minutes * 60_000 };
}

export function studyTimerRemaining(timer: StudyTimer, now: number): number {
  const left = timer.endsAt === null ? timer.remainingMs : timer.endsAt - now;
  // 端末の時計が戻っても、セットした時間より長くは待たせない。
  return Math.min(timer.minutes * 60_000, Math.max(0, left));
}

export function startStudyTimer(timer: StudyTimer, now: number): StudyTimer {
  if (timer.endsAt !== null) return timer;
  const left = studyTimerRemaining(timer, now) || timer.minutes * 60_000;
  return { ...timer, endsAt: now + left, remainingMs: left };
}

export function pauseStudyTimer(timer: StudyTimer, now: number): StudyTimer {
  return { ...timer, endsAt: null, remainingMs: studyTimerRemaining(timer, now) };
}

export function parseStudyTimer(raw: string | null): StudyTimer | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value || !STUDY_TIMER_MINUTES.includes(value.minutes)) return null;
    if (value.endsAt !== null && !Number.isFinite(value.endsAt)) return null;
    if (!Number.isFinite(value.remainingMs)) return null;
    return { minutes: value.minutes, endsAt: value.endsAt, remainingMs: value.remainingMs };
  } catch {
    return null;
  }
}

// 端末に保存できないときは、このページにいるあいだだけ覚えておく。
let memoryTimer: StudyTimer | null = null;

export function loadStudyTimer(): StudyTimer {
  if (memoryTimer) return memoryTimer;
  try {
    return parseStudyTimer(window.localStorage.getItem(STORAGE_KEYS.studyTimer)) ?? createStudyTimer();
  } catch {
    return createStudyTimer();
  }
}

export function saveStudyTimer(timer: StudyTimer): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.studyTimer, JSON.stringify(timer));
    memoryTimer = null;
  } catch {
    memoryTimer = timer;
  }
}
