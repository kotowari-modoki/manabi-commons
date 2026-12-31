// ABOUTME: Builds the seven Day 3 miniatures: juice stand, power town, meadow, flower bed, lever, town flows and patterns.
// ABOUTME: Mounts each one on the WebGL2 scene with readable labels, or shows a flat picture when WebGL2 is unavailable.

import type { MeadowPopulation, TownPlan } from './ai-zemi-core';
import type { SceneLook } from './ai-zemi-gl2';
import {
  COLOR, cloud, coin, cup, drop, fenceSection, flower, fox, glow, grassTuft, house, lamp, match, person, rabbit, rock,
  rotor, solarPanel, tree, turbineTower, weight, windowPane,
} from './ai-zemi-lab-props';
import { createBuilder, pushOrientedBox, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { paintScene } from './ai-zemi-paint';
import { ball, bake, lathe, post, rod, softBox, surface, type Placement, type Prop } from './ai-zemi-shapes';
import { cameraMatrix, createGLScene, projectPoint, type SceneCamera } from './ai-zemi-webgl';

export type JuiceScene = {
  kind: 'juice'; weather: string; people: number; eco: boolean; revenue: number; sold: number; leftover: number;
};
export type TownScene = TownPlan & {
  kind: 'town'; period: number; stored: number; unmet: number; generated: number; toBattery: number; fromBattery: number;
};
export type MeadowScene = MeadowPopulation & { kind: 'meadow'; dry: boolean };
export type GardenScene = { kind: 'garden'; height: number; width: number };
export type LeverScene = {
  kind: 'lever'; weights: number; arm: number; second: { weights: number; arm: number } | null;
  /** null while the bar is still held. */
  down: 'left' | 'right' | 'level' | null;
};
export type FlowScene = {
  kind: 'flow'; savers: number; sorters: number; dry: boolean;
  /** null until the plan has been tried, so the picture does not give the answer away. */
  outcome: { short: number; burned: number; recycled: number; landfillAfterGoal: number } | null;
};
export type PatternPicture = { kind: 'matches'; squares: number } | { kind: 'water'; depth: number };
export type LabScene = JuiceScene | TownScene | MeadowScene | GardenScene | LeverScene | FlowScene | PatternPicture;

export interface Label { text: string; at: Vec3; strong?: boolean }

/** Moves a drawn value smoothly towards its new one. */
export type Ease = (key: string, target: number) => number;

export interface LabPicture {
  base: MeshBuilder;
  look: SceneLook;
  camera: SceneCamera;
  props: (t: number, ease: Ease) => Prop[];
  /** Parts whose shape changes while they move. */
  moving?: (t: number, ease: Ease) => MeshBuilder;
  labels?: (ease: Ease) => Label[];
}

const DAY: Vec3 = [0.68, 0.87, 0.97];
const OVERCAST: Vec3 = [0.76, 0.8, 0.84];
const VIEW: SceneCamera = { yaw: 0.27, pitch: 0.44, dist: 6.6, target: [0, 0.45, 0] };
const at = (x: number, y: number, z: number): Vec3 => [x, y, z];

/** A tray of soil with a slightly wider lawn or floor on top. The floor is at height 0. */
function tray(b: MeshBuilder, width: number, depth: number, top: Vec3, kind: 'grass' | 'stone' | 'wood' = 'grass') {
  surface(b, 'soil');
  softBox(b, 0, -0.31, 0, width - 0.08, 0.46, depth - 0.08, COLOR.soil, 0.06);
  surface(b, kind);
  softBox(b, 0, -0.06, 0, width, 0.12, depth, top, 0.05);
  surface(b, 'matte');
}

const clothes: Vec3[] = [
  [0.91, 0.36, 0.3], [0.24, 0.52, 0.82], [0.96, 0.72, 0.22], [0.33, 0.66, 0.42], [0.62, 0.42, 0.78], [0.93, 0.56, 0.66],
];

function juiceStand(s: JuiceScene): LabPicture {
  const b = createBuilder();
  tray(b, 4.9, 3.3, [0.86, 0.79, 0.68], 'stone');
  surface(b, 'grass');
  softBox(b, 0, 0.015, -1.32, 4.6, 0.06, 0.5, [0.5, 0.74, 0.38], 0.02);
  // Counter with its shelf, posts and a striped awning that slopes towards the customers.
  surface(b, 'wood');
  softBox(b, -0.6, 0.34, -0.12, 2.1, 0.68, 0.62, [0.86, 0.66, 0.43], 0.03);
  softBox(b, -0.6, 0.72, -0.06, 2.3, 0.08, 0.82, [0.62, 0.41, 0.25], 0.02);
  surface(b, 'matte');
  for (let i = 0; i < 5; i += 1) softBox(b, -1.42 + i * 0.41, 0.35, 0.195, 0.33, 0.5, 0.03, i % 2 ? COLOR.cream : COLOR.orange, 0.012);
  for (const x of [-1.62, 0.42]) {
    rod(b, [x, 0, -0.72], [x, 1.98, -0.72], 0.032, COLOR.white);
    rod(b, [x, 0, 0.3], [x, 1.66, 0.3], 0.032, COLOR.white);
  }
  const slope = 0.27, c = Math.cos(slope), n = Math.sin(slope);
  for (let i = 0; i < 8; i += 1) {
    const x = -1.79 + i * 0.34, color = i % 2 ? COLOR.white : COLOR.orange;
    pushOrientedBox(b, [x, 1.84, -0.2], [[1, 0, 0], [0, c, n], [0, -n, c]], [0.34, 0.045, 1.42], color);
    ball(b, x, 1.63, 0.485, 0.168, 0.1, 0.022, color, 14, 8);
  }
  // A big orange on the roof is the shop sign.
  ball(b, -0.6, 2.2, -0.3, 0.24, 0.23, 0.24, [1, 0.55, 0.1], 20, 12);
  ball(b, -0.52, 2.44, -0.3, 0.1, 0.02, 0.05, COLOR.leaf, 8, 5);
  // A jug of juice and a crate of oranges.
  surface(b, 'gloss');
  lathe(b, [-1.5, 0.76, -0.1], [[0, 0], [0.11, 0], [0.13, 0.2], [0.09, 0.32], [0.1, 0.35], [0, 0.35]], [1, 0.62, 0.16], 18);
  surface(b, 'wood');
  softBox(b, 0.98, 0.13, -0.2, 0.5, 0.26, 0.4, COLOR.wood, 0.02);
  surface(b, 'matte');
  for (let i = 0; i < 12; i += 1) ball(b, 0.82 + (i % 4) * 0.11, 0.29 + 0.03 * (i % 2), -0.32 + Math.floor(i / 4) * 0.12, 0.066, 0.064, 0.066, [1, 0.56, 0.1], 10, 7);
  if (s.weather === 'rainy') {
    surface(b, 'water');
    for (const [x, z, r] of [[1.6, 0.9, 0.34], [-2, 1.05, 0.24], [0.4, 1.4, 0.2]]) lathe(b, [x, 0.002, z], [[r, 0], [0, 0.004]], [0.5, 0.63, 0.72], 20);
  }

  const cups: Placement[] = [];
  const cupColor: Vec3 = s.eco ? [0.45, 0.72, 0.36] : COLOR.orange;
  for (let i = 0; i < 5; i += 1) cups.push({ at: at(-1.18 + i * 0.17, 0.76, 0.12), tint: cupColor });
  // Unsold juice waits on the shelf at the side: one cup for every 5 left over.
  for (let i = 0; i < Math.min(12, Math.ceil(s.leftover / 5)); i += 1) cups.push({ at: at(0.8 + (i % 4) * 0.13, 0.42, -0.86 + Math.floor(i / 4) * 0.13), tint: cupColor });
  if (s.leftover > 0) {
    surface(b, 'wood');
    softBox(b, 0.995, 0.21, -0.74, 0.62, 0.42, 0.44, [0.7, 0.47, 0.28], 0.02);
  }
  // Each gold coin on the till represents a full 1,000 yen of sales.
  const coins: Placement[] = Array.from({ length: Math.max(0, Math.floor(s.revenue / 1000)) }, (_, i) =>
    ({ at: at(-0.12 + Math.floor(i / 5) * 0.23, 0.76 + (i % 5) * 0.04, 0.12), turn: i }));
  const crowd = Math.round(s.people / 6), served = Math.round(s.sold / 6);
  const sunny = s.weather === 'sunny', rainy = s.weather === 'rainy';
  return {
    base: b, camera: VIEW,
    look: sunny ? { sky: DAY, sun: [0.5, 0.8, 0.5] }
      : { sky: rainy ? [0.55, 0.63, 0.74] : OVERCAST, sun: [0.3, 0.95, 0.3], sunPower: rainy ? 0.18 : 0.4, ambient: rainy ? 1.15 : 0.9 },
    props(t) {
      // Customers wait in rows in front of the counter; those who got juice carry a cup.
      const places = Array.from({ length: crowd }, (_, i) => {
        const row = Math.floor(i / 8);
        return { x: -1.95 + (i % 8) * 0.5 + (row % 2) * 0.25, z: 0.78 + row * 0.36, hop: 0.03 * Math.abs(Math.sin(t * 2.4 + i * 1.7)), served: i < served };
      });
      const list: Prop[] = [
        { shape: person(), items: [
          ...places.map((p, i) => ({ at: at(p.x, p.hop, p.z), size: 1.12, turn: p.served ? 0.25 * Math.sin(i * 5) : Math.PI + 0.3 * Math.sin(i * 3), tint: clothes[i % clothes.length] })),
          { at: at(-0.6, 0.42, -0.62), size: 1.15, tint: COLOR.teal },
        ] },
        { shape: cup(), items: [...cups, ...places.filter(p => p.served).map(p => ({ at: at(p.x + 0.1, p.hop + 0.24, p.z + 0.1), size: 0.62, tint: cupColor }))] },
        { shape: coin(), items: coins },
        { shape: tree(), items: [{ at: at(1.95, 0.03, -1.2), size: 1.15 }, { at: at(-2.05, 0.03, -1.25), size: 0.95 }, { at: at(1.35, 0.03, -1.35), size: 0.7 }] },
        { shape: grassTuft(), items: Array.from({ length: 14 }, (_, i) => ({ at: at(-2.15 + i * 0.33, 0.04, -1.2 - 0.2 * ((i * 7) % 3) / 2), size: 0.5, turn: i })) },
      ];
      if (sunny) list.push({ shape: lamp(), items: [{ at: at(1.75, 2.15, -1.5), size: 0.55, tint: glow([1, 0.86, 0.4]) }] });
      else {
        const tint: Vec3 = rainy ? [0.66, 0.7, 0.76] : [0.95, 0.96, 0.97];
        list.push({ shape: cloud(), items: [{ at: at(1.3 + 0.1 * Math.sin(t * 0.3), 2.15, -0.9), size: 1.25, tint }, { at: at(-1.9 + 0.1 * Math.cos(t * 0.25), 2.5, -1.2), size: 0.95, tint }] });
      }
      if (rainy) list.push({ shape: drop(), items: Array.from({ length: 70 }, (_, i) => ({ at: at(-2.3 + (i * 0.618 % 1) * 4.6, 2.6 - ((t * 2.6 + i * 0.377) % 2.6), -1.5 + (i * 0.414 % 1) * 3) })) });
      return list;
    },
  };
}

const TOWN_LIGHT: Array<{ sky: Vec3; sun: Vec3; color: Vec3; power: number; ambient: number }> = [
  { sky: [0.86, 0.88, 0.9], sun: [0.85, 0.5, 0.4], color: [1, 0.88, 0.7], power: 0.85, ambient: 0.62 },
  { sky: DAY, sun: [0.3, 0.95, 0.4], color: [1, 0.96, 0.88], power: 1, ambient: 0.62 },
  { sky: [0.98, 0.74, 0.58], sun: [-0.9, 0.36, 0.45], color: [1, 0.68, 0.42], power: 0.85, ambient: 0.55 },
  { sky: [0.13, 0.2, 0.38], sun: [-0.4, 0.85, 0.4], color: [0.7, 0.8, 1], power: 0.22, ambient: 5 },
];

/** Points evenly spread along a path and moving forward with time. */
function beads(path: Vec3[], count: number, t: number): Vec3[] {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]));
  const total = lengths.reduce((a, b) => a + b, 0);
  return Array.from({ length: count }, (_, i) => {
    let d = ((i / count + t * 0.7 / total) % 1) * total, k = 0;
    while (k < lengths.length - 1 && d > lengths[k]) d -= lengths[k++];
    const f = d / (lengths[k] || 1);
    return [0, 1, 2].map(a => path[k][a] + (path[k + 1][a] - path[k][a]) * f) as Vec3;
  });
}

function powerTown(s: TownScene): LabPicture {
  const b = createBuilder();
  tray(b, 4.9, 3.3, [0.5, 0.74, 0.38]);
  surface(b, 'stone');
  softBox(b, 1.2, 0.005, 0.74, 1.9, 0.03, 0.3, [0.72, 0.7, 0.66], 0.01);
  surface(b, 'matte');
  const homes: Vec3[] = [[0.72, 0, 0.12], [1.62, 0, 0.12]];
  const night = s.period === 3, dim = s.period >= 2, light = TOWN_LIGHT[s.period];
  // Cables lie on the ground so that the way the power takes can be followed.
  const hub = at(0.12, 0.03, -0.4);
  const fromSources = [at(-1.75, 0.03, -0.4), hub, at(1.17, 0.03, -0.4), at(1.17, 0.03, 0.12)];
  const battery = [hub, at(0.12, 0.03, 1.2), at(0.42, 0.03, 1.2)];
  const cable = (path: Vec3[]) => path.slice(1).forEach((p, i) => rod(b, path[i], p, 0.018, [0.25, 0.27, 0.3], 8));
  if (s.panels || s.turbines) cable(fromSources);
  else if (s.capacity) cable(fromSources.slice(1));
  if (s.capacity) {
    cable(battery);
    softBox(b, 1.17, 0.27, 1.2, 1.5, 0.5, 0.3, [0.2, 0.26, 0.34], 0.05);
    softBox(b, 1.17, 0.27, 1.345, 1.36, 0.27, 0.03, [0.08, 0.1, 0.13], 0.01);
    for (const x of [0.62, 1.72]) softBox(b, x, 0.55, 1.2, 0.12, 0.09, 0.12, COLOR.steel, 0.02);
    for (let i = 1; i < s.capacity; i += 1) softBox(b, 0.51 + 1.32 * i / s.capacity, 0.27, 1.378, 0.012, 0.27, 0.012, [0.4, 0.46, 0.52], 0.002);
  }
  surface(b, 'metal');
  rod(b, [2.15, 0, 0.8], [2.15, 0.85, 0.8], 0.02, [0.35, 0.38, 0.42]);
  const lit = s.unmet === 0;
  const windowColor: Vec3 = lit ? (dim ? glow([1, 0.8, 0.42]) : [1, 0.84, 0.45]) : [0.13, 0.17, 0.24];
  return {
    base: b, camera: VIEW,
    look: { sky: s.weather === 'cloudy' && !dim ? OVERCAST : light.sky, sun: light.sun, sunColor: light.color,
      sunPower: light.power * (s.weather === 'cloudy' ? 0.45 : 1), ambient: light.ambient * (s.weather === 'cloudy' && !night ? 1.35 : 1) },
    moving(_, ease) {
      const m = createBuilder();
      const fill = s.capacity ? ease('battery', s.stored / s.capacity) : 0;
      if (fill > 0.004) softBox(m, 0.51 + 0.66 * fill, 0.27, 1.366, 1.32 * fill, 0.23, 0.02, glow([0.35, 0.92, 0.45]), 0.004);
      return m;
    },
    props(t) {
      const spin = t * (s.weather === 'windy' ? 3.4 : 1.5);
      const list: Prop[] = [
        { shape: solarPanel(), items: Array.from({ length: s.panels }, (_, i) => ({ at: at(-1.85 + (i % 3) * 0.74, 0, 0.35 + Math.floor(i / 3) * 0.75) })) },
        { shape: turbineTower(), items: Array.from({ length: s.turbines }, (_, i) => ({ at: at(-1.8 + i * 1.1, 0, -1.12) })) },
        { shape: rotor(), items: Array.from({ length: s.turbines }, (_, i) => ({ at: at(-1.8 + i * 1.1, 1.32, -0.97), lean: spin + i * 0.7 })) },
        { shape: house(), items: homes.map((p, i) => ({ at: p, tint: i ? COLOR.teal : [0.9, 0.38, 0.2] as Vec3 })) },
        { shape: windowPane(), items: homes.map(p => ({ at: p, tint: windowColor })) },
        { shape: lamp(), items: [
          { at: at(2.15, 0.88, 0.8), size: 0.1, tint: dim && lit ? glow([1, 0.86, 0.55]) : [0.85, 0.85, 0.8] },
          ...beads(fromSources, Math.min(8, s.generated), t).map(p => ({ at: p, size: 0.075, tint: glow([1, 0.8, 0.2]) })),
          ...beads(battery, Math.min(5, s.toBattery), t).map(p => ({ at: p, size: 0.075, tint: glow([0.35, 0.92, 0.45]) })),
          ...beads([...battery].reverse().concat(fromSources.slice(2)), Math.min(5, s.fromBattery), t).map(p => ({ at: p, size: 0.075, tint: glow([0.35, 0.92, 0.45]) })),
        ] },
        { shape: tree(), items: [{ at: at(2.15, 0, -1.15), size: 1.05 }, { at: at(2.2, 0, -0.55), size: 0.75 }] },
      ];
      if (s.weather === 'cloudy') list.push({ shape: cloud(), items: [-1.5, 0.1, 1.6].map((x, i) => ({ at: at(x + 0.15 * Math.sin(t * 0.2 + i), 2.2 + 0.12 * i, -1), size: 1.2, tint: night ? [0.35, 0.4, 0.52] as Vec3 : [0.92, 0.93, 0.95] as Vec3 })) });
      return list;
    },
  };
}

function meadow(s: MeadowScene): LabPicture {
  const b = createBuilder();
  tray(b, 4.9, 3.5, s.dry ? [0.74, 0.7, 0.4] : [0.54, 0.76, 0.4]);
  // Rabbits hide from foxes in this burrow.
  surface(b, 'soil');
  ball(b, -1.95, 0, -1.2, 0.34, 0.24, 0.3, [0.58, 0.42, 0.28], 18, 10);
  surface(b, 'matte');
  ball(b, -1.84, 0.07, -0.965, 0.11, 0.1, 0.06, [0.12, 0.08, 0.06], 14, 8);
  const spot = (i: number, a: number, c: number) => [((i * a) % 1), ((i * c) % 1)];
  return {
    base: b, camera: { ...VIEW, pitch: 0.55 },
    look: { sky: s.dry ? [0.94, 0.88, 0.74] : DAY, sun: [0.5, 0.8, 0.45], sunPower: s.dry ? 1.1 : 1 },
    props(t) {
      const list: Prop[] = [
        { shape: grassTuft(), items: Array.from({ length: s.grass }, (_, i) => ({ at: at(-2 + (i * 17 % 40) / 10, 0, -1.3 + (i * 13 % 25) / 9.4), size: 1.15, turn: i * 1.3 })) },
        { shape: tree(), items: [{ at: at(2.12, 0, -1.4), size: 1.05 }, { at: at(-1.3, 0, -1.52), size: 0.75 }] },
        { shape: rock(), items: [{ at: at(2.1, 0, 1.4) }, { at: at(-2.15, 0, 1.45), size: 0.7, turn: 2 }] },
      ];
      const animals = (count: number, kind: 'rabbit' | 'fox'): Placement[] => Array.from({ length: count }, (_, i) => {
        const [u, v] = kind === 'rabbit' ? spot(i + 1, 0.618, 0.414) : spot(i + 1, 0.732, 0.236);
        const pace = t * (kind === 'rabbit' ? 0.55 : 0.42) + i * 2.1, r = kind === 'rabbit' ? 0.1 : 0.17;
        const hop = kind === 'rabbit' ? 0.09 * Math.max(0, Math.sin(t * 6 + i * 2)) * Math.max(0, Math.sin(t * 0.8 + i)) : 0;
        return {
          at: at(-1.85 + u * 3.7 + r * Math.cos(pace), hop, -1.05 + v * 2.3 + r * Math.sin(pace)),
          size: kind === 'rabbit' ? 1.05 : 1.15, turn: -pace - Math.PI / 2,
          tint: kind === 'rabbit' ? ([[0.96, 0.93, 0.87], [0.78, 0.66, 0.52], [0.88, 0.8, 0.68]] as Vec3[])[i % 3] : undefined,
        };
      });
      list.push({ shape: rabbit(), items: animals(s.rabbits, 'rabbit') }, { shape: fox(), items: animals(s.foxes, 'fox') });
      return list;
    },
  };
}

const PETALS: Vec3[] = [[0.9, 0.28, 0.26], [0.98, 0.76, 0.24], [0.94, 0.52, 0.66], [0.66, 0.46, 0.86]];

function garden(s: GardenScene): LabPicture {
  const b = createBuilder();
  tray(b, 4, 3.9, [0.5, 0.74, 0.38]);
  const m = 0.34, x0 = -s.width * m / 2, z0 = -s.height * m / 2;
  surface(b, 'soil');
  for (let i = 0; i < s.width; i += 1) {
    for (let j = 0; j < s.height; j += 1) {
      softBox(b, x0 + (i + 0.5) * m, 0.03, z0 + (j + 0.5) * m, m - 0.016, 0.09, m - 0.016, (i + j) % 2 ? [0.62, 0.43, 0.28] : [0.5, 0.34, 0.22], 0.02);
    }
  }
  // Each fence part is 1 m, so the parts around the bed add up to the length of the fence.
  const fence: Placement[] = [];
  for (let i = 0; i < s.width; i += 1) fence.push({ at: at(x0 + i * m, 0, z0) }, { at: at(-x0 - i * m, 0, -z0), turn: Math.PI });
  for (let j = 0; j < s.height; j += 1) fence.push({ at: at(-x0, 0, z0 + j * m), turn: -Math.PI / 2 }, { at: at(x0, 0, -z0 - j * m), turn: Math.PI / 2 });
  const flowers = Array.from({ length: s.width * s.height }, (_, k) => {
    const i = k % s.width, j = Math.floor(k / s.width);
    return { at: at(x0 + (i + 0.5) * m, 0.07, z0 + (j + 0.5) * m), size: 1.1, turn: k, tint: PETALS[(i + j) % PETALS.length] };
  });
  return {
    base: b, camera: { yaw: 0.2, pitch: 0.98, dist: 5.5, target: [0, 0, 0.12] },
    look: { sky: DAY, sun: [0.6, 0.8, 0.35] },
    props: () => [{ shape: fenceSection(), items: fence }, { shape: flower(), items: flowers }],
    labels: () => [
      { text: `横 ${s.width} m`, at: at(0, 0.05, -z0 + 0.3), strong: true },
      { text: `たて ${s.height} m`, at: at(x0 - 0.34, 0.05, 0), strong: true },
    ],
  };
}

const PIVOT_Y = 1.92, MARK = 0.33, TILT = 0.2;

function lever(s: LeverScene): LabPicture {
  const b = createBuilder();
  tray(b, 4.9, 1.9, [0.84, 0.72, 0.56], 'wood');
  surface(b, 'metal');
  lathe(b, [0, 0, -0.1], [[0, 0], [0.42, 0], [0.4, 0.07], [0.09, 0.14], [0.06, 1.86], [0, 1.9]], [0.42, 0.52, 0.64], 24);
  const angle = (ease: Ease) => ease('tilt', s.down === 'left' ? TILT : s.down === 'right' ? -TILT : 0);
  const hooks = [
    { mark: -2, count: 3, below: 0, color: [0.9, 0.44, 0.14] as Vec3 },
    { mark: s.arm, count: s.weights, below: 0, color: COLOR.blue },
    ...(s.second ? [{ mark: s.second.arm, count: s.second.weights, below: s.second.arm === s.arm ? s.weights : 0, color: COLOR.purple }] : []),
  ];
  const onBar = (mark: number, a: number, up = 0): Vec3 =>
    [mark * MARK * Math.cos(a) - up * Math.sin(a), PIVOT_Y + mark * MARK * Math.sin(a) + up * Math.cos(a), 0.05];
  const STEP = 0.138;
  return {
    base: b, camera: { yaw: 0.1, pitch: 0.16, dist: 5.9, target: [0, 1.13, 0] },
    look: { sky: [0.86, 0.91, 0.95], sun: [0.5, 0.75, 0.8] },
    moving(_, ease) {
      const m = createBuilder(), a = angle(ease), c = Math.cos(a), n = Math.sin(a);
      surface(m, 'wood');
      pushOrientedBox(m, [0, PIVOT_Y, 0.05], [[c, n, 0], [-n, c, 0], [0, 0, 1]], [MARK * 13, 0.13, 0.09], [0.2, 0.56, 0.52]);
      surface(m, 'matte');
      for (let k = -6; k <= 6; k += 1) {
        const [x, y] = onBar(k, a);
        if (k) ball(m, x, y, 0.1, 0.028, 0.028, 0.008, COLOR.white, 12, 6);
      }
      surface(m, 'metal');
      ball(m, 0, PIVOT_Y, 0.11, 0.075, 0.075, 0.045, COLOR.gold, 16, 9);
      for (const h of hooks) {
        const [x, y, z] = onBar(h.mark, a);
        rod(m, [x, y, z + 0.06], [x, y - 0.2 - h.below * STEP, z + 0.06], 0.009, [0.3, 0.32, 0.36], 6);
      }
      // Two props hold the bar until the experiment starts.
      if (s.down === null) for (const side of [-1, 1]) {
        surface(m, 'wood');
        rod(m, [side * 1.95 + 0.17 * side, 0, 0.05], [side * 2.05 + 0.02 * side, PIVOT_Y - 0.07, 0.05], 0.028, COLOR.wood);
      }
      return m;
    },
    props(_, ease) {
      const a = angle(ease);
      return [{ shape: weight(), items: hooks.flatMap(h => {
        const [x, y, z] = onBar(h.mark, a);
        return Array.from({ length: h.count }, (_, i) => ({ at: at(x, y - 0.32 - (h.below + i) * STEP, z + 0.06), tint: h.color }));
      }) }];
    },
    labels(ease) {
      const a = angle(ease);
      return [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].map(k => ({ text: String(Math.abs(k)), at: onBar(k, a, 0.2), strong: hooks.some(h => h.mark === k) }));
    },
  };
}

function townFlow(s: FlowScene): LabPicture {
  const b = createBuilder();
  tray(b, 5.6, 3.7, s.dry ? [0.68, 0.71, 0.4] : [0.52, 0.75, 0.4]);
  const o = s.outcome;
  // Reservoir behind its dam. The water is lower in a dry summer.
  surface(b, 'soil');
  for (const [x, z, w, d] of [[-2.1, -1.68, 1.15, 0.2], [-2.62, -1.15, 0.2, 1.1], [-1.58, -1.15, 0.2, 1.1]]) softBox(b, x, 0.2, z, w, 0.44, d, [0.52, 0.5, 0.34], 0.06);
  surface(b, 'stone');
  softBox(b, -2.1, 0.23, -0.66, 1.2, 0.5, 0.16, [0.78, 0.78, 0.76], 0.03);
  surface(b, 'water');
  softBox(b, -2.1, s.dry ? 0.08 : 0.19, -1.15, 0.9, s.dry ? 0.16 : 0.38, 0.92, COLOR.water, 0.005);
  // Water works and sewage works: round basins beside a building.
  for (const [x, z, roof, pool] of [[-0.75, -1.1, [0.2, 0.62, 0.6], [0.5, 0.82, 0.92]], [-0.85, 0.35, [0.5, 0.42, 0.76], [0.55, 0.7, 0.62]]] as Array<[number, number, Vec3, Vec3]>) {
    surface(b, 'matte');
    softBox(b, x + 0.28, 0.2, z - 0.28, 0.5, 0.4, 0.36, COLOR.white, 0.03);
    softBox(b, x + 0.28, 0.42, z - 0.28, 0.56, 0.06, 0.42, roof, 0.02);
    for (const dx of [-0.26, 0.26]) {
      surface(b, 'stone');
      lathe(b, [x + dx, 0, z + 0.18], [[0.23, 0], [0.23, 0.14], [0.19, 0.14], [0.19, 0.1]], COLOR.stone, 24);
      surface(b, 'water');
      lathe(b, [x + dx, 0.1, z + 0.18], [[0.195, 0], [0, 0.001]], pool, 24);
    }
  }
  // River to the sea along the left edge.
  surface(b, 'water');
  softBox(b, -2.34, 0.006, 0.7, 0.74, 0.03, 2.1, COLOR.water, 0.004);
  // Incineration plant, recycling centre and the landfill pit.
  surface(b, 'matte');
  softBox(b, 0.62, 0.23, 0.55, 0.72, 0.46, 0.5, [0.94, 0.78, 0.7], 0.04);
  softBox(b, 0.62, 0.48, 0.55, 0.78, 0.06, 0.56, [0.72, 0.36, 0.25], 0.02);
  post(b, 0.86, 0.45, 0.42, 0.075, 0.055, 0.72, COLOR.white, 16);
  for (const y of [0.92, 1.06]) post(b, 0.86, y, 0.42, 0.068, 0.066, 0.06, COLOR.red, 16);
  softBox(b, 2.05, 0.2, 0.55, 0.76, 0.4, 0.5, [0.82, 0.93, 0.8], 0.04);
  softBox(b, 2.05, 0.42, 0.55, 0.82, 0.06, 0.56, [0.22, 0.56, 0.32], 0.02);
  surface(b, 'stone');
  for (const [x, z, w, d] of [[1.1, 1.17, 1.9, 0.07], [1.1, 1.73, 1.9, 0.07], [0.18, 1.45, 0.07, 0.5], [2.02, 1.45, 0.07, 0.5]]) softBox(b, x, 0.12, z, w, 0.26, d, [0.6, 0.58, 0.54], 0.02);
  const homes = Array.from({ length: 10 }, (_, i) => at(0.25 + (i % 5) * 0.52, 0, -1.5 + Math.floor(i / 5) * 0.72));
  // The taps run dry from the last house on when the works cannot send enough.
  const dryHomes = o ? Math.min(10, Math.ceil(o.short / 7)) : 0;
  const pipe = (path: Vec3[], color: Vec3) => { surface(b, 'metal'); path.slice(1).forEach((p, i) => rod(b, path[i], p, 0.028, color, 10)); return path; };
  const clean = pipe([at(-1.5, 0.05, -0.62), at(-0.9, 0.05, -0.55), at(-0.2, 0.05, -0.36), at(2.45, 0.05, -0.36)], [0.36, 0.6, 0.82]);
  const used = pipe([at(2.45, 0.05, -0.2), at(-0.1, 0.05, -0.2), at(-0.5, 0.05, 0.2)], [0.5, 0.46, 0.66]);
  const river = pipe([at(-1.2, 0.05, 0.55), at(-1.95, 0.05, 0.72)], [0.36, 0.6, 0.82]);
  const burnPath = [at(0.9, 0.06, -0.1), at(0.62, 0.06, 0.25)], sortPath = [at(1.6, 0.06, -0.1), at(2.05, 0.06, 0.25)];
  const ashPath = [at(0.62, 0.06, 0.85), at(0.9, 0.2, 1.4)];
  return {
    base: b, camera: { yaw: 0.12, pitch: 0.72, dist: 7.5, target: [0, 0.1, 0.05] },
    look: { sky: s.dry ? [0.95, 0.87, 0.72] : DAY, sun: [0.5, 0.85, 0.45] },
    moving(_, ease) {
      const m = createBuilder();
      const fill = ease('landfill', o ? Math.min(1.4, o.landfillAfterGoal) : 0);
      surface(m, 'soil');
      if (fill > 0.01) softBox(m, 1.1, 0.12 * fill, 1.45, 1.76, 0.24 * fill, 0.48, fill > 1.001 ? [0.66, 0.34, 0.26] : [0.5, 0.4, 0.3], 0.04);
      return m;
    },
    props(t) {
      const bags = (path: Vec3[], n: number, tint: Vec3) => beads(path, n, t * 0.6).map(p => ({ at: p, size: 0.13, tint }));
      const list: Prop[] = [
        { shape: house(), items: homes.map((p, i) => ({ at: p, size: 0.66, tint: i < s.savers ? [0.17, 0.47, 0.84] as Vec3 : [0.86, 0.55, 0.36] as Vec3 })) },
        { shape: windowPane(), items: homes.map((p, i) => ({ at: p, size: 0.66, tint: i >= 10 - dryHomes ? [0.13, 0.17, 0.24] as Vec3 : [1, 0.84, 0.45] as Vec3 })) },
        // A green box in front of a house: this family sorts its waste.
        { shape: weight(), items: homes.slice(0, s.sorters).map(p => ({ at: at(p[0] - 0.16, 0, p[2] + 0.27), size: 0.72, tint: [0.18, 0.62, 0.32] as Vec3 })) },
        { shape: tree(), items: [{ at: at(-1.3, 0, 1.5), size: 0.85 }, { at: at(-0.7, 0, 1.62), size: 0.65 }, { at: at(-0.2, 0, 1.3), size: 0.7 }, { at: at(2.6, 0, 1.6), size: 0.7 }] },
      ];
      if (o) {
        list.push({ shape: lamp(), items: [
          ...beads(clean, 9, t).map(p => ({ at: at(p[0], 0.1, p[2]), size: 0.085, tint: COLOR.water })),
          ...beads(used, 7, t).map(p => ({ at: at(p[0], 0.1, p[2]), size: 0.085, tint: [0.55, 0.46, 0.7] as Vec3 })),
          ...beads(river, 3, t).map(p => ({ at: at(p[0], 0.1, p[2]), size: 0.085, tint: COLOR.water })),
          ...bags(burnPath, Math.round(o.burned / 20), [0.62, 0.42, 0.34]),
          ...bags(sortPath, Math.round(o.recycled / 10), [0.3, 0.7, 0.4]),
          ...bags(ashPath, 2, [0.4, 0.38, 0.36]),
        ] }, { shape: cloud(), items: [0, 1, 2].map(i => {
          const f = (t * 0.22 + i / 3) % 1;
          return { at: at(0.86 + 0.25 * f, 1.22 + 0.55 * f, 0.42), size: 0.12 + 0.24 * f, tint: [0.93, 0.93, 0.94] as Vec3 };
        }) });
      }
      return list;
    },
    labels: () => [
      { text: 'ダム', at: at(-2.1, 0.02, -0.42) }, { text: '浄水場', at: at(-0.75, 0.02, -0.62) }, { text: '家 10けん', at: at(1.3, 0.72, -1.65) },
      { text: '下水処理場', at: at(-0.95, 0.02, 1.2) }, { text: '川・海', at: at(-2.34, 0.05, 1.2) }, { text: '清掃工場', at: at(0.5, 0.1, 0.9) },
      { text: 'リサイクル', at: at(2.05, 0.1, 0.9) },
      { text: o ? '15年後のうめ立て地' : 'うめ立て地', at: at(1.1, 0.02, 1.83) },
    ],
  };
}

function matchSquares(squares: number): LabPicture {
  const b = createBuilder();
  tray(b, 5, 2.1, [0.45, 0.62, 0.66], 'wood');
  const side = 0.5, x0 = -squares * side / 2;
  const sticks: Placement[] = [];
  for (let i = 0; i < squares; i += 1) for (const z of [-side / 2, side / 2]) sticks.push({ at: at(x0 + i * side, 0, z) });
  for (let i = 0; i <= squares; i += 1) sticks.push({ at: at(x0 + i * side, 0.002, -side / 2), turn: -Math.PI / 2 });
  return {
    base: b, camera: { yaw: 0, pitch: 1.02, dist: 4.7, target: [0, 0, 0] },
    look: { sky: [0.9, 0.92, 0.94], sun: [0.6, 0.7, 0.4] },
    props: () => [{ shape: match(), items: sticks }],
  };
}

const CM = 0.115;
function waterTank(depth: number): LabPicture {
  const b = createBuilder();
  tray(b, 4.4, 2, [0.84, 0.72, 0.56], 'wood');
  const w = 1.7, d = 0.9, h = 18 * CM, x = -0.2;
  softBox(b, x, 0.03, 0, w + 0.1, 0.06, d + 0.1, [0.35, 0.45, 0.55], 0.02);
  softBox(b, x, 0.06 + h / 2, -d / 2 - 0.02, w, h, 0.02, [0.87, 0.93, 0.96], 0.004);
  surface(b, 'gloss');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rod(b, [x + sx * w / 2, 0.06, sz * d / 2], [x + sx * w / 2, 0.06 + h, sz * d / 2], 0.016, [0.72, 0.84, 0.9], 8);
  for (const y of [0.06 + h]) {
    for (const sz of [-1, 1]) rod(b, [x - w / 2, y, sz * d / 2], [x + w / 2, y, sz * d / 2], 0.016, [0.72, 0.84, 0.9], 8);
    for (const sx of [-1, 1]) rod(b, [x + sx * w / 2, y, -d / 2], [x + sx * w / 2, y, d / 2], 0.016, [0.72, 0.84, 0.9], 8);
  }
  // The ruler stands at the front edge, level with the front of the water.
  surface(b, 'matte');
  softBox(b, x + w / 2 + 0.16, 0.06 + h / 2, d / 2, 0.24, h, 0.02, [0.99, 0.95, 0.76], 0.004);
  for (let cm = 0; cm <= 18; cm += 1) softBox(b, x + w / 2 + (cm % 2 ? 0.075 : 0.105), 0.06 + cm * CM, d / 2 + 0.013, cm % 2 ? 0.07 : 0.13, 0.013, 0.004, COLOR.navy, 0.001);
  surface(b, 'metal');
  const tap = 0.06 + h + 0.32;
  rod(b, [x - 0.4, tap, -0.95], [x - 0.4, tap, 0], 0.05, COLOR.steel, 14);
  rod(b, [x - 0.4, 0, -0.93], [x - 0.4, tap, -0.93], 0.05, COLOR.steel, 14);
  post(b, x - 0.4, tap - 0.17, 0, 0.045, 0.05, 0.2, COLOR.steel);
  ball(b, x - 0.4, tap + 0.1, -0.1, 0.09, 0.022, 0.09, COLOR.red, 14, 6);
  return {
    base: b, camera: { yaw: 0.06, pitch: 0.12, dist: 5.5, target: [0, 1.25, 0] },
    look: { sky: [0.88, 0.92, 0.95], sun: [0.5, 0.75, 0.75] },
    props: () => [],
    moving(_, ease) {
      const m = createBuilder(), level = ease('depth', depth) * CM;
      surface(m, 'water');
      if (level > 0.002) softBox(m, x, 0.06 + level / 2, 0, w - 0.01, level, d - 0.01, COLOR.water, 0.002);
      rod(m, [x - 0.4, 0.06 + level, 0], [x - 0.4, tap - 0.15, 0], 0.028, [0.5, 0.78, 0.94], 10);
      return m;
    },
    labels: () => [0, 4, 8, 12, 16].map(cm => ({ text: `${cm} cm`, at: at(x + w / 2 + 0.52, 0.06 + cm * CM, d / 2) })),
  };
}

export function buildLabScene(s: LabScene): LabPicture {
  switch (s.kind) {
    case 'juice': return juiceStand(s);
    case 'town': return powerTown(s);
    case 'meadow': return meadow(s);
    case 'garden': return garden(s);
    case 'lever': return lever(s);
    case 'flow': return townFlow(s);
    case 'matches': return matchSquares(s.squares);
    case 'water': return waterTank(s.depth);
  }
}

const now: Ease = (_, target) => target;

function drawFallback(canvas: HTMLCanvasElement, state: LabScene) {
  const picture = buildLabScene(state);
  const parts = picture.props(0, now);
  if (picture.moving) parts.push({ shape: picture.moving(0, now), items: [{ at: [0, 0, 0] }] });
  paintScene(canvas, bake(picture.base, parts), picture.look.sky, picture.camera);
}

export function mountLabScene(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-lab-webgl]')!;
  const fallback = root.querySelector<HTMLElement | SVGElement>('[data-lab-fallback]');
  let state: LabScene, picture: LabPicture;
  const plate = document.createElement('div');
  plate.className = 'az-lab-labels';
  // The numbers are also in the text beside the picture, so a screen reader does not need them twice.
  plate.setAttribute('aria-hidden', 'true');

  const drawn = new Map<string, number>();
  let last = 0, step = 0;
  const ease: Ease = (key, target) => {
    const from = drawn.get(key);
    const next = from === undefined || !scene?.animating() || Math.abs(target - from) < 1e-3
      ? target : from + (target - from) * Math.min(1, step * 6);
    drawn.set(key, next);
    return next;
  };
  const settled: Ease = (key, target) => drawn.get(key) ?? target;

  function placeLabels() {
    const labels = picture?.labels?.(settled) ?? [];
    while (plate.children.length > labels.length) plate.lastElementChild!.remove();
    while (plate.children.length < labels.length) plate.append(document.createElement('span'));
    if (!labels.length || !scene) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const matrix = cameraMatrix(scene.getCamera(), width / Math.max(1, height));
    labels.forEach(({ text, at: point, strong }, i) => {
      const el = plate.children[i] as HTMLElement, q = projectPoint(matrix, point);
      if (el.textContent !== text) el.textContent = text;
      el.toggleAttribute('data-strong', Boolean(strong));
      el.style.visibility = q ? '' : 'hidden';
      if (q) el.style.transform = `translate(-50%, -50%) translate(${((q[0] + 1) / 2 * width).toFixed(1)}px, ${((1 - q[1]) / 2 * height).toFixed(1)}px)`;
    });
  }
  function useFallback() {
    canvas.hidden = plate.hidden = true;
    fallback?.removeAttribute('hidden');
    if (state && fallback instanceof HTMLCanvasElement) drawFallback(fallback, state);
  }

  const scene = createGLScene(canvas, VIEW.yaw, VIEW.pitch, VIEW.dist, useFallback, { target: VIEW.target, pitchRange: [0.08, 1.35], onRender: placeLabels });
  canvas.hidden = !scene;
  fallback?.toggleAttribute('hidden', Boolean(scene));
  if (scene) canvas.after(plate);
  let shown: LabScene['kind'] | undefined;
  let started = false;
  function frame(t: number) {
    step = Math.max(0, t - last);
    last = t;
    scene!.setProps(picture.props(t, ease));
    if (picture.moving) scene!.setMoving(picture.moving(t, ease));
  }
  return (next: LabScene) => {
    state = next;
    if (!scene || canvas.hidden) return useFallback();
    picture = buildLabScene(state);
    scene.setBase(picture.base, picture.look);
    if (!picture.moving) scene.setMoving(createBuilder());
    frame(last);
    // Keep the angle the learner chose while they change the numbers.
    if (shown !== state.kind) scene.setCamera(picture.camera);
    else scene.renderOnce();
    shown = state.kind;
    if (!started) {
      started = true;
      scene.startLoop(frame, false);
    }
  };
}
