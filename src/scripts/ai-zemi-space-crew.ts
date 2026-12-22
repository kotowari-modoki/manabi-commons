// ABOUTME: Builds the 3D rocket that carries the child's avatar and companion pet on the space trip.
// ABOUTME: The crew uses the same 3D characters as the home page card.
import type { AvatarEquipped } from './ai-zemi-avatar';
import { OUTFIT_COLORS, PET_COLORS, buildEyes, buildKid, buildPet, hexToRgb } from './ai-zemi-characters';
import { createBuilder, type MeshBuilder } from './ai-zemi-mesh';
import { append, ball, smoothNormals } from './ai-zemi-shapes';
import type { Vec3 } from './ai-zemi-space-math';

export { OUTFIT_COLORS, PET_COLORS, hexToRgb };

/** Points on the rocket the renderer needs: engine exhaust and the glass domes over the seats. */
export const CREW_ANCHORS = {
  nozzle: [0, 0, -2.35] as Vec3,
  kidDome: { center: [0, 0.85, 0.35] as Vec3, radius: 0.75 },
  petDome: { center: [0, 0.62, -0.85] as Vec3, radius: 0.52 },
};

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
  lathe(m, hull, 40, (band) => {
    if (band === 0) return metal;
    if (band === 1) return dark;
    if (band === 2 || band === 6) return red;
    if (band >= 8) return red;
    return white;
  });
  // A gold stripe and three red fins behind the seats.
  lathe(m, [[0.95, 0.645], [1.05, 0.645]], 40, () => gold);
  for (const a of [Math.PI / 2, Math.PI / 2 + (2 * Math.PI) / 3, Math.PI / 2 + (4 * Math.PI) / 3]) fin(m, a, red);
  // Round windows along both sides.
  const glass = hexToRgb('#7dd3fc');
  for (const z of [1.3, -0.25]) {
    for (const s of [-1, 1]) ball(m, s * 0.6, 0.05, z, 0.06, 0.14, 0.14, glass, 20, 12);
  }
  // Seat rims under the glass domes.
  const rim = hexToRgb('#cbd5e1');
  const { kidDome, petDome } = CREW_ANCHORS;
  ball(m, 0, 0.56, kidDome.center[2], 0.62, 0.08, 0.62, rim, 36, 8);
  ball(m, 0, 0.52, petDome.center[2], 0.46, 0.07, 0.46, rim, 32, 8);
}

/** The explorer's big head has to fit under the dome with any hat on. */
const KID_SIZE = 0.84;
function sized(m: MeshBuilder, k: number): MeshBuilder {
  return { ...m, positions: m.positions.map(v => v * k) };
}

/** The whole crew in rocket space: nose toward +Z, crew sitting on top (+Y). */
export function buildCrewMesh(equipped: AvatarEquipped, petId: string | null): MeshBuilder {
  const m = createBuilder();
  rocket(m);
  smoothNormals(m, 0, 0.75);
  const seat = (center: Vec3): Vec3 => [0, 0.55, center[2]];
  const kidSeat = seat(CREW_ANCHORS.kidDome.center), petSeat = seat(CREW_ANCHORS.petDome.center);
  append(m, sized(buildKid(equipped, { bothArms: true }), KID_SIZE), kidSeat);
  append(m, sized(buildEyes('kid'), KID_SIZE), kidSeat);
  const pet = buildPet(petId);
  if (pet) {
    append(m, pet, petSeat);
    append(m, buildEyes(petId!), petSeat);
  }
  return m;
}
