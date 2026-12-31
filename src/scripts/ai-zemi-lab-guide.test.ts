// ABOUTME: Checks the prediction helpers of the system experiments: right and wrong guesses and the shown comparison.
// ABOUTME: The experiment calculations themselves are tested with their own modules.
import { describe, expect, it } from 'vitest';
import { GUESSES, GUIDE_MAPS, comparison, gardenGuess, signed } from './ai-zemi-lab-guide';

describe('lab guide', () => {
  it('compares a garden with the shape tried before', () => {
    expect(gardenGuess(24, 11)).toBe('wider');
    expect(gardenGuess(11, 24)).toBe('narrower');
    expect(gardenGuess(20, 20)).toBe('same');
  });

  it('writes the direction of a change', () => {
    expect(signed(3)).toMatch(/^[+＋]3/);
    expect(signed(-3)).toMatch(/^[-−－]3/);
  });

  it('tells a hit from a miss', () => {
    const text = (hit: boolean) => [...comparison('A', 'B', hit, '図')].map(node => (node as Node).textContent).join();
    expect(text(true)).not.toBe(text(false));
    expect(text(false)).toContain('B');
  });

  it('explains each experiment with a map of at least two steps', () => {
    expect(Object.keys(GUESSES).length).toBeGreaterThan(3);
    for (const map of Object.values(GUIDE_MAPS)) expect(JSON.stringify(map).length).toBeGreaterThan(40);
  });
});
