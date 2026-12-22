// ABOUTME: Lab のカメラの投影と、画面の点から水平面をさがす計算を確かめるユニットテストです。
// ABOUTME: GPU を使わず、行きと帰りの計算が合うことを見ます。
import { describe, expect, it } from 'vitest';
import { OrbitCamera, between, dot, type Pose, type Vec3 } from './camera';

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

  it('寄っているあいだは近づける範囲が変わり、home でもとにもどる', () => {
    const c = camera(), before = c.pose;
    c.range = [0.1, 1];
    c.zoom(0.001);
    expect(c.distance).toBe(0.1);
    c.pose = { ...c.pose, target: [3, 0, 1], yaw: 2 };
    c.home();
    expect(c.pose).toEqual(before);
    expect(c.range).toBeNull();
  });

  it('画面の向きは直角にまじわり、右の点は画面の右に写る', () => {
    const c = camera(), [right, up, back] = c.axes;
    for (const [a, b] of [[right, up], [up, back], [back, right]]) expect(dot(a, b)).toBeCloseTo(0, 6);
    const middle = c.projector(100, 100)(c.target)!, moved = c.projector(100, 100)(c.target.map((v, i) => v + right[i] * 0.1) as Vec3)!;
    expect(moved.x).toBeGreaterThan(middle.x);
    expect(moved.y).toBeCloseTo(middle.y, 4);
  });
});

describe('between', () => {
  const far: Pose = { target: [0, 0, 0], yaw: 3, pitch: 0.4, distance: 8, shift: 0.1 }, near: Pose = { target: [2, 0.1, -1], yaw: -3, pitch: 0.2, distance: 0.5, shift: 0 };

  it('はじめと終わりは、もとの置き方と同じになる', () => {
    for (const [t, pose] of [[0, far], [1, near]] as const) {
      const p = between(far, near, t);
      p.target.forEach((v, i) => expect(v).toBeCloseTo(pose.target[i], 6));
      expect(p.distance).toBeCloseTo(pose.distance, 6);
      expect(Math.cos(p.yaw - pose.yaw)).toBeCloseTo(1, 6);
    }
  });

  it('回る向きは近いほうを選び、距離はいつも縮み続ける', () => {
    const poses = Array.from({ length: 21 }, (_, i) => between(far, near, i / 20));
    expect(Math.abs(poses[20].yaw - far.yaw)).toBeLessThan(Math.PI);
    poses.slice(1).forEach((p, i) => expect(p.distance).toBeLessThanOrEqual(poses[i].distance));
  });

  it('同じ距離どうしでも、こわれた値にならない', () => {
    const p = between(far, { ...near, distance: 8 }, 0.5);
    expect([...p.target, p.distance].every(Number.isFinite)).toBe(true);
  });
});
