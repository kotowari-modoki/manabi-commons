// ABOUTME: Tests the ひらめき研究ラボ 3D scene mesh for drawing problems that only show while the camera moves.
// ABOUTME: Two flat faces of different colours at the same height flicker (z-fighting), so none may overlap.
import { describe, expect, it } from 'vitest';
import { buildLabMesh, moonEyeCamera, STATIONS, type LabSceneState } from './ai-zemi-base-lab-scene';
import { cameraEye } from './ai-zemi-webgl';
import { LIGHT_RIG, MOON_RIG, MOON_SPOTS, magnetsAtGap, unlockedExperiments } from './ai-zemi-base-lab-logic';

function labState(level: 1 | 3 | 5): LabSceneState {
  return {
    base: { theme: 'lab', level, placedItems: [] },
    unlocked: new Set(unlockedExperiments(level)),
    focus: null,
    magnet: { mode: 'pair', leftFacing: 'N', rightFacing: 'N', probe: null, pair: magnetsAtGap(1.0) },
    light: { steps: LIGHT_RIG.mirrors.map((m) => m.startStep), rise: 0 },
    pendulum: { setup: { lengthCm: 25, weightG: 10, angleDeg: 10 }, angle: 0.17, swings: 0, ghost: false },
    moon: { spot: 1, fromEye: false },
    electro: { setup: { turns: 50, amps: 0.2, reversed: false }, on: false, down: 0, clips: 0 },
  } as LabSceneState;
}

// Up-facing flat triangles of different colours that share a height and overlap from above.
function coplanarClashes(state: LabSceneState): string[] {
  const { mesh } = buildLabMesh(state);
  const P = mesh.positions, N = mesh.normals, C = mesh.colors;
  const faces: { y: number; box: number[]; color: string }[] = [];
  for (let i = 0; i < P.length; i += 9) {
    if (N[i + 1] < 0.99) continue;
    const ys = [P[i + 1], P[i + 4], P[i + 7]];
    if (Math.max(...ys) - Math.min(...ys) > 1e-6) continue;
    const xs = [P[i], P[i + 3], P[i + 6]], zs = [P[i + 2], P[i + 5], P[i + 8]];
    faces.push({
      y: ys[0],
      box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)],
      color: [C[i], C[i + 1], C[i + 2]].map((v) => v.toFixed(3)).join(','),
    });
  }
  const clashes = new Set<string>();
  for (let a = 0; a < faces.length; a += 1) {
    for (let b = a + 1; b < faces.length; b += 1) {
      const f = faces[a], g = faces[b];
      if (Math.abs(f.y - g.y) > 2e-4 || f.color === g.color) continue;
      const ox = Math.min(f.box[1], g.box[1]) - Math.max(f.box[0], g.box[0]);
      const oz = Math.min(f.box[3], g.box[3]) - Math.max(f.box[2], g.box[2]);
      if (ox > 0.01 && oz > 0.01) clashes.add(`y=${f.y.toFixed(3)}: ${f.color} / ${g.color}`);
    }
  }
  return [...clashes];
}

describe('base lab scene mesh', () => {
  it.each([1, 3, 5] as const)('has no flickering floors at base level %i', (level) => {
    expect(coplanarClashes(labState(level))).toEqual([]);
  });

  it('puts the camera exactly at the eye for every ball position, even on a narrow screen', () => {
    for (let spot = 0; spot < MOON_SPOTS; spot += 1) {
      for (const turn of [0, 0.24]) {
        const eye = cameraEye(moonEyeCamera(spot, turn), 0.7);
        MOON_RIG.eye.forEach((v, k) => expect(eye[k]).toBeCloseTo(v + STATIONS.moon.origin[k], 5));
      }
    }
  });
});
