// ABOUTME: Rounded 3D models of the learner's explorer and the companion pets, facing +Z.
// ABOUTME: The home page card and the space trip rocket share them, so the pair looks the same everywhere.

import type { AvatarEquipped } from './ai-zemi-avatar';
import { createBuilder, triangle, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { ball, lathe, post, rod, softBox, surface } from './ai-zemi-shapes';

// Same colours as OUTFITS and PETS in ai-zemi-avatar.ts (checked by the unit test).
export const OUTFIT_COLORS: Record<string, { main: string; shade: string; trim: string }> = {
  starter: { main: '#14b8a6', shade: '#0f9488', trim: '#ccfbf1' },
  'outfit-lab': { main: '#f8fafc', shade: '#e2e8f0', trim: '#38bdf8' },
  'outfit-nature': { main: '#22a35a', shade: '#15803d', trim: '#fde68a' },
  'outfit-star': { main: '#4f46e5', shade: '#4338ca', trim: '#fde047' },
};
export const PET_COLORS: Record<string, { body: string; dark: string; belly: string; accent: string }> = {
  'pet-owl': { body: '#b9763f', dark: '#8a5229', belly: '#fff1d6', accent: '#f8a823' },
  'pet-fox': { body: '#ff9640', dark: '#7a3b1e', belly: '#fff8ee', accent: '#f97f2b' },
  'pet-penguin': { body: '#48659c', dark: '#354c7a', belly: '#ffffff', accent: '#ffab3d' },
};

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const SKIN = hexToRgb('#ffdfc4');
const HAIR = hexToRgb('#7b4a30');
const HAIR_LIGHT = hexToRgb('#935c3d');
const INK = hexToRgb('#170d1a');
const BLUSH = hexToRgb('#ffb9ae');
const GOLD = hexToRgb('#facc15');
const WHITE: Vec3 = [0.99, 0.99, 0.99];
const HEAD_Y = 0.665;

/** The shoulder of the arm that can wave, and how far below it the hand is. */
export const SHOULDER: Vec3 = [0.15, 0.315, 0.02];
const ARM = 0.19;
/** From the hip, which is height 0 of the model, down to the soles. */
export const LEG = 0.15;

/** An upright ellipsoid that faces and bellies are painted on. */
interface Form { at: Vec3; r: Vec3 }
const HEADS: Record<string, Form> = {
  kid: { at: [0, HEAD_Y, 0], r: [0.335, 0.3, 0.3] },
  'pet-owl': { at: [0, 0.25, 0], r: [0.235, 0.25, 0.205] },
  'pet-fox': { at: [0, 0.335, 0.03], r: [0.235, 0.19, 0.19] },
  'pet-penguin': { at: [0, 0.265, 0], r: [0.225, 0.265, 0.2] },
};
const solid = (b: MeshBuilder, { at, r }: Form, color: Vec3) => ball(b, ...at, ...r, color, 36, 22);

/** A curved sheet from a grid of points; normals follow the curve and point away from `inside`. */
function sheet(b: MeshBuilder, at: (u: number, v: number) => Vec3, inside: (u: number) => Vec3, nu: number, nv: number, color: Vec3 | ((u: number) => Vec3)) {
  const e = 1e-3;
  const corner = (i: number, j: number) => {
    const u = i / nu, v = j / nv, p = at(u, v);
    // At a pole one direction has no length, so the slope is taken a little beside it.
    const su = Math.min(1 - 2 * e, Math.max(2 * e, u));
    const [a0, a1, c0, c1] = [at(su - e, v), at(su + e, v), at(su, v - e), at(su, v + e)];
    const a = a1.map((x, k) => x - a0[k]), c = c1.map((x, k) => x - c0[k]);
    let n: Vec3 = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
    const mid = inside(su), q = at(su, v);
    const l = (Math.hypot(...n) || 1) * (n[0] * (q[0] - mid[0]) + n[1] * (q[1] - mid[1]) + n[2] * (q[2] - mid[2]) < 0 ? -1 : 1);
    n = [n[0] / l, n[1] / l, n[2] / l];
    return { p, n };
  };
  const rows = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (__, j) => corner(i, j)));
  for (let i = 0; i < nu; i += 1) {
    const paint = typeof color === 'function' ? color((i + 0.5) / nu) : color;
    for (let j = 0; j < nv; j += 1) {
      const [p, q, r, s] = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]];
      for (const t of [[p, q, r], [p, r, s]]) {
        const [x, y, z] = t.map(k => k.p);
        const ux = y[0] - x[0], uy = y[1] - x[1], uz = y[2] - x[2], vx = z[0] - x[0], vy = z[1] - x[1], vz = z[2] - x[2];
        const m = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        if (Math.hypot(...m) < 1e-12) continue;
        const front = m[0] * t[1].n[0] + m[1] * t[1].n[1] + m[2] * t[1].n[2] >= 0;
        for (const k of front ? t : [t[0], t[2], t[1]]) {
          b.positions.push(...k.p);
          b.normals.push(...k.n);
          b.colors.push(...paint);
        }
      }
    }
  }
}

type Outline = (angle: number) => [number, number];
const oval = (rx: number, ry: number, tilt = 0): Outline => a => {
  const x = rx * Math.cos(a), y = ry * Math.sin(a), c = Math.cos(tilt), s = Math.sin(tilt);
  return [x * c - y * s, x * s + y * c];
};
/** A lock of hair or a feather: round at the top, pointed at the bottom. */
const drop = (rx: number, ry: number, tilt = 0): Outline => a => {
  const up = Math.sin(a), x = rx * Math.cos(a) * (up < 0 ? 1 - 0.55 * up * up : 1), y = ry * up, c = Math.cos(tilt), s = Math.sin(tilt);
  return [x * c - y * s, x * s + y * c];
};

/** A flat or puffed patch that lies on the front of a form, seen from the front as the given outline. */
function patch(b: MeshBuilder, { at, r }: Form, x: number, y: number, outline: Outline, color: Vec3, lift = 0.004, puff = 0) {
  const point = (u: number, v: number): Vec3 => {
    const [ox, oy] = outline(v * 2 * Math.PI);
    const dx = (x + ox * u - at[0]) / r[0], dy = (y + oy * u - at[1]) / r[1];
    const dz = Math.sqrt(Math.max(0.02, 1 - dx * dx - dy * dy));
    const n = [dx / r[0], dy / r[1], dz / r[2]], l = Math.hypot(...n);
    const h = lift + puff * Math.sqrt(Math.max(0, 1 - u * u));
    return [at[0] + dx * r[0] + n[0] / l * h, at[1] + dy * r[1] + n[1] / l * h, at[2] + dz * r[2] + n[2] / l * h];
  };
  sheet(b, point, () => at, puff ? 7 : 3, 24, color);
}

/** A soft limb along a curve: ears, tails, wings, beaks and locks of hair. `w` is seen from the front, `d` is the depth. */
function limb(b: MeshBuilder, path: (k: number) => Vec3, size: (k: number) => [number, number], color: Vec3 | ((k: number) => Vec3), steps = 12, sides = 16) {
  const frame = (k: number): [Vec3, Vec3] => {
    const p = path(Math.max(0, k - 0.02)), q = path(Math.min(1, k + 0.02));
    const t = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(t[0], t[1]);
    const side: Vec3 = l < 1e-6 ? [1, 0, 0] : [t[1] / l, -t[0] / l, 0], m = Math.hypot(...t) || 1;
    return [side, [side[1] * t[2] / m, -side[0] * t[2] / m, (side[0] * t[1] - side[1] * t[0]) / m]];
  };
  sheet(b, (u, v) => {
    const [side, deep] = frame(u), c = path(u), [w, d] = size(u), a = v * 2 * Math.PI, cw = w * Math.cos(a), sd = d * Math.sin(a);
    return [c[0] + side[0] * cw + deep[0] * sd, c[1] + side[1] * cw + deep[1] * sd, c[2] + deep[2] * sd];
  }, path, steps, sides, color);
}
const line = (from: Vec3, to: Vec3, bend: Vec3 = [0, 0, 0]) => (k: number): Vec3 =>
  from.map((v, i) => v + (to[i] - v) * k + bend[i] * 4 * k * (1 - k)) as Vec3;
/** Wide at the root, with a rounded tip. */
const taper = (w: number, d: number) => (k: number): [number, number] => {
  const s = Math.sqrt(Math.max(0, 1 - k)) * (1 - 0.38 * k);
  return [w * s, d * s];
};
/** Rounded at both ends, like a sausage. */
const plump = (w: number, d: number, belly = 0.35) => (k: number): [number, number] => {
  const s = Math.pow(Math.max(0, Math.sin(Math.PI * k)), belly);
  return [w * s, d * s];
};

/** A surface of revolution turned to face +Z: rings, dials and lenses. */
function dial(b: MeshBuilder, [x, y, z]: Vec3, profile: Array<[number, number]>, color: Vec3, sides = 24) {
  const t = createBuilder();
  lathe(t, [0, 0, 0], profile, color, sides);
  for (let i = 0; i < t.positions.length; i += 3) {
    b.positions.push(t.positions[i] + x, y - t.positions[i + 2], t.positions[i + 1] + z);
    b.normals.push(t.normals[i], -t.normals[i + 2], t.normals[i + 1]);
  }
  for (const c of t.colors) b.colors.push(c);
}

function star(b: MeshBuilder, [x, y, z]: Vec3, r: number, depth: number, color: Vec3) {
  const rim = Array.from({ length: 10 }, (_, i): [number, number] => {
    const a = Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * 0.48 : r;
    return [x + k * Math.cos(a), y + k * Math.sin(a)];
  });
  rim.forEach(([px, py], i) => {
    const [qx, qy] = rim[(i + 1) % 10];
    triangle(b, [px, py, z], [qx, qy, z], [x, y, z + depth], color);
    triangle(b, [qx, qy, z], [px, py, z], [x, y, z - depth], color);
  });
}

function arm(b: MeshBuilder, x: number, y: number, z: number, lean: number, sleeve: Vec3, cuff: Vec3): Vec3 {
  const at = (k: number): Vec3 => [x + ARM * k * Math.sin(lean), y - ARM * k * Math.cos(lean), z + 0.04 * k];
  const hand = at(1);
  ball(b, ...hand, 0.058, 0.058, 0.056, SKIN, 18, 12);
  // A sleeve that widens towards the hand, closed by a soft cuff.
  limb(b, k => at(k * 0.86 - 0.12), k => {
    const s = 0.05 + 0.02 * k, end = Math.sqrt(Math.min(1, k * 7)) * Math.sqrt(Math.min(1, (1 - k) * 9));
    return [s * end, s * end];
  }, sleeve, 16, 18);
  ball(b, ...at(0.74), 0.066, 0.034 + 0.03 * Math.abs(Math.sin(lean)), 0.066, cuff, 18, 10);
  return hand;
}

/** The waving arm on its own, hanging down from the origin. */
export function buildArm(outfit: string): MeshBuilder {
  const b = createBuilder(), o = OUTFIT_COLORS[outfit] ?? OUTFIT_COLORS.starter;
  arm(b, 0, 0, 0, 0, hexToRgb(o.shade), hexToRgb(o.trim));
  return b;
}

// Large eyes, low on the face and well apart: the proportions of a baby animal.
const EYES: Record<string, { y: number; gap: number; rx: number; ry: number; iris: Vec3 }> = {
  kid: { y: HEAD_Y - 0.052, gap: 0.128, rx: 0.045, ry: 0.062, iris: hexToRgb('#8a4b2a') },
  'pet-owl': { y: 0.305, gap: 0.088, rx: 0.046, ry: 0.052, iris: hexToRgb('#a4591c') },
  'pet-fox': { y: 0.33, gap: 0.098, rx: 0.033, ry: 0.043, iris: hexToRgb('#8a4420') },
  'pet-penguin': { y: 0.335, gap: 0.085, rx: 0.031, ry: 0.041, iris: hexToRgb('#3f5f9a') },
};

export function buildEyes(who: string, open = true): MeshBuilder {
  const b = createBuilder(), id = EYES[who] ? who : 'kid', e = EYES[id], form = HEADS[id];
  for (const s of [-1, 1]) {
    const x = s * e.gap;
    if (open) {
      patch(b, form, x, e.y, oval(e.rx, e.ry), INK, 0.012, 0.004);
      patch(b, form, x, e.y - e.ry * 0.42, oval(e.rx * 0.7, e.ry * 0.45), e.iris, 0.0175);
      patch(b, form, x + e.rx * 0.28, e.y + e.ry * 0.38, oval(e.rx * 0.4, e.ry * 0.36), WHITE, 0.021);
      patch(b, form, x - e.rx * 0.34, e.y - e.ry * 0.4, oval(e.rx * 0.19, e.ry * 0.17), WHITE, 0.021);
    } else {
      // A happy arch instead of a flat line.
      const arch = Array.from({ length: 7 }, (_, i): Vec3 => {
        const k = i / 3 - 1, px = x + k * e.rx * 1.05, py = e.y - e.ry * 0.1 + e.ry * 0.42 * (1 - k * k);
        const dx = (px - form.at[0]) / form.r[0], dy = (py - form.at[1]) / form.r[1];
        return [px, py, form.at[2] + form.r[2] * Math.sqrt(1 - dx * dx - dy * dy) + 0.01];
      });
      for (let i = 0; i < 6; i += 1) rod(b, arch[i], arch[i + 1], e.rx * 0.16, INK, 8);
    }
  }
  return b;
}

/** A small curved mouth on a form. */
function smile(b: MeshBuilder, form: Form, y: number, width: number, radius: number, color: Vec3) {
  const at = (i: number): Vec3 => {
    const k = i / 3 - 1, x = k * width, py = y + width * 0.55 * k * k;
    const dx = (x - form.at[0]) / form.r[0], dy = (py - form.at[1]) / form.r[1];
    return [x, py, form.at[2] + form.r[2] * Math.sqrt(1 - dx * dx - dy * dy) + radius * 0.7];
  };
  for (let i = 0; i < 6; i += 1) rod(b, at(i), at(i + 1), radius, color, 8);
}

/** Everything of the explorer but the eyes, and the right arm unless asked for. The hip is at height 0. */
export function buildKid(equipped: AvatarEquipped, parts: { legs?: boolean; bothArms?: boolean } = {}): MeshBuilder {
  const b = createBuilder();
  const outfit = OUTFIT_COLORS[equipped.outfit] ? equipped.outfit : 'starter';
  const o = OUTFIT_COLORS[outfit], main = hexToRgb(o.main), shade = hexToRgb(o.shade), trim = hexToRgb(o.trim);
  if (parts.legs) {
    for (const s of [-1, 1]) {
      post(b, s * 0.082, -LEG + 0.03, 0, 0.062, 0.075, 0.17, hexToRgb('#56657c'), 20);
      surface(b, 'gloss');
      ball(b, s * 0.086, -LEG + 0.05, 0.03, 0.078, 0.056, 0.1, hexToRgb('#ef4460'), 22, 12);
      surface(b, 'matte');
      ball(b, s * 0.086, -LEG + 0.014, 0.032, 0.08, 0.016, 0.103, WHITE, 22, 8);
    }
  }
  // A short, bell-shaped smock: narrow under the chin, wide and round at the hem.
  const smock: Array<[number, number]> = [[0, -0.02], [0.18, -0.018], [0.212, 0.012], [0.216, 0.06], [0.202, 0.15], [0.178, 0.25], [0.148, 0.34], [0.1, 0.4], [0, 0.42]];
  lathe(b, [0, 0, 0], smock, main, 36);
  lathe(b, [0, 0, 0], [[0.2, -0.012], [0.222, 0.008], [0.225, 0.03], [0.219, 0.05]], shade, 36);
  // A neckerchief: a soft ring with a knot and two ends.
  lathe(b, [0, 0, 0], [[0.12, 0.335], [0.165, 0.34], [0.176, 0.365], [0.16, 0.395], [0.1, 0.41]], trim, 32);
  ball(b, 0, 0.325, 0.168, 0.03, 0.027, 0.022, trim, 14, 9);
  for (const s of [-1, 1]) limb(b, line([s * 0.008, 0.322, 0.172], [s * 0.066, 0.262, 0.196]), k => [0.012 + 0.018 * Math.sin(Math.PI * k * 0.8), 0.011 * Math.sqrt(1 - k * k * 0.95)], trim, 8, 12);
  if (outfit === 'starter') star(b, [0, 0.145, 0.206], 0.062, 0.02, hexToRgb('#fde047'));
  if (outfit === 'outfit-star') {
    star(b, [0.06, 0.17, 0.196], 0.058, 0.022, hexToRgb('#fde047'));
    for (const [x, y, z] of [[-0.1, 0.2, 0.165], [-0.07, 0.08, 0.202], [0.14, 0.07, 0.164], [-0.03, 0.14, 0.203]]) ball(b, x, y, z, 0.012, 0.012, 0.009, hexToRgb('#fef9c3'), 10, 6);
  }
  if (outfit === 'outfit-lab') {
    rod(b, [0, 0.26, 0.174], [0, 0, 0.212], 0.005, hexToRgb('#94a3b8'), 6);
    for (const y of [0.06, 0.13, 0.2]) ball(b, 0.034, y, 0.186 + (0.2 - y) * 0.2, 0.012, 0.012, 0.009, trim, 10, 6);
    softBox(b, 0.115, 0.1, 0.178, 0.085, 0.072, 0.03, hexToRgb('#dbeafe'), 0.012);
    rod(b, [0.115, 0.1, 0.194], [0.115, 0.168, 0.178], 0.009, hexToRgb('#f43f5e'), 8);
  }
  if (outfit === 'outfit-nature') {
    rod(b, [0, 0.26, 0.174], [0, 0, 0.212], 0.007, shade, 6);
    for (const s of [-1, 1]) {
      softBox(b, s * 0.105, 0.085, 0.183, 0.088, 0.08, 0.035, GOLD, 0.014);
      softBox(b, s * 0.105, 0.117, 0.192, 0.094, 0.026, 0.035, hexToRgb('#d99a10'), 0.01);
    }
  }
  const hand = arm(b, -SHOULDER[0], SHOULDER[1], SHOULDER[2], equipped.item ? -0.95 : -0.55, shade, trim);
  if (parts.bothArms) arm(b, ...SHOULDER, 0.55, shade, trim);

  const head = HEADS.kid;
  solid(b, head, SKIN);
  for (const s of [-1, 1]) {
    ball(b, s * 0.33, HEAD_Y - 0.05, -0.005, 0.04, 0.05, 0.036, SKIN, 16, 10);
    patch(b, head, s * 0.2, HEAD_Y - 0.13, oval(0.044, 0.032), BLUSH, 0.003);
  }
  ball(b, 0, HEAD_Y - 0.112, 0.279, 0.012, 0.009, 0.01, hexToRgb('#f7bd9c'), 12, 8);
  smile(b, head, HEAD_Y - 0.165, 0.032, 0.0062, hexToRgb('#b4485a'));
  hair(b, head, equipped.hat);
  hat(b, equipped.hat);
  item(b, equipped.item, hand);
  return b;
}

/** Fluffy short hair: a cap behind the face, a swept fringe, and locks beside the cheeks. */
function hair(b: MeshBuilder, head: Form, hatId: string | null) {
  const helmet = hatId === 'hat-space';
  ball(b, 0, HEAD_Y + 0.035, -0.05, 0.36, 0.318, 0.318, HAIR, 36, 22);
  const fringe: Array<[number, number, number, number, number]> = [
    [-0.215, 0.12, 0.075, 0.12, -0.42], [-0.12, 0.145, 0.085, 0.12, -0.3], [0.2, 0.12, 0.08, 0.125, 0.45], [0.105, 0.14, 0.09, 0.125, 0.34], [-0.01, 0.15, 0.09, 0.115, -0.12],
  ];
  fringe.forEach(([x, y, w, h, tilt], i) => patch(b, head, x, HEAD_Y + y, drop(w, h, tilt), i % 2 ? HAIR_LIGHT : HAIR, 0.006, 0.034));
  if (helmet) return;
  for (const s of [-1, 1]) {
    limb(b, line([s * 0.24, HEAD_Y + 0.17, 0.09], [s * 0.293, HEAD_Y - 0.1, 0.085], [s * 0.045, 0, 0]), k => [0.05 * Math.sqrt(Math.max(0, 1 - k ** 2.4)), 0.075 * Math.sqrt(Math.max(0, 1 - k ** 2))], HAIR, 14, 16);
  }
  if (hatId) return;
  // One cheerful lock that will not lie down.
  limb(b, line([0.01, HEAD_Y + 0.33, -0.03], [0.13, HEAD_Y + 0.405, -0.01], [-0.02, 0.05, 0]), taper(0.034, 0.028), HAIR_LIGHT, 12, 12);
  limb(b, line([-0.01, HEAD_Y + 0.33, -0.05], [-0.09, HEAD_Y + 0.39, -0.03], [0.01, 0.03, 0]), taper(0.028, 0.024), HAIR, 12, 12);
}

function hat(b: MeshBuilder, id: string | null) {
  const y = HEAD_Y + 0.135;
  const dome = (r: number, h: number): Array<[number, number]> => Array.from({ length: 11 }, (_, i) => {
    const a = i * Math.PI / 20;
    return [r * Math.cos(a), h * Math.sin(a)];
  });
  if (id === 'hat-explorer') {
    lathe(b, [0, y, -0.045], [[0.36, -0.03], ...dome(0.372, 0.265)], hexToRgb('#4b93fb'), 40);
    ball(b, 0, y - 0.005, 0.24, 0.255, 0.02, 0.15, hexToRgb('#2563eb'), 28, 10);
    lathe(b, [0, y, -0.045], [[0.372, -0.03], [0.382, -0.008], [0.374, 0.022]], hexToRgb('#2563eb'), 40);
    ball(b, 0, y + 0.268, -0.045, 0.034, 0.024, 0.034, GOLD, 14, 9);
    star(b, [0, y + 0.115, 0.305], 0.07, 0.022, GOLD);
  } else if (id === 'hat-leaf') {
    lathe(b, [0, y, -0.045], dome(0.365, 0.26), hexToRgb('#4ccb74'), 40);
    surface(b, 'leaf');
    ball(b, 0, y, -0.035, 0.445, 0.026, 0.42, hexToRgb('#22a559'), 40, 10);
    for (const s of [-1, 1]) limb(b, line([0, y + 0.31, -0.045], [s * 0.18, y + 0.39, -0.03], [0, 0.02, 0]), plump(0.052, 0.018, 0.7), hexToRgb('#a3eeb4'), 14, 14);
    surface(b, 'matte');
    rod(b, [0, y + 0.24, -0.045], [0, y + 0.32, -0.045], 0.015, hexToRgb('#22a559'), 10);
  } else if (id === 'hat-space') {
    // The shell sits further back than the head, which leaves a round opening for the face.
    surface(b, 'gloss');
    ball(b, 0, HEAD_Y + 0.01, -0.155, 0.415, 0.4, 0.405, hexToRgb('#e8edff'), 40, 24);
    dial(b, [0, HEAD_Y, 0.075], [[0.292, 0], [0.332, 0.004], [0.344, 0.035], [0.322, 0.062], [0.288, 0.05]], hexToRgb('#a5b4fc'), 40);
    for (const s of [-1, 1]) ball(b, s * 0.405, HEAD_Y, -0.13, 0.036, 0.085, 0.085, hexToRgb('#a5b4fc'), 20, 12);
    surface(b, 'metal');
    rod(b, [0, HEAD_Y + 0.39, -0.155], [0, HEAD_Y + 0.47, -0.155], 0.012, hexToRgb('#a5b4fc'), 8);
    surface(b, 'matte');
    star(b, [0, HEAD_Y + 0.5, -0.155], 0.066, 0.025, hexToRgb('#fde047'));
  }
}

function item(b: MeshBuilder, id: string | null, [handX, y, z]: Vec3) {
  const front = z + 0.05, x = handX - (id === 'item-loupe' ? 0.04 : 0.012);
  if (id === 'item-loupe') {
    surface(b, 'wood');
    rod(b, [x, y - 0.05, front], [x, y + 0.1, front], 0.022, hexToRgb('#92400e'), 12);
    surface(b, 'metal');
    dial(b, [x, y + 0.2, front], [[0.088, -0.018], [0.112, -0.018], [0.112, 0.018], [0.088, 0.018], [0.088, -0.018]], hexToRgb('#334155'), 28);
    surface(b, 'gloss');
    ball(b, x, y + 0.2, front, 0.09, 0.09, 0.012, hexToRgb('#bae6fd'), 24, 8);
  } else if (id === 'item-compass') {
    surface(b, 'metal');
    dial(b, [x, y + 0.05, front], [[0, -0.02], [0.105, -0.02], [0.112, 0], [0.105, 0.02], [0.09, 0.02], [0.088, 0.012]], hexToRgb('#d08a1d'), 28);
    surface(b, 'matte');
    dial(b, [x, y + 0.05, front], [[0.09, 0.012], [0, 0.013]], hexToRgb('#fef3c7'), 28);
    const c = y + 0.05, n = front + 0.02;
    triangle(b, [x - 0.02, c, n], [x + 0.02, c, n], [x, c + 0.075, n], hexToRgb('#ef4444'));
    triangle(b, [x + 0.02, c, n], [x - 0.02, c, n], [x, c - 0.075, n], hexToRgb('#64748b'));
  } else if (id === 'item-tablet') {
    softBox(b, x, y + 0.08, front, 0.2, 0.26, 0.03, hexToRgb('#1e293b'), 0.014);
    surface(b, 'gloss');
    softBox(b, x, y + 0.08, front + 0.012, 0.165, 0.22, 0.012, hexToRgb('#7dd3fc'), 0.005);
    surface(b, 'matte');
    ['#2563eb', '#22c55e', '#f97316'].forEach((c, i) => {
      const h = 0.05 + i * 0.035;
      softBox(b, x - 0.045 + i * 0.045, y + 0.01 + h / 2, front + 0.02, 0.028, h, 0.008, hexToRgb(c), 0.003);
    });
  }
  surface(b, 'matte');
}

/** A companion without its eyes, sitting at height 0; null for an unknown id. */
export function buildPet(id: string | null): MeshBuilder | null {
  const c = id ? PET_COLORS[id] : undefined;
  if (!c) return null;
  const b = createBuilder();
  const body = hexToRgb(c.body), dark = hexToRgb(c.dark), belly = hexToRgb(c.belly), accent = hexToRgb(c.accent);
  const form = HEADS[id!], feet = (gap: number, z: number, r: Vec3, color: Vec3) => {
    for (const s of [-1, 1]) ball(b, s * gap, r[1], z, ...r, color, 18, 11);
  };
  if (id === 'pet-owl') {
    // One round egg: the head runs into the body, with two tufts on top.
    solid(b, form, body);
    patch(b, form, 0, 0.125, oval(0.14, 0.12), belly, 0.004, 0.006);
    for (const [x, y] of [[-0.052, 0.16], [0, 0.16], [0.052, 0.16], [-0.027, 0.115], [0.027, 0.115]]) patch(b, form, x, y, drop(0.014, 0.016), hexToRgb('#e3b983'), 0.012);
    for (const s of [-1, 1]) {
      patch(b, form, s * 0.086, 0.303, oval(0.097, 0.095), belly, 0.004, 0.007);
      patch(b, form, s * 0.158, 0.228, oval(0.027, 0.017), BLUSH, 0.013);
      limb(b, line([s * 0.105, 0.41, 0.01], [s * 0.178, 0.535, 0.01], [s * 0.008, 0.008, 0]), taper(0.07, 0.05), dark, 12, 16);
      limb(b, line([s * 0.2, 0.29, 0.01], [s * 0.2, 0.075, 0.045], [s * 0.034, 0, 0]), k => { const [w, d] = plump(0.036, 0.085, 0.55)(k); return [w, d * (1.1 - 0.35 * k)]; }, dark, 16, 16);
      for (const d of [-0.028, 0, 0.028]) ball(b, s * 0.078 + d, 0.018, 0.135, 0.017, 0.018, 0.034, accent, 12, 8);
    }
    limb(b, line([0, 0.284, 0.198], [0, 0.236, 0.226], [0, 0, 0.014]), taper(0.03, 0.022), accent, 10, 14);
  } else if (id === 'pet-fox') {
    // The tail first: big, fluffy, and seen beside the body from the front.
    limb(b, k => [0.06 + 0.24 * Math.sin(k * 2.2), 0.06 + 0.36 * k ** 1.15, -0.13 - 0.04 * Math.sin(k * 3)],
      k => { const s = 0.035 + 0.085 * Math.sin(Math.PI * Math.min(1, k * 0.72 + 0.12)); const end = Math.sqrt(Math.max(0, 1 - k ** 5)); return [s * end, s * end]; },
      k => k > 0.66 ? belly : accent, 20, 20);
    ball(b, 0, 0.125, -0.01, 0.135, 0.13, 0.125, body, 26, 16);
    // A white ruff on the chest.
    const chest: Form = { at: [0, 0.125, -0.01], r: [0.135, 0.13, 0.125] };
    patch(b, chest, 0, 0.125, drop(0.08, 0.1), belly, 0.004, 0.016);
    solid(b, form, body);
    for (const s of [-1, 1]) {
      limb(b, line([s * 0.13, 0.45, 0.02], [s * 0.2, 0.655, 0.01], [s * 0.012, 0, 0]), taper(0.085, 0.045), k => k > 0.72 ? dark : accent, 14, 18);
      limb(b, line([s * 0.133, 0.47, 0.05], [s * 0.183, 0.595, 0.036], [s * 0.008, 0, 0]), taper(0.045, 0.02), hexToRgb('#ffd9c2'), 12, 14);
      // White cheeks that end in a tuft at the side.
      patch(b, form, s * 0.105, 0.268, oval(0.098, 0.062, s * 0.42), belly, 0.003, 0.012);
      patch(b, form, s * 0.158, 0.272, oval(0.026, 0.016), BLUSH, 0.017);
      ball(b, s * 0.066, 0.04, 0.09, 0.042, 0.04, 0.055, dark, 18, 11);
    }
    patch(b, form, 0, 0.262, oval(0.062, 0.046), belly, 0.005, 0.028);
    ball(b, 0, 0.292, 0.243, 0.021, 0.015, 0.014, hexToRgb('#3b2420'), 14, 9);
    smile(b, { at: [0, 0.262, 0.035], r: [0.235, 0.19, 0.212] }, 0.255, 0.024, 0.005, hexToRgb('#7a3b2e'));
  } else {
    solid(b, form, body);
    patch(b, form, 0, 0.15, oval(0.16, 0.135), belly, 0.003, 0.012);
    for (const s of [-1, 1]) {
      patch(b, form, s * 0.075, 0.33, oval(0.092, 0.092), belly, 0.004, 0.006);
      patch(b, form, s * 0.138, 0.27, oval(0.026, 0.017), BLUSH, 0.014);
      limb(b, line([s * 0.19, 0.28, 0], [s * 0.295, 0.13, 0.03], [s * 0.012, 0.02, 0]), plump(0.036, 0.062, 0.5), dark, 14, 16);
    }
    feet(0.082, 0.1, [0.066, 0.024, 0.08], accent);
    limb(b, line([0, 0.292, 0.19], [0, 0.278, 0.244]), taper(0.036, 0.022), accent, 10, 16);
    // A tuft of down on the crown, and a warm scarf.
    limb(b, line([0, 0.515, 0], [0.05, 0.59, 0.01], [-0.012, 0.018, 0]), taper(0.026, 0.022), dark, 10, 12);
    limb(b, line([-0.01, 0.515, 0], [-0.045, 0.57, 0.01], [0.008, 0.012, 0]), taper(0.02, 0.018), dark, 10, 12);
  }
  return b;
}
