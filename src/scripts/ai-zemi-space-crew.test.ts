// ABOUTME: Unit tests for the low-poly rocket crew: the 3D avatar keeps the 2D avatar's outfit colours and items,
// ABOUTME: the companion pet rides along when one is chosen, and every face points outward for lighting.
import { describe, expect, it } from 'vitest';
import { buildAvatarSvg } from './ai-zemi-avatar';
import { CREW_ANCHORS, OUTFIT_COLORS, PET_COLORS, buildCrewMesh, hexToRgb } from './ai-zemi-space-crew';

const starter = { hat: null, outfit: 'starter', item: null };

function hasColor(positionsColors: number[], rgb: [number, number, number]): boolean {
  for (let i = 0; i < positionsColors.length; i += 3) {
    if (Math.abs(positionsColors[i] - rgb[0]) < 1e-6 && Math.abs(positionsColors[i + 1] - rgb[1]) < 1e-6
      && Math.abs(positionsColors[i + 2] - rgb[2]) < 1e-6) return true;
  }
  return false;
}

describe('space crew colours follow the 2D avatar', () => {
  it('uses the same outfit colours as the 2D avatar', () => {
    for (const [id, c] of Object.entries(OUTFIT_COLORS)) {
      const svg = buildAvatarSvg({ hat: null, outfit: id, item: null }, null);
      expect(svg).toContain(c.main);
      expect(svg).toContain(c.shade);
    }
  });

  it('uses the same main pet colours as the 2D pets', () => {
    for (const [id, c] of Object.entries(PET_COLORS)) {
      expect(buildAvatarSvg(starter, id)).toContain(c.body);
    }
  });

  it('paints the outfit colour onto the 3D avatar', () => {
    const mesh = buildCrewMesh({ hat: null, outfit: 'outfit-star', item: null }, null);
    expect(hasColor(mesh.colors, hexToRgb(OUTFIT_COLORS['outfit-star'].main))).toBe(true);
  });

  it('falls back to the starter outfit for an unknown outfit id', () => {
    const mesh = buildCrewMesh({ hat: null, outfit: 'outfit-unknown', item: null }, null);
    expect(hasColor(mesh.colors, hexToRgb(OUTFIT_COLORS.starter.main))).toBe(true);
  });
});

describe('space crew mesh', () => {
  it('adds the pet, hat and held item as extra geometry', () => {
    const plain = buildCrewMesh(starter, null).positions.length;
    expect(buildCrewMesh(starter, 'pet-fox').positions.length).toBeGreaterThan(plain);
    expect(buildCrewMesh({ ...starter, hat: 'hat-explorer' }, null).positions.length).toBeGreaterThan(plain);
    expect(buildCrewMesh({ ...starter, item: 'item-loupe' }, null).positions.length).toBeGreaterThan(plain);
    expect(hasColor(buildCrewMesh(starter, 'pet-penguin').colors, hexToRgb(PET_COLORS['pet-penguin'].body))).toBe(true);
  });

  it('keeps every vertex in step and every normal unit length', () => {
    const mesh = buildCrewMesh({ hat: 'hat-space', outfit: 'outfit-lab', item: 'item-tablet' }, 'pet-owl');
    expect(mesh.positions.length % 9).toBe(0);
    expect(mesh.normals.length).toBe(mesh.positions.length);
    expect(mesh.colors.length).toBe(mesh.positions.length);
    for (let i = 0; i < mesh.normals.length; i += 3) {
      expect(Math.hypot(mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2])).toBeCloseTo(1, 5);
    }
  });

  it('points the hull faces away from the rocket axis', () => {
    const mesh = buildCrewMesh(starter, null);
    // Count hull-ish triangles (far from the cockpit) whose normal points toward the axis.
    let inward = 0;
    let checked = 0;
    for (let i = 0; i < mesh.positions.length; i += 9) {
      const cx = (mesh.positions[i] + mesh.positions[i + 3] + mesh.positions[i + 6]) / 3;
      const cy = (mesh.positions[i + 1] + mesh.positions[i + 4] + mesh.positions[i + 7]) / 3;
      const cz = (mesh.positions[i + 2] + mesh.positions[i + 5] + mesh.positions[i + 8]) / 3;
      const r = Math.hypot(cx, cy);
      if (cz > -1.45 && cz < -0.9 && r > 0.5 && r < 0.7 && cy < 0.3) {
        checked += 1;
        if (mesh.normals[i] * cx + mesh.normals[i + 1] * cy < 0) inward += 1;
      }
    }
    expect(checked).toBeGreaterThan(8);
    expect(inward).toBe(0);
  });

  it('puts the engine nozzle behind the rocket', () => {
    expect(CREW_ANCHORS.nozzle[2]).toBeLessThan(-2);
  });
});
