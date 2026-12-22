// ABOUTME: 彫り出した立体の、表面の場所と面の向きを確かめます。
// ABOUTME: 答えの分かる玉を使い、動物の形はすきまのなさと面の数だけを見ます。
import { describe, expect, it } from 'vitest';
import { carve, join } from './sculpt';
import { VERTEX_FLOATS, fox, rabbit } from './mesh';

describe('立体を彫り出す', () => {
  it('玉の点は表面にあり、面は外を向く', () => {
    const data = carve(join([{ a: [0.1, 0.2, 0], ra: 0.3, color: [1, 0, 0] }]), 0.05);
    expect(data.length).toBeGreaterThan(900);
    for (let i = 0; i < data.length; i += 9) {
      const p = [data[i] - 0.1, data[i + 1] - 0.2, data[i + 2]];
      expect(Math.abs(Math.hypot(...p) - 0.3)).toBeLessThan(0.012);
      expect((p[0] * data[i + 3] + p[1] * data[i + 4] + p[2] * data[i + 5]) / 0.3).toBeGreaterThan(0.97);
    }
  });

  it.each([['ウサギ', rabbit], ['キツネ', fox]])('%s は、近くでは細かく、遠くでは軽い', (_, make) => {
    const near = make(true).length / VERTEX_FLOATS / 3, far = make(false).length / VERTEX_FLOATS / 3;
    expect(near).toBeGreaterThan(2500);
    expect(near).toBeLessThan(16000);
    expect(far).toBeLessThan(1500);
    expect(Math.min(...Array.from(make(false).filter((__, i) => i % VERTEX_FLOATS === 1)))).toBeGreaterThan(-0.06);
  });
});
