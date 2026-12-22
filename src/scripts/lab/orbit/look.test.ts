// ABOUTME: 条件を変えたときに、前に通った道を見くらべ用に残す決まりを確かめます。
// ABOUTME: 天体の動きの正しさは model.test.ts が受け持ちます。
import { describe, expect, it } from 'vitest';
import { BASE, System } from './model';
import { Trails, toWorld } from './look';

const long = (n: number) => Array.from({ length: n }, (_, i) => toWorld(i, 0));

describe('Trails', () => {
  it('前の道を新しい順に二つまで残し、短い道は残さない', () => {
    const trails = new Trails();
    trails.clear(new System(BASE));
    trails.keep();
    expect(trails.past).toEqual([]);
    for (const n of [70, 80, 90]) {
      trails.lines = [long(n)];
      trails.keep();
    }
    expect(trails.past.map((p) => p.length)).toEqual([90, 80]);
  });
});
