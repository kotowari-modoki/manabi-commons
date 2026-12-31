// ABOUTME: Reusable miniature models for the Day 3 labs: people, houses, animals, trees, cups and flowers.
// ABOUTME: Each shape is built once and drawn many times, so a full meadow stays light on small devices.

import { createBuilder, pushOrientedBox, type MeshBuilder, type Vec3 } from './ai-zemi-mesh';
import { ball, gable, lathe, post, rod, softBox, surface, TINT } from './ai-zemi-shapes';

export const COLOR = {
  cream: [1, 0.94, 0.78], orange: [1, 0.42, 0.13], teal: [0.08, 0.58, 0.53], leaf: [0.26, 0.65, 0.25],
  navy: [0.1, 0.23, 0.42], gold: [1, 0.78, 0.16], wood: [0.76, 0.52, 0.31], white: [0.97, 0.97, 0.95],
  stone: [0.68, 0.68, 0.66], steel: [0.78, 0.82, 0.86], red: [0.86, 0.22, 0.18], blue: [0.2, 0.45, 0.8],
  purple: [0.49, 0.3, 0.8], water: [0.25, 0.62, 0.86], soil: [0.55, 0.38, 0.24], skin: [0.96, 0.78, 0.62],
} satisfies Record<string, Vec3>;

/** Full brightness from every side, for lamps and lit windows. */
export const glow = (c: Vec3): Vec3 => [c[0] / 0.45, c[1] / 0.45, c[2] / 0.45];

function shape(build: (b: MeshBuilder) => void): () => MeshBuilder {
  let made: MeshBuilder | undefined;
  return () => {
    if (!made) build(made = createBuilder());
    return made;
  };
}

/** The clothes take the tint. */
export const person = shape(b => {
  lathe(b, [0, 0, 0], [[0, 0], [0.1, 0], [0.115, 0.05], [0.105, 0.2], [0.06, 0.29], [0, 0.31]], TINT, 14);
  ball(b, 0, 0.385, 0, 0.088, 0.092, 0.088, COLOR.skin, 14, 9);
  ball(b, 0, 0.415, -0.014, 0.095, 0.082, 0.094, [0.24, 0.16, 0.12], 14, 7);
  for (const side of [-1, 1]) {
    ball(b, side * 0.115, 0.19, 0.02, 0.028, 0.075, 0.03, TINT, 8, 6);
    ball(b, side * 0.032, 0.375, 0.084, 0.011, 0.014, 0.008, COLOR.navy, 6, 5);
  }
});

export const rabbit = shape(b => {
  ball(b, -0.03, 0.1, 0, 0.135, 0.1, 0.085, TINT, 12, 8);
  ball(b, 0.1, 0.18, 0, 0.075, 0.072, 0.066, TINT, 12, 8);
  ball(b, -0.165, 0.12, 0, 0.038, 0.038, 0.038, COLOR.white, 8, 6);
  for (const side of [-1, 1]) {
    ball(b, 0.075, 0.3, side * 0.032, 0.022, 0.085, 0.016, TINT, 8, 7);
    ball(b, 0.09, 0.3, side * 0.032, 0.01, 0.06, 0.009, [0.95, 0.66, 0.66], 6, 5);
    ball(b, 0.15, 0.195, side * 0.042, 0.012, 0.015, 0.012, [0.13, 0.1, 0.1], 6, 5);
    ball(b, 0.055, 0.025, side * 0.045, 0.05, 0.025, 0.024, TINT, 8, 5);
    ball(b, -0.09, 0.03, side * 0.06, 0.065, 0.03, 0.026, TINT, 8, 5);
  }
  ball(b, 0.174, 0.17, 0, 0.011, 0.01, 0.013, [0.92, 0.5, 0.52], 6, 4);
});

export const fox = shape(b => {
  const fur: Vec3 = [0.93, 0.44, 0.14], dark: Vec3 = [0.22, 0.13, 0.1];
  ball(b, -0.02, 0.17, 0, 0.17, 0.082, 0.075, fur, 12, 8);
  ball(b, 0.07, 0.15, 0, 0.075, 0.065, 0.06, COLOR.white, 10, 7);
  ball(b, 0.17, 0.25, 0, 0.08, 0.068, 0.07, fur, 12, 8);
  ball(b, 0.24, 0.235, 0, 0.055, 0.03, 0.03, COLOR.white, 8, 6);
  ball(b, 0.292, 0.242, 0, 0.014, 0.013, 0.014, dark, 6, 5);
  for (const side of [-1, 1]) {
    post(b, 0.15, 0.295, side * 0.042, 0.032, 0, 0.085, fur, 6);
    ball(b, 0.225, 0.268, side * 0.045, 0.011, 0.013, 0.011, dark, 6, 5);
    for (const x of [-0.12, 0.09]) post(b, x, 0, side * 0.042, 0.017, 0.022, 0.14, dark, 7);
  }
  ball(b, -0.24, 0.21, 0, 0.11, 0.05, 0.05, fur, 10, 7);
  ball(b, -0.33, 0.235, 0, 0.048, 0.036, 0.036, COLOR.white, 8, 6);
});

export const grassTuft = shape(b => {
  surface(b, 'leaf');
  for (let i = 0; i < 9; i += 1) {
    const a = i * 2.4, r = 0.02 + 0.045 * (i / 9);
    const lean = 0.05 + 0.05 * (i % 3), h = 0.17 + 0.05 * (i % 4) / 3;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const tip: Vec3 = [x + Math.cos(a) * lean, h, z + Math.sin(a) * lean];
    const side: Vec3 = [-Math.sin(a) * 0.017, 0, Math.cos(a) * 0.017];
    const n: Vec3 = [Math.cos(a) * 0.35, 0.92, Math.sin(a) * 0.35];
    const color: Vec3 = i % 2 ? [0.3, 0.66, 0.22] : [0.44, 0.76, 0.28];
    for (const p of [[x - side[0], 0, z - side[2]], tip, [x + side[0], 0, z + side[2]]]) {
      b.positions.push(...p);
      b.normals.push(...n);
      b.colors.push(...color);
    }
  }
});

export const tree = shape(b => {
  surface(b, 'wood');
  post(b, 0, 0, 0, 0.055, 0.035, 0.42, [0.5, 0.33, 0.2], 10);
  surface(b, 'leaf');
  ball(b, 0, 0.62, 0, 0.27, 0.25, 0.27, [0.28, 0.62, 0.27], 14, 9);
  ball(b, 0.12, 0.8, 0.05, 0.19, 0.17, 0.19, [0.38, 0.72, 0.32], 12, 8);
  ball(b, -0.13, 0.76, -0.05, 0.17, 0.15, 0.17, [0.33, 0.67, 0.29], 12, 8);
});

export const flower = shape(b => {
  surface(b, 'leaf');
  rod(b, [0, 0, 0], [0, 0.17, 0], 0.008, [0.24, 0.58, 0.24], 6);
  for (const s of [-1, 1]) ball(b, s * 0.04, 0.06, 0, 0.045, 0.014, 0.02, [0.3, 0.66, 0.27], 7, 5);
  surface(b, 'matte');
  for (let i = 0; i < 5; i += 1) {
    const a = i * Math.PI * 0.4;
    ball(b, Math.cos(a) * 0.036, 0.185, Math.sin(a) * 0.036, 0.034, 0.017, 0.034, TINT, 8, 5);
  }
  ball(b, 0, 0.197, 0, 0.023, 0.017, 0.023, COLOR.gold, 8, 5);
});

export const rock = shape(b => {
  surface(b, 'stone');
  ball(b, 0, 0.04, 0, 0.15, 0.1, 0.12, COLOR.stone, 7, 5);
  ball(b, 0.12, 0.02, 0.05, 0.08, 0.06, 0.07, [0.6, 0.6, 0.58], 7, 5);
});

export const cloud = shape(b => {
  for (const [x, y, r] of [[0, 0, 0.24], [0.26, -0.03, 0.18], [-0.27, -0.04, 0.17], [0.1, 0.1, 0.19]]) {
    ball(b, x, y, 0, r, r * 0.72, r * 0.8, TINT, 14, 9);
  }
});

export const cup = shape(b => {
  surface(b, 'gloss');
  lathe(b, [0, 0, 0], [[0, 0], [0.045, 0], [0.062, 0.17], [0.066, 0.175], [0, 0.175]], TINT, 14);
  rod(b, [0.01, 0.15, 0], [0.045, 0.26, 0], 0.007, COLOR.white, 6);
});

export const coin = shape(b => {
  surface(b, 'metal');
  lathe(b, [0, 0, 0], [[0, 0], [0.105, 0], [0.105, 0.036], [0.08, 0.036], [0.078, 0.03], [0, 0.03]], COLOR.gold, 20);
});

export const lamp = shape(b => ball(b, 0, 0, 0, 0.5, 0.5, 0.5, TINT, 16, 10));

export const drop = shape(b => {
  surface(b, 'gloss');
  ball(b, 0, 0, 0, 0.013, 0.1, 0.013, [0.72, 0.84, 0.94], 6, 5);
});

/** Walls are cream; the roof takes the tint. The front faces +z and has a window at (0, 0.27). */
export const house = shape(b => {
  softBox(b, 0, 0.23, 0, 0.62, 0.46, 0.56, COLOR.cream, 0.02);
  gable(b, 0, 0.44, 0, 0.74, 0.28, 0.72, TINT);
  softBox(b, 0.2, 0.68, -0.12, 0.08, 0.18, 0.08, [0.7, 0.42, 0.34], 0.01);
  surface(b, 'wood');
  softBox(b, 0.19, 0.14, 0.285, 0.13, 0.28, 0.03, [0.55, 0.34, 0.2], 0.01);
  surface(b, 'matte');
  softBox(b, -0.09, 0.26, 0.28, 0.27, 0.21, 0.025, COLOR.white, 0.008);
});

/** Two panes and their cross bar, set into the front of a house. */
export const windowPane = shape(b => {
  softBox(b, -0.145, 0.26, 0.294, 0.095, 0.16, 0.012, TINT, 0.004);
  softBox(b, -0.035, 0.26, 0.294, 0.095, 0.16, 0.012, TINT, 0.004);
});

export const solarPanel = shape(b => {
  surface(b, 'metal');
  for (const x of [-0.22, 0.22]) {
    rod(b, [x, 0, 0.13], [x, 0.14, 0.13], 0.014, COLOR.steel, 8);
    rod(b, [x, 0, -0.13], [x, 0.31, -0.13], 0.014, COLOR.steel, 8);
  }
  const a = 0.58, c = Math.cos(a), s = Math.sin(a);
  const axes: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, c, s], [0, -s, c]];
  const on = (x: number, up: number, z: number): Vec3 => [x, 0.23 + c * up - s * z, s * up + c * z];
  pushOrientedBox(b, on(0, 0, 0), axes, [0.64, 0.03, 0.44], COLOR.steel);
  surface(b, 'gloss');
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      pushOrientedBox(b, on(-0.225 + i * 0.15, 0.017, -0.13 + j * 0.13), axes, [0.137, 0.01, 0.118], [0.09, 0.2, 0.44]);
    }
  }
});

export const turbineTower = shape(b => {
  lathe(b, [0, 0, 0], [[0, 0], [0.11, 0], [0.1, 0.05], [0.055, 0.08], [0.032, 1.3], [0, 1.3]], COLOR.white, 14);
  ball(b, 0, 1.32, 0, 0.06, 0.06, 0.13, COLOR.white, 12, 8);
});

/** Three blades around the origin, facing +z. */
export const rotor = shape(b => {
  ball(b, 0, 0, 0.02, 0.05, 0.05, 0.06, COLOR.orange, 12, 8);
  for (let i = 0; i < 3; i += 1) {
    const a = i * Math.PI * 2 / 3, x = -Math.sin(a), y = Math.cos(a);
    // The blade widens near the hub and tapers to its tip.
    const sections: Array<[number, number]> = [[0.03, 0.022], [0.14, 0.05], [0.52, 0.014]];
    for (let k = 0; k < 2; k += 1) {
      const [r0, w0] = sections[k], [r1, w1] = sections[k + 1];
      const at = (r: number, w: number, z: number): Vec3 => [x * r + y * w, y * r - x * w, z];
      const [p, q, u, v] = [at(r0, -w0, 0.02), at(r0, w0, 0.035), at(r1, w1, 0.03), at(r1, -w1, 0.02)];
      for (const [n, corners] of [[1, [p, q, u, p, u, v]], [-1, [p, u, q, p, v, u]]] as Array<[number, Vec3[]]>) {
        for (const c of corners) {
          b.positions.push(c[0], c[1], c[2] + (n > 0 ? 0.008 : 0));
          b.normals.push(0, 0, n);
          b.colors.push(...COLOR.white);
        }
      }
    }
  }
});

export const weight = shape(b => {
  surface(b, 'gloss');
  lathe(b, [0, 0, 0], [[0, 0], [0.1, 0], [0.115, 0.015], [0.115, 0.115], [0.1, 0.13], [0, 0.13]], TINT, 20);
});

/** One metre of garden fence along x, from its post at the origin. */
export const fenceSection = shape(b => {
  surface(b, 'wood');
  softBox(b, 0, 0.13, 0, 0.045, 0.26, 0.045, [0.62, 0.4, 0.25], 0.01);
  for (const y of [0.09, 0.19]) softBox(b, 0.17, y, 0, 0.34, 0.032, 0.02, [0.72, 0.48, 0.3], 0.006);
});

/** A match lying along x, half a unit long. */
export const match = shape(b => {
  surface(b, 'wood');
  softBox(b, 0.225, 0.024, 0, 0.42, 0.046, 0.046, [0.93, 0.76, 0.5], 0.006);
  surface(b, 'gloss');
  ball(b, 0.44, 0.03, 0, 0.05, 0.036, 0.036, COLOR.red, 10, 7);
});
