// ABOUTME: Unit tests for the camera helpers shared by the AI-Zemi WebGL scenes and their 2D fallbacks.
// ABOUTME: Checks that the camera looks at its target and that points behind it are not projected.
import { describe, expect, it } from 'vitest';
import { cameraEye, cameraMatrix, projectPoint, type SceneCamera } from './ai-zemi-webgl';

const camera: SceneCamera = { yaw: 0.4, pitch: 0.5, dist: 6, target: [1, 0.5, -2] };

describe('camera helpers', () => {
  it('projects the target to the middle of the screen', () => {
    const q = projectPoint(cameraMatrix(camera, 1.6), camera.target)!;
    expect(q[0]).toBeCloseTo(0, 6);
    expect(q[1]).toBeCloseTo(0, 6);
  });

  it('keeps the eye at the camera distance on wide screens and steps back on narrow ones', () => {
    const dist = (aspect: number) => {
      const e = cameraEye(camera, aspect);
      return Math.hypot(e[0] - 1, e[1] - 0.5, e[2] + 2);
    };
    expect(dist(1.6)).toBeCloseTo(6, 6);
    expect(dist(0.7)).toBeGreaterThan(6);
  });

  it('does not project points behind the camera', () => {
    const e = cameraEye(camera, 1.6);
    const behind: [number, number, number] = [e[0] + (e[0] - 1), e[1] + (e[1] - 0.5), e[2] + (e[2] + 2)];
    expect(projectPoint(cameraMatrix(camera, 1.6), behind)).toBeNull();
  });
});
