// ABOUTME: 動物どうしが重ならないように描く場所をずらしても、モデルの状態を変えないことを確かめます。
// ABOUTME: 数や行動の決まりは model.test.ts が受け持ちます。
import { describe, expect, it } from 'vitest';
import { BASE, Forest } from './model';
import { HALF, Herd } from './look';

describe('Herd', () => {
  it('同じ場所の動物を離して描き、もとの位置は変えず、ずらしすぎない', () => {
    const forest = new Forest({ ...BASE, rabbits: 6, foxes: 0 }), herd = new Herd();
    forest.rabbits.forEach((a) => { a.x = 20; a.z = 20; a.age = 9; });
    for (let i = 0; i < 200; i++) herd.update(forest);
    const { seen } = herd;
    for (const [i, a] of seen.entries()) for (const b of seen.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6);
    for (const s of seen) expect(Math.max(Math.abs(s.x + HALF - 20), Math.abs(s.z + HALF - 20))).toBeLessThanOrEqual(1.6);
    expect(forest.rabbits.every((a) => a.x === 20 && a.z === 20)).toBe(true);
  });
});
