// ABOUTME: Builds the 3D base-lab world: the child's base building, and its five experiment stations.
// ABOUTME: Also paints the same meshes as a still 2D picture when WebGL is unavailable, so every experiment stays playable.

import {
  LIGHT_RIG,
  MAGNET_LEN,
  MOON_RIG,
  MOON_SPOTS,
  TABLE_HALF,
  electroPole,
  moonBallAt,
  traceMirror,
  type ElectroSetup,
  type ExperimentId,
  type MagnetPair,
  type PendulumSetup,
  type Pole,
  type V3,
} from './ai-zemi-base-lab-logic';
import {
  createBuilder, pushBox, pushOrientedBox, pushSegment, type MeshBuilder,
} from './ai-zemi-mesh';
import { buildBaseFloating, buildBaseStill, type WebGLBaseState } from './ai-zemi-base-models';
import { append, ball, lathe, post, rod, softBox, surface } from './ai-zemi-shapes';
import { cameraMatrix, projectPoint, type SceneCamera } from './ai-zemi-webgl';

export type StationId = ExperimentId;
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
  /** fromEye draws the view of the person holding the ball, so their own head is left out. */
  moon: { spot: number; fromEye: boolean };
  electro: { setup: ElectroSetup; on: boolean; down: number; clips: number };
}

export const STATIONS: Record<StationId, { origin: V3 }> = {
  magnet: { origin: [-4.0, 0, 3.7] },
  light: { origin: [0, 0, 4.6] },
  pendulum: { origin: [4.0, 0, 3.7] },
  moon: { origin: [-4.7, 0, -1.4] },
  electro: { origin: [4.7, 0, -1.4] },
};

export const OVERVIEW_CAMERA: SceneCamera = { yaw: 0, pitch: 0.78, dist: 13.5, target: [0, 0.2, 1.2] };

// narrow scales the distance on portrait screens, where the camera otherwise steps far back to fit the width.
const STATION_VIEW: Record<StationId, { yaw: number; pitch: number; dist: number; lift: number; narrow: number }> = {
  magnet: { yaw: 0, pitch: 0.55, dist: 3.6, lift: 0.85, narrow: 0.85 },
  light: { yaw: 0.35, pitch: 0.42, dist: 5.0, lift: 0.9, narrow: 0.85 },
  pendulum: { yaw: -0.3, pitch: 0.22, dist: 4.4, lift: 1.6, narrow: 0.62 },
  moon: { yaw: 0.25, pitch: 0.62, dist: 4.9, lift: 1.05, narrow: 0.62 },
  electro: { yaw: -0.12, pitch: 0.5, dist: 3.8, lift: 1.1, narrow: 0.66 },
};

// shiftX moves the subject left on screen when the side panel covers the right of a wide canvas.
export function stationCamera(id: StationId, shiftX = 0, narrow = false): SceneCamera {
  const v = STATION_VIEW[id];
  const o = STATIONS[id].origin;
  const target: V3 = [o[0] + shiftX * Math.cos(v.yaw), o[1] + v.lift, o[2] - shiftX * Math.sin(v.yaw)];
  return { yaw: v.yaw, pitch: v.pitch, dist: v.dist * (narrow ? v.narrow : 1), target };
}

/**
 * The view from the eyes of the person holding the ball. turn (radians) looks a little to the right of the ball,
 * so a panel over the right of the screen does not cover it; the eye stays put, so the shape stays the same.
 */
export function moonEyeCamera(spot: number, turn = 0): SceneCamera {
  const ball = moonBallAt(spot), { eye, reach, lift } = MOON_RIG;
  const yaw = Math.atan2(eye[0] - ball[0], eye[2] - ball[2]) - turn;
  const flat = reach * Math.cos(lift);
  const target: V3 = [eye[0] - Math.sin(yaw) * flat, ball[1], eye[2] - Math.cos(yaw) * flat];
  return { yaw, pitch: -lift, dist: reach, target: at(STATIONS.moon.origin, target), fixed: true };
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
  'ア': ['11111', '00001', '00101', '00100', '01000'],
  '+': ['000', '010', '111', '010', '000'],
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

// Colours above 1 are light sources in the shader: used for light rays, the sun and lit spots.
const glow = (c: Color): Color => [c[0] / 0.45, c[1] / 0.45, c[2] / 0.45];

function table(b: MeshBuilder, o: V3, w: number, d: number, h: number, top: Color) {
  surface(b, 'wood');
  softBox(b, o[0], o[1] + h - 0.06, o[2], w, 0.12, d, top, 0.03);
  surface(b, 'metal');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) post(b, o[0] + sx * (w / 2 - 0.14), o[1], o[2] + sz * (d / 2 - 0.14), 0.04, 0.055, h - 0.1, DARK, 12);
  }
  surface(b, 'matte');
}

function sign(b: MeshBuilder, o: V3, color: Color, locked: boolean) {
  rod(b, [o[0], o[1], o[2]], [o[0], o[1] + 1.4, o[2]], 0.035, DARK);
  softBox(b, o[0], o[1] + 1.45, o[2], 0.7, 0.42, 0.08, color, 0.035);
  if (locked) {
    // A padlock on the sign board.
    pushBox(b, o[0], o[1] + 1.4, o[2] + 0.07, 0.24, 0.2, 0.06, [0.98, 0.78, 0.2]);
    pushBox(b, o[0] - 0.08, o[1] + 1.56, o[2] + 0.07, 0.04, 0.14, 0.05, [0.98, 0.78, 0.2]);
    pushBox(b, o[0] + 0.08, o[1] + 1.56, o[2] + 0.07, 0.04, 0.14, 0.05, [0.98, 0.78, 0.2]);
    pushBox(b, o[0], o[1] + 1.63, o[2] + 0.07, 0.2, 0.04, 0.05, [0.98, 0.78, 0.2]);
  }
}

function mat(b: MeshBuilder, o: V3, w: number, d: number, color: Color) {
  softBox(b, o[0], o[1] - 0.005, o[2], w, 0.05, d, color, 0.02);
}

function barMagnet(b: MeshBuilder, x: number, y: number, z: number, rightPole: Pole | null, showLetters: boolean) {
  const h = 0.18;
  const half = MAGNET_LEN / 2;
  if (rightPole === null) {
    // Taped all over: the marks are hidden.
    softBox(b, x, y, z, MAGNET_LEN, h, 0.3, TAPE, 0.02);
    if (showLetters) {
      glyph(b, '?', [x - half / 2, y + h / 2 + 0.006, z], 0.045, 'top', DARK);
      glyph(b, '?', [x + half / 2, y + h / 2 + 0.006, z], 0.045, 'top', DARK);
    }
    return;
  }
  const leftPole: Pole = rightPole === 'N' ? 'S' : 'N';
  const color = (p: Pole) => (p === 'N' ? RED : BLUE);
  surface(b, 'gloss');
  softBox(b, x - half / 2, y, z, half, h, 0.3, color(leftPole), 0.02);
  softBox(b, x + half / 2, y, z, half, h, 0.3, color(rightPole), 0.02);
  surface(b, 'matte');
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
  for (const sx of [-1, 1]) softBox(b, o[0] + sx * (TABLE_HALF + 0.05), y, o[2], 0.1, 0.2, 0.5, DARK, 0.03);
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
  softBox(b, boardAt[0], boardAt[1] + halfH + 0.55, boardAt[2] - 0.15, 1.9, 0.08, 0.9, mute([0.3, 0.55, 0.5], locked));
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
  ball(b, tx, ty, boardAt[2] + 0.01, 0.08, 0.08, 0.06, RED);
  const column = 0.2 + s.light.rise * 0.1;
  pushBox(b, tx, ty + column / 2, boardAt[2] + 0.035, 0.045, column, 0.02, RED);
  for (let i = 0; i <= 8; i += 1) pushBox(b, tx + 0.07, ty + 0.2 + i * 0.1, boardAt[2] + 0.02, 0.04, 0.008, 0.01, DARK);
  // The sun high behind the board. Its rays reach the mirrors in parallel lines.
  const d = LIGHT_RIG.sunDir;
  const mid = LIGHT_RIG.mirrors[1].position;
  const sunAt = at(o, [mid[0] - d[0] * 7.5, mid[1] - d[1] * 7.5, mid[2] - d[2] * 7.5]);
  ball(b, sunAt[0], sunAt[1], sunAt[2], 0.55, 0.55, 0.55, glow(SUN));
  LIGHT_RIG.mirrors.forEach((mirror, i) => {
    const p = at(o, mirror.position);
    const t = traces[i];
    surface(b, 'metal');
    lathe(b, [p[0], 0.02, p[2]], [[0.19, 0], [0.18, 0.03], [0.035, 0.05], [0.03, Math.max(0.1, p[1] - 0.1)]], DARK, 20);
    const n = t.normal as V3;
    const helper: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(helper, n));
    const v = norm(cross(n, u));
    surface(b, 'gloss');
    pushOrientedBox(b, p, [u, v, n], [0.5, 0.5, 0.035], mute(MIRROR, locked));
    surface(b, 'matte');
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
  for (const sx of [-1, 1]) rod(b, [o[0] + sx * 1.05, o[1] + 0.4, o[2] - 0.35], [o[0] + sx * 1.05, o[1] + PIVOT[1] + 0.1, o[2] - 0.35], 0.05, frame, 14);
  softBox(b, o[0], o[1] + PIVOT[1] + 0.06, o[2] - 0.35, 2.3, 0.1, 0.1, frame, 0.03);
  pushBox(b, o[0], o[1] + PIVOT[1] + 0.06, o[2] - 0.15, 0.1, 0.08, 0.5, frame);
  // Ten lamps on the top bar light up as swings are counted.
  for (let i = 0; i < 10; i += 1) {
    const on = i < s.pendulum.swings;
    pushBox(b, o[0] - 0.9 + i * 0.2, o[1] + PIVOT[1] + 0.17, o[2] - 0.35, 0.12, 0.08, 0.12, on ? glow([0.25, 0.9, 0.45]) : [0.75, 0.78, 0.8]);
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
      ball(b, g[0], g[1], g[2] - 0.06, 0.07, 0.07, 0.07, [0.99, 0.86, 0.6]);
    }
  }
  const bob = at(o, bobPosition(setup.lengthCm, angle));
  rod(b, pivot, bob, 0.009, DARK, 8);
  // Weights hang side by side at the same point so the length stays the same.
  const count = Math.max(1, Math.round(setup.weightG / 10));
  pushSegment(b, [bob[0], bob[1], bob[2] - 0.1 * count], [bob[0], bob[1], bob[2] + 0.1 * count], 0.025, DARK);
  for (let i = 0; i < count; i += 1) {
    const z = bob[2] + (i - (count - 1) / 2) * 0.19;
    surface(b, 'metal');
    ball(b, bob[0], bob[1], z, 0.09, 0.09, 0.09, mute([0.95, 0.6, 0.12], locked));
    surface(b, 'matte');
  }
  sign(b, at(o, [1.45, 0, -0.75]), [0.1, 0.6, 0.55], locked);
}

// A ball whose lamp side shines and whose far side stays dark, whatever the scene's own light does.
function litBall(b: MeshBuilder, c: V3, r: number, locked: boolean) {
  const start = b.positions.length;
  ball(b, c[0], c[1], c[2], r, r, r, [0.13, 0.14, 0.2], 48, 30);
  const lit = locked ? mute([0.9, 0.9, 0.86], true) : glow([1, 0.96, 0.82]);
  const d = MOON_RIG.toLamp;
  for (let i = start; i < b.positions.length; i += 9) {
    let facing = 0;
    for (let k = 0; k < 9; k += 1) facing += b.normals[i + k] * d[k % 3];
    if (facing <= 0) continue;
    for (let k = 0; k < 9; k += 1) b.colors[i + k] = lit[k % 3];
  }
}

function moonStation(b: MeshBuilder, s: LabSceneState) {
  const o = STATIONS.moon.origin;
  const locked = !s.unlocked.has('moon');
  mat(b, o, 3.2, 2.4, mute([0.78, 0.82, 0.98], locked));
  // A wide lamp board: its light reaches every spot from the same direction, as sunlight does.
  const lampX = o[0] - 1.35;
  for (const sz of [-1, 1]) rod(b, [lampX - 0.06, 0, o[2] + sz * 0.85], [lampX - 0.06, 1.95, o[2] + sz * 0.85], 0.04, DARK, 12);
  // Only a frame around the light: a board behind it would hide it in the still picture, which paints far faces first.
  const rim = mute([0.35, 0.38, 0.45], locked);
  for (const side of [-1, 1]) {
    pushBox(b, lampX, o[1] + 1.55 + side * 0.33, o[2], 0.1, 0.06, 2.1, rim);
    pushBox(b, lampX, o[1] + 1.55, o[2] + side * 1.02, 0.1, 0.6, 0.06, rim);
  }
  pushBox(b, lampX + 0.01, o[1] + 1.55, o[2], 0.02, 0.6, 1.98, locked ? mute(SUN, true) : glow([1, 0.86, 0.4]));

  const { eye, ballRadius } = MOON_RIG;
  const c = at(o, moonBallAt(s.moon.spot));
  if (!s.moon.fromEye) {
    // The person: a round head on a stand, with the nose toward the ball.
    const head = at(o, eye);
    const look = norm([c[0] - head[0], 0, c[2] - head[2]]);
    lathe(b, [head[0], 0.02, head[2]], [[0.3, 0], [0.28, 0.05], [0.07, 0.09], [0.06, 0.75], [0.24, 0.86], [0.2, 1.0], [0.07, 1.06]], mute([0.2, 0.6, 0.55], locked), 24);
    ball(b, head[0], head[1], head[2], 0.17, 0.19, 0.17, mute([0.98, 0.8, 0.66], locked), 24, 16);
    ball(b, head[0] - look[0] * 0.035, head[1] + 0.045, head[2] - look[2] * 0.035, 0.18, 0.175, 0.18, mute([0.3, 0.2, 0.15], locked), 24, 16);
    ball(b, head[0] + look[0] * 0.175, head[1] - 0.02, head[2] + look[2] * 0.175, 0.03, 0.03, 0.03, mute([0.95, 0.68, 0.55], locked));
    for (const side of [-1, 1]) {
      ball(b, head[0] + look[0] * 0.155 - look[2] * side * 0.065, head[1] + 0.02, head[2] + look[2] * 0.155 + look[0] * side * 0.065, 0.024, 0.03, 0.024, DARK);
    }
    // Small beads mark the eight spots the ball can move to.
    for (let i = 0; i < MOON_SPOTS; i += 1) {
      if (i === s.moon.spot) continue;
      const p = at(o, moonBallAt(i));
      ball(b, p[0], p[1], p[2], 0.04, 0.04, 0.04, mute([0.45, 0.5, 0.85], locked));
    }
    if (!locked) {
      for (const dz of [-0.12, 0, 0.12]) {
        const from: V3 = [lampX + 0.03, c[1], c[2] + dz];
        const to: V3 = [c[0] - Math.sqrt(ballRadius ** 2 - dz ** 2) - 0.02, c[1], c[2] + dz];
        if (to[0] - from[0] > 0.02) pushSegment(b, from, to, 0.014, glow([1, 0.86, 0.36]));
      }
    }
  }
  rod(b, [c[0], c[1] - ballRadius - 0.32, c[2]], [c[0], c[1] - ballRadius + 0.02, c[2]], 0.016, WOOD);
  litBall(b, c, ballRadius, locked);
  sign(b, at(o, [1.35, 0, -1.0]), [0.35, 0.45, 0.85], locked);
}

function clip(b: MeshBuilder, c: V3, lying: boolean, turn: number, color: Color) {
  const w = 0.024, h = 0.06;
  const u: V3 = [Math.cos(turn), 0, Math.sin(turn)];
  const v: V3 = lying ? [-Math.sin(turn), 0, Math.cos(turn)] : [0, 1, 0];
  const corner = (x: number, y: number): V3 => at(c, [u[0] * x + v[0] * y, u[1] * x + v[1] * y, u[2] * x + v[2] * y]);
  const loop = [corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)];
  loop.forEach((p, i) => pushSegment(b, p, loop[(i + 1) % 4], 0.013, color));
}

const ELECTRO_TOP = 0.7;
const CLIPS_IN_TRAY = 22;

function electroStation(b: MeshBuilder, s: LabSceneState) {
  const o = STATIONS.electro.origin;
  const locked = !s.unlocked.has('electro');
  const { setup, on, down, clips } = s.electro;
  const c = (color: Color) => mute(color, locked);
  mat(b, o, 3.0, 2.0, c([0.95, 0.85, 0.98]));
  table(b, o, 2.5, 1.2, ELECTRO_TOP, WOOD);
  const top = o[1] + ELECTRO_TOP;

  // Tray of clips under the magnet. Lifted clips leave it.
  softBox(b, o[0], top + 0.015, o[2] + 0.1, 0.56, 0.03, 0.5, c([0.85, 0.9, 0.95]), 0.01);
  const steel: Color = c([0.36, 0.42, 0.52]);
  surface(b, 'metal');
  for (let i = 0; i < CLIPS_IN_TRAY - clips; i += 1) {
    clip(b, [o[0] + ((i * 37) % 11 - 5) * 0.036, top + 0.04 + (i % 3) * 0.007, o[2] + 0.1 + ((i * 23) % 9 - 4) * 0.044], true, i * 1.3, steel);
  }
  surface(b, 'matte');

  // Frame with an arm that lowers the iron core.
  const frame = c([0.45, 0.35, 0.6]);
  rod(b, [o[0], top, o[2] - 0.42], [o[0], top + 1.55, o[2] - 0.42], 0.04, frame, 14);
  const end: V3 = [o[0], top + 0.5 - down * 0.44, o[2] + 0.1];
  pushBox(b, o[0], end[1] + 0.86, o[2] - 0.16, 0.08, 0.06, 0.6, frame);
  surface(b, 'metal');
  post(b, end[0], end[1], end[2], 0.055, 0.055, 0.84, c([0.62, 0.65, 0.7]), 18);
  // One drawn ring stands for ten turns of wire.
  const rings = setup.turns / 10;
  for (let i = 0; i < rings; i += 1) {
    lathe(b, [end[0], end[1] + 0.24 + (i * 0.44) / rings, end[2]], [[0.056, 0], [0.09, 0.01], [0.09, 0.03], [0.056, 0.04]], c([0.88, 0.5, 0.2]), 20);
  }
  surface(b, 'matte');
  // The marked end ア.
  pushBox(b, end[0] - 0.14, end[1] + 0.14, end[2] + 0.03, 0.19, 0.18, 0.02, WHITE);
  glyph(b, 'ア', [end[0] - 0.14, end[1] + 0.14, end[2] + 0.047], 0.029, 'front', DARK);
  for (let i = 0; i < clips; i += 1) {
    const chain = i % 5, turn = (chain * 2 * Math.PI) / 5 + 0.4;
    clip(b, [end[0] + Math.cos(turn) * 0.045, end[1] - 0.045 - Math.floor(i / 5) * 0.105, end[2] + Math.sin(turn) * 0.045], false, turn, steel);
  }

  // Battery whose + end shows which way round it is connected.
  const bx = o[0] - 0.88, bz = o[2] + 0.12, by = top + 0.13;
  const plus = setup.reversed ? 1 : -1;
  softBox(b, bx, top + 0.03, bz, 0.62, 0.06, 0.28, DARK, 0.02);
  rod(b, [bx - 0.24, by, bz], [bx + 0.24, by, bz], 0.085, c([0.25, 0.28, 0.32]), 20);
  rod(b, [bx + plus * 0.08, by, bz], [bx + plus * 0.245, by, bz], 0.088, c([0.95, 0.55, 0.15]), 20);
  rod(b, [bx + plus * 0.24, by, bz], [bx + plus * 0.28, by, bz], 0.03, c([0.8, 0.82, 0.85]), 12);
  pushBox(b, bx + plus * 0.22, top + 0.33, bz, 0.15, 0.15, 0.02, c([0.95, 0.55, 0.15]));
  glyph(b, '+', [bx + plus * 0.22, top + 0.33, bz + 0.016], 0.035, 'front', WHITE);

  // Ammeter: the needle leans right as the current grows.
  const mx = o[0] + 0.9, mz = o[2] + 0.05;
  softBox(b, mx, top + 0.22, mz, 0.5, 0.42, 0.2, c([0.3, 0.45, 0.6]), 0.03);
  pushBox(b, mx, top + 0.25, mz + 0.105, 0.42, 0.28, 0.01, WHITE);
  for (let i = 0; i <= 4; i += 1) {
    const a = ((i - 2) * Math.PI) / 9;
    pushSegment(b, [mx + Math.sin(a) * 0.19, top + 0.15 + Math.cos(a) * 0.19, mz + 0.115], [mx + Math.sin(a) * 0.22, top + 0.15 + Math.cos(a) * 0.22, mz + 0.115], 0.008, DARK);
  }
  const needle = (((on ? setup.amps * 10 : 0) - 2) * Math.PI) / 9;
  pushSegment(b, [mx, top + 0.15, mz + 0.12], [mx + Math.sin(needle) * 0.18, top + 0.15 + Math.cos(needle) * 0.18, mz + 0.12], 0.012, RED);

  // Wires: battery, ammeter and coil in one loop along the back of the table.
  const wire = c([0.8, 0.25, 0.25]);
  const back = o[2] - 0.35;
  const line = (...points: V3[]) => points.slice(1).forEach((p, i) => rod(b, points[i], p, 0.012, wire, 8));
  line([bx - 0.28, by, bz], [bx - 0.34, top + 0.03, bz], [bx - 0.34, top + 0.03, back], [mx, top + 0.03, back], [mx, top + 0.1, mz - 0.1]);
  line([bx + 0.28, by, bz], [bx + 0.3, end[1] + 0.9, o[2] - 0.05], [end[0] - 0.08, end[1] + 0.68, end[2]]);
  line([end[0] + 0.08, end[1] + 0.26, end[2]], [mx - 0.32, end[1] + 0.5, o[2] - 0.05], [mx - 0.2, top + 0.42, mz]);

  // A compass beside the raised end. Unlike poles attract, so its N end turns to ア when ア is S.
  const comp: V3 = [o[0] + 0.42, top + 0.5, o[2] + 0.2];
  rod(b, [comp[0], top, comp[2]], [comp[0], comp[1] - 0.02, comp[2]], 0.018, DARK, 10);
  post(b, comp[0], comp[1] - 0.02, comp[2], 0.21, 0.21, 0.03, c([0.96, 0.96, 0.92]), 28);
  const toEnd = norm([o[0] - comp[0], 0, o[2] + 0.1 - comp[2]]);
  const pull = electroPole(setup) === 'S' ? 1 : -1;
  const north: V3 = on ? [toEnd[0] * pull, 0, toEnd[2] * pull] : [0, 0, -1];
  const across: V3 = [-north[2], 0, north[0]];
  for (const [side, color] of [[1, RED], [-1, BLUE]] as const) {
    pushOrientedBox(b, [comp[0] + north[0] * side * 0.085, comp[1] + 0.03, comp[2] + north[2] * side * 0.085], [across, [0, 1, 0], north], [0.06, 0.014, 0.17], c(color));
  }
  sign(b, at(o, [-1.3, 0, -0.8]), [0.7, 0.4, 0.8], locked);
}

/** Splits the scene: only the station in use is rebuilt while an experiment runs. */
export function buildLabParts(s: LabSceneState) {
  const close = s.focus !== null;
  const still: Array<(b: MeshBuilder) => void> = [], moving: typeof still = [];
  const add = (id: StationId, build: (b: MeshBuilder) => void) => (s.focus === id ? moving : still).push(build);
  add('magnet', b => magnetStation(b, s, close && s.focus === 'magnet'));
  add('light', b => lightStation(b, s, close && s.focus === 'light'));
  add('pendulum', b => pendulumStation(b, s));
  add('moon', b => moonStation(b, s));
  add('electro', b => electroStation(b, s));
  const resting = {
    magnet: s.focus !== 'magnet' && s.magnet, light: s.focus !== 'light' && s.light, pendulum: s.focus !== 'pendulum' && s.pendulum,
    moon: s.focus !== 'moon' && s.moon, electro: s.focus !== 'electro' && s.electro,
  };
  const build = (parts: typeof still, b = createBuilder()) => {
    for (const part of parts) {
      part(b);
      surface(b, 'matte');
    }
    return b;
  };
  return {
    /** The still part looks the same for as long as this text stays the same. */
    key: JSON.stringify([s.base, [...s.unlocked].sort(), s.focus, resting]),
    still() {
      const { mesh, bg } = buildBaseStill(s.base);
      // The lab yard around the base island: soil (top at y=-0.03) under a lawn whose top sits higher at
      // y=-0.025, so the two never share a height and flicker as the camera turns.
      surface(mesh, 'soil');
      softBox(mesh, 0, -0.22, 1.3, 13, 0.38, 11.4, [0.66, 0.49, 0.33], 0.08);
      surface(mesh, 'grass');
      softBox(mesh, 0, -0.085, 1.3, 13.1, 0.12, 11.5, [0.62, 0.8, 0.5], 0.05);
      surface(mesh, 'matte');
      append(mesh, buildBaseFloating(s.base, 0));
      surface(mesh, 'matte');
      return { mesh: build(still, mesh), bg };
    },
    moving: () => build(moving),
  };
}

export function buildLabMesh(s: LabSceneState): { mesh: MeshBuilder; bg: Color } {
  const parts = buildLabParts(s), { mesh, bg } = parts.still();
  append(mesh, parts.moving());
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
  if (s.focus === 'moon' && !s.moon.fromEye) {
    return Array.from({ length: MOON_SPOTS }, (_, i) => ({ id: `moon-spot-${i}`, p: at(STATIONS.moon.origin, moonBallAt(i)) }));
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

function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
