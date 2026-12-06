// ABOUTME: Pure functions for Quiz component state management.
// ABOUTME: Handles answer checking and localStorage-based progress persistence.

const STORAGE_KEY = 'manabi-quiz-progress';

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

export function saveProgress(questionKey: string): void {
  const solved = loadSolved();
  solved[questionKey] = true;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(solved));
}

export function loadProgress(questionKey: string): boolean {
  return loadSolved()[questionKey] === true;
}
