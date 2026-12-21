// ABOUTME: Small vector and 4x4 matrix helpers for the space trip renderer (column-major, like WebGL).
// ABOUTME: Also turns screen taps into picking rays and plans curved rocket flights between stops.

export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b));
export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
];

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function normalize(a: Vec3): Vec3 {
  const len = length(a) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

export function identity(): Mat4 {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[col * 4 + row] = a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1]
        + a[8 + row] * b[col * 4 + 2] + a[12 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  const nf = 1 / (near - far);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) * nf;
  m[11] = -1;
  m[14] = 2 * far * near * nf;
  return m;
}

export function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const z = normalize(sub(eye, target));
  let x = cross(up, z);
  if (length(x) < 1e-6) x = cross([0, 0, 1], z);
  x = normalize(x);
  const y = cross(z, x);
  const m = new Float32Array(16);
  m[0] = x[0]; m[4] = x[1]; m[8] = x[2];
  m[1] = y[0]; m[5] = y[1]; m[9] = y[2];
  m[2] = z[0]; m[6] = z[1]; m[10] = z[2];
  m[12] = -dot(x, eye);
  m[13] = -dot(y, eye);
  m[14] = -dot(z, eye);
  m[15] = 1;
  return m;
}

/** Model matrix: rotate about Y by spin, tilt about Z, then scale evenly and move to pos. */
export function placement(pos: Vec3, size: number, spin = 0, tilt = 0): Mat4 {
  const cs = Math.cos(spin), ss = Math.sin(spin);
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  // R = Rz(tilt) * Ry(spin)
  const r = [
    ct * cs, st * cs, -ss,
    -st, ct, 0,
    ct * ss, st * ss, cs,
  ];
  const m = new Float32Array(16);
  m[0] = r[0] * size; m[1] = r[1] * size; m[2] = r[2] * size;
  m[4] = r[3] * size; m[5] = r[4] * size; m[6] = r[5] * size;
  m[8] = r[6] * size; m[9] = r[7] * size; m[10] = r[8] * size;
  m[12] = pos[0]; m[13] = pos[1]; m[14] = pos[2]; m[15] = 1;
  return m;
}

/** Model matrix whose local +Z points along forward and +Y stays as close to up as possible. */
export function orient(pos: Vec3, forward: Vec3, up: Vec3, size = 1): Mat4 {
  const z = normalize(forward);
  let x = cross(up, z);
  if (length(x) < 1e-6) x = cross([1, 0, 0], z);
  x = normalize(x);
  const y = cross(z, x);
  const m = new Float32Array(16);
  m.set([...scale(x, size), 0, ...scale(y, size), 0, ...scale(z, size), 0, ...pos, 1]);
  return m;
}

/** Clip-space x, y (-1..1) and depth of a world point, or null when it is behind the camera. */
export function projectToScreen(m: Mat4, p: Vec3): [number, number, number] | null {
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
  const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
  const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (w <= 1e-6) return null;
  return [x / w, y / w, z / w];
}

export interface Camera {
  eye: Vec3;
  target: Vec3;
  up: Vec3;
  fovY: number;
}

/** World direction of the ray through clip-space (x, y). */
export function screenRay(camera: Camera, aspect: number, x: number, y: number): Vec3 {
  const f = normalize(sub(camera.target, camera.eye));
  const r = normalize(cross(f, camera.up));
  const u = cross(r, f);
  const t = Math.tan(camera.fovY / 2);
  return normalize(add(f, add(scale(r, x * t * aspect), scale(u, y * t))));
}

export function rayToPlaneY(origin: Vec3, dir: Vec3, y: number): Vec3 | null {
  if (Math.abs(dir[1]) < 1e-9) return null;
  const t = (y - origin[1]) / dir[1];
  if (t <= 0) return null;
  return add(origin, scale(dir, t));
}

export function smootherstep(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k * k * k * (k * (k * 6 - 15) + 10);
}

/** A curved path between two stops that bulges upward (+Y) by lift at the middle. */
export function bezierFlight(from: Vec3, to: Vec3, lift: number) {
  const span = sub(to, from);
  const p1 = add(lerp3(from, to, 0.3), [0, lift * 1.33, 0]);
  const p2 = add(lerp3(from, to, 0.7), [0, lift * 1.33, 0]);
  const at = (t: number): Vec3 => {
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [0, 1, 2].map((i) => a * from[i] + b * p1[i] + c * p2[i] + d * to[i]) as Vec3;
  };
  const direction = (t: number): Vec3 => {
    const u = 1 - t;
    const d = [0, 1, 2].map((i) => 3 * u * u * (p1[i] - from[i]) + 6 * u * t * (p2[i] - p1[i]) + 3 * t * t * (to[i] - p2[i])) as Vec3;
    return length(d) < 1e-9 ? normalize(span) : normalize(d);
  };
  return { at, direction };
}

/** Seconds a flight takes: longer for farther stops, capped so children are not kept waiting. */
export function flightDuration(dist: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  return Math.min(4.5, 1.6 + Math.sqrt(Math.max(0, dist)) * 0.4);
}
