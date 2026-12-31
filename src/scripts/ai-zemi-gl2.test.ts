// ABOUTME: Checks the CPU side of the AI-Zemi WebGL2 renderer: matrices, vertex layout and the starting quality.
// ABOUTME: Drawing itself is checked in a real browser, since the unit tests have no GPU.
import { describe, expect, it } from 'vitest';
import { interleave, invert, startingQuality, sunMatrix } from './ai-zemi-gl2';
import { createBuilder, pushBox, type Vec3 } from './ai-zemi-mesh';
import { surface, SURFACE } from './ai-zemi-shapes';

const apply = (m: Float32Array, p: Vec3) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

describe('renderer maths', () => {
  it('inverts a matrix', () => {
    const m = new Float32Array([2, 0, 0, 0, 0, 0, 3, 0, 0, -1, 0, 0, 4, 5, 6, 1]);
    const back = apply(invert(m), apply(m, [1, 2, 3]) as Vec3);
    [1, 2, 3].forEach((v, i) => expect(back[i]).toBeCloseTo(v, 5));
  });

  it('keeps everything within the radius inside the shadow map, nearest to the sun first', () => {
    const sun: Vec3 = [0.5, 0.8, 0.3], center: Vec3 = [1, 0, -2];
    const m = sunMatrix(sun, center, 4);
    apply(m, center).forEach(v => expect(v).toBeCloseTo(0, 5));
    for (const d of [[4, 0, 0], [0, 4, 0], [0, 0, -4], [-2.3, 2.3, 2.3]]) {
      apply(m, center.map((v, i) => v + d[i]) as Vec3).forEach(v => expect(Math.abs(v)).toBeLessThanOrEqual(1.00001));
    }
    expect(apply(m, center.map((v, i) => v + sun[i]) as Vec3)[2]).toBeLessThan(0);
  });

  it('writes ten numbers per corner and carries the surface along', () => {
    const mesh = createBuilder();
    pushBox(mesh, 0, 0, 0, 1, 1, 1, [1, 0, 0]);
    surface(mesh, 'grass');
    pushBox(mesh, 0, 0, 0, 1, 1, 1, [0, 1, 0]);
    const data = interleave(mesh);
    expect(data.length).toBe(72 * 10);
    expect(data[9]).toBe(SURFACE.matte);
    expect(data[36 * 10 + 9]).toBe(SURFACE.grass);
  });

  it('starts lower on very small devices', () => {
    expect(startingQuality(2)).toBe(1);
    expect(startingQuality(8)).toBe(2);
  });
});
