// ABOUTME: Unit tests for quiz-logic.ts pure functions.
// ABOUTME: Covers answer checking and localStorage-based progress persistence.
import { describe, it, expect, beforeEach } from 'vitest';
import { checkAnswer, saveProgress, loadProgress } from './quiz-logic';

describe('checkAnswer', () => {
  it('returns true when selected index matches correct index', () => {
    expect(checkAnswer(1, 1)).toBe(true);
  });

  it('returns false when selected index does not match correct index', () => {
    expect(checkAnswer(0, 1)).toBe(false);
  });

  it('returns false for negative index', () => {
    expect(checkAnswer(-1, 0)).toBe(false);
  });
});

describe('saveProgress / loadProgress', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns false for a question that has never been answered', () => {
    expect(loadProgress('q-unknown')).toBe(false);
  });

  it('returns true after saveProgress is called for that key', () => {
    saveProgress('q-math-1');
    expect(loadProgress('q-math-1')).toBe(true);
  });

  it('saving one key does not affect a different key', () => {
    saveProgress('q-math-1');
    expect(loadProgress('q-math-2')).toBe(false);
  });

  it('saving the same key twice keeps it as true', () => {
    saveProgress('q-math-1');
    saveProgress('q-math-1');
    expect(loadProgress('q-math-1')).toBe(true);
  });

  it('returns false gracefully when localStorage contains invalid JSON', () => {
    localStorage.setItem('manabi-quiz-progress', 'INVALID_JSON{{{');
    expect(loadProgress('q-any')).toBe(false);
  });

  it('overwrites corrupted localStorage when saving progress', () => {
    localStorage.setItem('manabi-quiz-progress', 'INVALID_JSON{{{');
    saveProgress('q-math-1');
    expect(loadProgress('q-math-1')).toBe(true);
  });

  it('reads az-* keys from ai-zemi:v2:state and does not write them to shared manabi-quiz-progress', () => {
    localStorage.setItem('manabi-quiz-progress', JSON.stringify({ 'az-d1-34-q1': true }));
    expect(loadProgress('az-d1-34-q1')).toBe(false);

    saveProgress('az-d1-34-q1');
    const shared = JSON.parse(localStorage.getItem('manabi-quiz-progress') ?? '{}');
    expect(shared['az-d1-34-q2']).toBeUndefined();

    localStorage.setItem(
      'ai-zemi:v2:state',
      JSON.stringify({
        version: 2,
        activeProfileId: 'default',
        profiles: {
          default: {
            questions: {
              'az-d1-34-q1': { lastCorrectAt: '2026-12-07' },
            },
          },
        },
      }),
    );
    expect(loadProgress('az-d1-34-q1')).toBe(true);
  });

  it('shows an AI-Zemi question as cleared only when it is mastered (first try or a later-day review)', () => {
    const save = (questions: Record<string, unknown>) => localStorage.setItem(
      'ai-zemi:v2:state',
      JSON.stringify({ version: 2, activeProfileId: 'default', profiles: { default: { questions } } }),
    );
    save({ 'az-words-3-1': { firstResult: 'wrong', firstAt: '2026-12-07', lastCorrectAt: '2026-12-07', reviewCorrectDates: [] } });
    expect(loadProgress('az-words-3-1')).toBe(false);
    save({ 'az-words-3-1': { firstResult: 'wrong', firstAt: '2026-12-07', lastCorrectAt: '2026-12-08', reviewCorrectDates: ['2026-12-08'] } });
    expect(loadProgress('az-words-3-1')).toBe(true);
    save({ 'az-words-3-1': { firstResult: 'correct', firstAt: '2026-12-07', lastCorrectAt: '2026-12-07', reviewCorrectDates: [] } });
    expect(loadProgress('az-words-3-1')).toBe(true);
  });
});
