// ABOUTME: Unit tests for the shared AI-Zemi mesh primitives used by the WebGL scenes.
// ABOUTME: Checks the oriented box and beam segment place vertices and normals where the scenes expect.
import { describe, expect, it } from 'vitest';
import { createBuilder, pushOrientedBox, pushSegment } from './ai-zemi-mesh';

function bounds(values: number[], axis: number) {
  const picked = values.filter((_, i) => i % 3 === axis);
  return [Math.min(...picked), Math.max(...picked)];
}

describe('pushOrientedBox', () => {
  it('matches an axis-aligned box when given the world axes', () => {
    const b = createBuilder();
    pushOrientedBox(b, [1, 2, 3], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [2, 4, 6], [1, 0, 0]);
    expect(b.positions.length).toBe(36 * 3);
    expect(bounds(b.positions, 0)).toEqual([0, 2]);
    expect(bounds(b.positions, 1)).toEqual([0, 4]);
    expect(bounds(b.positions, 2)).toEqual([0, 6]);
  });

  it('points every face normal outward along the given axes', () => {
    const b = createBuilder();
    const s = Math.SQRT1_2;
    pushOrientedBox(b, [0, 0, 0], [[s, s, 0], [-s, s, 0], [0, 0, 1]], [1, 1, 1], [1, 1, 1]);
    for (let i = 0; i < b.positions.length; i += 3) {
      const outward = b.positions[i] * b.normals[i] + b.positions[i + 1] * b.normals[i + 1] + b.positions[i + 2] * b.normals[i + 2];
      expect(outward).toBeGreaterThan(0);
      expect(Math.hypot(b.normals[i], b.normals[i + 1], b.normals[i + 2])).toBeCloseTo(1, 6);
    }
  });
});

describe('pushSegment', () => {
  it('spans from one point to the other', () => {
    const b = createBuilder();
    pushSegment(b, [0, 0, 0], [0, 3, 0], 0.2, [1, 1, 0]);
    expect(bounds(b.positions, 1)).toEqual([0, 3]);
    const [x0, x1] = bounds(b.positions, 0);
    expect(x1 - x0).toBeCloseTo(0.2, 6);
  });

  it('skips a segment with no length', () => {
    const b = createBuilder();
    pushSegment(b, [1, 1, 1], [1, 1, 1], 0.2, [1, 1, 0]);
    expect(b.positions.length).toBe(0);
  });
});
