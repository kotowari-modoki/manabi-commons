// ABOUTME: Day-based rotation for the AI Zemi mini challenges and the quiz battle.
// ABOUTME: Uses the local date key so the first question changes every day without storing anything.

export function dayNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function dailyRotationStart(dateKey: string, length: number): number {
  if (length <= 1) return 0;
  return ((dayNumber(dateKey) % length) + length) % length;
}

export const BATTLE_ROUNDS = 3;

// Game g on day d uses questions starting at 3 × (2d + g): the first game of a day never
// repeats either game of the day before when the pool has at least 4 games' worth of questions.
export function battleQuestionIndexes(dateKey: string, game: number, length: number): number[] {
  const start = BATTLE_ROUNDS * (2 * dayNumber(dateKey) + game);
  return Array.from({ length: Math.min(BATTLE_ROUNDS, length) }, (_, i) => (((start + i) % length) + length) % length);
}
