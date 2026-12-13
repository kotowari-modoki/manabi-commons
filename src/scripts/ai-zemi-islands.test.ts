// ABOUTME: Verifies the island meshes and the camera shared by WebGL, labels and touch input.
// ABOUTME: Exercises world-to-screen picking without a GPU or a particular article.

import { describe, expect, it } from 'vitest';
import { MISSION_AREAS } from './ai-zemi-core';
import {
  buildIslands, homeView, mapCamera, moveView, pickIsland, project, type WebGLMapState,
} from './ai-zemi-islands';

const initial: WebGLMapState = {
  theme: 'lab', completedAreas: [], reviewAreas: [], boatUnlocked: false, growthStage: 1,
};

describe('island terrain', () => {
  it('makes five distinct, repeatable shores with solid plateaus and lit faces', () => {
    const islands = buildIslands(initial);
    expect(islands.map(i => i.id)).toEqual(MISSION_AREAS);
    expect(new Set(islands.map(i => i.height)).size).toBe(5);
    const again = buildIslands(initial);
    islands.forEach(({ mesh, height }, index) => {
      expect(mesh.positions).toEqual(again[index].mesh.positions);
      expect(mesh.positions.length % 9).toBe(0);
      expect(mesh.normals.length).toBe(mesh.positions.length);
      expect(mesh.colors.length).toBe(mesh.positions.length);
      expect(mesh.colors.every(c => c >= 0 && c <= 1)).toBe(true);
      const ys = mesh.positions.filter((_, i) => i % 3 === 1);
      expect(Math.min(...ys)).toBeLessThan(0);
      expect(Math.max(...ys)).toBeGreaterThan(height + 0.7);
      expect(ys).toContain(height);
      expect(mesh.positions.every(Number.isFinite)).toBe(true);
      const unit = mesh.normals.every((_, i, n) =>
        i % 3 !== 0 || Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 1e-5);
      expect(unit).toBe(true);
    });
  });

  it('shows flags and review beacons independently, and all five stages on the home island', () => {
    const plain = buildIslands(initial);
    const marked = buildIslands({ ...initial, completedAreas: ['day-2', 'day-4'], reviewAreas: ['day-3', 'day-4'] });
    const added = marked.map((island, i) => island.mesh.positions.length - plain[i].mesh.positions.length);
    expect(added[0]).toBe(0);
    expect(added[1]).toBeGreaterThan(0);
    expect(added[2]).toBeGreaterThan(0);
    expect(added[3]).toBe(added[1] + added[2]);
    expect(added[4]).toBe(0);
    const stages = [1, 2, 3, 4, 5].map(growthStage =>
      buildIslands({ ...initial, growthStage })[0].mesh.positions.join(','));
    expect(new Set(stages).size).toBe(5);
  });
});

describe('map camera and hit testing', () => {
  it.each([0.95, 1.35, 1.85, 2.5])('frames all five islands at aspect %s and ignores open sea', aspect => {
    const islands = buildIslands(initial);
    const matrix = mapCamera(homeView, aspect);
    for (const { x, z, height, id, mesh } of islands) {
      const [u, v] = project(matrix, x, height, z);
      expect(pickIsland(islands, matrix, u, v)).toBe(id);
      const visible = mesh.positions.every((x, i, p) => {
        if (i % 3 !== 0) return true;
        return project(matrix, x, p[i + 1], p[i + 2]).every(c => Math.abs(c) <= 1);
      });
      expect(visible).toBe(true);
    }
    expect(pickIsland(islands, matrix, -0.98, 0.98)).toBeUndefined();
  });

  it('picks the nearest triangle when islands overlap, independent of draw order', () => {
    const [island] = buildIslands(initial);
    const near = { ...island, x: 0, z: 0, mesh: { ...island.mesh, positions: [-1, 0, 0, 1, 0, 0, 0, 2, 0] } };
    const far = { ...near, id: 'day-2' as const, mesh: { ...near.mesh, positions: [-1, 0, -0.5, 1, 0, -0.5, 0, 2, -0.5] } };
    const matrix = mapCamera(homeView, 1.5);
    const [u, v] = project(matrix, 0, 1, 0);
    expect(pickIsland([far, near], matrix, u, v)).toBe(near.id);
    expect(pickIsland([near, far], matrix, u, v)).toBe(near.id);
    const outside = project(matrix, 0.95, 1, 0);
    expect(pickIsland([near], matrix, outside[0], outside[1])).toBeUndefined();
  });

  it('keeps the point under the fingers fixed during zoom and limits extreme gestures', () => {
    const [island] = buildIslands(initial);
    const rotated = moveView(homeView, 0.35, 0.15, 1);
    const [u, v] = project(mapCamera(rotated, 1.6), island.x, island.height, island.z);
    const closer = moveView(rotated, 0, 0, 1.5, u, v);
    const matrix = mapCamera(closer, 1.6);
    const [afterX, afterY] = project(matrix, island.x, island.height, island.z);
    expect(afterX).toBeCloseTo(u);
    expect(afterY).toBeCloseTo(v);
    expect(pickIsland([island], matrix, u, v)).toBe(island.id);
    const high = moveView(closer, 0, 10, 1000);
    const low = moveView(high, 0, -10, 0);
    expect(high.pitch).toBeLessThan(Math.PI / 2);
    expect(low.pitch).toBeGreaterThan(0);
    expect(high.zoom).toBeLessThanOrEqual(3);
    expect(low.zoom).toBeGreaterThan(0);
    expect([low.offsetX, low.offsetY]).toEqual([0, 0]);
  });
});
