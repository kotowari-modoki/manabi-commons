// ABOUTME: Unit tests for the space trip's vector and matrix helpers, picking rays and rocket flight paths.
// ABOUTME: The renderer and the controller rely on these to place the camera and move the rocket smoothly.
import { describe, expect, it } from 'vitest';
import {
  bezierFlight,
  distance,
  flightDuration,
  lookAt,
  multiply,
  perspective,
  projectToScreen,
  rayToPlaneY,
  screenRay,
  smootherstep,
  type Vec3,
} from './ai-zemi-space-math';

const cam = { eye: [0, 10, 10] as Vec3, target: [0, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, fovY: 0.8 };

describe('camera matrices', () => {
  it('puts the look-at target in the middle of the screen', () => {
    const vp = multiply(perspective(cam.fovY, 1.5, 0.1, 100), lookAt(cam.eye, cam.target, cam.up));
    const p = projectToScreen(vp, [0, 0, 0]);
    expect(p).not.toBeNull();
    expect(p![0]).toBeCloseTo(0, 5);
    expect(p![1]).toBeCloseTo(0, 5);
  });

  it('returns null for points behind the camera', () => {
    const vp = multiply(perspective(cam.fovY, 1, 0.1, 100), lookAt(cam.eye, cam.target, cam.up));
    expect(projectToScreen(vp, [0, 20, 20])).toBeNull();
  });

  it('keeps world right on the right of the screen', () => {
    const vp = multiply(perspective(cam.fovY, 1, 0.1, 100), lookAt([0, 0, 10], [0, 0, 0], [0, 1, 0]));
    expect(projectToScreen(vp, [1, 0, 0])![0]).toBeGreaterThan(0);
    expect(projectToScreen(vp, [0, 1, 0])![1]).toBeGreaterThan(0);
  });
});

describe('screenRay', () => {
  it('sends the centre ray toward the target and lands on the ground plane there', () => {
    const ray = screenRay(cam, 1.5, 0, 0);
    const hit = rayToPlaneY(cam.eye, ray, 0)!;
    expect(hit[0]).toBeCloseTo(0, 5);
    expect(hit[2]).toBeCloseTo(0, 5);
  });

  it('agrees with projection: a ray through a projected point hits that point', () => {
    const aspect = 1.6;
    const vp = multiply(perspective(cam.fovY, aspect, 0.1, 100), lookAt(cam.eye, cam.target, cam.up));
    const point: Vec3 = [3, 0, -2];
    const [x, y] = projectToScreen(vp, point)!;
    const hit = rayToPlaneY(cam.eye, screenRay(cam, aspect, x, y), 0)!;
    expect(hit[0]).toBeCloseTo(3, 4);
    expect(hit[2]).toBeCloseTo(-2, 4);
  });

  it('misses the plane when looking away from it', () => {
    expect(rayToPlaneY([0, 5, 0], [0, 1, 0], 0)).toBeNull();
  });
});

describe('rocket flights', () => {
  const from: Vec3 = [0, 0, 0];
  const to: Vec3 = [20, 0, 0];

  it('starts and ends exactly at the two stops', () => {
    const path = bezierFlight(from, to, 4);
    expect(path.at(0)).toEqual(from);
    path.at(1).forEach((v, i) => expect(v).toBeCloseTo(to[i], 6));
  });

  it('arcs above the straight line on the way', () => {
    const path = bezierFlight(from, to, 4);
    expect(path.at(0.5)[1]).toBeGreaterThan(2);
  });

  it('always gets closer to the destination as time passes', () => {
    const path = bezierFlight(from, to, 4);
    let last = Infinity;
    for (let i = 0; i <= 20; i += 1) {
      const d = distance(path.at(smootherstep(i / 20)), to);
      expect(d).toBeLessThanOrEqual(last + 1e-9);
      last = d;
    }
  });

  it('points the rocket along the path', () => {
    const path = bezierFlight(from, to, 0);
    const dir = path.direction(0.5);
    expect(dir[0]).toBeCloseTo(1, 5);
  });

  it('takes longer for farther trips, and no time when motion is reduced', () => {
    expect(flightDuration(50, false)).toBeGreaterThan(flightDuration(5, false));
    expect(flightDuration(50, false)).toBeLessThanOrEqual(4.5);
    expect(flightDuration(50, true)).toBe(0);
  });

  it('eases in and out', () => {
    expect(smootherstep(0)).toBe(0);
    expect(smootherstep(1)).toBe(1);
    expect(smootherstep(0.5)).toBeCloseTo(0.5, 6);
    expect(smootherstep(0.1)).toBeLessThan(0.1);
  });
});
