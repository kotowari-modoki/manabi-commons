// ABOUTME: Builds the 3D base-lab world: the child's base building, experiment stations, magnets, mirrors and pendulum.
// ABOUTME: Also paints the same meshes as a still 2D picture when WebGL is unavailable, so every experiment stays playable.

import {
  LIGHT_RIG,
  MAGNET_LEN,
  TABLE_HALF,
  traceMirror,
  type MagnetPair,
  type PendulumSetup,
  type Pole,
  type V3,
} from './ai-zemi-base-lab-logic';
import {
  band, oval, pushBox, pushOrientedBox, pushSegment, ring, tower, type MeshBuilder,
} from './ai-zemi-mesh';
import { buildBaseMesh, cameraEye, cameraMatrix, projectPoint, type SceneCamera, type WebGLBaseState } from './ai-zemi-webgl';

export type StationId = 'magnet' | 'light' | 'pendulum' | 'moon' | 'electro';
type Color = [number, number, number];

export interface LabSceneState {
  base: WebGLBaseState;
  unlocked: ReadonlySet<StationId>;
  focus: StationId | null;
  magnet: {
    mode: 'pair' | 'mystery';
    leftFacing: Pole;
    rightFacing: Pole;
    probe: Pole | null;
    pair: MagnetPair;
  };
  light: { steps: number[]; rise: number };
  pendulum: { setup: PendulumSetup; angle: number; swings: number; ghost: boolean };
}

export const STATIONS: Record<StationId, { origin: V3; minLevel: number }> = {
  magnet: { origin: [-4.0, 0, 3.7], minLevel: 1 },
  light: { origin: [0, 0, 4.6], minLevel: 3 },
  pendulum: { origin: [4.0, 0, 3.7], minLevel: 3 },
  moon: { origin: [-4.7, 0, -1.4], minLevel: 4 },
  electro: { origin: [4.7, 0, -1.4], minLevel: 5 },
};

export const OVERVIEW_CAMERA: SceneCamera = { yaw: 0, pitch: 0.78, dist: 13.5, target: [0, 0.2, 1.2] };

// narrow scales the distance on portrait screens, where the camera otherwise steps far back to fit the width.
const STATION_VIEW: Record<StationId, { yaw: number; pitch: number; dist: number; lift: number; narrow: number }> = {
  magnet: { yaw: 0, pitch: 0.55, dist: 3.6, lift: 0.85, narrow: 0.85 },
  light: { yaw: 0.35, pitch: 0.42, dist: 5.0, lift: 0.9, narrow: 0.85 },
  pendulum: { yaw: -0.3, pitch: 0.22, dist: 4.4, lift: 1.6, narrow: 0.62 },
  moon: { yaw: 0.3, pitch: 0.45, dist: 4.2, lift: 0.8, narrow: 0.8 },
  electro: { yaw: -0.3, pitch: 0.45, dist: 4.2, lift: 0.8, narrow: 0.8 },
};

// shiftX moves the subject left on screen when the side panel covers the right of a wide canvas.
export function stationCamera(id: StationId, shiftX = 0, narrow = false): SceneCamera {
  const v = STATION_VIEW[id];
  const o = STATIONS[id].origin;
  const target: V3 = [o[0] + shiftX * Math.cos(v.yaw), o[1] + v.lift, o[2] - shiftX * Math.sin(v.yaw)];
  return { yaw: v.yaw, pitch: v.pitch, dist: v.dist * (narrow ? v.narrow : 1), target };
}

// Pendulum scale: 100 cm of string is 1.7 scene units.
const PIVOT: V3 = [0, 2.55, 0];
const LENGTH_SCALE = 1.7 / 100;

export function bobPosition(lengthCm: number, angle: number): V3 {
  const l = lengthCm * LENGTH_SCALE;
  return [PIVOT[0] + l * Math.sin(angle), PIVOT[1] - l * Math.cos(angle), PIVOT[2]];
}

const RED: Color = [0.9, 0.22, 0.2];
const BLUE: Color = [0.2, 0.42, 0.9];
const WHITE: Color = [0.98, 0.98, 0.96];
const WOOD: Color = [0.72, 0.5, 0.3];
const DARK: Color = [0.22, 0.25, 0.3];
const TAPE: Color = [0.86, 0.8, 0.62];
const MIRROR: Color = [0.72, 0.9, 1];
const SUN: Color = [1, 0.84, 0.2];

const GLYPHS: Record<string, string[]> = {
  N: ['1001', '1101', '1011', '1001', '1001'],
  S: ['111', '100', '111', '001', '111'],
  '?': ['111', '001', '011', '000', '010'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
};

// Draws a pixel letter centred at c. "top" lies on the table and reads from the front; "front" stands facing +z.
function glyph(b: MeshBuilder, ch: string, c: V3, px: number, plane: 'top' | 'front', color: Color) {
  const rows = GLYPHS[ch];
  const w = rows[0].length;
  rows.forEach((row, r) => {
    [...row].forEach((bit, k) => {
      if (bit !== '1') return;
      const dx = (k - (w - 1) / 2) * px;
      const dr = (r - 2) * px;
      if (plane === 'top') pushBox(b, c[0] + dx, c[1], c[2] + dr, px * 0.92, 0.012, px * 0.92, color);
      else pushBox(b, c[0] + dx, c[1] - dr, c[2], px * 0.92, px * 0.92, 0.012, color);
    });
  });
}

function mute(c: Color, locked: boolean): Color {
  if (!locked) return c;
  const g = (c[0] + c[1] + c[2]) / 3;
  return [g * 0.55 + 0.32, g * 0.55 + 0.33, g * 0.55 + 0.36];
}

const at = (o: V3, p: V3): V3 => [o[0] + p[0], o[1] + p[1], o[2] + p[2]];

// The shared shader multiplies colors by at least the ambient light (about 0.45), so colors above 1
// come out at full brightness from every side: used for light rays, the sun and lit spots.
const glow = (c: Color): Color => [c[0] / 0.45, c[1] / 0.45, c[2] / 0.45];

function table(b: MeshBuilder, o: V3, w: number, d: number, h: number, top: Color) {
  pushBox(b, o[0], o[1] + h - 0.06, o[2], w, 0.12, d, top);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) pushBox(b, o[0] + sx * (w / 2 - 0.12), o[1] + (h - 0.12) / 2, o[2] + sz * (d / 2 - 0.12), 0.1, h - 0.12, 0.1, DARK);
  }
}

function sign(b: MeshBuilder, o: V3, color: Color, locked: boolean) {
  pushBox(b, o[0], o[1] + 0.7, o[2], 0.08, 1.4, 0.08, DARK);
  pushBox(b, o[0], o[1] + 1.45, o[2], 0.7, 0.42, 0.08, color);
  if (locked) {
    // A padlock on the sign board.
    pushBox(b, o[0], o[1] + 1.4, o[2] + 0.07, 0.24, 0.2, 0.06, [0.98, 0.78, 0.2]);
    pushBox(b, o[0] - 0.08, o[1] + 1.56, o[2] + 0.07, 0.04, 0.14, 0.05, [0.98, 0.78, 0.2]);
    pushBox(b, o[0] + 0.08, o[1] + 1.56, o[2] + 0.07, 0.04, 0.14, 0.05, [0.98, 0.78, 0.2]);
    pushBox(b, o[0], o[1] + 1.63, o[2] + 0.07, 0.2, 0.04, 0.05, [0.98, 0.78, 0.2]);
  }
}

function mat(b: MeshBuilder, o: V3, w: number, d: number, color: Color) {
  pushBox(b, o[0], o[1] - 0.005, o[2], w, 0.03, d, color);
}

function barMagnet(b: MeshBuilder, x: number, y: number, z: number, rightPole: Pole | null, showLetters: boolean) {
  const h = 0.18;
  const half = MAGNET_LEN / 2;
  if (rightPole === null) {
    // Taped all over: the marks are hidden.
    pushBox(b, x, y, z, MAGNET_LEN, h, 0.3, TAPE);
    if (showLetters) {
      glyph(b, '?', [x - half / 2, y + h / 2 + 0.006, z], 0.045, 'top', DARK);
      glyph(b, '?', [x + half / 2, y + h / 2 + 0.006, z], 0.045, 'top', DARK);
    }
    return;
  }
  const leftPole: Pole = rightPole === 'N' ? 'S' : 'N';
  const color = (p: Pole) => (p === 'N' ? RED : BLUE);
  pushBox(b, x - half / 2, y, z, half, h, 0.3, color(leftPole));
  pushBox(b, x + half / 2, y, z, half, h, 0.3, color(rightPole));
  if (showLetters) {
    glyph(b, leftPole, [x - half / 2, y + h / 2 + 0.006, z], 0.045, 'top', WHITE);
    glyph(b, rightPole, [x + half / 2, y + h / 2 + 0.006, z], 0.045, 'top', WHITE);
  }
}

function magnetStation(b: MeshBuilder, s: LabSceneState, close: boolean) {
  const o = STATIONS.magnet.origin;
  const locked = !s.unlocked.has('magnet');
  mat(b, o, 4.0, 2.0, mute([0.98, 0.8, 0.78], locked));
  table(b, o, TABLE_HALF * 2 + 0.3, 1.2, 0.85, WOOD);
  const y = o[1] + 0.85 + 0.09;
  // Stoppers at both ends of the track.
  for (const sx of [-1, 1]) pushBox(b, o[0] + sx * (TABLE_HALF + 0.05), y, o[2], 0.1, 0.2, 0.5, DARK);
  // A ruler along the front edge to make the distance visible.
  pushBox(b, o[0], o[1] + 0.85 + 0.005, o[2] + 0.4, TABLE_HALF * 2, 0.012, 0.1, [0.98, 0.94, 0.7]);
  for (let i = -8; i <= 8; i += 1) pushBox(b, o[0] + i * 0.2, o[1] + 0.85 + 0.014, o[2] + 0.37, 0.012, 0.008, i % 5 === 0 ? 0.08 : 0.04, DARK);
  const m = s.magnet;
  if (m.mode === 'pair') {
    barMagnet(b, o[0] + m.pair.left, y, o[2], m.leftFacing, close);
    // The right magnet's left end faces the left magnet.
    barMagnet(b, o[0] + m.pair.right, y, o[2], m.rightFacing === 'N' ? 'S' : 'N', close);
  } else {
    barMagnet(b, o[0] + m.pair.left, y, o[2], m.probe ?? 'N', close);
    barMagnet(b, o[0] + m.pair.right, y, o[2], null, close);
  }
  sign(b, at(o, [-1.9, 0, -0.75]), RED, locked);
}

function lightStation(b: MeshBuilder, s: LabSceneState, close: boolean) {
  const o = STATIONS.light.origin;
  const locked = !s.unlocked.has('light');
  mat(b, o, 3.8, 2.6, mute([0.99, 0.93, 0.7], locked));
  const { center, halfW, halfH } = LIGHT_RIG.board;
  const boardAt = at(o, center);
  const traces = LIGHT_RIG.mirrors.map((_, i) => traceMirror(i, s.light.steps[i]));
  const lit = locked ? 0 : traces.filter(t => t.hit).length;
  // Shade roof and board on a stand.
  pushBox(b, boardAt[0], boardAt[1] + halfH + 0.55, boardAt[2] - 0.15, 1.9, 0.08, 0.9, mute([0.3, 0.55, 0.5], locked));
  for (const sx of [-1, 1]) pushBox(b, boardAt[0] + sx * 0.9, (boardAt[1] + halfH + 0.55) / 2, boardAt[2] - 0.5, 0.08, boardAt[1] + halfH + 0.55, 0.08, DARK);
  pushBox(b, boardAt[0], boardAt[1] / 2, boardAt[2] - 0.08, 0.1, boardAt[1], 0.1, DARK);
  const boardColors: Color[] = [[0.6, 0.64, 0.7], [0.93, 0.88, 0.62], [0.98, 0.9, 0.48], [1, 0.9, 0.3]];
  const boardColor = lit ? boardColors[lit].map(v => v * 1.45) as Color : boardColors[0];
  pushBox(b, boardAt[0], boardAt[1], boardAt[2] - 0.04, halfW * 2, halfH * 2, 0.06, boardColor);
  if (lit > 0) {
    const spot: Color[] = [[1, 0.95, 0.6], [1, 0.98, 0.78], [1, 1, 0.95]];
    const size = 0.26 + 0.06 * lit;
    pushBox(b, boardAt[0], boardAt[1], boardAt[2] + 0.002, size, size, 0.02, glow(spot[lit - 1]));
  }
  // Thermometer beside the board: 20 °C plus the rise after waiting.
  const tx = boardAt[0] + halfW + 0.28;
  const ty = boardAt[1] - halfH;
  pushBox(b, tx, ty + 0.5, boardAt[2], 0.1, 1.0, 0.06, WHITE);
  oval(b, tx, ty, boardAt[2] + 0.01, 0.08, 0.08, 0.06, RED);
  const column = 0.2 + s.light.rise * 0.1;
  pushBox(b, tx, ty + column / 2, boardAt[2] + 0.035, 0.045, column, 0.02, RED);
  for (let i = 0; i <= 8; i += 1) pushBox(b, tx + 0.07, ty + 0.2 + i * 0.1, boardAt[2] + 0.02, 0.04, 0.008, 0.01, DARK);
  // The sun high behind the board. Its rays reach the mirrors in parallel lines.
  const d = LIGHT_RIG.sunDir;
  const mid = LIGHT_RIG.mirrors[1].position;
  const sunAt = at(o, [mid[0] - d[0] * 7.5, mid[1] - d[1] * 7.5, mid[2] - d[2] * 7.5]);
  oval(b, sunAt[0], sunAt[1], sunAt[2], 0.55, 0.55, 0.55, glow(SUN));
  LIGHT_RIG.mirrors.forEach((mirror, i) => {
    const p = at(o, mirror.position);
    const t = traces[i];
    pushBox(b, p[0], p[1] / 2 - 0.1, p[2], 0.06, p[1] - 0.2, 0.06, DARK);
    pushBox(b, p[0], 0.02, p[2], 0.34, 0.04, 0.34, DARK);
    const n = t.normal as V3;
    const helper: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(helper, n));
    const v = norm(cross(n, u));
    pushOrientedBox(b, p, [u, v, n], [0.5, 0.5, 0.035], mute(MIRROR, locked));
    pushOrientedBox(b, [p[0] - n[0] * 0.025, p[1] - n[1] * 0.025, p[2] - n[2] * 0.025], [u, v, n], [0.56, 0.56, 0.02], [0.5, 0.56, 0.66]);
    glyph(b, String(i + 1), [p[0], 0.24, p[2] + 0.2], 0.05, 'front', WHITE);
    pushBox(b, p[0], 0.24, p[2] + 0.18, 0.24, 0.32, 0.02, [0.15, 0.5, 0.75]);
    if (locked) return;
    const from: V3 = [p[0] - d[0] * 4.2, p[1] - d[1] * 4.2, p[2] - d[2] * 4.2];
    pushSegment(b, from, p, close ? 0.03 : 0.05, glow([1, 0.86, 0.36]));
    pushSegment(b, p, at(o, t.end as V3), close ? 0.05 : 0.07, glow(t.hit ? [1, 0.82, 0.1] : [0.98, 0.9, 0.55]));
    if (!t.hit) {
      const e = at(o, t.end as V3);
      pushBox(b, e[0], Math.max(0.01, e[1]), e[2], 0.2, 0.015, 0.2, glow([1, 0.93, 0.6]));
    }
  });
  sign(b, at(o, [-1.75, 0, -1.1]), [0.98, 0.75, 0.15], locked);
}

function pendulumStation(b: MeshBuilder, s: LabSceneState) {
  const o = STATIONS.pendulum.origin;
  const locked = !s.unlocked.has('pendulum');
  mat(b, o, 3.4, 2.0, mute([0.75, 0.93, 0.88], locked));
  table(b, o, 2.4, 1.1, 0.4, WOOD);
  const frame = mute([0.25, 0.45, 0.5], locked);
  for (const sx of [-1, 1]) pushBox(b, o[0] + sx * 1.05, o[1] + 0.4 + (PIVOT[1] - 0.3) / 2, o[2] - 0.35, 0.1, PIVOT[1] - 0.3, 0.1, frame);
  pushBox(b, o[0], o[1] + PIVOT[1] + 0.06, o[2] - 0.35, 2.3, 0.1, 0.1, frame);
  pushBox(b, o[0], o[1] + PIVOT[1] + 0.06, o[2] - 0.15, 0.1, 0.08, 0.5, frame);
  // Ten lamps on the top bar light up as swings are counted.
  for (let i = 0; i < 10; i += 1) {
    const on = i < s.pendulum.swings;
    pushBox(b, o[0] - 0.9 + i * 0.2, o[1] + PIVOT[1] + 0.17, o[2] - 0.35, 0.12, 0.08, 0.12, on ? [0.2, 0.85, 0.45] : [0.75, 0.78, 0.8]);
  }
  const { setup, angle } = s.pendulum;
  const pivot = at(o, PIVOT);
  const amp = (setup.angleDeg * Math.PI) / 180;
  // Guide marks at the starting angle on both sides, and a dotted line straight down from the pivot.
  for (const side of [-1, 1]) {
    const mark = at(o, bobPosition(setup.lengthCm, side * amp));
    pushSegment(b, [mark[0], mark[1] - 0.18, mark[2] - 0.12], [mark[0], mark[1] + 0.18, mark[2] - 0.12], 0.025, [0.95, 0.55, 0.2]);
  }
  const rest = at(o, bobPosition(setup.lengthCm, 0));
  for (let k = 0; k < 12; k += 2) {
    const y0 = pivot[1] + (rest[1] - pivot[1]) * (k / 12);
    const y1 = pivot[1] + (rest[1] - pivot[1]) * ((k + 1) / 12);
    pushSegment(b, [pivot[0], y0, pivot[2] - 0.12], [pivot[0], y1, pivot[2] - 0.12], 0.012, [0.55, 0.6, 0.66]);
  }
  if (s.pendulum.ghost) {
    // A still sequence of the swing for reduced motion: start, middle and far side.
    for (const f of [1, 0.5, 0, -0.5, -1]) {
      const g = at(o, bobPosition(setup.lengthCm, f * amp));
      pushSegment(b, pivot, [g[0], g[1], g[2] - 0.06], 0.008, [0.8, 0.82, 0.85]);
      oval(b, g[0], g[1], g[2] - 0.06, 0.07, 0.07, 0.07, [0.99, 0.86, 0.6]);
    }
  }
  const bob = at(o, bobPosition(setup.lengthCm, angle));
  pushSegment(b, pivot, bob, 0.018, DARK);
  // Weights hang side by side at the same point so the length stays the same.
  const count = Math.max(1, Math.round(setup.weightG / 10));
  pushSegment(b, [bob[0], bob[1], bob[2] - 0.1 * count], [bob[0], bob[1], bob[2] + 0.1 * count], 0.025, DARK);
  for (let i = 0; i < count; i += 1) {
    const z = bob[2] + (i - (count - 1) / 2) * 0.19;
    oval(b, bob[0], bob[1], z, 0.09, 0.09, 0.09, mute([0.95, 0.6, 0.12], locked));
  }
  sign(b, at(o, [1.45, 0, -0.75]), [0.1, 0.6, 0.55], locked);
}

function moonStation(b: MeshBuilder, s: LabSceneState) {
  const o = STATIONS.moon.origin;
  // Lv.4 and Lv.5 stations are previews only, so they always stay grey.
  const locked = true;
  mat(b, o, 2.4, 2.0, mute([0.78, 0.82, 0.98], locked));
  pushBox(b, o[0], o[1] + 0.3, o[2], 1.2, 0.6, 1.2, mute([0.3, 0.35, 0.6], locked));
  oval(b, o[0] - 0.35, o[1] + 0.85, o[2], 0.14, 0.14, 0.14, mute([1, 0.85, 0.3], locked));
  oval(b, o[0] + 0.3, o[1] + 0.8, o[2] + 0.1, 0.18, 0.18, 0.18, mute([0.9, 0.9, 0.86], locked));
  sign(b, at(o, [0.95, 0, -0.7]), [0.35, 0.45, 0.85], s.base.level < 4);
}

function electroStation(b: MeshBuilder, s: LabSceneState) {
  const o = STATIONS.electro.origin;
  const locked = true;
  mat(b, o, 2.4, 2.0, mute([0.95, 0.85, 0.98], locked));
  pushBox(b, o[0], o[1] + 0.3, o[2], 1.2, 0.6, 1.0, mute([0.55, 0.35, 0.6], locked));
  for (let i = 0; i < 5; i += 1) {
    band(b, ring(o[0], o[1] + 0.65 + i * 0.07, o[2], 0.16, 0.16), ring(o[0], o[1] + 0.71 + i * 0.07, o[2], 0.16, 0.16), mute([0.85, 0.5, 0.2], locked));
  }
  tower(b, o[0], o[1] + 0.6, o[2], 0.05, 0.05, 0.55, mute([0.7, 0.72, 0.75], locked), 6);
  pushBox(b, o[0] + 0.4, o[1] + 0.7, o[2] + 0.2, 0.25, 0.2, 0.15, mute([0.2, 0.2, 0.2], locked));
  sign(b, at(o, [-0.95, 0, -0.7]), [0.7, 0.4, 0.8], s.base.level < 5);
}

export function buildLabMesh(s: LabSceneState): { mesh: MeshBuilder; bg: Color } {
  const { mesh, bg } = buildBaseMesh(s.base, 0);
  // The lab yard around the base island: soil (top at y=-0.03) under a lawn whose top sits higher at
  // y=-0.025, so the two never share a height and flicker as the camera turns.
  pushBox(mesh, 0, -0.22, 1.3, 13, 0.38, 11.4, [0.74, 0.6, 0.42]);
  pushBox(mesh, 0, -0.055, 1.3, 12.8, 0.06, 11.2, [0.8, 0.9, 0.72]);
  const close = s.focus !== null;
  magnetStation(mesh, s, close && s.focus === 'magnet');
  lightStation(mesh, s, close && s.focus === 'light');
  pendulumStation(mesh, s);
  moonStation(mesh, s);
  electroStation(mesh, s);
  return { mesh, bg };
}

// Points a tap can land on: whole stations from afar, or the parts of the station in view.
export function labAnchors(s: LabSceneState): { id: string; p: V3 }[] {
  if (s.focus === 'magnet') {
    const o = STATIONS.magnet.origin;
    const y = o[1] + 0.95;
    return [
      { id: 'magnet-left', p: [o[0] + s.magnet.pair.left, y, o[2]] },
      { id: 'magnet-right', p: [o[0] + s.magnet.pair.right, y, o[2]] },
    ];
  }
  if (s.focus === 'light') {
    return LIGHT_RIG.mirrors.map((m, i) => ({ id: `mirror-${i}`, p: at(STATIONS.light.origin, m.position) }));
  }
  if (s.focus) return [];
  return (Object.keys(STATIONS) as StationId[]).map(id => ({ id: `station-${id}`, p: at(STATIONS[id].origin, [0, 0.9, 0]) }));
}

export function screenAnchors(s: LabSceneState, camera: SceneCamera, width: number, height: number) {
  const matrix = cameraMatrix(camera, width / Math.max(1, height));
  return labAnchors(s).flatMap(({ id, p }) => {
    const q = projectPoint(matrix, p);
    return q ? [{ id, x: (q[0] + 1) / 2 * width, y: (1 - q[1]) / 2 * height }] : [];
  });
}

// Paints the scene with the 2D canvas API, far triangles first, using the same camera as WebGL.
export function paintFallback(canvas: HTMLCanvasElement, mesh: MeshBuilder, bg: Color, camera: SceneCamera) {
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
  const light = norm([0.55, 0.85, 0.45]);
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

function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
