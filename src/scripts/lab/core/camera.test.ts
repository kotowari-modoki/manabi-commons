// ABOUTME: Lab のカメラの投影と、画面の点から水平面をさがす計算を確かめるユニットテストです。
// ABOUTME: GPU を使わず、行きと帰りの計算が合うことを見ます。
import { describe, expect, it } from 'vitest';
import { OrbitCamera, type Vec3 } from './camera';

const camera = () => new OrbitCamera({ target: [0, 0.2, 0], yaw: 0.6, pitch: 0.5, distance: 4, pitchRange: [0.1, 1.4], distanceRange: [2, 8], shift: 0.1 });

describe('OrbitCamera', () => {
  it('写した点を水平面にもどすと、もとの場所になる', () => {
    const c = camera();
    c.aspect = 1.7;
    for (const p of [[0, 0, 0], [0.8, 0, -0.5], [-1, 0, 0.7]] as Vec3[]) {
      const s = c.projector(1, 1)(p)!;
      const back = c.onPlane(s.x, s.y, 0)!;
      back.forEach((v, i) => expect(v).toBeCloseTo(p[i], 4));
    }
  });

  it('注視点はパネルのぶん左へずれ、範囲の外へは近づかない', () => {
    const c = camera();
    expect(c.projector(100, 100)([0, 0.2, 0])!.x).toBeCloseTo(40, 4);
    c.zoom(0.01);
    expect(c.distance).toBe(2);
    c.rotate(0, 99);
    expect(c.pitch).toBe(1.4);
  });
});
