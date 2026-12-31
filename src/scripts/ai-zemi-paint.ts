// ABOUTME: Paints a scene mesh as a still picture with the 2D canvas API, for devices without WebGL2.
// ABOUTME: Uses the same camera as the WebGL2 scene, so taps and labels land in the same places.

import type { MeshBuilder, Vec3 } from './ai-zemi-mesh';
import { cameraEye, cameraMatrix, projectPoint, type SceneCamera } from './ai-zemi-webgl';

// Paints the scene with the 2D canvas API, far triangles first, using the same camera as WebGL.
export function paintScene(canvas: HTMLCanvasElement, mesh: MeshBuilder, bg: Vec3, camera: SceneCamera) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(240, Math.floor(canvas.clientWidth * dpr));
  canvas.height = Math.max(160, Math.floor(canvas.clientHeight * dpr));
  const { width, height } = canvas;
  const css = (c: number[]) => `rgb(${c.map(v => Math.round(Math.min(1, v) * 255)).join(',')})`;
  ctx.fillStyle = css(bg);
  ctx.fillRect(0, 0, width, height);
  const matrix = cameraMatrix(camera, width / height);
  const eye = cameraEye(camera, width / height);
  const light = [0.496, 0.767, 0.406];
  const ground: { pts: number[]; depth: number; color: string }[] = [];
  const tris: { pts: number[]; depth: number; color: string }[] = [];
  const P = mesh.positions;
  for (let i = 0; i < P.length; i += 9) {
    const pts: number[] = [];
    let depth = 0;
    let ok = true;
    for (let k = 0; k < 3; k += 1) {
      const q = projectPoint(matrix, [P[i + k * 3], P[i + k * 3 + 1], P[i + k * 3 + 2]]);
      if (!q) {
        ok = false;
        break;
      }
      pts.push((q[0] + 1) / 2 * width, (1 - q[1]) / 2 * height);
      depth += q[2];
    }
    if (!ok) continue;
    const area = (pts[2] - pts[0]) * (pts[5] - pts[1]) - (pts[4] - pts[0]) * (pts[3] - pts[1]);
    if (Math.abs(area) < 0.01) continue;
    const n = [mesh.normals[i], mesh.normals[i + 1], mesh.normals[i + 2]];
    const facing = n[0] * (eye[0] - P[i]) + n[1] * (eye[1] - P[i + 1]) + n[2] * (eye[2] - P[i + 2]);
    if (facing <= 0) continue;
    const diff = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
    const c = [mesh.colors[i], mesh.colors[i + 1], mesh.colors[i + 2]];
    // Floors and mats are huge, so sorting them with small objects would paint them on top: draw them first.
    const flat = Math.max(P[i + 1], P[i + 4], P[i + 7]) <= 0.012;
    (flat ? ground : tris).push({ pts, depth, color: css([c[0] * (0.44 + 0.68 * diff), c[1] * (0.46 + 0.68 * diff), c[2] * (0.52 + 0.68 * diff)]) });
  }
  ground.sort((a, b) => b.depth - a.depth);
  tris.sort((a, b) => b.depth - a.depth);
  tris.unshift(...ground);
  ctx.lineWidth = 0.8;
  ctx.lineJoin = 'round';
  for (const t of tris) {
    ctx.beginPath();
    ctx.moveTo(t.pts[0], t.pts[1]);
    ctx.lineTo(t.pts[2], t.pts[3]);
    ctx.lineTo(t.pts[4], t.pts[5]);
    ctx.closePath();
    ctx.fillStyle = t.color;
    ctx.strokeStyle = t.color;
    ctx.fill();
    ctx.stroke();
  }
}
