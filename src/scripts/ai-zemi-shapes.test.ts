// ABOUTME: Checks the smooth AI-Zemi shapes: outward faces, unit normals and the size each one promises.
// ABOUTME: Also checks that the 2D copy of instanced shapes lands where the GPU places them.
import { describe, expect, it } from 'vitest';
import { createBuilder, pushBox, tower, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { bake, ball, gable, lathe, post, rod, smoothNormals, softBox, surface, SURFACE, TINT } from './ai-zemi-shapes';

const gray: Vec3 = [0.5, 0.5, 0.5];
const shapes: Array<[string, (m: MeshBuilder) => void, Vec3]> = [
  ['softBox', m => softBox(m, 0, 0, 0, 2, 1, 3, gray), [0, 0, 0]],
  ['post', m => post(m, 0, 0, 0, 0.5, 0.3, 2, gray), [0, 1, 0]],
  ['cone', m => post(m, 0, 0, 0, 0.5, 0, 2, gray), [0, 0.5, 0]],
  ['ball', m => ball(m, 0, 0, 0, 1, 2, 0.5, gray), [0, 0, 0]],
  ['rod', m => rod(m, [-1, 0, 0], [1, 1, 0.5], 0.1, gray), [0, 0.5, 0.25]],
  ['gable', m => gable(m, 0, 0, 0, 2, 1, 1.5, gray), [0, 0.3, 0]],
];

describe('smooth shapes', () => {
  it.each(shapes)('%s has unit normals and closed faces pointing outward', (_, build, middle) => {
    const m = createBuilder();
    build(m);
    expect(m.positions.length).toBeGreaterThan(0);
    expect(m.normals.length).toBe(m.positions.length);
    expect(m.colors.length).toBe(m.positions.length);
    let volume = 0;
    for (let i = 0; i < m.positions.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map(k => [0, 1, 2].map(j => m.positions[i + k + j] - middle[j]));
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      for (const [k, v] of [[0, a], [3, b], [6, c]] as Array<[number, number[]]>) {
        const n = m.normals.slice(i + k, i + k + 3);
        expect(Math.hypot(...n)).toBeCloseTo(1, 5);
        expect(n[0] * v[0] + n[1] * v[1] + n[2] * v[2]).toBeGreaterThan(-1e-6);
      }
    }
    expect(volume).toBeGreaterThan(0);
  });

  it('keeps the outer size of a rounded box', () => {
    const m = createBuilder();
    softBox(m, 1, 2, 3, 2, 1, 4, gray);
    const range = (k: number) => { const v = m.positions.filter((_, i) => i % 3 === k); return [Math.min(...v), Math.max(...v)]; };
    [[0, 2], [1.5, 2.5], [1, 5]].forEach(([lo, hi], k) => {
      expect(range(k)[0]).toBeCloseTo(lo, 6);
      expect(range(k)[1]).toBeCloseTo(hi, 6);
    });
  });

  it('keeps a sharp rim but smooths a gentle bend', () => {
    const m = createBuilder();
    lathe(m, [0, 0, 0], [[1, 0], [1, 1], [0, 1]], gray, 8);
    const tops = m.normals.filter((_, i) => i % 3 === 1);
    expect(new Set(tops.map(v => Math.round(v * 1000)))).toEqual(new Set([0, 1000]));
  });

  it('smooths a many-sided tower but leaves a box alone', () => {
    const box = createBuilder(), round = createBuilder();
    pushBox(box, 0, 0, 0, 1, 1, 1, gray);
    const before = [...box.normals];
    smoothNormals(box);
    expect(box.normals).toEqual(before);
    tower(round, 0, 0, 0, 1, 1, 1, gray, 16);
    smoothNormals(round);
    // The wall normal now points straight out from the axis at every corner.
    for (let i = 0; i < 16 * 2 * 9; i += 3) {
      const r = Math.hypot(round.positions[i], round.positions[i + 2]);
      expect(round.normals[i]).toBeCloseTo(round.positions[i] / r, 1);
    }
  });

  it('records where a surface starts', () => {
    const m = createBuilder();
    ball(m, 0, 0, 0, 1, 1, 1, gray, 6, 4);
    const first = m.positions.length / 3;
    surface(m, 'metal');
    expect(m.surfaces).toEqual([[first, SURFACE.metal]]);
  });

  it('bakes position, size, turn and tint into one mesh', () => {
    const shape = createBuilder();
    softBox(shape, 1, 0, 0, 0.2, 0.2, 0.2, TINT);
    const m = bake(createBuilder(), [{ shape, items: [{ at: [5, 1, 0], size: 2, turn: Math.PI / 2, tint: [1, 0, 0] }] }]);
    const mean = [0, 1, 2].map(k => { const v = m.positions.filter((_, i) => i % 3 === k); return v.reduce((a, b) => a + b, 0) / v.length; });
    expect(mean[0]).toBeCloseTo(5, 5);
    expect(mean[1]).toBeCloseTo(1, 5);
    expect(mean[2]).toBeCloseTo(-2, 5);
    expect(m.colors.slice(0, 3)).toEqual([1, 0, 0]);
  });
});
