// ABOUTME: Unit tests for the AI-Zemi word problem variants shown when a question comes back for review.
// ABOUTME: Recomputes every answer, checks number ranges and choices, and confirms the fallback for unsupported problems.

import { describe, expect, it } from 'vitest';
import { generateWordVariant, hasWordVariant, variantSeed, WORD_VARIANT_IDS } from './ai-zemi-word-variants';

type Nums = Record<string, number>;

// Independent recomputation of each answer, plus the allowed ranges and the original numbers to avoid.
const SPEC: Record<string, { answer: (n: Nums) => number; ranges: Record<string, [number, number]>; original: Nums; parts?: (n: Nums) => number }> = {
  'az-words-3-1': { answer: (n) => n.perBag * n.bags, ranges: { perBag: [3, 9], bags: [3, 9] }, original: { perBag: 6, bags: 4 }, parts: (n) => n.bags },
  'az-words-3-2': { answer: (n) => n.total / n.people, ranges: { people: [2, 9], each: [3, 9] }, original: { people: 3, each: 7 }, parts: (n) => n.people },
  'az-words-3-3': { answer: (n) => n.blue * n.times, ranges: { blue: [4, 9], times: [2, 5] }, original: { blue: 8, times: 3 }, parts: (n) => n.times },
  'az-words-3-10': { answer: (n) => n.total / n.perSheet, ranges: { perSheet: [3, 9], sheets: [3, 9] }, original: { perSheet: 8, sheets: 6 }, parts: () => 4 },
  'az-words-4-8': { answer: (n) => n.red / n.blue, ranges: { blue: [3, 9], times: [3, 9] }, original: { blue: 9, times: 4 } },
  'az-words-4-10': { answer: (n) => n.yui / n.times, ranges: { times: [2, 5], sota: [12, 30] }, original: { times: 3, sota: 24 } },
};

const UNITS: Record<string, string> = {
  'az-words-3-1': 'こ', 'az-words-3-2': 'まい', 'az-words-3-3': ' cm', 'az-words-3-10': 'まい', 'az-words-4-8': '倍', 'az-words-4-10': 'まい',
};

const SEEDS = Array.from({ length: 400 }, (_, i) => i * 7919 + 13);

describe('generateWordVariant', () => {
  it('covers exactly the problems that have a safe generator and falls back to null for others', () => {
    expect([...WORD_VARIANT_IDS].sort()).toEqual(Object.keys(SPEC).sort());
    expect(hasWordVariant('az-words-3-1')).toBe(true);
    expect(hasWordVariant('az-words-3-4')).toBe(false);
    expect(generateWordVariant('az-words-3-4', 1)).toBeNull();
    expect(generateWordVariant('az-d1-34-q1', 1)).toBeNull();
  });

  it.each(Object.keys(SPEC))('makes valid integer variants with recomputed answers for %s', (id) => {
    const spec = SPEC[id];
    const answerIndexes = new Set<number>();
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const v = generateWordVariant(id, seed)!;
      expect(v).not.toBeNull();
      for (const value of Object.values(v.numbers)) expect(Number.isInteger(value) && value > 0).toBe(true);
      for (const [key, [min, max]] of Object.entries(spec.ranges)) {
        expect(v.numbers[key]).toBeGreaterThanOrEqual(min);
        expect(v.numbers[key]).toBeLessThanOrEqual(max);
      }
      // Never the same numbers as the original problem, so the review is a real variant.
      expect(Object.entries(spec.original).every(([key, value]) => v.numbers[key] === value)).toBe(false);
      const expected = spec.answer(v.numbers);
      expect(Number.isInteger(expected)).toBe(true);
      expect(v.answerValue).toBe(expected);
      expect(v.choices).toHaveLength(3);
      expect(new Set(v.choices).size).toBe(3);
      expect(v.choices[v.answer]).toBe(`${expected}${UNITS[id]}`);
      for (const choice of v.choices) expect(choice).toMatch(/^\d+/);
      const bodyText = v.body.map((part) => (typeof part === 'string' ? part : part[0])).join('');
      expect(bodyText).not.toMatch(/undefined|NaN/);
      expect(`${v.focus}${v.draw}${v.equation}${v.explanation}`).not.toMatch(/undefined|NaN/);
      expect(v.explanation).toContain(String(expected));
      if (spec.parts) expect(v.strip?.parts).toHaveLength(spec.parts(v.numbers));
      if (v.line) {
        for (const [at] of v.line.ticks) expect(at >= 0 && at <= 1).toBe(true);
      }
      answerIndexes.add(v.answer);
      seen.add(JSON.stringify(v.numbers));
    }
    expect(answerIndexes.size).toBe(3);
    expect(seen.size).toBeGreaterThan(5);
  });

  it('returns the same variant for the same seed', () => {
    expect(generateWordVariant('az-words-3-2', 42)).toEqual(generateWordVariant('az-words-3-2', 42));
  });

  it('keeps grade 3 products and quotients within the multiplication table', () => {
    for (const seed of SEEDS) {
      expect(generateWordVariant('az-words-3-2', seed)!.numbers.total).toBeLessThanOrEqual(81);
      expect(generateWordVariant('az-words-3-10', seed)!.numbers.total).toBeLessThanOrEqual(81);
    }
  });
});

describe('variantSeed', () => {
  it('is stable for a question on one day and changes with the day', () => {
    expect(variantSeed('az-words-3-1', '2026-12-21')).toBe(variantSeed('az-words-3-1', '2026-12-21'));
    expect(variantSeed('az-words-3-1', '2026-12-21')).not.toBe(variantSeed('az-words-3-1', '2026-12-22'));
    expect(Number.isInteger(variantSeed('az-words-3-1', '2026-12-21'))).toBe(true);
  });
});
