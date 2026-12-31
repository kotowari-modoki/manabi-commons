// ABOUTME: Models of the learner's explorer base: five building stages, three themes and the bought equipment.
// ABOUTME: Splits what stands still from what floats, so only the floating part is rebuilt while it moves.

import type { BaseLevel } from './ai-zemi-base-lab-logic';
import type { ThemeId } from './ai-zemi-core';
import { COLOR, fenceSection, flower, glow, solarPanel, tree } from './ai-zemi-lab-props';
import { createBuilder, pushOrientedBox, triangle, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { append, ball, bake, gable, lathe, post, rod, softBox, surface, type Placement } from './ai-zemi-shapes';

export interface WebGLBaseState {
  theme: ThemeId;
  level: BaseLevel;
  placedItems: string[];
}

export const THEME_PALETTE: Record<ThemeId, { bg: Vec3; water: Vec3; ground: Vec3; accent: Vec3 }> = {
  lab: { bg: [0.8, 0.92, 0.98], water: [0.22, 0.72, 0.88], ground: [0.5, 0.76, 0.42], accent: [0.06, 0.46, 0.43] },
  space: { bg: [0.1, 0.11, 0.27], water: [0.2, 0.18, 0.48], ground: [0.5, 0.45, 0.78], accent: [0.99, 0.82, 0.28] },
  nature: { bg: [0.82, 0.95, 0.88], water: [0.2, 0.76, 0.76], ground: [0.4, 0.72, 0.36], accent: [0.85, 0.47, 0.05] },
};

function put(b: MeshBuilder, shape: MeshBuilder, items: Placement[], kind: Parameters<typeof surface>[1] = 'matte') {
  const copy = bake(createBuilder(), [{ shape, items }]);
  surface(b, kind);
  append(b, copy);
  // bake() keeps no surfaces, so the whole copy takes one.
  b.surfaces!.splice(-1, 1);
  surface(b, 'matte');
}

const PANE: Vec3 = [0.36, 0.72, 0.9];
function pane(b: MeshBuilder, x: number, y: number, z: number, w: number, h: number) {
  softBox(b, x, y, z, w + 0.08, h + 0.08, 0.05, COLOR.white, 0.015);
  surface(b, 'gloss');
  softBox(b, x, y, z + 0.02, w, h, 0.04, PANE, 0.01);
  surface(b, 'matte');
  softBox(b, x, y, z + 0.043, 0.025, h, 0.012, COLOR.white, 0.004);
}
function door(b: MeshBuilder, z: number, h = 0.66, y = 0) {
  surface(b, 'wood');
  softBox(b, 0, y + h / 2, z, 0.42, h, 0.06, [0.6, 0.36, 0.2], 0.02);
  surface(b, 'metal');
  ball(b, 0.13, y + h * 0.48, z + 0.045, 0.025, 0.025, 0.025, COLOR.gold, 8, 6);
  surface(b, 'matte');
}

function tent(b: MeshBuilder) {
  const w = 0.92, h = 1.35, z0 = -0.75, z1 = 0.75;
  const outer: Vec3 = [0.97, 0.5, 0.16], stripe: Vec3 = [0.99, 0.8, 0.4];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i += 1) {
      const a = z0 + (z1 - z0) * i / 5, e = z0 + (z1 - z0) * (i + 1) / 5, color = i % 2 ? stripe : outer;
      const [p, q, u, v]: Vec3[] = [[s * w, 0, a], [s * w, 0, e], [0, h, e], [0, h, a]];
      if (s > 0) { triangle(b, p, u, q, color); triangle(b, p, v, u, color); }
      else { triangle(b, p, q, u, color); triangle(b, p, u, v, color); }
    }
  }
  triangle(b, [w, 0, z0], [-w, 0, z0], [0, h, z0], outer);
  triangle(b, [-w, 0, z1 - 0.02], [w, 0, z1 - 0.02], [0, h, z1 - 0.02], [0.98, 0.66, 0.3]);
  triangle(b, [-0.34, 0, z1], [0.34, 0, z1], [0, h * 0.78, z1], [0.28, 0.17, 0.12]);
  triangle(b, [0.05, 0, z1 + 0.12], [0.44, 0, z1 + 0.04], [0, h * 0.78, z1 + 0.01], stripe);
  surface(b, 'wood');
  rod(b, [0, 0, z1 + 0.01], [0, h + 0.3, z1 + 0.01], 0.025, COLOR.wood);
  // Campfire with a warm glow.
  for (let i = 0; i < 4; i += 1) {
    const a = i * Math.PI / 4;
    rod(b, [1.15 - 0.16 * Math.cos(a), 0.04, 1.1 - 0.16 * Math.sin(a)], [1.15 + 0.16 * Math.cos(a), 0.07, 1.1 + 0.16 * Math.sin(a)], 0.03, [0.45, 0.28, 0.17]);
  }
  surface(b, 'matte');
  post(b, 1.15, 0.07, 1.1, 0.085, 0, 0.26, glow([1, 0.62, 0.18]), 10);
  triangle(b, [0.02, h + 0.3, z1 + 0.01], [0.02, h + 0.1, z1 + 0.01], [0.32, h + 0.2, z1 + 0.03], COLOR.teal);
}

function cabin(b: MeshBuilder) {
  surface(b, 'wood');
  softBox(b, 0, 0.48, 0, 1.76, 0.96, 1.4, [0.76, 0.5, 0.28], 0.02);
  for (let i = 0; i < 6; i += 1) {
    for (const z of [-0.7, 0.7]) rod(b, [-0.98, 0.09 + i * 0.165, z], [0.98, 0.09 + i * 0.165, z], 0.085, i % 2 ? [0.72, 0.46, 0.25] : [0.79, 0.53, 0.31]);
    for (const x of [-0.88, 0.88]) rod(b, [x, 0.09 + i * 0.165, -0.8], [x, 0.09 + i * 0.165, 0.8], 0.085, i % 2 ? [0.79, 0.53, 0.31] : [0.72, 0.46, 0.25]);
  }
  gable(b, 0, 1.02, 0, 2.2, 0.72, 2, [0.62, 0.27, 0.16]);
  surface(b, 'stone');
  softBox(b, 0.6, 1.55, -0.35, 0.24, 0.7, 0.24, COLOR.stone, 0.03);
  surface(b, 'matte');
  door(b, 0.8, 0.7);
  pane(b, -0.55, 0.56, 0.79, 0.3, 0.3);
  pane(b, 0.55, 0.56, 0.79, 0.3, 0.3);
}

function lab(b: MeshBuilder) {
  softBox(b, 0, 0.58, 0, 2.2, 1.16, 1.6, COLOR.white, 0.1);
  softBox(b, 0, 1.2, 0, 2.34, 0.12, 1.74, COLOR.teal, 0.05);
  softBox(b, 0.45, 1.42, -0.2, 1, 0.36, 0.9, [0.9, 0.95, 0.96], 0.08);
  softBox(b, 0, 0.93, 0.81, 2.0, 0.07, 0.03, COLOR.teal, 0.01);
  pane(b, -0.66, 0.6, 0.8, 0.44, 0.38);
  pane(b, 0.66, 0.6, 0.8, 0.44, 0.38);
  door(b, 0.82, 0.74);
  surface(b, 'metal');
  rod(b, [0.45, 1.58, -0.2], [0.45, 2.1, -0.2], 0.02, COLOR.steel);
  lathe(b, [-0.62, 1.26, -0.1], [[0, 0], [0.04, 0], [0.03, 0.24], [0.1, 0.27], [0.24, 0.4], [0.22, 0.41], [0, 0.29]], COLOR.white, 20);
  surface(b, 'matte');
  ball(b, 0.45, 2.13, -0.2, 0.05, 0.05, 0.05, glow([1, 0.35, 0.25]), 12, 8);
}

function observatory(b: MeshBuilder) {
  softBox(b, 0, 0.45, 0, 2.3, 0.9, 1.7, COLOR.white, 0.1);
  lathe(b, [0, 0.88, 0], [[0, 0], [0.86, 0], [0.86, 0.36], [0.92, 0.36], [0.92, 0.44], [0, 0.44]], [0.88, 0.92, 0.96], 32);
  surface(b, 'metal');
  const dome: Array<[number, number]> = Array.from({ length: 11 }, (_, i) => {
    const a = i * Math.PI / 20;
    return [0.84 * Math.cos(a), 0.84 * Math.sin(a)] as [number, number];
  });
  lathe(b, [0, 1.3, 0], dome, [0.45, 0.6, 0.78], 32);
  // The open slit and the telescope looking out of it.
  surface(b, 'matte');
  for (let i = 0; i < 14; i += 1) {
    const a = 0.1 + i * 0.1, c = Math.cos(a), n = Math.sin(a);
    pushOrientedBox(b, [0, 1.3 + 0.845 * n, 0.845 * c], [[1, 0, 0], [0, c, -n], [0, n, c]], [0.27, 0.088, 0.02], [0.1, 0.14, 0.24]);
  }
  rod(b, [0, 1.68, 0.36], [0, 2.15, 1.02], 0.1, COLOR.white, 16);
  rod(b, [0, 2.1, 0.95], [0, 2.18, 1.06], 0.12, COLOR.gold, 16);
  pane(b, -0.72, 0.5, 0.85, 0.36, 0.34);
  pane(b, 0.72, 0.5, 0.85, 0.36, 0.34);
  door(b, 0.87, 0.68);
}

function floatingBase(b: MeshBuilder, y: number) {
  lathe(b, [0, y, 0], [[0, 0.22], [0.5, 0.24], [1.2, 0.46], [1.42, 0.66], [1.42, 0.78], [1.2, 0.92], [0, 0.98]], COLOR.white, 36);
  lathe(b, [0, y, 0], [[1.43, 0.67], [1.45, 0.72], [1.43, 0.77]], glow([0.35, 0.85, 1]), 36);
  surface(b, 'gloss');
  ball(b, 0, y + 0.96, 0, 0.78, 0.66, 0.78, [0.5, 0.84, 0.94], 28, 14);
  surface(b, 'matte');
  for (let i = 0; i < 8; i += 1) {
    const a = i * Math.PI / 4 + 0.39;
    ball(b, 1.22 * Math.cos(a), y + 0.88, 1.22 * Math.sin(a), 0.085, 0.05, 0.085, i % 2 ? COLOR.gold : [0.3, 0.8, 0.6], 10, 6);
  }
  rod(b, [0, y + 1.6, 0], [0, y + 1.95, 0], 0.018, COLOR.steel);
  ball(b, 0, y + 1.98, 0, 0.05, 0.05, 0.05, glow([1, 0.82, 0.3]), 12, 8);
}

function rocketModel(b: MeshBuilder, x: number, y: number, z: number) {
  lathe(b, [x, y, z], [[0, 0.12], [0.13, 0.12], [0.17, 0.3], [0.16, 0.5], [0.1, 0.68]], COLOR.white, 18);
  lathe(b, [x, y, z], [[0.1, 0.68], [0.05, 0.78], [0, 0.84]], COLOR.red, 18);
  for (let i = 0; i < 3; i += 1) {
    const a = i * Math.PI * 2 / 3;
    rod(b, [x + 0.13 * Math.cos(a), y + 0.24, z + 0.13 * Math.sin(a)], [x + 0.24 * Math.cos(a), y + 0.02, z + 0.24 * Math.sin(a)], 0.032, COLOR.red);
  }
  ball(b, x, y + 0.48, z + 0.15, 0.06, 0.06, 0.03, [0.3, 0.7, 0.9], 12, 8);
}

/** Bought equipment, recognisable from its icon. */
const EQUIPMENT: Record<string, (b: MeshBuilder, x: number, z: number) => void> = {
  'base-telescope'(b, x, z) {
    surface(b, 'metal');
    for (let i = 0; i < 3; i += 1) {
      const a = i * Math.PI * 2 / 3 + 0.5;
      rod(b, [x, 0.46, z], [x + 0.2 * Math.cos(a), 0, z + 0.2 * Math.sin(a)], 0.018, [0.4, 0.42, 0.46], 8);
    }
    surface(b, 'gloss');
    rod(b, [x - 0.18, 0.38, z - 0.08], [x + 0.2, 0.72, z + 0.1], 0.075, [0.2, 0.42, 0.82], 16);
    rod(b, [x + 0.16, 0.685, z + 0.08], [x + 0.23, 0.745, z + 0.115], 0.09, COLOR.gold, 16);
  },
  'base-bookshelf'(b, x, z) {
    surface(b, 'wood');
    softBox(b, x, 0.36, z - 0.1, 0.56, 0.72, 0.04, [0.55, 0.34, 0.2], 0.01);
    for (const sx of [-0.27, 0.27]) softBox(b, x + sx, 0.36, z, 0.04, 0.72, 0.22, [0.62, 0.4, 0.24], 0.01);
    for (const y of [0.03, 0.26, 0.49, 0.71]) softBox(b, x, y, z, 0.54, 0.035, 0.22, [0.62, 0.4, 0.24], 0.01);
    surface(b, 'matte');
    const spines = [COLOR.red, COLOR.blue, COLOR.gold, COLOR.teal, COLOR.purple, COLOR.orange];
    for (let i = 0; i < 18; i += 1) {
      const h = 0.14 + 0.03 * ((i * 7) % 3) / 2;
      softBox(b, x - 0.2 + (i % 6) * 0.08, 0.05 + Math.floor(i / 6) * 0.23 + h / 2, z + 0.02, 0.065, h, 0.14, spines[(i * 5) % 6], 0.008);
    }
  },
  'base-garden'(b, x, z) {
    surface(b, 'wood');
    softBox(b, x, 0.08, z, 0.6, 0.16, 0.44, COLOR.wood, 0.02);
    surface(b, 'soil');
    softBox(b, x, 0.15, z, 0.53, 0.05, 0.37, [0.4, 0.26, 0.17], 0.01);
    put(b, flower(), [[-0.17, -0.08], [0, 0.08], [0.17, -0.06]].map(([dx, dz], i) => ({ at: [x + dx, 0.17, z + dz] as Vec3, size: 1.4, tint: [COLOR.red, COLOR.gold, COLOR.purple][i] })), 'leaf');
  },
  'base-workbench'(b, x, z) {
    surface(b, 'wood');
    softBox(b, x, 0.36, z, 0.66, 0.07, 0.4, COLOR.wood, 0.02);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) softBox(b, x + sx * 0.27, 0.165, z + sz * 0.14, 0.05, 0.33, 0.05, [0.5, 0.32, 0.2], 0.01);
    surface(b, 'metal');
    softBox(b, x - 0.17, 0.45, z, 0.18, 0.11, 0.14, COLOR.red, 0.02);
    rod(b, [x + 0.02, 0.42, z + 0.1], [x + 0.26, 0.42, z + 0.02], 0.018, COLOR.steel, 8);
    lathe(b, [x + 0.14, 0.395, z - 0.1], [[0, 0], [0.08, 0], [0.08, 0.04], [0, 0.04]], COLOR.gold, 10);
    surface(b, 'matte');
  },
  'base-music'(b, x, z) {
    surface(b, 'gloss');
    lathe(b, [x - 0.12, 0, z], [[0, 0], [0.17, 0], [0.17, 0.24], [0.18, 0.26], [0, 0.26]], COLOR.red, 20);
    softBox(b, x + 0.2, 0.26, z, 0.2, 0.52, 0.2, [0.16, 0.18, 0.24], 0.03);
    surface(b, 'matte');
    ball(b, x + 0.2, 0.16, z + 0.1, 0.075, 0.075, 0.02, COLOR.steel, 14, 8);
    ball(b, x + 0.2, 0.37, z + 0.1, 0.05, 0.05, 0.02, COLOR.steel, 14, 8);
    // A floating music note.
    ball(b, x - 0.14, 0.56, z, 0.06, 0.045, 0.04, COLOR.navy, 10, 7);
    rod(b, [x - 0.09, 0.57, z], [x - 0.09, 0.8, z], 0.013, COLOR.navy, 8);
    rod(b, [x - 0.09, 0.8, z], [x + 0.02, 0.74, z], 0.02, COLOR.navy, 8);
  },
  'base-dock'(b, x, z) {
    surface(b, 'water');
    lathe(b, [x, 0.012, z], [[0.36, 0], [0, 0.004]], COLOR.water, 24);
    surface(b, 'wood');
    for (let i = 0; i < 4; i += 1) softBox(b, x - 0.24 + i * 0.09, 0.09, z, 0.08, 0.035, 0.34, COLOR.wood, 0.01);
    for (const dz of [-0.14, 0.14]) post(b, x + 0.05, 0, z + dz, 0.022, 0.022, 0.22, [0.5, 0.32, 0.2], 8);
    softBox(b, x + 0.2, 0.07, z, 0.15, 0.1, 0.32, [0.68, 0.32, 0.18], 0.04);
    rod(b, [x + 0.2, 0.1, z], [x + 0.2, 0.52, z], 0.012, COLOR.wood, 8);
    surface(b, 'matte');
    for (const s of [0, 0.006]) {
      const p: Vec3[] = [[x + 0.2 + s, 0.17, z + 0.02], [x + 0.2 + s, 0.17, z + 0.24], [x + 0.2 + s, 0.5, z + 0.02]];
      if (s) triangle(b, p[0], p[2], p[1], COLOR.white); else triangle(b, p[0], p[1], p[2], COLOR.white);
    }
  },
  'base-dock-charge'(b, x, z) {
    lathe(b, [x, 0, z], [[0, 0], [0.24, 0], [0.22, 0.08], [0, 0.1]], COLOR.steel, 24);
    softBox(b, x, 0.36, z - 0.14, 0.3, 0.62, 0.1, [0.2, 0.3, 0.42], 0.04);
    for (let i = 0; i < 3; i += 1) softBox(b, x, 0.26 + i * 0.12, z - 0.085, 0.18, 0.08, 0.02, glow([0.35, 0.92, 0.45]), 0.01);
  },
  'base-solar': (b, x, z) => put(b, solarPanel(), [{ at: [x, 0, z] }], 'gloss'),
  'base-globe'(b, x, z) {
    post(b, x, 0, z, 0.13, 0.03, 0.2, COLOR.wood);
    surface(b, 'gloss');
    ball(b, x, 0.42, z, 0.2, 0.2, 0.2, [0.22, 0.56, 0.84], 20, 12);
    surface(b, 'matte');
    for (const [dx, dy, dz] of [[0.09, 0.08, 0.14], [-0.1, -0.02, 0.15], [0.14, -0.08, -0.1]]) ball(b, x + dx, 0.42 + dy, z + dz, 0.075, 0.06, 0.06, [0.36, 0.7, 0.36], 10, 7);
  },
};

const SLOTS: Array<[number, number]> = [[-1.72, 1.35], [1.72, 1.35], [-1.78, -1.25], [1.78, -1.25], [0, 1.95], [0, -1.85]];

export function buildBaseStill(state: WebGLBaseState): { mesh: MeshBuilder; bg: Vec3 } {
  const pal = THEME_PALETTE[state.theme] ?? THEME_PALETTE.lab;
  const b = createBuilder();
  // A round piece of land with a rocky underside.
  surface(b, 'soil');
  lathe(b, [0, 0, 0], [[0, -0.95], [0.9, -0.86], [1.75, -0.6], [2.35, -0.3], [2.6, -0.1]], [0.62, 0.45, 0.31], 28);
  surface(b, 'grass');
  lathe(b, [0, 0, 0], [[2.6, -0.1], [2.63, -0.05], [2.56, 0], [0, 0]], pal.ground, 40);
  surface(b, 'stone');
  for (let i = 0; i < 4; i += 1) ball(b, 0.09 * (i % 2 ? 1 : -1), 0, 1.02 + i * 0.27, 0.19, 0.022, 0.12, [0.78, 0.77, 0.73], 12, 6);
  surface(b, 'matte');
  if (state.level === 1) tent(b);
  else if (state.level === 2) cabin(b);
  else if (state.level === 3) lab(b);
  else if (state.level === 4) observatory(b);
  else lathe(b, [0, 0, 0], [[1.02, 0.02], [1.02, 0.05], [0.9, 0.05], [0.9, 0.02]], glow([0.35, 0.85, 1]), 36);
  put(b, tree(), [{ at: [-1.15, 0, -1.85], size: 1.05 }, { at: [1.2, 0, -1.95], size: 0.85 }, { at: [2.2, 0, 0.1], size: 0.75 }], 'leaf');
  put(b, fenceSection(), Array.from({ length: 5 }, (_, i) => {
    const a = Math.PI + 0.36 - i * 0.14;
    return { at: [2.36 * Math.cos(a), 0, 2.36 * Math.sin(a)] as Vec3, turn: -a + Math.PI / 2, size: 0.96 };
  }), 'wood');
  state.placedItems.slice(0, 6).forEach((id, i) => {
    const [x, z] = SLOTS[i];
    if (id === 'base-rocket') return;
    const model = EQUIPMENT[id];
    if (model) model(b, x, z);
    else softBox(b, x, 0.22, z, 0.42, 0.44, 0.42, pal.accent, 0.06);
    surface(b, 'matte');
  });
  return { mesh: b, bg: pal.bg };
}

export function buildBaseFloating(state: WebGLBaseState, t: number): MeshBuilder {
  const b = createBuilder();
  if (state.level === 5) floatingBase(b, 0.12 + 0.07 * Math.sin(t * 1.6));
  surface(b, 'matte');
  state.placedItems.slice(0, 6).forEach((id, i) => {
    if (id === 'base-rocket') rocketModel(b, SLOTS[i][0], 0.06 + 0.05 * Math.sin(t * 2 + i), SLOTS[i][1]);
  });
  return b;
}
