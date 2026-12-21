// ABOUTME: Builds the low-poly 3D rocket that carries the child's avatar and companion pet on the space trip.
// ABOUTME: Colours, hats, held items and pets follow the 2D avatar in ai-zemi-avatar.ts so the crew looks familiar.
import { createBuilder, pushOrientedBox, type MeshBuilder } from './ai-zemi-mesh';
import type { Vec3 } from './ai-zemi-space-math';

export interface CrewEquipped {
  hat: string | null;
  outfit: string;
  item: string | null;
}

// Same colours as OUTFITS in ai-zemi-avatar.ts (checked by the unit test).
export const OUTFIT_COLORS: Record<string, { main: string; shade: string; trim: string }> = {
  starter: { main: '#14b8a6', shade: '#0f9488', trim: '#ccfbf1' },
  'outfit-lab': { main: '#f8fafc', shade: '#e2e8f0', trim: '#38bdf8' },
  'outfit-nature': { main: '#22a35a', shade: '#15803d', trim: '#fde68a' },
  'outfit-star': { main: '#4f46e5', shade: '#4338ca', trim: '#fde047' },
};

// Same main colours as PETS in ai-zemi-avatar.ts.
export const PET_COLORS: Record<string, { body: string; dark: string; belly: string; accent: string }> = {
  'pet-owl': { body: '#b45309', dark: '#92400e', belly: '#fef3c7', accent: '#f59e0b' },
  'pet-fox': { body: '#fb923c', dark: '#7c2d12', belly: '#fff7ed', accent: '#f97316' },
  'pet-penguin': { body: '#334155', dark: '#1e293b', belly: '#ffffff', accent: '#fb923c' },
};

const SKIN = '#ffe1c7';
const HAIR = '#5b3a29';
const INK = '#2b2340';

/** Points on the rocket the renderer needs: engine exhaust and the glass domes over the seats. */
export const CREW_ANCHORS = {
  nozzle: [0, 0, -2.35] as Vec3,
  kidDome: { center: [0, 0.78, 0.35] as Vec3, radius: 0.74 },
  petDome: { center: [0, 0.62, -0.85] as Vec3, radius: 0.52 },
};

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

type Color = [number, number, number];

function triOut(m: MeshBuilder, a: Vec3, b: Vec3, c: Vec3, color: Color, inside: Vec3): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-10) return;
  nx /= len; ny /= len; nz /= len;
  const ox = (a[0] + b[0] + c[0]) / 3 - inside[0];
  const oy = (a[1] + b[1] + c[1]) / 3 - inside[1];
  const oz = (a[2] + b[2] + c[2]) / 3 - inside[2];
  let p2 = b, p3 = c;
  if (nx * ox + ny * oy + nz * oz < 0) {
    nx = -nx; ny = -ny; nz = -nz;
    p2 = c; p3 = b;
  }
  m.positions.push(...a, ...p2, ...p3);
  for (let i = 0; i < 3; i += 1) {
    m.normals.push(nx, ny, nz);
    m.colors.push(...color);
  }
}

/** Surface of revolution around the z axis; colorAt picks a colour per band. */
function lathe(m: MeshBuilder, profile: Array<[number, number]>, sides: number, colorAt: (band: number) => Color): void {
  for (let i = 0; i < profile.length - 1; i += 1) {
    const [z0, r0] = profile[i];
    const [z1, r1] = profile[i + 1];
    const color = colorAt(i);
    for (let s = 0; s < sides; s += 1) {
      const a0 = (s / sides) * Math.PI * 2;
      const a1 = ((s + 1) / sides) * Math.PI * 2;
      const p = (r: number, a: number, z: number): Vec3 => [r * Math.cos(a), r * Math.sin(a), z];
      const inside: Vec3 = [0, 0, (z0 + z1) / 2];
      triOut(m, p(r0, a0, z0), p(r1, a0, z1), p(r1, a1, z1), color, inside);
      triOut(m, p(r0, a0, z0), p(r1, a1, z1), p(r0, a1, z0), color, inside);
    }
  }
}

/** Faceted ellipsoid; keep() may drop faces (by their centre) to make caps and half shells. */
function ellipsoid(m: MeshBuilder, c: Vec3, r: Vec3, color: Color, segs = 10, rings = 7,
  keep: (p: Vec3) => boolean = () => true): void {
  const at = (i: number, j: number): Vec3 => {
    const th = (j / rings) * Math.PI;
    const ph = (i / segs) * Math.PI * 2;
    return [c[0] + r[0] * Math.sin(th) * Math.cos(ph), c[1] + r[1] * Math.cos(th), c[2] + r[2] * Math.sin(th) * Math.sin(ph)];
  };
  for (let j = 0; j < rings; j += 1) {
    for (let i = 0; i < segs; i += 1) {
      const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1);
      const mid: Vec3 = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2];
      if (!keep(mid)) continue;
      if (j > 0) triOut(m, a, b, e, color, c);
      if (j < rings - 1) triOut(m, a, e, d, color, c);
    }
  }
}

function cone(m: MeshBuilder, base: Vec3, tip: Vec3, radius: number, color: Color, sides = 6): void {
  const axis: Vec3 = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]];
  const len = Math.hypot(...axis);
  const w: Vec3 = [axis[0] / len, axis[1] / len, axis[2] / len];
  const helper: Vec3 = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u: Vec3 = [helper[1] * w[2] - helper[2] * w[1], helper[2] * w[0] - helper[0] * w[2], helper[0] * w[1] - helper[1] * w[0]];
  const ul = Math.hypot(...u);
  u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: Vec3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const inside: Vec3 = [base[0] + axis[0] * 0.25, base[1] + axis[1] * 0.25, base[2] + axis[2] * 0.25];
  const rim = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return [0, 1, 2].map((k) => base[k] + radius * (Math.cos(a) * u[k] + Math.sin(a) * v[k])) as Vec3;
  });
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % sides];
    triOut(m, p, q, tip, color, inside);
    triOut(m, p, q, base, color, inside);
  });
}

function box(m: MeshBuilder, center: Vec3, size: Vec3, color: Color): void {
  pushOrientedBox(m, center, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], size, color);
}

function fin(m: MeshBuilder, angle: number, color: Color): void {
  const dir: Vec3 = [Math.cos(angle), Math.sin(angle), 0];
  const side: Vec3 = [-Math.sin(angle), Math.cos(angle), 0];
  const t = 0.05;
  const p = (r: number, z: number, s: number): Vec3 => [dir[0] * r + side[0] * s, dir[1] * r + side[1] * s, z];
  const outline: Array<[number, number]> = [[0.5, -1.55], [0.5, -2.1], [1.15, -2.25], [1.05, -1.95]];
  const front = outline.map(([r, z]) => p(r, z, t));
  const back = outline.map(([r, z]) => p(r, z, -t));
  const inside = p(0.78, -1.95, 0);
  triOut(m, front[0], front[1], front[2], color, inside);
  triOut(m, front[0], front[2], front[3], color, inside);
  triOut(m, back[0], back[1], back[2], color, inside);
  triOut(m, back[0], back[2], back[3], color, inside);
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    triOut(m, front[i], front[j], back[j], color, inside);
    triOut(m, front[i], back[j], back[i], color, inside);
  }
}

function rocket(m: MeshBuilder): void {
  const white = hexToRgb('#f1f5f9');
  const red = hexToRgb('#ef4444');
  const gold = hexToRgb('#facc15');
  const metal = hexToRgb('#64748b');
  const dark = hexToRgb('#334155');
  // z, radius from the nozzle to the nose
  const hull: Array<[number, number]> = [
    [-2.35, 0.42], [-2.0, 0.28], [-1.9, 0.48], [-1.6, 0.6], [-1.0, 0.62], [-0.2, 0.64], [0.7, 0.63],
    [1.2, 0.58], [1.55, 0.48], [1.85, 0.34], [2.1, 0.17], [2.28, 0],
  ];
  lathe(m, hull, 16, (band) => {
    if (band === 0) return metal;
    if (band === 1) return dark;
    if (band === 2 || band === 6) return red;
    if (band >= 8) return red;
    return white;
  });
  // A gold stripe and three red fins behind the seats.
  lathe(m, [[0.95, 0.645], [1.05, 0.645]], 16, () => gold);
  for (const a of [Math.PI / 2, Math.PI / 2 + (2 * Math.PI) / 3, Math.PI / 2 + (4 * Math.PI) / 3]) fin(m, a, red);
  // Round windows along both sides.
  const glass = hexToRgb('#7dd3fc');
  for (const z of [1.3, -0.25]) {
    for (const s of [-1, 1]) ellipsoid(m, [s * 0.6, 0.05, z], [0.06, 0.14, 0.14], glass, 8, 5);
  }
  // Seat rims under the glass domes.
  const rim = hexToRgb('#cbd5e1');
  const { kidDome, petDome } = CREW_ANCHORS;
  ellipsoid(m, [0, 0.56, kidDome.center[2]], [0.62, 0.08, 0.62], rim, 14, 4);
  ellipsoid(m, [0, 0.52, petDome.center[2]], [0.46, 0.07, 0.46], rim, 12, 4);
}

function kid(m: MeshBuilder, equipped: CrewEquipped): void {
  const o = OUTFIT_COLORS[equipped.outfit] ?? OUTFIT_COLORS.starter;
  const main = hexToRgb(o.main), shade = hexToRgb(o.shade), trim = hexToRgb(o.trim);
  const skin = hexToRgb(SKIN), hair = hexToRgb(HAIR), ink = hexToRgb(INK);
  const z = CREW_ANCHORS.kidDome.center[2];
  const y0 = 0.55;
  // Torso with a collar, arms with hands.
  ellipsoid(m, [0, y0 + 0.28, z], [0.27, 0.3, 0.22], main, 10, 6);
  cone(m, [0, y0 + 0.5, z + 0.19], [0, y0 + 0.36, z + 0.215], 0.1, trim, 3);
  for (const s of [-1, 1]) {
    ellipsoid(m, [s * 0.3, y0 + 0.28, z + 0.04], [0.08, 0.2, 0.08], shade, 6, 5);
    ellipsoid(m, [s * 0.32, y0 + 0.1, z + 0.1], [0.075, 0.075, 0.075], skin, 6, 4);
  }
  if (equipped.outfit === 'outfit-star') cone(m, [0.1, y0 + 0.28, z + 0.2], [0.1, y0 + 0.28, z + 0.26], 0.07, hexToRgb('#fde047'), 5);
  if (equipped.outfit === 'outfit-lab') box(m, [0.12, y0 + 0.3, z + 0.21], [0.09, 0.08, 0.02], hexToRgb('#e0f2fe'));
  if (equipped.outfit === 'outfit-nature') {
    for (const s of [-1, 1]) box(m, [s * 0.13, y0 + 0.22, z + 0.2], [0.09, 0.08, 0.03], hexToRgb('#facc15'));
  }
  // Head, ears, hair cap with bangs, eyes and cheeks.
  const head: Vec3 = [0, y0 + 0.78, z];
  ellipsoid(m, head, [0.27, 0.26, 0.25], skin, 12, 8);
  for (const s of [-1, 1]) ellipsoid(m, [s * 0.27, head[1] - 0.02, z], [0.05, 0.06, 0.05], skin, 6, 4);
  ellipsoid(m, [0, head[1] + 0.03, z - 0.015], [0.285, 0.27, 0.27], hair, 12, 8,
    (p) => p[1] > head[1] + 0.08 || p[2] < z - 0.06);
  for (const s of [-1, 1]) {
    ellipsoid(m, [s * 0.09, head[1] - 0.01, z + 0.225], [0.038, 0.05, 0.03], ink, 6, 4);
    ellipsoid(m, [s * 0.16, head[1] - 0.08, z + 0.19], [0.045, 0.025, 0.02], hexToRgb('#ff8fa3'), 6, 3);
  }
  ellipsoid(m, [0, head[1] - 0.11, z + 0.235], [0.04, 0.012, 0.012], hexToRgb('#9f3a4a'), 6, 3);
  hatMesh(m, equipped.hat, head);
  itemMesh(m, equipped.item, [0.36, y0 + 0.14, z + 0.18]);
}

function hatMesh(m: MeshBuilder, hat: string | null, head: Vec3): void {
  if (hat === 'hat-explorer') {
    const blue = hexToRgb('#3b82f6');
    ellipsoid(m, [head[0], head[1] + 0.1, head[2]], [0.3, 0.24, 0.29], blue, 12, 7, (p) => p[1] > head[1] + 0.12);
    box(m, [head[0], head[1] + 0.12, head[2] + 0.3], [0.36, 0.03, 0.2], hexToRgb('#1d4ed8'));
    ellipsoid(m, [head[0] - 0.1, head[1] + 0.24, head[2] + 0.23], [0.05, 0.05, 0.02], hexToRgb('#facc15'), 6, 4);
  } else if (hat === 'hat-leaf') {
    ellipsoid(m, [head[0], head[1] + 0.1, head[2]], [0.3, 0.22, 0.29], hexToRgb('#22c55e'), 12, 7, (p) => p[1] > head[1] + 0.13);
    ellipsoid(m, [head[0], head[1] + 0.13, head[2]], [0.36, 0.03, 0.35], hexToRgb('#16a34a'), 12, 3);
    ellipsoid(m, [head[0] + 0.12, head[1] + 0.36, head[2]], [0.14, 0.03, 0.07], hexToRgb('#86efac'), 8, 4);
  } else if (hat === 'hat-space') {
    // The glass dome is the helmet; add the antenna with its star.
    box(m, [head[0], head[1] + 0.38, head[2]], [0.025, 0.2, 0.025], hexToRgb('#a5b4fc'));
    ellipsoid(m, [head[0], head[1] + 0.5, head[2]], [0.05, 0.05, 0.05], hexToRgb('#fde047'), 6, 4);
  }
}

function itemMesh(m: MeshBuilder, item: string | null, hand: Vec3): void {
  if (item === 'item-loupe') {
    box(m, [hand[0], hand[1] + 0.05, hand[2]], [0.03, 0.14, 0.03], hexToRgb('#92400e'));
    ellipsoid(m, [hand[0], hand[1] + 0.2, hand[2]], [0.09, 0.09, 0.025], hexToRgb('#334155'), 10, 5);
    ellipsoid(m, [hand[0], hand[1] + 0.2, hand[2] + 0.005], [0.07, 0.07, 0.025], hexToRgb('#bae6fd'), 10, 5);
  } else if (item === 'item-compass') {
    ellipsoid(m, [hand[0], hand[1] + 0.06, hand[2] + 0.02], [0.09, 0.09, 0.025], hexToRgb('#b45309'), 10, 4);
    cone(m, [hand[0], hand[1] + 0.06, hand[2] + 0.05], [hand[0], hand[1] + 0.13, hand[2] + 0.05], 0.02, hexToRgb('#ef4444'), 3);
  } else if (item === 'item-tablet') {
    box(m, [hand[0], hand[1] + 0.08, hand[2] + 0.02], [0.16, 0.21, 0.025], hexToRgb('#1e293b'));
    box(m, [hand[0], hand[1] + 0.08, hand[2] + 0.035], [0.13, 0.17, 0.01], hexToRgb('#7dd3fc'));
  }
}

function pet(m: MeshBuilder, petId: string | null): void {
  const c = petId ? PET_COLORS[petId] : undefined;
  if (!c) return;
  const body = hexToRgb(c.body), dark = hexToRgb(c.dark), belly = hexToRgb(c.belly), accent = hexToRgb(c.accent);
  const ink = hexToRgb(INK);
  const z = CREW_ANCHORS.petDome.center[2];
  const y0 = 0.55;
  if (petId === 'pet-owl') {
    ellipsoid(m, [0, y0 + 0.2, z], [0.2, 0.23, 0.18], body, 10, 7);
    ellipsoid(m, [0, y0 + 0.16, z + 0.08], [0.13, 0.15, 0.12], belly, 8, 6);
    for (const s of [-1, 1]) {
      ellipsoid(m, [s * 0.2, y0 + 0.17, z], [0.05, 0.13, 0.1], dark, 6, 5);
      cone(m, [s * 0.11, y0 + 0.38, z], [s * 0.15, y0 + 0.5, z - 0.02], 0.05, dark, 4);
      ellipsoid(m, [s * 0.075, y0 + 0.3, z + 0.14], [0.065, 0.065, 0.04], hexToRgb('#fff7ed'), 8, 5);
      ellipsoid(m, [s * 0.075, y0 + 0.3, z + 0.175], [0.035, 0.04, 0.02], ink, 6, 4);
    }
    cone(m, [0, y0 + 0.24, z + 0.16], [0, y0 + 0.2, z + 0.22], 0.025, accent, 4);
  } else if (petId === 'pet-fox') {
    ellipsoid(m, [0, y0 + 0.1, z - 0.02], [0.15, 0.13, 0.18], body, 8, 6);
    ellipsoid(m, [0, y0 + 0.3, z + 0.06], [0.17, 0.15, 0.15], body, 10, 7);
    ellipsoid(m, [0, y0 + 0.25, z + 0.17], [0.08, 0.06, 0.07], belly, 8, 5);
    ellipsoid(m, [0, y0 + 0.27, z + 0.245], [0.025, 0.02, 0.015], ink, 6, 3);
    for (const s of [-1, 1]) {
      cone(m, [s * 0.1, y0 + 0.4, z + 0.05], [s * 0.15, y0 + 0.56, z + 0.04], 0.06, accent, 4);
      cone(m, [s * 0.13, y0 + 0.5, z + 0.045], [s * 0.15, y0 + 0.56, z + 0.04], 0.02, dark, 4);
      ellipsoid(m, [s * 0.065, y0 + 0.33, z + 0.19], [0.028, 0.04, 0.02], ink, 6, 4);
    }
    ellipsoid(m, [0.12, y0 + 0.16, z - 0.22], [0.08, 0.08, 0.16], accent, 8, 5);
    ellipsoid(m, [0.15, y0 + 0.2, z - 0.36], [0.05, 0.05, 0.06], belly, 6, 4);
  } else if (petId === 'pet-penguin') {
    ellipsoid(m, [0, y0 + 0.22, z], [0.18, 0.26, 0.17], body, 10, 7);
    ellipsoid(m, [0, y0 + 0.17, z + 0.07], [0.13, 0.18, 0.12], belly, 8, 6);
    ellipsoid(m, [0, y0 + 0.35, z + 0.07], [0.13, 0.07, 0.12], belly, 8, 5);
    for (const s of [-1, 1]) {
      ellipsoid(m, [s * 0.19, y0 + 0.2, z], [0.04, 0.13, 0.07], dark, 6, 5);
      ellipsoid(m, [s * 0.06, y0 + 0.36, z + 0.17], [0.025, 0.034, 0.02], ink, 6, 4);
      ellipsoid(m, [s * 0.07, y0 + 0.0, z + 0.07], [0.06, 0.025, 0.07], accent, 6, 3);
    }
    cone(m, [0, y0 + 0.31, z + 0.17], [0, y0 + 0.3, z + 0.24], 0.035, accent, 4);
  }
}

/** The whole crew in rocket space: nose toward +Z, crew sitting on top (+Y). */
export function buildCrewMesh(equipped: CrewEquipped, petId: string | null): MeshBuilder {
  const m = createBuilder();
  rocket(m);
  kid(m, equipped);
  pet(m, petId);
  return m;
}
