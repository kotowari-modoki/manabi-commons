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
  'pet-owl': { body: '#b45309', dark: '#92400e', belly: '#fef3c7', accent: '#f59e0b' },
  'pet-fox': { body: '#fb923c', dark: '#7c2d12', belly: '#fff7ed', accent: '#f97316' },
  'pet-penguin': { body: '#334155', dark: '#1e293b', belly: '#ffffff', accent: '#fb923c' },
};

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const SKIN = hexToRgb('#ffe1c7');
const HAIR = hexToRgb('#5b3a29');
const INK = hexToRgb('#2b2340');
const BLUSH = hexToRgb('#ffb3ae');
const GOLD = hexToRgb('#facc15');
const WHITE: Vec3 = [0.99, 0.99, 0.99];
const HEAD_Y = 0.78;

/** The shoulder of the arm that can wave, and how far below it the hand is. */
export const SHOULDER: Vec3 = [0.21, 0.42, 0.01];
const ARM = 0.29;
/** From the hip, which is height 0 of the model, down to the soles. */
export const LEG = 0.2;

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

function arm(b: MeshBuilder, x: number, y: number, z: number, lean: number, sleeve: Vec3): Vec3 {
  const hand: Vec3 = [x + ARM * Math.sin(lean), y - ARM * Math.cos(lean), z + 0.04];
  ball(b, x, y, z, 0.085, 0.085, 0.085, sleeve, 14, 9);
  rod(b, [x, y, z], hand, 0.066, sleeve, 14);
  ball(b, ...hand, 0.074, 0.074, 0.07, SKIN, 14, 9);
  return hand;
}

/** The waving arm on its own, hanging down from the origin. */
export function buildArm(outfit: string): MeshBuilder {
  const b = createBuilder();
  arm(b, 0, 0, 0, 0, hexToRgb((OUTFIT_COLORS[outfit] ?? OUTFIT_COLORS.starter).shade));
  return b;
}

const EYES: Record<string, { y: number; z: number; gap: number; r: number }> = {
  kid: { y: HEAD_Y - 0.025, z: 0.232, gap: 0.088, r: 0.037 },
  'pet-owl': { y: 0.315, z: 0.183, gap: 0.075, r: 0.036 },
  'pet-fox': { y: 0.335, z: 0.196, gap: 0.067, r: 0.029 },
  'pet-penguin': { y: 0.365, z: 0.176, gap: 0.058, r: 0.026 },
};

export function buildEyes(who: string, open = true): MeshBuilder {
  const b = createBuilder(), e = EYES[who] ?? EYES.kid;
  surface(b, 'gloss');
  for (const s of [-1, 1]) {
    const x = s * e.gap;
    if (open) {
      ball(b, x, e.y, e.z, e.r, e.r * 1.28, e.r * 0.55, INK, 16, 10);
      ball(b, x + e.r * 0.34, e.y + e.r * 0.5, e.z + e.r * 0.46, e.r * 0.34, e.r * 0.34, e.r * 0.2, WHITE, 10, 6);
    } else {
      rod(b, [x - e.r, e.y, e.z], [x, e.y - e.r * 0.45, e.z + 0.012], 0.008, INK, 8);
      rod(b, [x, e.y - e.r * 0.45, e.z + 0.012], [x + e.r, e.y, e.z], 0.008, INK, 8);
    }
  }
  return b;
}

/** Everything of the explorer but the eyes, and the right arm unless asked for. The hip is at height 0. */
export function buildKid(equipped: AvatarEquipped, parts: { legs?: boolean; bothArms?: boolean } = {}): MeshBuilder {
  const b = createBuilder();
  const outfit = OUTFIT_COLORS[equipped.outfit] ? equipped.outfit : 'starter';
  const o = OUTFIT_COLORS[outfit], main = hexToRgb(o.main), shade = hexToRgb(o.shade), trim = hexToRgb(o.trim);
  if (parts.legs) {
    for (const s of [-1, 1]) {
      post(b, s * 0.095, -LEG + 0.05, 0, 0.07, 0.085, 0.2, hexToRgb('#475569'), 16);
      surface(b, 'gloss');
      ball(b, s * 0.095, -LEG + 0.045, 0.04, 0.082, 0.055, 0.12, hexToRgb('#e11d48'), 16, 9);
      surface(b, 'matte');
    }
  }
  lathe(b, [0, 0, 0], [[0, -0.02], [0.19, -0.015], [0.232, 0.03], [0.24, 0.16], [0.225, 0.32], [0.18, 0.44], [0.1, 0.52], [0, 0.54]], main, 28);
  lathe(b, [0, 0, 0], [[0.234, 0.028], [0.247, 0.045], [0.243, 0.07]], shade, 28);
  // A neckerchief: a soft ring with a knot and two ends.
  lathe(b, [0, 0, 0], [[0.13, 0.44], [0.195, 0.445], [0.2, 0.47], [0.16, 0.51], [0.1, 0.53]], trim, 28);
  ball(b, 0, 0.43, 0.2, 0.034, 0.03, 0.026, trim, 12, 8);
  for (const s of [-1, 1]) ball(b, s * 0.035, 0.385, 0.215, 0.026, 0.045, 0.014, trim, 12, 8);
  if (outfit === 'starter') star(b, [0, 0.2, 0.243], 0.075, 0.02, hexToRgb('#fde047'));
  if (outfit === 'outfit-star') {
    star(b, [0.07, 0.24, 0.226], 0.07, 0.022, hexToRgb('#fde047'));
    for (const [x, y, z] of [[-0.11, 0.3, 0.2], [-0.08, 0.13, 0.222], [0.15, 0.1, 0.184], [-0.03, 0.22, 0.232]]) ball(b, x, y, z, 0.014, 0.014, 0.01, hexToRgb('#fef9c3'), 8, 5);
  }
  if (outfit === 'outfit-lab') {
    rod(b, [0, 0.34, 0.224], [0, 0.02, 0.236], 0.006, hexToRgb('#94a3b8'), 6);
    for (const y of [0.1, 0.2, 0.3]) ball(b, 0.04, y, 0.226, 0.013, 0.013, 0.01, trim, 8, 5);
    softBox(b, 0.13, 0.17, 0.2, 0.1, 0.09, 0.03, hexToRgb('#e0f2fe'), 0.012);
    rod(b, [0.13, 0.17, 0.215], [0.13, 0.25, 0.205], 0.01, hexToRgb('#f43f5e'), 8);
  }
  if (outfit === 'outfit-nature') {
    rod(b, [0, 0.34, 0.224], [0, 0.02, 0.236], 0.008, shade, 6);
    for (const s of [-1, 1]) {
      softBox(b, s * 0.125, 0.15, 0.205, 0.105, 0.1, 0.035, GOLD, 0.014);
      softBox(b, s * 0.125, 0.19, 0.215, 0.11, 0.03, 0.035, hexToRgb('#d99a10'), 0.01);
    }
  }
  const hand = arm(b, -SHOULDER[0], SHOULDER[1], SHOULDER[2], -0.42, shade);
  if (parts.bothArms) arm(b, ...SHOULDER, 0.42, shade);

  ball(b, 0, HEAD_Y, 0, 0.27, 0.26, 0.25, SKIN, 32, 20);
  for (const s of [-1, 1]) {
    ball(b, s * 0.268, HEAD_Y - 0.03, 0, 0.045, 0.055, 0.045, SKIN, 14, 9);
    ball(b, s * 0.155, HEAD_Y - 0.09, 0.183, 0.045, 0.028, 0.02, BLUSH, 14, 8);
  }
  const smile = [-2, -1, 0, 1, 2].map((i): Vec3 => [i * 0.016, HEAD_Y - 0.12 + i * i * 0.004, 0.222 - i * i * 0.0004]);
  for (let i = 0; i < 4; i += 1) rod(b, smile[i], smile[i + 1], 0.0075, hexToRgb('#9f3a4a'), 8);
  // The hair ball sits a little back and up, so the face shows through in front.
  ball(b, 0, HEAD_Y + 0.04, -0.04, 0.29, 0.275, 0.275, HAIR, 32, 20);
  const helmet = equipped.hat === 'hat-space';
  for (const [x, y, z, r] of helmet ? [[-0.09, 0.115, 0.2, 0.07], [0.01, 0.125, 0.214, 0.075], [0.1, 0.115, 0.195, 0.07]] : [[-0.19, 0.105, 0.155, 0.07], [-0.1, 0.115, 0.208, 0.075], [0.01, 0.125, 0.222, 0.08], [0.115, 0.115, 0.2, 0.075], [0.2, 0.1, 0.145, 0.065]]) {
    ball(b, x, HEAD_Y + y, z, r, 0.052, 0.035, HAIR, 16, 9);
  }
  hat(b, equipped.hat);
  item(b, equipped.item, hand);
  return b;
}

function hat(b: MeshBuilder, id: string | null) {
  const y = HEAD_Y + 0.13;
  const dome = (r: number, h: number): Array<[number, number]> => Array.from({ length: 9 }, (_, i) => {
    const a = i * Math.PI / 16;
    return [r * Math.cos(a), h * Math.sin(a)];
  });
  if (id === 'hat-explorer') {
    lathe(b, [0, y, -0.03], [[0.3, -0.03], ...dome(0.31, 0.25)], hexToRgb('#3b82f6'), 32);
    ball(b, 0, y - 0.015, 0.21, 0.24, 0.022, 0.17, hexToRgb('#1d4ed8'), 24, 8);
    lathe(b, [0, y, -0.03], [[0.311, -0.03], [0.318, -0.01], [0.311, 0.02]], hexToRgb('#1d4ed8'), 32);
    ball(b, 0, y + 0.25, -0.03, 0.03, 0.022, 0.03, GOLD, 12, 7);
    star(b, [0, y + 0.1, 0.262], 0.065, 0.022, GOLD);
  } else if (id === 'hat-leaf') {
    lathe(b, [0, y, -0.03], dome(0.3, 0.24), hexToRgb('#22c55e'), 32);
    surface(b, 'leaf');
    ball(b, 0, y, -0.02, 0.4, 0.025, 0.39, hexToRgb('#16a34a'), 32, 8);
    ball(b, 0.09, y + 0.29, -0.02, 0.13, 0.055, 0.06, hexToRgb('#86efac'), 18, 9);
    surface(b, 'matte');
    rod(b, [0, y + 0.22, -0.03], [0.02, y + 0.29, -0.02], 0.014, hexToRgb('#15803d'), 8);
  } else if (id === 'hat-space') {
    // The shell sits further back than the head, which leaves a round opening for the face.
    surface(b, 'gloss');
    ball(b, 0, HEAD_Y + 0.02, -0.1, 0.345, 0.34, 0.335, hexToRgb('#e0e7ff'), 32, 20);
    dial(b, [0, HEAD_Y, 0.12], [[0.225, 0], [0.262, 0.004], [0.27, 0.03], [0.25, 0.05], [0.222, 0.04]], hexToRgb('#a5b4fc'), 32);
    surface(b, 'metal');
    rod(b, [0, HEAD_Y + 0.35, -0.1], [0, HEAD_Y + 0.47, -0.1], 0.012, hexToRgb('#a5b4fc'), 8);
    surface(b, 'matte');
    star(b, [0, HEAD_Y + 0.51, -0.1], 0.07, 0.025, hexToRgb('#fde047'));
  }
}

function item(b: MeshBuilder, id: string | null, [x, y, z]: Vec3) {
  const front = z + 0.05;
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
  const cone = (from: Vec3, to: Vec3, radius: number, color: Vec3) => {
    // Stacked discs that shrink towards the tip: a soft ear or beak in any direction.
    for (let i = 0; i < 6; i += 1) {
      const k = i / 6, r = radius * (1 - k * 0.86);
      ball(b, from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k, r, Math.max(r * 0.7, 0.016), r * 0.75, color, 12, 7);
    }
  };
  if (id === 'pet-owl') {
    ball(b, 0, 0.21, 0, 0.2, 0.225, 0.18, body, 26, 16);
    ball(b, 0, 0.15, 0.06, 0.14, 0.14, 0.135, belly, 22, 12);
    for (const [x, y, z] of [[-0.05, 0.19, 0.182], [0.05, 0.19, 0.182], [0, 0.14, 0.195], [-0.06, 0.1, 0.177], [0.06, 0.1, 0.177]]) ball(b, x, y, z, 0.017, 0.008, 0.008, hexToRgb('#d6b98c'), 8, 5);
    for (const s of [-1, 1]) {
      ball(b, s * 0.195, 0.19, -0.01, 0.045, 0.125, 0.1, dark, 16, 10);
      cone([s * 0.115, 0.38, 0.01], [s * 0.16, 0.49, 0], 0.055, dark);
      ball(b, s * 0.076, 0.315, 0.135, 0.078, 0.078, 0.045, hexToRgb('#fff7ed'), 20, 12);
      for (const d of [-0.028, 0, 0.028]) ball(b, s * 0.07 + d, 0.012, 0.12, 0.014, 0.014, 0.035, accent, 8, 6);
      ball(b, s * 0.135, 0.245, 0.132, 0.03, 0.018, 0.016, BLUSH, 10, 6);
    }
    cone([0, 0.272, 0.175], [0, 0.235, 0.215], 0.026, accent);
  } else if (id === 'pet-fox') {
    ball(b, 0, 0.12, -0.02, 0.14, 0.135, 0.15, body, 24, 14);
    ball(b, 0, 0.12, 0.06, 0.085, 0.1, 0.09, belly, 18, 10);
    ball(b, 0, 0.31, 0.04, 0.185, 0.15, 0.155, body, 28, 16);
    for (const s of [-1, 1]) {
      ball(b, s * 0.1, 0.25, 0.115, 0.085, 0.06, 0.08, belly, 18, 10);
      cone([s * 0.115, 0.42, 0.02], [s * 0.155, 0.56, 0.01], 0.062, accent);
      cone([s * 0.118, 0.425, 0.055], [s * 0.148, 0.51, 0.045], 0.03, dark);
      ball(b, s * 0.062, 0.03, 0.12, 0.04, 0.032, 0.055, dark, 12, 8);
      ball(b, s * 0.13, 0.272, 0.168, 0.028, 0.016, 0.014, BLUSH, 10, 6);
    }
    ball(b, 0, 0.25, 0.165, 0.07, 0.05, 0.06, belly, 18, 10);
    ball(b, 0, 0.275, 0.224, 0.024, 0.018, 0.015, hexToRgb('#3b2a24'), 12, 8);
    // A bushy tail that curls up beside the body and ends in white.
    for (let i = 0; i < 9; i += 1) {
      const k = i / 8, r = 0.05 + 0.045 * Math.sin(Math.PI * Math.min(1, k * 0.95 + 0.1));
      ball(b, 0.1 + 0.15 * Math.sin(k * 1.9), 0.07 + 0.3 * k, -0.13 - 0.05 * Math.sin(k * 3), r, r, r, k > 0.72 ? belly : accent, 14, 9);
    }
  } else {
    ball(b, 0, 0.24, 0, 0.19, 0.24, 0.17, body, 26, 16);
    ball(b, 0, 0.17, 0.05, 0.145, 0.165, 0.137, belly, 22, 14);
    for (const s of [-1, 1]) {
      ball(b, s * 0.058, 0.355, 0.092, 0.078, 0.075, 0.08, belly, 20, 12);
      ball(b, s * 0.195, 0.21, 0.01, 0.03, 0.12, 0.07, dark, 16, 10);
      ball(b, s * 0.07, 0.015, 0.09, 0.06, 0.024, 0.08, accent, 14, 8);
      ball(b, s * 0.105, 0.31, 0.148, 0.026, 0.016, 0.014, BLUSH, 10, 6);
    }
    cone([0, 0.318, 0.165], [0, 0.305, 0.215], 0.03, accent);
  }
  return b;
}
