// ABOUTME: Builds triangle meshes with flat normals and vertex colors for AI-Zemi scenes.
// ABOUTME: Keeps CPU geometry separate from WebGL context and browser input.

export type Vec3 = [number, number, number];

export interface MeshBuilder {
  positions: number[];
  normals: number[];
  colors: number[];
}

export function createBuilder(): MeshBuilder {
  return { positions: [], normals: [], colors: [] };
}

export function pushBox(
  b: MeshBuilder,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  rgb: [number, number, number],
): void {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  const z0 = cz - hz;
  const z1 = cz + hz;

  const faces: Array<{ n: [number, number, number]; v: Array<[number, number, number]> }> = [
    { n: [0, 1, 0], v: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]] }, // top
    { n: [0, -1, 0], v: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]] }, // bottom
    { n: [0, 0, 1], v: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] }, // front
    { n: [0, 0, -1], v: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] }, // back
    { n: [1, 0, 0], v: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] }, // right
    { n: [-1, 0, 0], v: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] }, // left
  ];

  for (const f of faces) {
    const idx = [0, 1, 2, 0, 2, 3];
    for (const k of idx) {
      const p = f.v[k];
      b.positions.push(p[0], p[1], p[2]);
      b.normals.push(f.n[0], f.n[1], f.n[2]);
      b.colors.push(rgb[0], rgb[1], rgb[2]);
    }
  }
}

export function rgb(hex: number): Vec3 {
  return [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

export function triangle(mesh: MeshBuilder, a: Vec3, b: Vec3, c: Vec3, color: Vec3) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  const length = Math.hypot(x, y, z);
  if (length < 1e-8) return;
  mesh.positions.push(...a, ...b, ...c);
  for (let i = 0; i < 3; i++) {
    mesh.normals.push(x / length, y / length, z / length);
    mesh.colors.push(...color);
  }
}

// Rings run clockwise as seen from above. A ring of radius zero closes a tip.
export function ring(x: number, y: number, z: number, rx: number, rz: number, sides = 8): Vec3[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = i * 2 * Math.PI / sides;
    return [x + rx * Math.cos(a), y, z + rz * Math.sin(a)];
  });
}

export function band(mesh: MeshBuilder, lower: Vec3[], upper: Vec3[], color: Vec3) {
  lower.forEach((p, i) => {
    const next = (i + 1) % lower.length;
    triangle(mesh, p, upper[i], upper[next], color);
    triangle(mesh, p, upper[next], lower[next], color);
  });
}

export function tower(mesh: MeshBuilder, x: number, y: number, z: number, bottom: number,
  top: number, height: number, color: Vec3, sides = 8) {
  const rim = ring(x, y + height, z, top, top, sides);
  band(mesh, ring(x, y, z, bottom, bottom, sides), rim, color);
  if (top) band(mesh, rim, ring(x, y + height, z, 0, 0, sides), color);
}

export function oval(mesh: MeshBuilder, x: number, y: number, z: number,
  rx: number, ry: number, rz: number, color: Vec3) {
  const low = ring(x, y - ry * 0.6, z, rx * 0.8, rz * 0.8);
  const mid = ring(x, y, z, rx, rz);
  const high = ring(x, y + ry * 0.6, z, rx * 0.8, rz * 0.8);
  band(mesh, ring(x, y - ry, z, 0, 0), low, color);
  band(mesh, low, mid, color);
  band(mesh, mid, high, color);
  band(mesh, high, ring(x, y + ry, z, 0, 0), color);
}
