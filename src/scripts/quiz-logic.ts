// ABOUTME: Pure functions for Quiz component state management.
// ABOUTME: Handles answer checking and localStorage-based progress persistence.

import { isQuestionRecordMastered } from './ai-zemi-review';

const STORAGE_KEY = 'manabi-quiz-progress';
const AI_ZEMI_V2_KEY = 'ai-zemi:v2:state';

function isAiZemiKey(questionKey: string): boolean {
  return questionKey.startsWith('az-');
}

function loadAiZemiSolved(questionKey: string): boolean {
  try {
    const raw = localStorage.getItem(AI_ZEMI_V2_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 2) return false;
    const profiles = parsed.profiles;
    if (!profiles || typeof profiles !== 'object') return false;
    const activeId = typeof parsed.activeProfileId === 'string' ? parsed.activeProfileId : 'default';
    const profile = profiles[activeId] ?? Object.values(profiles)[0];
    const rec = profile?.questions?.[questionKey];
    // Same-day retries are not shown as cleared; they come back for review on another day.
    return Boolean(rec && typeof rec === 'object') && isQuestionRecordMastered(rec);
  } catch {
    return false;
  }
}

function loadSolved(): Record<string, boolean> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

export function checkAnswer(selectedIndex: number, correctIndex: number): boolean {
  return selectedIndex === correctIndex;
}

export function saveProgress(questionKey: string): boolean {
  if (isAiZemiKey(questionKey)) {
    // AI-Zemi questions persist exclusively in ai-zemi:v2:state via manabi:quiz-answer.
    return true;
  }
  try {
    const solved = loadSolved();
    solved[questionKey] = true;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(solved));
    return true;
  } catch {
    return false;
  }
}

export function loadProgress(questionKey: string): boolean {
  if (isAiZemiKey(questionKey)) {
    return loadAiZemiSolved(questionKey);
  }
  return loadSolved()[questionKey] === true;
}
