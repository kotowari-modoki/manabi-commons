// ABOUTME: Verifies the island meshes and the camera shared by WebGL, labels and touch input.
// ABOUTME: Exercises world-to-screen picking without a GPU or a particular article.

import { describe, expect, it } from 'vitest';
import { MISSION_AREAS } from './ai-zemi-core';
import { chooseSeaVisitor, seaVisitorMesh, visitorPosition } from './ai-zemi-map-art';
import {
  boatPosition, buildIslands, homeView, mapCamera, mapPins, moveView, pickIsland, project, visitorCamera, windmillBlades, type WebGLMapState,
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

describe('rare sea visitors', () => {
  const names = ['ラッコ', 'イルカ', 'ジンベイザメ', 'クジラ', 'ウミガメ', 'タコ', 'イカ', 'アザラシ'] as const;

it('reserves five percent of rolls for visits, shared equally by all eight species', () => {
  const draws = Array.from({ length: 160 }, (_, i) => chooseSeaVisitor((i + 0.5) / 160));
  expect(draws.filter(Boolean)).toEqual(names);
  expect(chooseSeaVisitor(0)).toBe(names[0]);
  expect(chooseSeaVisitor(0.05)).toBeNull();
});

it('sends a species not yet met when there is one, keeping the same chance of a visit', () => {
  const met = names.filter(name => name !== 'イルカ' && name !== 'タコ');
  const draws = Array.from({ length: 160 }, (_, i) => chooseSeaVisitor((i + 0.5) / 160, met));
  expect(draws.filter(Boolean)).toHaveLength(8);
  expect(new Set(draws.filter(Boolean))).toEqual(new Set(['イルカ', 'タコ']));
  expect(chooseSeaVisitor(0.05, met)).toBeNull();
});

it('shares visits among all species again once every one has been met', () => {
  const draws = Array.from({ length: 160 }, (_, i) => chooseSeaVisitor((i + 0.5) / 160, [...names]));
  expect(draws.filter(Boolean)).toEqual(names);
});

  it('builds a distinct finite mesh for each visitor', () => {
    const shapes = names.map(name => {
      const mesh = seaVisitorMesh(name);
      expect(mesh.positions.length).toBeGreaterThan(0);
      expect(mesh.positions.length % 9).toBe(0);
      expect(mesh.normals).toHaveLength(mesh.positions.length);
      expect(mesh.colors).toHaveLength(mesh.positions.length);
      expect([mesh.positions, mesh.normals, mesh.colors].every(a => a.every(Number.isFinite))).toBe(true);
      return mesh.positions.join(',');
    });
    expect(new Set(shapes).size).toBe(names.length);
  });

  it('surfaces once in open water, crosses the default view and dives away', () => {
    const models = buildIslands(initial);
    const matrix = mapCamera(homeView, 1.72, true);
    expect(visitorPosition(0)).toBeNull();
    for (let t = 3; t <= 15; t += 0.5) {
      const [x, y, z] = visitorPosition(t)!;
      expect(y).toBeGreaterThan(0);
      const [u, v] = project(matrix, x, y, z);
      expect(Math.max(Math.abs(u), Math.abs(v))).toBeLessThan(1);
      expect(pickIsland(models, matrix, u, v)).toBeUndefined();
    }
    expect(visitorPosition(3)![0]).toBeLessThan(visitorPosition(15)![0]);
    expect(visitorPosition(18)).toBeNull();
    expect(visitorPosition(600)).toBeNull();
  });

  it('keeps the swimming lane below the Day 5 pin and above the lower edge', () => {
    for (const [width, height] of [[288, 240], [358, 240], [600, 349]]) {
      const matrix = mapCamera(homeView, width / height, true);
      const pin = mapPins(matrix, width, height)[4];
      for (let t = 3; t <= 15; t += 0.25) {
        const [x, y, z] = visitorPosition(t)!;
        const top = project(matrix, x, y + 0.84, z)[1];
        expect((1 - top) * height / 2).toBeGreaterThan(pin.y + (width < 400 ? 12 : 14));
        expect(project(matrix, x, 0, z + 0.69)[1]).toBeGreaterThan(-1);
      }
    }
  });

  it('allows a surfaced close-up after an encounter without bringing the swimmer back to the map', () => {
    expect(visitorPosition(0, true)).toBeNull();
    expect(visitorPosition(1, true)).toEqual(visitorPosition(600, true));
    const [x, y, z] = visitorPosition(600, true)!;
    expect([x, z]).toEqual([0, 0]);
    expect(y).toBeGreaterThan(0);
    expect(visitorPosition(600)).toBeNull();
  });

  it('fits each model in the close-up as it turns, including on narrow screens', () => {
    for (const name of names) {
      const { positions } = seaVisitorMesh(name);
      const [, rise] = visitorPosition(9, true)!;
      for (const aspect of [1.2, 1.72]) {
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          const matrix = visitorCamera({ ...homeView, yaw }, aspect);
          let extent = 0;
          for (let i = 0; i < positions.length; i += 3) {
            const [u, v] = project(matrix, positions[i], positions[i + 1] + rise, positions[i + 2]);
            extent = Math.max(extent, Math.abs(u), Math.abs(v));
          }
          expect(extent).toBeLessThan(1);
          expect(extent).toBeGreaterThan(0.3);
        }
      }
    }
  });
});

it('keeps the boat anchored until unlocked and sails through open water afterwards', () => {
  expect(boatPosition(false, 0)[0]).toBe(boatPosition(false, 3)[0]);
  expect(boatPosition(true, 0)[0]).not.toBe(boatPosition(true, 3)[0]);
  const models = buildIslands(initial);
  for (let t = 0; t < 20; t += 0.5) {
    const [x, y, z] = boatPosition(true, t);
    expect(Math.abs(y)).toBeLessThan(0.15);
    for (const island of models) {
      expect(Math.hypot(island.x - x, island.z - z)).toBeGreaterThan(island.radius + 0.16);
    }
  }
});

it('keeps the boat visible beyond the windmill in the initial view', () => {
  const matrix = mapCamera(homeView, 1.72);
  const models = buildIslands(initial);
  for (const unlocked of [false, true]) {
    for (const t of [0, 3.3, 6.7, 10]) {
      const [x, y, z] = boatPosition(unlocked, t);
      const [u, v] = project(matrix, x, y, z);
      expect(pickIsland(models, matrix, u, v)).toBeUndefined();
      expect(Math.abs(project(matrix, x, y + 0.83, z)[1])).toBeLessThan(1);
    }
  }
});

it('rotates windmill blades about a fixed hub and picks their visible tips', () => {
  const matrix = mapCamera(homeView, 1.72);
  const models = buildIslands(initial);
  const still = windmillBlades(0);
  const moving = windmillBlades(1);
  expect(moving.positions.slice(0, 3)).toEqual(still.positions.slice(0, 3));
  expect(moving.positions.slice(3, 6)).not.toEqual(still.positions.slice(3, 6));
  for (const t of [0, 1, 2, 3]) {
    const p = windmillBlades(t).positions;
    const tip = (i: number) => 0.1 * p[i] + 0.45 * (p[i + 3] + p[i + 6]);
    const [u, v] = project(matrix, tip(0), tip(1), tip(2));
    expect(pickIsland(models, matrix, u, v, t)).toBe('day-3');
  }
});

it('keeps all five labels at home and hides labels that would cover a nearer island on rotation', () => {
  for (const [width, height] of [[278, 240], [330, 240], [948, 551]]) {
    const front = mapPins(mapCamera(homeView, width / height), width, height);
    expect(front.filter(p => p.visible)).toHaveLength(5);
    for (const { x, y } of front) {
      expect(x).toBeGreaterThan(16);
      expect(x).toBeLessThan(width - 16);
      expect(y).toBeLessThan(height - 10);
    }
  }
  const fromSide = mapCamera({ ...homeView, yaw: Math.PI / 2, pitch: 0.42 }, 1.72);
  const pins = mapPins(fromSide, 688, 400);
  expect(pins[4].visible).toBe(true);
  expect(pins[0].visible).toBe(false);
});
