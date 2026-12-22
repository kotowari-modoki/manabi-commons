// ABOUTME: Runs the space trip window: the child's avatar and pet fly a rocket through a WebGL solar system,
// ABOUTME: move the Moon to see its phases from Earth, and speed up a winter night sky, and look at the sun and moon of any day.
import { buildAvatarSvg } from './ai-zemi-avatar';
import { renderAvatarPicture } from './ai-zemi-avatar-scene';
import { parseRuby } from './ai-zemi-map-skills';
import { CREW_ANCHORS, buildCrewMesh, type CrewEquipped } from './ai-zemi-space-crew';
import {
  RING_LOCAL, createSpaceRenderer, type BodyKind, type LineHandle, type MeshHandle, type PointHandle, type SpaceRenderer,
} from './ai-zemi-space-gl';
import {
  add, bezierFlight, cross, distance, flightDuration, lookAt, multiply, normalize, orient, perspective, placement,
  projectToScreen, rayToPlaneY, scale, screenRay, smootherstep, sub, type Camera, type Mat4, type Vec3,
} from './ai-zemi-space-math';
import {
  CLOCK_RANGE, COMET_FACTS, CONSTELLATIONS, GALACTIC_TO_EQUATORIAL, KIND_LABEL, MOON_TARGETS, OBSERVER_LAT,
  PLANETS, PLANET_QUIZ, PLANET_VISITS_TO_CLEAR, STARS, SUN_DIAMETER_VS_EARTH, SUN_FACTS, SUN_SIDE_CHOICES,
  clockLabel, clockToLst, cometState, equatorialVector, moonCleared, moonPhase, moonPosition, normalizeDeg,
  orbitSpeed, planetsCleared, skyRotation, starsCleared, sunSideAsSeen, toSky, type MoonTarget, type Planet,
  type StarsProgress,
} from './ai-zemi-space-model';
import { createSkyPane, type SkyMoment } from './ai-zemi-space-sky';
import { hourInJapan, moonAngle, siderealHours, todayInJapan } from './ai-zemi-sky-almanac';
import { paintMoonStill, paintPlanetsStill, paintSkyStill, paintStarsStill } from './ai-zemi-space-still';

export type SpaceActivity = 'moon-phase' | 'stars' | 'planets';

export interface SpaceTripDeps {
  getCrew: () => { equipped: CrewEquipped; petId: string | null };
  isCleared: (activity: SpaceActivity) => boolean;
  record: (activity: SpaceActivity) => boolean;
}

type Mode = 'planets' | 'moon' | 'stars' | 'sky';
type Dest = Planet['id'] | 'sun' | 'comet';

const POPUP_NAME = 'az-space-trip';
const POPUP_FEATURES = 'popup=yes,width=1180,height=780';
const MOON_ORBIT = 6;
const MOON_RADIUS = 0.27;
const SUN_RADIUS = 5;

/** Opens the space trip in a named popup; when popups are blocked, the link's own target opens a tab. */
export function initSpaceTripPopout(): void {
  document.querySelectorAll<HTMLAnchorElement>('[data-az-space-popout]').forEach((link) => {
    if (link.dataset.azBound === 'true') return;
    link.dataset.azBound = 'true';
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      const win = window.open(link.href, POPUP_NAME, POPUP_FEATURES);
      if (!win) return;
      event.preventDefault();
      win.focus();
    });
  });
}

/** Fills an element with text whose {漢字|よみ} parts become <ruby>. */
function setRich(el: HTMLElement, text: string): void {
  el.textContent = '';
  for (const part of parseRuby(text)) {
    if (typeof part === 'string') el.append(part);
    else {
      const ruby = document.createElement('ruby');
      const rt = document.createElement('rt');
      rt.textContent = part.rt;
      ruby.append(part.base, rt);
      el.append(ruby);
    }
  }
}

function rich<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  setRich(el, text);
  return el;
}

/** Plain text (for buttons, labels and aria) from {漢字|よみ} markup. */
const plain = (text: string) => text.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1');

function button(text: string, onClick: () => void, className = 'az-reset-btn'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = plain(text);
  b.addEventListener('click', onClick);
  return b;
}

function mat3To4(m: number[]): Mat4 {
  return new Float32Array([m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1]);
}

// ---------- Star field data ----------

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function starTemperatureColor(t: number): Vec3 {
  // 0 = blue-white, 1 = orange
  return [0.75 + 0.25 * t, 0.82 + 0.05 * (1 - Math.abs(t - 0.5) * 2) - 0.1 * t, 1 - 0.45 * t];
}

function buildStarData(): { stars: Float32Array; starCount: number; milky: Float32Array; milkyCount: number } {
  const rnd = seeded(20261221);
  const stars: number[] = [];
  for (const s of STARS) {
    const size = Math.max(2.4, Math.min(9.5, 6.4 - s.mag * 1.7));
    stars.push(...equatorialVector(s.ra, s.dec), ...s.rgb.map((c) => c * 1.25), size, rnd());
  }
  for (let i = 0; i < 2400; i += 1) {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    const bright = 0.25 + 0.75 * Math.pow(rnd(), 3);
    const col = starTemperatureColor(Math.pow(rnd(), 1.5)).map((c) => c * bright) as Vec3;
    stars.push(r * Math.cos(a), r * Math.sin(a), z, ...col, 1.1 + 1.9 * Math.pow(rnd(), 4), rnd());
  }
  const milky: number[] = [];
  const g = GALACTIC_TO_EQUATORIAL;
  for (let i = 0; i < 7000; i += 1) {
    const l = rnd() * Math.PI * 2;
    const bulge = Math.exp(-Math.pow(Math.atan2(Math.sin(l), Math.cos(l)) / 0.6, 2));
    const spread = 0.07 + 0.09 * bulge;
    // Box-Muller for a soft band.
    const b = Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd()) * spread;
    const lane = 0.5 + 0.5 * Math.sin(l * 3.1 + Math.sin(l * 7.3) * 1.5);
    if (Math.abs(b) < 0.03 && lane > 0.55 && rnd() < 0.7) continue;
    const v: Vec3 = [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)];
    const e: Vec3 = [
      g[0] * v[0] + g[3] * v[1] + g[6] * v[2],
      g[1] * v[0] + g[4] * v[1] + g[7] * v[2],
      g[2] * v[0] + g[5] * v[1] + g[8] * v[2],
    ];
    const k = (0.1 + 0.16 * rnd()) * (1 + bulge * 0.8);
    milky.push(...e, 0.62 * k, 0.66 * k, 0.85 * k, 1.4 + 1.8 * rnd(), rnd());
  }
  return { stars: new Float32Array(stars), starCount: stars.length / 8, milky: new Float32Array(milky), milkyCount: milky.length / 8 };
}

// ---------- Ground scene for the night sky ----------

function buildGround() {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const push = (p: Vec3, n: Vec3, c: Vec3) => { positions.push(...p); normals.push(...n); colors.push(...c); };
  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, col: Vec3) => {
    push(a, n, col); push(b, n, col); push(c, n, col);
    push(a, n, col); push(c, n, col); push(d, n, col);
  };
  const y = -1.7;
  const ground: Vec3 = [0.07, 0.1, 0.09];
  const R = 140;
  for (let i = 0; i < 48; i += 1) {
    const a0 = (i / 48) * Math.PI * 2;
    const a1 = ((i + 1) / 48) * Math.PI * 2;
    push([0, y, 0], [0, 1, 0], ground);
    push([R * Math.cos(a1), y, R * Math.sin(a1)], [0, 1, 0], ground);
    push([R * Math.cos(a0), y, R * Math.sin(a0)], [0, 1, 0], ground);
  }
  const boxAt = (cx: number, cz: number, w: number, h: number, d: number, col: Vec3, roof?: Vec3) => {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y0 = y, y1 = y + h;
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col);
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col);
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col);
    if (roof) {
      const top = y1 + h * 0.45;
      const n1 = normalize([0, d / 2, h * 0.45]);
      const n2 = normalize([0, d / 2, -h * 0.45]);
      quad([x0 - 0.2, y1, z1 + 0.2], [x1 + 0.2, y1, z1 + 0.2], [x1 + 0.2, top, cz], [x0 - 0.2, top, cz], n1, roof);
      quad([x1 + 0.2, y1, z0 - 0.2], [x0 - 0.2, y1, z0 - 0.2], [x0 - 0.2, top, cz], [x1 + 0.2, top, cz], n2, roof);
      // Gable ends
      push([x0 - 0.2, y1, z1 + 0.2], [-1, 0, 0], col); push([x0 - 0.2, top, cz], [-1, 0, 0], col); push([x0 - 0.2, y1, z0 - 0.2], [-1, 0, 0], col);
      push([x1 + 0.2, y1, z0 - 0.2], [1, 0, 0], col); push([x1 + 0.2, top, cz], [1, 0, 0], col); push([x1 + 0.2, y1, z1 + 0.2], [1, 0, 0], col);
    } else {
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col);
    }
  };
  const tree = (cx: number, cz: number, h: number) => {
    boxAt(cx, cz, 0.35, h * 0.35, 0.35, [0.12, 0.08, 0.06]);
    const sides = 7;
    const base = y + h * 0.3;
    for (let i = 0; i < sides; i += 1) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      const r = h * 0.32;
      const p0: Vec3 = [cx + r * Math.cos(a0), base, cz + r * Math.sin(a0)];
      const p1: Vec3 = [cx + r * Math.cos(a1), base, cz + r * Math.sin(a1)];
      const tip: Vec3 = [cx, y + h, cz];
      const n = normalize(cross(sub(p1, p0), sub(tip, p0)));
      const out = normalize([Math.cos((a0 + a1) / 2), 0.4, Math.sin((a0 + a1) / 2)]);
      const nn = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? scale(n, -1) : n;
      push(p0, nn, [0.06, 0.16, 0.1]); push(tip, nn, [0.06, 0.16, 0.1]); push(p1, nn, [0.06, 0.16, 0.1]);
    }
  };
  const wall: Vec3 = [0.2, 0.2, 0.26];
  const roof: Vec3 = [0.22, 0.12, 0.12];
  const windowCol: Vec3 = [1.6, 1.25, 0.55];
  // Landmarks on the south side (+z) and the north side (-z).
  for (const side of [1, -1]) {
    boxAt(-9, side * 26, 6, 4, 5, wall, roof);
    boxAt(7, side * 30, 7, 5, 5, [0.17, 0.19, 0.24], roof);
    boxAt(-9 + 1.2, side * (26 - 2.55), 1.0, 1.0, 0.05, windowCol);
    boxAt(7 - 1.8, side * (30 - 2.55), 1.0, 1.1, 0.05, windowCol);
    tree(-2, side * 24, 7);
    tree(17, side * 28, 9);
    tree(-20, side * 31, 8);
    // A tall pole with a lamp on the south side only, as a third landmark.
    if (side === 1) boxAt(1.5, 20, 0.25, 6, 0.25, [0.25, 0.25, 0.28]);
  }
  return { positions, normals, colors };
}

// ---------- Main ----------

export function initSpaceTrip(deps: SpaceTripDeps): void {
  const root = document.querySelector<HTMLElement>('[data-az-space]');
  if (!root || root.dataset.azBound === 'true') return;
  root.dataset.azBound = 'true';

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const crew = deps.getCrew();
  const portrait = root.querySelector<HTMLElement>('[data-az-space-crew]')!;
  if (!renderAvatarPicture(portrait, { ...crew, theme: 'space' })) portrait.innerHTML = buildAvatarSvg(crew.equipped, crew.petId);

  const close = root.querySelector<HTMLButtonElement>('[data-az-space-close]');
  if (close && window.opener) {
    close.hidden = false;
    close.addEventListener('click', () => window.close());
  }

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const view = $('[data-az-space-view]');
  let canvas = $<HTMLCanvasElement>('[data-az-space-canvas]');
  const labelLayer = $('[data-az-space-labels]');
  const inset = $('[data-az-space-inset]');
  const insetPhase = $('[data-az-space-inset-phase]');
  const hint = $('[data-az-space-hint]');
  const live = $('[data-az-space-live]');

  // ---------- state ----------
  let mode: Mode = 'planets';
  const cleared: Record<SpaceActivity, boolean> = {
    planets: deps.isCleared('planets'), 'moon-phase': deps.isCleared('moon-phase'), stars: deps.isCleared('stars'),
  };
  const planets = {
    at: 'earth' as Dest, visited: new Set<string>(), lineup: false, quizIndex: 0, quizCorrect: 0, flights: 0,
  };
  const moon = { theta: 45, done: new Set<string>(), asking: null as MoonTarget | null };
  const stars: StarsProgress & { view: 'south' | 'north'; playing: boolean } = {
    view: 'south', clock: 19, playing: false, recordedAt: null, shapeAnswer: null, stillAnswer: null,
  };
  let simTime = 0;
  let cometPhase = 0.62;

  // Cameras: an orbit camera for space, and a look-around camera on the ground.
  const orbit = { yaw: 0.6, pitch: 0.32, zoom: 1 };
  const moonCam = { yaw: 0.0, pitch: 1.0, zoom: 1 };
  const groundCam = { yaw: 0, pitch: 0, zoom: 1 };
  const lineupCam = { yaw: 0, pitch: 0.12, zoom: 1 };

  const say = (text: string) => { setRich(live, text); };

  // ---------- renderer ----------
  let renderer: SpaceRenderer | null = createSpaceRenderer(canvas);
  let still = !renderer;
  let crewMesh: MeshHandle | null = null;
  let groundMesh: MeshHandle | null = null;
  let starsHandle: PointHandle | null = null;
  let milkyHandle: PointHandle | null = null;
  let orbitLines: LineHandle | null = null;
  let unitLine: LineHandle | null = null;
  let moonOrbitLine: LineHandle | null = null;
  let sunRays: LineHandle | null = null;
  let dayCircle: LineHandle | null = null;
  const constellationLines = new Map<string, LineHandle>();
  let beltHandle: PointHandle | null = null;
  let exhaustHandle: PointHandle | null = null;

  function setupScene(r: SpaceRenderer) {
    crewMesh = r.uploadMesh(buildCrewMesh(crew.equipped, crew.petId));
    groundMesh = r.uploadMesh(buildGround());
    const sky = buildStarData();
    starsHandle = r.uploadStars({ data: sky.stars, count: sky.starCount });
    milkyHandle = r.uploadStars({ data: sky.milky, count: sky.milkyCount });
    const circle = (radius: number, segs = 160) => {
      const out: number[] = [];
      for (let i = 0; i < segs; i += 1) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        out.push(radius * Math.cos(a0), 0, -radius * Math.sin(a0), radius * Math.cos(a1), 0, -radius * Math.sin(a1));
      }
      return out;
    };
    orbitLines = r.uploadLines(PLANETS.flatMap((p) => circle(p.orbit)));
    const moonCircle = circle(MOON_ORBIT, 120);
    moonOrbitLine = r.uploadLines(moonCircle, moonCircle.map((_, i) => Math.floor(i / 3) % 2 === 0 ? 0 : 0.6).filter((_, i) => i % 3 === 0));
    unitLine = r.uploadLines([0, 0, 0, 1, 0, 0], [0, 1]);
    const rays: number[] = [];
    const rayDash: number[] = [];
    for (const z of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) {
      for (const yy of [-0.9]) {
        rays.push(0, yy, z, -16.5, yy, z);
        rayDash.push(0, 16.5);
      }
    }
    sunRays = r.uploadLines(rays, rayDash);
    for (const c of CONSTELLATIONS) {
      const pos: number[] = [];
      const dash: number[] = [];
      for (const [a, b] of c.lines) {
        const sa = STARS.find((s) => s.id === a)!;
        const sb = STARS.find((s) => s.id === b)!;
        const va = equatorialVector(sa.ra, sa.dec);
        const vb = equatorialVector(sb.ra, sb.dec);
        pos.push(...va, ...vb);
        dash.push(0, (Math.acos(Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]))) * 180) / Math.PI);
      }
      constellationLines.set(c.id, r.uploadLines(pos, dash));
    }
    // The sun's daily circle: a ring around the pole, moved along the axis and resized for each day.
    const ring: number[] = [];
    for (let i = 0; i < 180; i += 1) for (const a of [i, i + 1]) ring.push(Math.cos((a * Math.PI) / 90), Math.sin((a * Math.PI) / 90), 0);
    dayCircle = r.uploadLines(ring, ring.filter((_, i) => i % 3 === 0).map((_, i) => Math.ceil(i / 2) * 2));
    const rnd = seeded(77);
    const belt: number[] = [];
    for (let i = 0; i < 900; i += 1) {
      const a = rnd() * Math.PI * 2;
      const rad = 22.3 + rnd() * 2.6;
      const shade = 0.45 + rnd() * 0.35;
      belt.push(rad * Math.cos(a), (rnd() - 0.5) * 0.6, -rad * Math.sin(a), 0.62 * shade, 0.55 * shade, 0.48 * shade, 1, 0.07 + rnd() * 0.08);
    }
    beltHandle = r.uploadPoints(new Float32Array(belt));
    exhaustHandle = r.uploadPoints(new Float32Array(0), true);
  }

  if (renderer) {
    try {
      setupScene(renderer);
    } catch (err) {
      console.warn('[space-trip] scene setup failed', err);
      renderer = null;
      still = true;
    }
  }

  // ---------- solar system positions ----------
  const START_ANGLE: Record<Planet['id'], number> = {
    mercury: 0.4, venus: 2.1, earth: 5.3, mars: 3.4, jupiter: 1.15, saturn: 4.4, uranus: 2.75, neptune: 0.95,
  };
  const planetById = (id: string) => PLANETS.find((p) => p.id === id);

  function bodyPos(id: Dest, t: number): Vec3 {
    if (id === 'sun') return [0, 0, 0];
    if (id === 'comet') return cometState(cometPhase).pos;
    const p = planetById(id)!;
    const a = START_ANGLE[p.id] + t * orbitSpeed(p.au);
    return [p.orbit * Math.cos(a), 0, -p.orbit * Math.sin(a)];
  }
  const bodyRadius = (id: Dest) => (id === 'sun' ? SUN_RADIUS : id === 'comet' ? 0.35 : planetById(id)!.radius);

  /** Where the rocket waits at a stop: on the day side, a little above, beside the body. */
  /** Direction from a body toward the Sun, turned about the vertical by turn radians. */
  function sunSide(id: Dest, t: number, turn: number): Vec3 {
    const c = bodyPos(id, t);
    const side: Vec3 = id === 'sun' ? [0.3, 0, 1] : normalize(scale(c, -1));
    return normalize([side[0] * Math.cos(turn) - side[2] * Math.sin(turn), 0, side[0] * Math.sin(turn) + side[2] * Math.cos(turn)]);
  }

  function parkedPose(id: Dest, t: number): { pos: Vec3; dir: Vec3 } {
    const c = bodyPos(id, t);
    const r = bodyRadius(id);
    const side = sunSide(id, t, 0.85);
    const pos = add(add(c, scale(side, r * 1.55 + 2.0)), [0, r * 0.35 + 0.5, 0]);
    const dir = normalize(cross([0, 1, 0], side));
    return { pos, dir };
  }

  // ---------- rocket flight ----------
  let flight: null | {
    from: Dest; to: Dest; start: number; dur: number; path: ReturnType<typeof bezierFlight>; startCam: Camera;
  } = null;
  let rocketPose = parkedPose('earth', 0);

  function flyTo(dest: Dest) {
    if (flight || dest === planets.at) {
      if (dest === planets.at) arrive(dest, false);
      return;
    }
    if (planets.lineup) setLineup(false);
    const from = rocketPose.pos;
    const est = flightDuration(distance(from, parkedPose(dest, simTime).pos), reduced);
    const to = parkedPose(dest, simTime + est).pos;
    const d = distance(from, to);
    planets.flights += 1;
    const name = destName(dest);
    if (est === 0) {
      planets.at = dest;
      rocketPose = parkedPose(dest, simTime);
      aimOrbitCamera(dest);
      arrive(dest, true);
      return;
    }
    const startCam = currentCamera();
    aimOrbitCamera(dest, simTime + est);
    flight = {
      from: planets.at, to: dest, start: performance.now(), dur: est * 1000,
      path: bezierFlight(from, to, Math.min(8, d * 0.18)), startCam,
    };
    say(planets.flights === 1
      ? `${name}へ出発！ 宇宙には音を伝える空気がないので、エンジンの音は外には聞こえないよ。`
      : `${name}へ出発！`);
    renderDestinations();
    invalidate();
  }

  /** Looks at a stop mostly from its day side; Earth a little more from the side to show city lights. */
  function aimOrbitCamera(dest: Dest, t = simTime) {
    const off = sunSide(dest, t, dest === 'earth' ? 1.25 : dest === 'sun' ? 1.2 : 0.4);
    orbit.yaw = Math.atan2(off[0], off[2]);
    orbit.pitch = 0.3;
    orbit.zoom = 1;
  }

  function orbitCamera(dest: Dest, t: number): Camera {
    const c = bodyPos(dest, t);
    const r = bodyRadius(dest);
    const pose = flight ? rocketPose : parkedPose(dest, t);
    const target = add(scale(c, 0.6), scale(pose.pos, 0.4));
    const dist = (r * 3.4 + 6) * orbit.zoom;
    const eye: Vec3 = [
      target[0] + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * dist,
      target[1] + Math.sin(orbit.pitch) * dist,
      target[2] + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * dist,
    ];
    return { eye, target, up: [0, 1, 0], fovY: 0.9 };
  }

  function arrive(dest: Dest, announce: boolean) {
    planets.at = dest;
    const planet = planetById(dest);
    if (planet) planets.visited.add(planet.id);
    renderDestinations();
    renderCard();
    renderVisits();
    if (announce) {
      const p = planetById(dest);
      say(p ? `${p.name}に着いたよ。${KIND_LABEL[p.kind]}だよ。` : `${destName(dest)}に着いたよ。`);
    }
    invalidate();
  }

  const destName = (d: Dest) => (d === 'sun' ? '太陽' : d === 'comet' ? 'すい星' : planetById(d)!.name);

  // ---------- exhaust particles ----------
  const MAX_PARTICLES = 180;
  const particles: Array<{ p: Vec3; v: Vec3; age: number; life: number }> = [];
  const particleData = new Float32Array(MAX_PARTICLES * 8);

  function stepParticles(dt: number, model: Mat4, dir: Vec3, rate: number) {
    const nozzle = CREW_ANCHORS.nozzle;
    const world: Vec3 = [
      model[0] * nozzle[0] + model[4] * nozzle[1] + model[8] * nozzle[2] + model[12],
      model[1] * nozzle[0] + model[5] * nozzle[1] + model[9] * nozzle[2] + model[13],
      model[2] * nozzle[0] + model[6] * nozzle[1] + model[10] * nozzle[2] + model[14],
    ];
    const sizeK = Math.hypot(model[0], model[1], model[2]);
    let emit = rate * dt;
    while (emit > 0 && particles.length < MAX_PARTICLES) {
      if (emit < 1 && Math.random() > emit) break;
      emit -= 1;
      const j: Vec3 = [(Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6];
      particles.push({ p: [...world] as Vec3, v: scale(add(scale(dir, -3.2), j), sizeK), age: 0, life: 0.45 + Math.random() * 0.35 });
    }
    let n = 0;
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const q = particles[i];
      q.age += dt;
      if (q.age > q.life) { particles.splice(i, 1); continue; }
      q.p = add(q.p, scale(q.v, dt));
    }
    for (const q of particles) {
      const k = q.age / q.life;
      const col: Vec3 = k < 0.25 ? [1, 0.95, 0.75] : k < 0.6 ? [1, 0.6, 0.2] : [0.8, 0.25, 0.15];
      particleData.set([...q.p, ...col, 0.9 * (1 - k), (0.25 + k * 0.6) * sizeK], n * 8);
      n += 1;
    }
    if (renderer && exhaustHandle) renderer.uploadPoints(particleData.subarray(0, n * 8), true, exhaustHandle);
  }

  // ---------- comet tails ----------
  function cometRibbons(cam: Camera): { ion: Float32Array; dust: Float32Array } {
    const c = cometState(cometPhase);
    const ahead = cometState(cometPhase + 0.002).pos;
    const vel = normalize(sub(ahead, c.pos));
    const build = (curve: number, widthEnd: number, lengthK: number) => {
      const segs = 20;
      const out: number[] = [];
      const pts: Vec3[] = [];
      for (let i = 0; i <= segs; i += 1) {
        const s = i / segs;
        const d = normalize(add(c.tail, scale(vel, -curve * s)));
        pts.push(add(c.pos, scale(d, c.tailLength * lengthK * s)));
      }
      for (let i = 0; i < segs; i += 1) {
        const s0 = i / segs, s1 = (i + 1) / segs;
        const p0 = pts[i], p1 = pts[i + 1];
        const along = normalize(sub(p1, p0));
        const side0 = normalize(cross(along, sub(cam.eye, p0)));
        const w0 = 0.15 + widthEnd * s0, w1 = 0.15 + widthEnd * s1;
        const a = add(p0, scale(side0, w0)), b = add(p0, scale(side0, -w0));
        const cc = add(p1, scale(side0, w1)), dd = add(p1, scale(side0, -w1));
        out.push(...a, s0, 1, ...b, s0, -1, ...cc, s1, 1, ...b, s0, -1, ...dd, s1, -1, ...cc, s1, 1);
      }
      return new Float32Array(out);
    };
    return { ion: build(0.05, 0.6, 1), dust: build(0.9, 1.8, 0.75) };
  }

  // ---------- cameras per mode ----------
  function viewportSize(): { w: number; h: number } {
    return { w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) };
  }

  /** The Moon scene's Sun sits closer on narrow screens so it stays in view. */
  function moonLayout() {
    const { w, h } = viewportSize();
    const free = (w / h) * (1 - panelShift);
    return free < 1.1 ? { sunX: 10.5, sunR: 1.3 } : { sunX: 16, sunR: 1.8 };
  }

  function lineupLayout() {
    const unit = 0.5;
    let x = 1.6;
    return PLANETS.map((p) => {
      const r = p.diameter * unit;
      const half = p.id === 'saturn' ? r * RING_LOCAL.outer : r;
      const cx = x + half;
      x = cx + half + 1.2;
      return { p, x: cx, r };
    });
  }
  const LINEUP_SUN_R = SUN_DIAMETER_VS_EARTH * 0.5;

  function currentCamera(): Camera {
    const { w, h } = viewportSize();
    const aspect = w / h;
    const free = aspect * (1 - panelShift);
    if (mode === 'moon') {
      // Fit the Moon's orbit and the Sun into the uncovered part of the view.
      const { sunX, sunR } = moonLayout();
      const fovY = 0.85;
      const left = -MOON_ORBIT - 1.2, right = sunX + sunR + 0.8;
      const halfW = (right - left) / 2;
      const hHalf = Math.atan(Math.tan(fovY / 2) * free);
      const dist = Math.max(halfW / Math.tan(hHalf), 7.6 / Math.tan(fovY / 2)) * 1.02 * moonCam.zoom;
      const target: Vec3 = [(left + right) / 2, 0, 0];
      return {
        eye: [target[0] + Math.sin(moonCam.yaw) * Math.cos(moonCam.pitch) * dist, Math.sin(moonCam.pitch) * dist,
          target[2] + Math.cos(moonCam.yaw) * Math.cos(moonCam.pitch) * dist],
        target, up: [0, 1, 0], fovY,
      };
    }
    if (mode === 'sky') {
      // Turns most of the way towards the sun, or the moon at night, and keeps the horizon in view.
      const fovY = Math.min(1.75, Math.max(1.5, 2 * Math.atan(Math.tan(0.66) / Math.min(1, free)))) * groundCam.zoom;
      const pitch = Math.max(0.1, Math.min(1.4, Math.max(fovY / 2 - 0.12, skyAim.alt - 0.55) + groundCam.pitch));
      const az = skyAim.az + groundCam.yaw;
      return { eye: [0, 0, 0], target: [Math.sin(az) * Math.cos(pitch), Math.sin(pitch), Math.cos(az) * Math.cos(pitch)], up: [0, 1, 0], fovY };
    }
    if (mode === 'stars') {
      const fovY = Math.min(1.75, Math.max(1.42, 2 * Math.atan(Math.tan(0.62) / Math.min(1, free)))) * groundCam.zoom;
      // Keep the houses and trees on the horizon in view at the bottom.
      const pitch = Math.max(0.1, Math.min(1.4, Math.max(0.55, fovY / 2 - 0.1) + groundCam.pitch));
      // Facing south the view leans a little east, where Orion is on winter evenings.
      const az = (stars.view === 'south' ? 0.45 : Math.PI) + groundCam.yaw;
      const dir: Vec3 = [Math.sin(az) * Math.cos(pitch), Math.sin(pitch), Math.cos(az) * Math.cos(pitch)];
      return { eye: [0, 0, 0], target: dir, up: [0, 1, 0], fovY };
    }
    if (planets.lineup) {
      const row = lineupLayout();
      const end = row[row.length - 1];
      const left = -2.5, right = end.x + end.r + 0.5;
      const fovY = 0.8;
      const hHalf = Math.atan(Math.tan(fovY / 2) * free);
      const dist = Math.max((right - left) / 2 / Math.tan(hHalf), 7 / Math.tan(fovY / 2)) * 1.04 * lineupCam.zoom;
      const target: Vec3 = [(left + right) / 2, 0, 0];
      return {
        eye: [target[0] + Math.sin(lineupCam.yaw) * Math.cos(lineupCam.pitch) * dist, Math.sin(lineupCam.pitch) * dist,
          Math.cos(lineupCam.yaw) * Math.cos(lineupCam.pitch) * dist],
        target, up: [0, 1, 0], fovY,
      };
    }
    if (flight) {
      const k = Math.min(1, (performance.now() - flight.start) / flight.dur);
      const chase: Camera = {
        eye: add(add(rocketPose.pos, scale(rocketPose.dir, -7.5)), [0, 2.6, 0]),
        target: add(rocketPose.pos, scale(rocketPose.dir, 3)), up: [0, 1, 0], fovY: 0.95,
      };
      const settle = orbitCamera(flight.to, simTime);
      const wgt = smootherstep((k - 0.62) / 0.38);
      const wStart = 1 - smootherstep(k / 0.25);
      const startCam = flight.startCam;
      const mix = (a: Vec3, b: Vec3, t: number) => add(scale(a, 1 - t), scale(b, t));
      const eye0 = mix(chase.eye, startCam.eye, wStart);
      const target0 = mix(chase.target, startCam.target, wStart);
      return {
        eye: mix(eye0, settle.eye, wgt),
        target: mix(target0, settle.target, wgt),
        up: [0, 1, 0], fovY: 0.95 - 0.05 * wgt,
      };
    }
    return orbitCamera(planets.at, simTime);
  }

  // Where the 今日の空 camera looks: radians from south, east positive, and height.
  const skyAim = { az: 0, alt: 0.5 };
  function aimSky(ease: number) {
    const { sun, moon: m } = skyPane.moment();
    const at = sun.alt > -8 ? sun : m.alt > 0 ? m : null;
    const az = at ? Math.max(-2.2, Math.min(2.2, ((180 - at.az) * Math.PI) / 180 * 0.8)) : 0;
    skyAim.az += (az - skyAim.az) * ease;
    skyAim.alt += (((at?.alt ?? 30) * Math.PI) / 180 - skyAim.alt) * ease;
  }

  /** Share of the view's width covered by the side panel on wide screens (it floats over the 3D view). */
  let panelShift = 0;
  const panelEl = root.querySelector<HTMLElement>('.az-space-panel')!;
  const wideQuery = window.matchMedia('(min-width: 900px)');
  function measurePanel() {
    panelShift = wideQuery.matches ? Math.min(0.5, (panelEl.offsetWidth + 20) / Math.max(1, view.clientWidth)) : 0;
  }

  function matrices(cam: Camera, aspect: number, shift = panelShift) {
    const far = (mode === 'planets' && planets.lineup) || mode === 'moon' ? 200 : 400;
    const near = mode === 'stars' || mode === 'sky' ? 0.1 : planets.lineup && mode === 'planets' ? 0.5 : 0.08;
    const proj = perspective(cam.fovY, aspect, near, far);
    // Move the picture left so the look-at point sits in the middle of the uncovered part.
    proj[8] = shift;
    const viewM = lookAt(cam.eye, cam.target, cam.up);
    return { proj, view: viewM, vp: multiply(proj, viewM) };
  }

  // ---------- HTML labels over the 3D view ----------
  const labels = new Map<string, HTMLElement>();
  const usedLabels = new Set<string>();
  function label(id: string, text: string, onClick?: () => void, className = ''): HTMLElement {
    let el = labels.get(id);
    if (!el) {
      el = onClick ? document.createElement('button') : document.createElement('span');
      if (el instanceof HTMLButtonElement) {
        el.type = 'button';
        el.tabIndex = -1;
        el.addEventListener('click', onClick!);
      }
      el.setAttribute('aria-hidden', 'true');
      el.className = `az-space-label ${className}`.trim();
      el.textContent = plain(text);
      labelLayer.append(el);
      labels.set(id, el);
    }
    return el;
  }
  function placeLabel(id: string, text: string, vp: Mat4, world: Vec3, opts: { onClick?: () => void; className?: string; dy?: number } = {}) {
    const p = projectToScreen(vp, world);
    if (!p || Math.abs(p[0]) > 1.05 || Math.abs(p[1]) > 1.05 || p[2] > 1) return;
    const { w, h } = viewportSize();
    const el = label(id, text, opts.onClick, opts.className);
    const x = Math.round(((p[0] + 1) / 2) * w);
    const y = Math.round(((1 - p[1]) / 2) * h + (opts.dy ?? 0));
    const key = `${x},${y}`;
    if (el.dataset.pos !== key) {
      el.dataset.pos = key;
      el.style.transform = `translate(${x}px, ${y}px) translate(${el.classList.contains('az-space-label--start') ? '0' : '-50%'}, -50%)`;
    }
    el.hidden = false;
    usedLabels.add(id);
  }
  function finishLabels() {
    labels.forEach((el, id) => { if (!usedLabels.has(id)) el.hidden = true; });
    usedLabels.clear();
  }

  // ---------- drawing ----------
  let pixelScale = Math.min(window.devicePixelRatio || 1, 1.75);
  const frameTimes: number[] = [];
  const crewLight = (sunDir: Vec3) => ({ dir: sunDir, color: [1.05, 1.0, 0.92] as Vec3, ambient: [0.2, 0.22, 0.3] as Vec3, rim: [0.25, 0.35, 0.6] as Vec3 });
  const SKY_FIXED = mat3To4(skyRotation(3.2, 52));

  function drawFrame(now: number) {
    const r = renderer!;
    measurePanel();
    const { w: cssW, h: cssH } = viewportSize();
    const { w, h } = r.resize(pixelScale);
    r.viewport();
    const cam = currentCamera();
    const aspect = cssW / cssH;
    const { view: viewM, vp } = matrices(cam, aspect);
    const t = simTime;
    r.setCamera(vp, viewM, cam.eye, h, cam.fovY);
    const starPx = Math.min(1.6, pixelScale);

    if (mode === 'stars') {
      r.clear([0.01, 0.015, 0.04]);
      r.drawSkyGradient([0.09, 0.11, 0.2], [0.005, 0.008, 0.03]);
      const sky = mat3To4(skyRotation(clockToLst(stars.clock), OBSERVER_LAT));
      r.drawStars(milkyHandle!, sky, now * 0.001, 0.4, 0, starPx);
      r.drawStars(starsHandle!, sky, now * 0.001, 1.15, reduced ? 0 : 0.18, starPx);
      for (const c of CONSTELLATIONS) {
        const handle = constellationLines.get(c.id)!;
        const color: [number, number, number, number] = c.dashed ? [0.85, 0.9, 1, 0.32] : [0.55, 0.75, 1, 0.6];
        r.drawLines(handle, sky, color, c.dashed ? 2.5 : 0, true);
        if (stars.recordedAt !== null && !c.dashed) {
          r.drawLines(handle, mat3To4(skyRotation(clockToLst(stars.recordedAt), OBSERVER_LAT)), [0.98, 0.57, 0.24, 0.85], 1.2, true);
        }
      }
      const moonlight = normalize([-0.3, 0.6, -0.5]);
      r.drawMesh(groundMesh!, placement([0, 0, 0], 1), { dir: moonlight, color: [0.25, 0.27, 0.35], ambient: [0.45, 0.5, 0.65], rim: [0.02, 0.03, 0.06] });
      // The landed rocket waits on the left of the view (east when facing south, west when facing north).
      const landed = placement([stars.view === 'south' ? 3.3 : -3.3, -1.3, stars.view === 'south' ? 7 : -7], 0.8,
        stars.view === 'south' ? -0.6 : 2.55);
      r.drawMesh(crewMesh!, landed, { dir: moonlight, color: [0.5, 0.52, 0.65], ambient: [0.3, 0.32, 0.45], rim: [0.15, 0.2, 0.4] });
      drawDomes(r, landed, moonlight);
      // Labels: stars, constellations, directions and the recorded time.
      const skyM = skyRotation(clockToLst(stars.clock), OBSERVER_LAT);
      const toWorld = (ra: number, dec: number): Vec3 => scale(toSky(equatorialVector(ra, dec), skyM), 100);
      for (const s of STARS) {
        if (!s.label) continue;
        placeLabel(`star-${s.id}`, s.name, vp, toWorld(s.ra, s.dec), { className: `az-space-label--star az-space-label--${s.id}`, dy: -16 });
      }
      for (const c of CONSTELLATIONS) {
        const a = STARS.find((s) => s.id === c.anchor)!;
        placeLabel(`con-${c.id}`, c.name, vp, toWorld(a.ra, a.dec), { className: 'az-space-label--con', dy: 22 });
      }
      for (const [id, text, v] of [['east', '東', [60, 0.4, 0]], ['west', '西', [-60, 0.4, 0]], ['south', '南', [0, 0.4, 60]], ['north', '北', [0, 0.4, -60]]] as Array<[string, string, Vec3]>) {
        placeLabel(`dir-${id}`, text, vp, v, { className: 'az-space-label--dir' });
      }
    } else if (mode === 'moon') {
      drawMoonScene(r, vp, viewM, cam, now, w, h, starPx);
    } else if (mode === 'sky') {
      drawSkyScene(r, vp, viewM, cam, now, w, h, starPx);
    } else {
      drawSolarScene(r, vp, cam, now, starPx);
    }
    r.present();
    finishLabels();
  }

  function drawDomes(r: SpaceRenderer, model: Mat4, sunDir: Vec3) {
    const domeAt = (c: Vec3, rad: number) => {
      const m = multiply(model, placement(c, rad));
      r.drawGlass(m, sunDir);
    };
    domeAt(CREW_ANCHORS.kidDome.center, CREW_ANCHORS.kidDome.radius);
    if (crew.petId) domeAt(CREW_ANCHORS.petDome.center, CREW_ANCHORS.petDome.radius);
  }

  function drawSolarScene(r: SpaceRenderer, vp: Mat4, cam: Camera, now: number, starPx: number) {
    const t = simTime;
    r.clear([0.0, 0.0, 0.012]);
    r.drawStars(milkyHandle!, SKY_FIXED, now * 0.001, 1, 0, starPx);
    r.drawStars(starsHandle!, SKY_FIXED, now * 0.001, 0.9, reduced ? 0 : 0.12, starPx);

    if (planets.lineup) {
      const sunC: Vec3 = [-LINEUP_SUN_R - 0.4, 0, 0];
      r.drawBody('sun', placement(sunC, LINEUP_SUN_R, t * 0.02), sunC, LINEUP_SUN_R, [1, 0, 0], t);
      const light = normalize([-1, 0.35, 0.9]);
      lineupLayout().forEach(({ p, x, r: rad }, index) => {
        const c: Vec3 = [x, 0, 0];
        const model = placement(c, rad, t * 0.2, (p.tilt * Math.PI) / 180);
        const ringN = normalize([-Math.sin((p.tilt * Math.PI) / 180), Math.cos((p.tilt * Math.PI) / 180), 0]);
        r.drawBody(p.id, model, c, rad, light, t, p.id === 'saturn' ? { normal: ringN, inner: rad * RING_LOCAL.inner, outer: rad * RING_LOCAL.outer } : undefined);
        if (p.id === 'earth') r.drawAtmosphere(model, light, [0.35, 0.6, 1], 1.08, 1.2);
        if (p.id === 'saturn') r.drawRing(model, c, rad, ringN, light);
        // The four small planets sit too close for one name each, so they share a label.
        if (p.kind !== 'rocky') placeLabel(`lineup-${p.id}`, p.name, vp, [x, -rad - 0.9, 0], { className: 'az-space-label--planet' });
        else if (index === 1) placeLabel('lineup-rocky', '水星・金星・地球・火星', vp, [x + 0.6, -2.2, 0], { className: 'az-space-label--planet' });
      });
      r.drawGlow(sunC, LINEUP_SUN_R * 1.18, [0.5, 0.3, 0.08], 0.6, t);
        placeLabel('lineup-sun', '← 太陽（ほんの一部）', vp, [0.4, 7.5, 0], { className: 'az-space-label--planet az-space-label--start' });
      return;
    }

    r.drawLines(orbitLines!, placement([0, 0, 0], 1), [0.45, 0.6, 0.95, 0.22], 0);
    // Sun
    r.drawBody('sun', placement([0, 0, 0], SUN_RADIUS, t * 0.03), [0, 0, 0], SUN_RADIUS, [0, 1, 0], t);
    // Planets
    for (const p of PLANETS) {
      const c = bodyPos(p.id, t);
      const sunDir = normalize(scale(c, -1));
      const tilt = (p.tilt * Math.PI) / 180;
      const model = placement(c, p.radius, t * (p.kind === 'rocky' ? 0.15 : 0.35), tilt);
      const ringN = normalize([-Math.sin(tilt), Math.cos(tilt), 0]);
      r.drawBody(p.id, model, c, p.radius, sunDir, t,
        p.id === 'saturn' ? { normal: ringN, inner: p.radius * RING_LOCAL.inner, outer: p.radius * RING_LOCAL.outer } : undefined);
      if (p.id === 'earth') {
        const mc = add(c, [2.1 * Math.cos(t * 0.35), 0.2, -2.1 * Math.sin(t * 0.35)]);
        r.drawBody('moon', placement(mc, 0.24, -t * 0.35), mc, 0.24, normalize(scale(mc, -1)), t);
      }
      if (p.id === 'saturn') r.drawRing(model, c, p.radius, ringN, sunDir);
      if (p.id === 'earth') r.drawAtmosphere(model, sunDir, [0.35, 0.6, 1], 1.07, 1.3);
      if (p.id === 'venus') r.drawAtmosphere(model, sunDir, [1, 0.85, 0.55], 1.06, 0.7);
      if (p.id === 'uranus' || p.id === 'neptune') r.drawAtmosphere(model, sunDir, [0.5, 0.75, 1], 1.05, 0.5);
      if (!flight) {
        placeLabel(`planet-${p.id}`, p.name, vp, add(c, [0, p.radius + 0.9, 0]), { onClick: () => flyTo(p.id), className: 'az-space-label--planet' });
      }
    }
    if (!flight) placeLabel('planet-sun', '太陽', vp, [0, SUN_RADIUS + 1.6, 0], { onClick: () => flyTo('sun'), className: 'az-space-label--planet' });
    // Asteroid belt
    r.drawPoints(beltHandle!, placement([0, 0, 0], 1, t * 0.01), 0.4, false);
    // Comet
    const cs = cometState(cometPhase);
    r.drawBody('comet', placement(cs.pos, 0.3, t), cs.pos, 0.3, normalize(scale(cs.pos, -1)), t);
    const tails = cometRibbons(cam);
    r.drawRibbon(tails.dust, [0.55, 0.5, 0.38], t);
    r.drawRibbon(tails.ion, [0.25, 0.45, 0.9], t);
    r.drawGlow(cs.pos, 0.9, [0.45, 0.6, 0.7], 0, t);
    if (!flight) placeLabel('planet-comet', 'すい星', vp, add(cs.pos, [0, 1.2, 0]), { onClick: () => flyTo('comet'), className: 'az-space-label--planet' });
    // Rocket and crew
    const model = orient(rocketPose.pos, rocketPose.dir, [0, 1, 0], 0.55);
    const toSun = normalize(scale(rocketPose.pos, -1));
    r.drawMesh(crewMesh!, model, crewLight(toSun));
    drawDomes(r, model, toSun);
    r.drawPoints(exhaustHandle!, placement([0, 0, 0], 1), 1, true);
    // Sun glow on top (additive, depth-tested against planets in front).
    r.drawGlow([0, 0, 0], SUN_RADIUS * 3.2, [1, 0.55, 0.18], 0.9, t);
    r.drawGlow([0, 0, 0], SUN_RADIUS * 1.6, [1, 0.8, 0.45], 0, t);
  }

  function drawMoonScene(r: SpaceRenderer, vp: Mat4, viewM: Mat4, cam: Camera, now: number, w: number, h: number, starPx: number) {
    const t = simTime;
    const sunDir: Vec3 = [1, 0, 0];
    r.clear([0, 0, 0.012]);
    r.drawStars(milkyHandle!, SKY_FIXED, now * 0.001, 1, 0, starPx);
    r.drawStars(starsHandle!, SKY_FIXED, now * 0.001, 0.9, 0, starPx);
    const earthModel = placement([0, 0, 0], 1, t * 0.25 + 2.5);
    r.drawBody('earth', earthModel, [0, 0, 0], 1, sunDir, t);
    const mp = moonPosition(moon.theta, MOON_ORBIT);
    const thetaRad = (moon.theta * Math.PI) / 180;
    r.drawBody('moon', placement(mp, MOON_RADIUS, thetaRad + Math.PI), mp, MOON_RADIUS, sunDir, t);
    const { sunX, sunR } = moonLayout();
    const sunPos: Vec3 = [sunX, 0, 0];
    r.drawBody('sun', placement(sunPos, sunR, t * 0.03), sunPos, sunR, [0, 1, 0], t);
    const crewModel = placement([1.2, 1.6, -7.6], 0.5, -1.2);
    r.drawMesh(crewMesh!, crewModel, crewLight(sunDir));
    r.drawAtmosphere(earthModel, sunDir, [0.35, 0.6, 1], 1.07, 1.3);
    drawDomes(r, crewModel, sunDir);
    r.drawLines(moonOrbitLine!, placement([0, 0, 0], 1), [0.7, 0.75, 0.9, 0.45], 0);
    r.drawLines(sunRays!, placement([sunX - sunR - 0.6, 0, 0], 1), [0.99, 0.88, 0.35, 0.5], 1.2);
    r.drawLines(unitLine!, placement([0, 0, 0], MOON_ORBIT - MOON_RADIUS - 0.05, thetaRad), [1, 1, 1, 0.55], 0.25);
    r.drawGlow(sunPos, sunR * 3.6, [1, 0.55, 0.18], 0.9, t);
    r.drawGlow(mp, 0.75, [0.25, 0.25, 0.3], 0, t);
    placeLabel('moon-sun', '太陽', vp, [sunX, sunR + 1, 0], { className: 'az-space-label--planet' });
    placeLabel('moon-light', '太陽の光', vp, [sunX - sunR - 3, -0.9, -7.5], { className: 'az-space-label--sunlight' });
    placeLabel('moon-earth', '地球', vp, [0, -1.6, 0.9], { className: 'az-space-label--planet' });
    placeLabel('moon-moon', '月', vp, add(mp, [0, 0.7, 0]), { className: 'az-space-label--planet az-space-label--moon' });

    drawInset(r, moon.theta, { vp, view: viewM, cam, h, w }, now, starPx);
  }

  /** The Moon as seen from Japan, framed by the HTML box. */
  function drawInset(r: SpaceRenderer, theta: number, main: { vp: Mat4; view: Mat4; cam: Camera; w: number; h: number }, now: number, starPx: number) {
    const box = inset.getBoundingClientRect();
    const cv = canvas.getBoundingClientRect();
    if (inset.hidden || box.width <= 10) return;
    const sunDir: Vec3 = [1, 0, 0], mp = moonPosition(theta, MOON_ORBIT);
    const k = main.w / Math.max(1, cv.width);
    const rect: [number, number, number, number] = [
      Math.round((box.left - cv.left) * k), Math.round((cv.bottom - box.bottom) * k),
      Math.round(box.width * k), Math.round(box.height * k),
    ];
    r.viewport(rect);
    r.clear([0.01, 0.02, 0.06]);
    const eye = scale(normalize(mp), 1.02);
    const icam: Camera = { eye, target: mp, up: [0, 1, 0], fovY: 0.3 };
    const im = matrices(icam, rect[2] / Math.max(1, rect[3]), 0);
    r.setCamera(im.vp, im.view, eye, rect[3], icam.fovY);
    r.drawStars(starsHandle!, SKY_FIXED, now * 0.001, 0.8, 0, starPx);
    r.drawGlow(sunDir, 0.06, [1, 0.75, 0.35], 0.8, simTime, true);
    r.drawBody('moon', placement(mp, MOON_RADIUS, (theta * Math.PI) / 180 + Math.PI), mp, MOON_RADIUS, sunDir, simTime);
    r.viewport();
    r.setCamera(main.vp, main.view, main.cam.eye, main.h, main.cam.fovY);
  }

  /** The ground in the light of the hour, with the sun's path of the day and of the longest and shortest day. */
  function drawSkyScene(r: SpaceRenderer, vp: Mat4, viewM: Mat4, cam: Camera, now: number, w: number, h: number, starPx: number) {
    const { sun, moon: m, city, day, hour, declination, moonAngle: theta } = skyPane.moment();
    const ramp = (from: number, to: number) => smootherstep((sun.alt - from) / (to - from));
    const dusk = ramp(-14, -4), light = ramp(-5, 11);
    const blend = (night: Vec3, low: Vec3, high: Vec3): Vec3 => [0, 1, 2]
      .map((i) => (night[i] * (1 - dusk) + low[i] * dusk) * (1 - light) + high[i] * light) as Vec3;
    r.clear([0.01, 0.015, 0.04]);
    r.drawSkyGradient(blend([0.09, 0.11, 0.2], [0.85, 0.42, 0.2], [0.5, 0.72, 0.92]), blend([0.005, 0.008, 0.03], [0.07, 0.11, 0.3], [0.09, 0.28, 0.66]));
    const turned = skyRotation(siderealHours(day, hour, city), city.lat);
    if (dusk < 1) r.drawStars(starsHandle!, mat3To4(turned), now * 0.001, 1.1 * (1 - dusk), reduced ? 0 : 0.18, starPx);
    const FAR = 100, axis: Vec3 = [turned[6], turned[7], turned[8]];
    const circle = (dec: number) => {
      const c = Math.cos((dec * Math.PI) / 180) * FAR, d = Math.sin((dec * Math.PI) / 180) * FAR;
      return new Float32Array([turned[0] * c, turned[1] * c, turned[2] * c, 0, turned[3] * c, turned[4] * c, turned[5] * c, 0,
        axis[0], axis[1], axis[2], 0, axis[0] * d, axis[1] * d, axis[2] * d, 1]);
    };
    r.drawLines(dayCircle!, circle(23.44), [1, 0.45, 0.35, 0.75], 1.2);
    r.drawLines(dayCircle!, circle(-23.44), [0.55, 0.8, 1, 0.75], 1.2);
    r.drawLines(dayCircle!, circle(declination), [1, 0.92, 0.45, 0.95], 0);
    const sunAtSky = scale(sun.dir, 95), moonAtSky = scale(m.dir, 92);
    if (m.alt > -3) {
      r.drawBody('moon', placement(moonAtSky, 2.6, 0), moonAtSky, 2.6, sun.dir, simTime);
      if (light < 1) r.drawGlow(moonAtSky, 5, scale([0.2, 0.2, 0.25], 1 - light), 0, simTime);
      placeLabel('sky-moon', '月', vp, moonAtSky, { className: 'az-space-label--planet', dy: -26 });
    }
    if (sun.alt > -3) {
      r.drawBody('sun', placement(sunAtSky, 3, simTime * 0.03), sunAtSky, 3, [0, 1, 0], simTime);
      r.drawGlow(sunAtSky, 14, [1, 0.62, 0.25], 0.7, simTime);
      placeLabel('sky-sun', '太陽', vp, sunAtSky, { className: 'az-space-label--planet', dy: -34 });
    }
    const low = normalize([sun.dir[0], Math.max(0.12, sun.dir[1]), sun.dir[2]]), night = normalize([-0.3, 0.6, -0.5]);
    const dir = dusk > 0.4 ? low : night;
    r.drawMesh(groundMesh!, placement([0, 0, 0], 1), {
      dir, color: blend([0.25, 0.27, 0.35], [1.6, 0.9, 0.6], [2.3, 2.2, 1.9]), ambient: blend([0.45, 0.5, 0.65], [0.8, 0.7, 0.8], [1.5, 1.7, 1.8]), rim: [0.02, 0.03, 0.06],
    });
    const landed = placement([Math.sin(skyAim.az) * 7.5 - Math.cos(skyAim.az) * 0.9, -1.3, Math.cos(skyAim.az) * 7.5 + Math.sin(skyAim.az) * 0.9], 0.8, skyAim.az + 2.5);
    r.drawMesh(crewMesh!, landed, {
      dir, color: blend([0.5, 0.52, 0.65], [0.95, 0.7, 0.55], [1.05, 1, 0.92]), ambient: blend([0.3, 0.32, 0.45], [0.4, 0.38, 0.45], [0.5, 0.55, 0.62]), rim: [0.1, 0.12, 0.2],
    });
    drawDomes(r, landed, dir);
    for (const [id, text, v] of [['east', '東', [60, 0.4, 0]], ['west', '西', [-60, 0.4, 0]], ['south', '南', [0, 0.4, 60]], ['north', '北', [0, 0.4, -60]]] as Array<[string, string, Vec3]>) {
      placeLabel(`dir-${id}`, text, vp, v, { className: 'az-space-label--dir' });
    }
    // The names sit where each path crosses the south.
    const highest = (dec: number): Vec3 => {
      const a = ((90 - city.lat + dec) * Math.PI) / 180;
      return [0, Math.sin(a) * 90, Math.cos(a) * 90];
    };
    placeLabel('sky-summer', '夏至の通り道', vp, highest(23.44), { className: 'az-space-label--star az-space-label--betelgeuse', dy: 28 });
    placeLabel('sky-winter', '冬至の通り道', vp, highest(-23.44), { className: 'az-space-label--star az-space-label--rigel', dy: 28 });
    drawInset(r, theta, { vp, view: viewM, cam, h, w }, now, starPx);
  }

  // ---------- loop ----------
  let raf = 0;
  let last = performance.now();
  let onScreen = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      if (onScreen) invalidate();
    }).observe(view);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); invalidate(); } });

  const animating = () => !reduced || Boolean(flight) || stars.playing || skyPane.playing();

  function invalidate() {
    if (still) { paintStill(); return; }
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function frame(now: number) {
    raf = 0;
    if (!renderer || still) return;
    if (document.hidden || !onScreen || !canvas.isConnected) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt, now);
    try {
      drawFrame(now);
    } catch (err) {
      console.warn('[space-trip] draw failed; switching to the still picture.', err);
      useStill();
      return;
    }
    adaptResolution(dt);
    if (animating()) raf = requestAnimationFrame(frame);
  }

  function adaptResolution(dt: number) {
    if (reduced) return;
    frameTimes.push(dt);
    if (frameTimes.length < 45) return;
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    frameTimes.length = 0;
    if (avg > 0.03 && pixelScale > 0.7) pixelScale = Math.max(0.7, pixelScale * 0.82);
    else if (avg < 0.018 && pixelScale < Math.min(window.devicePixelRatio || 1, 1.75)) pixelScale = Math.min(Math.min(window.devicePixelRatio || 1, 1.75), pixelScale * 1.1);
  }

  function update(dt: number, now: number) {
    if (!reduced) {
      simTime += dt;
      cometPhase += dt * 0.0035;
    }
    if (stars.playing) {
      stars.clock = Math.min(CLOCK_RANGE.max, stars.clock + dt / 1.3);
      if (stars.clock >= CLOCK_RANGE.max) { stars.playing = false; announceStars(true); }
      syncStarsUi(false);
    }
    if (mode === 'sky') {
      skyPane.step(dt);
      aimSky(reduced ? 1 : Math.min(1, dt * 4));
    }
    if (mode !== 'planets') return;
    let rate = 18;
    if (flight) {
      const k = Math.min(1, (now - flight.start) / flight.dur);
      const e = smootherstep(k);
      rocketPose = { pos: flight.path.at(e), dir: flight.path.direction(e) };
      rate = 220;
      if (k >= 1) {
        const to = flight.to;
        flight = null;
        planets.at = to;

        arrive(to, true);
      }
    } else {
      const pose = parkedPose(planets.at, simTime);
      const bob = reduced ? 0 : Math.sin(simTime * 1.6) * 0.08;
      rocketPose = { pos: add(pose.pos, [0, bob, 0]), dir: pose.dir };
    }
    if (!reduced) stepParticles(dt, orient(rocketPose.pos, rocketPose.dir, [0, 1, 0], 0.55), rocketPose.dir, rate);
  }


  // ---------- still pictures (no WebGL) ----------
  function useStill() {
    renderer?.dispose();
    renderer = null;
    still = true;
    const fresh = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(fresh);
    canvas = fresh;
    labelLayer.hidden = true;
    hint.hidden = true;
    inset.hidden = true;
    $('[data-az-space-still]').hidden = false;
    root.querySelector<HTMLElement>('.az-space-cam')!.hidden = true;
    view.classList.add('az-space-view--still');
    bindCanvas();
    paintStill();
  }

  function paintStill() {
    measurePanel();
    const free = 1 - panelShift;
    if (mode === 'moon') paintMoonStill(canvas, moon.theta, free);
    else if (mode === 'sky') paintSkyStill(canvas, skyPane.moment(), free);
    else if (mode === 'stars') {
      paintStarsStill(canvas, {
        free,
        view: stars.view,
        sky: skyRotation(clockToLst(stars.clock), OBSERVER_LAT),
        recordedSky: stars.recordedAt !== null ? skyRotation(clockToLst(stars.recordedAt), OBSERVER_LAT) : null,
      });
    } else {
      const at = planets.at === 'comet' ? 'sun' : planets.at;
      paintPlanetsStill(canvas, at, free);
    }
    canvas.setAttribute('aria-label', describe());
  }

  // ---------- describing the scene ----------
  function describe(): string {
    if (mode === 'sky') return skyPane.describe();
    if (mode === 'moon') {
      const ph = moonPhase(moon.theta);
      return `宇宙の上から見た地球と月。太陽は右がわ。月は地球のまわりの${moon.theta}度の位置。地球から見ると${plain(ph.name)}。`;
    }
    if (mode === 'stars') {
      return `冬の夜、${stars.view === 'south' ? '南' : '北'}の空。時刻は${plain(clockLabel(stars.clock))}。`
        + (stars.recordedAt !== null ? `オレンジの点線は${plain(clockLabel(stars.recordedAt))}に記録した星の位置。` : '');
    }
    if (planets.lineup) return '太陽と8つの惑星を、本当の大きさの比でならべた図。地球はとても小さく、太陽はほんの一部しか入らない。';
    return `太陽系。ロケットは${destName(planets.at)}のそばにいる。`;
  }

  // ---------- pointer and keyboard ----------
  const pointers = new Map<number, { x: number; y: number }>();
  let dragStart: { x: number; y: number } | null = null;
  let moved = false;
  let draggingMoon = false;
  let pinchGap = 0;

  function moonScreenPos(): [number, number] | null {
    const cam = currentCamera();
    const { w, h } = viewportSize();
    const { vp } = matrices(cam, w / h);
    const p = projectToScreen(vp, moonPosition(moon.theta, MOON_ORBIT));
    if (!p) return null;
    return [((p[0] + 1) / 2) * w, ((1 - p[1]) / 2) * h];
  }

  function moonFromPointer(x: number, y: number) {
    const { w, h } = viewportSize();
    const cam = currentCamera();
    const ray = screenRay(cam, w / h, (x / w) * 2 - 1 + panelShift, 1 - (y / h) * 2);
    const hit = rayToPlaneY(cam.eye, ray, 0);
    if (!hit) return;
    const deg = Math.round(normalizeDeg((Math.atan2(-hit[2], hit[0]) * 180) / Math.PI));
    setMoon(deg, false);
  }

  function rotateCamera(dx: number, dy: number) {
    if (mode === 'planets' && planets.lineup) {
      lineupCam.yaw = Math.max(-0.9, Math.min(0.9, lineupCam.yaw - dx * 0.004));
      lineupCam.pitch = Math.max(-0.5, Math.min(1.2, lineupCam.pitch + dy * 0.004));
    } else if (mode === 'planets') {
      orbit.yaw -= dx * 0.008;
      orbit.pitch = Math.max(-0.6, Math.min(1.35, orbit.pitch + dy * 0.006));
    } else if (mode === 'moon') {
      moonCam.yaw -= dx * 0.006;
      moonCam.pitch = Math.max(0.35, Math.min(1.5, moonCam.pitch + dy * 0.006));
    } else {
      groundCam.yaw = Math.max(-1.6, Math.min(1.6, groundCam.yaw - dx * 0.004 * groundCam.zoom));
      groundCam.pitch = Math.max(-0.5, Math.min(0.9, groundCam.pitch + dy * 0.004 * groundCam.zoom));
    }
    invalidate();
  }

  function zoomBy(f: number) {
    if (mode === 'planets' && planets.lineup) lineupCam.zoom = Math.max(0.3, Math.min(1.6, lineupCam.zoom * f));
    else if (mode === 'planets') orbit.zoom = Math.max(0.35, Math.min(3, orbit.zoom * f));
    else if (mode === 'moon') moonCam.zoom = Math.max(0.5, Math.min(1.8, moonCam.zoom * f));
    else groundCam.zoom = Math.max(0.45, Math.min(1.15, groundCam.zoom * f));
    invalidate();
  }

  function bindCanvas() {
    canvas.addEventListener('pointerdown', (e) => {
      if (still) return;
      hint.hidden = true;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture?.(e.pointerId);
      if (pointers.size === 1) {
        dragStart = { x: e.clientX, y: e.clientY };
        moved = false;
        draggingMoon = false;
        if (mode === 'moon') {
          const rect = canvas.getBoundingClientRect();
          const mpos = moonScreenPos();
          if (mpos && Math.hypot(mpos[0] - (e.clientX - rect.left), mpos[1] - (e.clientY - rect.top)) < 48) {
            draggingMoon = true;
            canvas.classList.add('az-space-canvas--grab-moon');
          }
        }
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchGap = Math.max(8, Math.hypot(a.x - b.x, a.y - b.y));
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (still || !pointers.has(e.pointerId)) return;
      const prev = pointers.get(e.pointerId)!;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dragStart && Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 6) moved = true;
      if (pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const gap = Math.max(8, Math.hypot(a.x - b.x, a.y - b.y));
        zoomBy(pinchGap / gap);
        pinchGap = gap;
        return;
      }
      if (draggingMoon) {
        const rect = canvas.getBoundingClientRect();
        moonFromPointer(e.clientX - rect.left, e.clientY - rect.top);
        return;
      }
      rotateCamera(e.clientX - prev.x, e.clientY - prev.y);
    });
    const end = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size > 0) return;
      canvas.classList.remove('az-space-canvas--grab-moon');
      if (draggingMoon) {
        draggingMoon = false;
        commitMoon();
      } else if (!moved && e.type === 'pointerup' && mode === 'planets' && !planets.lineup) {
        const rect = canvas.getBoundingClientRect();
        pickPlanet(e.clientX - rect.left, e.clientY - rect.top);
      }
      dragStart = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (e) => {
      if (still) return;
      e.preventDefault();
      zoomBy(Math.exp(e.deltaY * (e.deltaMode === 0 ? 1 : 16) * 0.0012));
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (still) return;
      const k = e.key;
      if (mode === 'moon' && (k === 'ArrowLeft' || k === 'ArrowRight')) {
        e.preventDefault();
        setMoon(moon.theta + (k === 'ArrowRight' ? 15 : -15), true);
        return;
      }
      if (k === 'ArrowLeft') rotateCamera(-28, 0);
      else if (k === 'ArrowRight') rotateCamera(28, 0);
      else if (k === 'ArrowUp') rotateCamera(0, 18);
      else if (k === 'ArrowDown') rotateCamera(0, -18);
      else if (k === '+' || k === '=') zoomBy(0.85);
      else if (k === '-') zoomBy(1.18);
      else return;
      e.preventDefault();
    });
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      useStill();
    });
  }
  bindCanvas();

  function pickPlanet(x: number, y: number) {
    const cam = currentCamera();
    const { w, h } = viewportSize();
    const { vp } = matrices(cam, w / h);
    let best: { id: Dest; d: number } | null = null;
    for (const id of ['sun', ...PLANETS.map((p) => p.id), 'comet'] as Dest[]) {
      const c = bodyPos(id, simTime);
      const p = projectToScreen(vp, c);
      if (!p || p[2] > 1) continue;
      const sx = ((p[0] + 1) / 2) * w, sy = ((1 - p[1]) / 2) * h;
      const radiusPx = Math.max(26, (bodyRadius(id) / Math.max(0.1, distance(cam.eye, c))) * (h / (2 * Math.tan(cam.fovY / 2))));
      const d = Math.hypot(sx - x, sy - y);
      if (d < radiusPx && (!best || d < best.d)) best = { id, d };
    }
    if (best) flyTo(best.id);
  }

  // Camera buttons
  root.querySelectorAll<HTMLButtonElement>('[data-az-space-cam]').forEach((b) => {
    b.addEventListener('click', () => {
      const a = b.dataset.azSpaceCam;
      if (a === 'left') rotateCamera(-40, 0);
      else if (a === 'right') rotateCamera(40, 0);
      else if (a === 'in') zoomBy(0.8);
      else if (a === 'out') zoomBy(1.25);
      else if (a === 'home') {
        if (mode === 'planets' && planets.lineup) Object.assign(lineupCam, { yaw: 0, pitch: 0.12, zoom: 1 });
        else if (mode === 'planets') aimOrbitCamera(planets.at);
        else if (mode === 'moon') Object.assign(moonCam, { yaw: 0, pitch: 1.0, zoom: 1 });
        else Object.assign(groundCam, { yaw: 0, pitch: 0, zoom: 1 });
        invalidate();
      }
    });
  });

  // ---------- mode tabs ----------
  const HINTS: Record<Mode, string> = {
    planets: 'ドラッグで回す・ピンチやホイールで近づく・惑星の名前をタップすると飛んでいくよ',
    moon: '月をドラッグして、地球のまわりを動かそう（矢印キーでも動くよ）',
    stars: 'ドラッグで空を見回そう。時間をすすめて、星の動きを見てみよう',
    sky: '黄色い線が、その日の太陽の通り道。日付や時刻を動かしてみよう',
  };

  // The hint pill moves out of the way of star names once the child starts using the view.
  let hintTimer = 0;
  function showHint(text: string) {
    hint.textContent = text;
    // The still picture has its own notice in this place.
    hint.hidden = still;
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => { hint.hidden = true; }, 9000);
  }

  const MODE_INTRO: Record<Mode, string> = {
    planets: '太陽系にもどってきたよ。行き先をえらぼう。',
    moon: '宇宙の上から、地球と月と太陽を見ているよ。月を動かして、地球から見た形をくらべよう。',
    stars: '冬の夜の地上におりたよ。まず南の空のオリオン{座|ざ}をさがしてみよう。',
    sky: '今日の空だよ。日付と場所をえらぶと、日の出・日の入りの時刻と月の形がわかるよ。',
  };

  function setMode(next: Mode, focus = true) {
    mode = next;
    root.querySelectorAll<HTMLButtonElement>('[data-az-space-mode]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.azSpaceMode === next));
    });
    root.querySelectorAll<HTMLElement>('[data-az-space-pane]').forEach((p) => { p.hidden = p.dataset.azSpacePane !== next; });
    inset.hidden = (next !== 'moon' && next !== 'sky') || still;
    $('[data-az-space-inset-title]').textContent = next === 'sky' ? 'この日の月の形' : '地球（日本）から見た月';
    $('.az-space-panel').scrollTop = 0;
    showHint(HINTS[next]);
    if (stars.playing && next !== 'stars') stars.playing = false;
    if (skyPane.playing() && next !== 'sky') skyPane.stop();
    labels.forEach((el) => { el.hidden = true; });
    if (focus) {
      root.querySelector<HTMLElement>(`[data-az-space-pane="${next}"] h2`)?.focus({ preventScroll: true });
      say(MODE_INTRO[next]);
    }
    canvas.setAttribute('aria-label', describe());
    if (next === 'moon') syncMoonUi();
    if (next === 'stars') syncStarsUi(true);
    if (next === 'sky') { Object.assign(groundCam, { yaw: 0, pitch: 0, zoom: 1 }); skyPane.sync(); aimSky(1); syncSkyInset(); }
    if (next === 'stars') Object.assign(groundCam, { yaw: 0, pitch: 0, zoom: 1 });
    invalidate();
  }
  root.querySelectorAll<HTMLButtonElement>('[data-az-space-mode]').forEach((b) => {
    b.addEventListener('click', () => setMode(b.dataset.azSpaceMode as Mode));
  });

  function markCleared(activity: SpaceActivity) {
    const el = root.querySelector<HTMLElement>(`[data-az-space-done="${activity}"]`);
    if (el) el.textContent = cleared[activity] ? ' ✅' : '';
  }
  (['planets', 'moon-phase', 'stars'] as SpaceActivity[]).forEach(markCleared);

  function showTakeaway(activity: SpaceActivity, text: string, href: string, linkText: string, newlyCleared: boolean) {
    const box = root.querySelector<HTMLElement>(`[data-az-space-takeaway="${activity}"]`)!;
    box.textContent = '';
    const title = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = '③ わかったこと';
    title.append(strong);
    box.append(title, rich('p', text));
    if (newlyCleared) {
      const saved = deps.record(activity);
      cleared[activity] = true;
      markCleared(activity);
      box.append(rich('p', saved ? '🎉 クリア！ 探検の記録にのこしたよ。' : 'この{端末|たんまつ}に記録を{保存|ほぞん}できなかったよ。'));
    }
    const link = document.createElement('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = linkText;
    box.append(link);
    box.hidden = false;
  }

  // ---------- planets pane ----------
  const destsEl = $('[data-az-space-dests]');
  const cardEl = $('[data-az-space-card]');
  const scaleEl = $('[data-az-space-scale]');
  const visitsEl = $('[data-az-space-visits]');
  const quizEl = $('[data-az-space-quiz]');
  const lineupBox = $<HTMLInputElement>('[data-az-space-lineup]');
  const quizJump = $<HTMLButtonElement>('[data-az-space-quiz-jump]');
  quizJump.addEventListener('click', () => {
    quizEl.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    quizEl.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  });
  const DESTS: Array<{ id: Dest; label: string }> = [
    { id: 'sun', label: '太陽' },
    ...PLANETS.map((p) => ({ id: p.id as Dest, label: p.name })),
    { id: 'comet', label: 'すい星' },
  ];
  const destButtons = new Map<Dest, HTMLButtonElement>();
  for (const d of DESTS) {
    const b = button(d.label, () => flyTo(d.id), 'az-space-dest');
    destButtons.set(d.id, b);
    destsEl.append(b);
  }

  function renderDestinations() {
    destButtons.forEach((b, id) => {
      b.setAttribute('aria-current', String(id === planets.at && !flight));
      b.classList.toggle('az-space-dest--visited', planets.visited.has(id));
      b.disabled = Boolean(flight);
    });
  }

  function renderCard() {
    cardEl.textContent = '';
    const at = planets.at;
    const p = planetById(at);
    if (p) {
      cardEl.append(rich('h3', `${p.icon} ${p.name}（太陽から${p.order}番目）`));
      const dl = document.createElement('dl');
      const row = (k: string, v: string) => { dl.append(rich('dt', k), rich('dd', v)); };
      row('できているもの', KIND_LABEL[p.kind]);
      row('大きさ（{直径|ちょっけい}）', p.sizeText);
      row('太陽からのきょり', p.distanceText);
      cardEl.append(dl);
      const ul = document.createElement('ul');
      p.facts.forEach((f) => ul.append(rich('li', f)));
      cardEl.append(ul);
    } else if (at === 'sun') {
      cardEl.append(rich('h3', `☀️ ${SUN_FACTS.name}`));
      const dl = document.createElement('dl');
      dl.append(rich('dt', '大きさ（{直径|ちょっけい}）'), rich('dd', SUN_FACTS.sizeText));
      cardEl.append(dl);
      const ul = document.createElement('ul');
      SUN_FACTS.facts.forEach((f) => ul.append(rich('li', f)));
      cardEl.append(ul);
    } else {
      cardEl.append(rich('h3', `☄️ ${COMET_FACTS.name}`));
      const ul = document.createElement('ul');
      COMET_FACTS.facts.forEach((f) => ul.append(rich('li', f)));
      cardEl.append(ul);
    }
    renderScale();
  }

  function renderScale() {
    scaleEl.textContent = '';
    const caption = rich('p', '本当のきょりの{比|くら}べ方（太陽から地球までを1とした線）', 'az-space-scale-title');
    scaleEl.append(caption);
    const bar = document.createElement('div');
    bar.className = 'az-space-scale-bar';
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', PLANETS.map((p) => `${p.name}は約${p.au < 2 ? p.au.toFixed(1) : Math.round(p.au)}`).join('、'));
    const max = PLANETS[PLANETS.length - 1].au;
    for (const p of PLANETS) {
      const dot = document.createElement('span');
      dot.className = `az-space-scale-dot${p.id === planets.at ? ' az-space-scale-dot--here' : ''}`;
      dot.style.left = `${(p.au / max) * 100}%`;
      dot.title = p.name;
      dot.setAttribute('aria-hidden', 'true');
      if (p.id === planets.at || p.id === 'earth' || p.id === 'neptune' || p.id === 'jupiter') {
        const tag = document.createElement('span');
        tag.textContent = p.name;
        dot.append(tag);
      }
      bar.append(dot);
    }
    scaleEl.append(bar);
    scaleEl.append(rich('p', '内側の4つはぎゅっと集まり、外側ほど{間|あいだ}がとても広いね。3Dの画面は、遠い{惑星|わくせい}ほどきょりを大きくちぢめてかいているよ。もし太陽から地球までを1歩とすると、海王星までは約30歩だよ。', 'az-space-scale-note'));
  }

  function renderVisits() {
    const n = planets.visited.size;
    setRich(visitsEl, n >= PLANET_VISITS_TO_CLEAR
      ? `{惑星|わくせい}を${n}つたずねたよ。クイズにちょうせんしよう！`
      : `たずねた{惑星|わくせい}：${n} / ${PLANET_VISITS_TO_CLEAR}`);
    quizEl.hidden = n < PLANET_VISITS_TO_CLEAR;
    quizJump.hidden = quizEl.hidden || planets.quizIndex >= PLANET_QUIZ.length;
    if (!quizEl.hidden && !quizEl.childElementCount) renderQuiz();
  }

  function renderQuiz() {
    quizEl.textContent = '';
    if (planets.quizIndex >= PLANET_QUIZ.length) {
      quizEl.append(rich('p', '✨ クイズ全問クリア！'));
      quizJump.hidden = true;
      return;
    }
    const q = PLANET_QUIZ[planets.quizIndex];
    quizEl.append(rich('p', `クイズ ${planets.quizIndex + 1} / ${PLANET_QUIZ.length}：${q.prompt}`, 'az-space-quiz-q'));
    const row = document.createElement('div');
    row.className = 'az-space-row';
    const result = document.createElement('p');
    result.className = 'az-space-result';
    result.setAttribute('aria-live', 'polite');
    for (const c of q.choices) {
      row.append(button(c.label, () => {
        if (c.id === q.answer) {
          planets.quizCorrect += 1;
          planets.quizIndex += 1;
          setRich(result, `⭕ せいかい！ ${q.explain}`);
          row.querySelectorAll('button').forEach((x) => { (x as HTMLButtonElement).disabled = true; });
          const next = button(planets.quizIndex < PLANET_QUIZ.length ? 'つぎの問題 →' : 'まとめを見る →', () => {
            renderQuiz();
            checkPlanetsClear();
            quizEl.querySelector<HTMLElement>('button')?.focus();
          });
          result.append(' ', next);
        } else {
          setRich(result, '△ おしい！ 行き先のボタンでその{惑星|わくせい}をたずねて、カードを読んでみよう。');
        }
      }));
    }
    quizEl.append(row, result);
  }

  function checkPlanetsClear() {
    if (!planetsCleared(planets.visited, planets.quizCorrect)) return;
    showTakeaway('planets',
      '太陽に近い水星・金星・地球・火星は{岩石|がんせき}でできた小さめの{惑星|わくせい}、外側の木星・土星・天王星・海王星はガスや{氷|こおり}でできた大きな{惑星|わくせい}だよ。本当のきょりはとても遠く、地図や画面ではちぢめてかくと{比|くら}べやすいよ。',
      '/science/grade-6/moon-phases/', '📘 月と太陽の教科書も読む', !cleared.planets);
  }

  function setLineup(on: boolean) {
    planets.lineup = on;
    lineupBox.checked = on;
    if (on) {
      Object.assign(lineupCam, { yaw: 0, pitch: 0.12, zoom: 1 });
      say(`本当の大きさの{比|ひ}でならべたよ。地球の{直径|ちょっけい}を1とすると、木星は約11、太陽は約${SUN_DIAMETER_VS_EARTH}。太陽は大きすぎて、画面にはほんの一部しか入らないよ。`);
    } else {
      say('見やすい大きさにもどしたよ。この画面では、{惑星|わくせい}の大きさときょりを見やすく{変|か}えてかいているよ。');
    }
    canvas.setAttribute('aria-label', describe());
    invalidate();
  }
  lineupBox.addEventListener('change', () => setLineup(lineupBox.checked));

  // ---------- moon pane ----------
  const moonRange = $<HTMLInputElement>('[data-az-space-moon-range]');
  const moonStatus = $('[data-az-space-moon-status]');
  const targetsEl = $('[data-az-space-targets]');
  const moonQ = $('[data-az-space-moon-question]');

  function activeTarget(): MoonTarget | undefined {
    return MOON_TARGETS.find((t) => !moon.done.has(t.id));
  }

  function setMoon(deg: number, commit: boolean) {
    moon.theta = normalizeDeg(Math.round(deg));
    syncMoonUi();
    if (commit) commitMoon();
    else invalidate();
  }

  function syncMoonUi() {
    const ph = moonPhase(moon.theta);
    moonRange.value = String(Math.round(moon.theta / 5) * 5);
    moonRange.setAttribute('aria-valuetext', `${moon.theta}度。地球から見ると${plain(ph.name)}`);
    setRich(insetPhase, ph.name);
    setRich(moonStatus, `地球から見ると：${ph.name}。光っている部分は約${Math.round(ph.fraction * 100)}%。`);
    targetsEl.textContent = '';
    for (const t of MOON_TARGETS) {
      const li = rich('li', `${moon.done.has(t.id) ? '✅ ' : ''}${t.label}`);
      if (t === activeTarget()) li.className = 'az-space-target--now';
      targetsEl.append(li);
    }
    canvas.setAttribute('aria-label', describe());
  }

  function commitMoon() {
    const ph = moonPhase(moon.theta);
    say(`月を動かしたよ。地球から見ると${ph.name}。宇宙の上から見ると、月はいつも太陽のほうを向いた半分が光っているね。`);
    const target = activeTarget();
    if (target && target.accepts(moon.theta) && moon.asking !== target) askSunSide(target);
    else if (moon.asking && !moon.asking.accepts(moon.theta)) { moon.asking = null; moonQ.hidden = true; }
    invalidate();
  }

  function askSunSide(target: MoonTarget) {
    moon.asking = target;
    moonQ.textContent = '';
    moonQ.hidden = false;
    moonQ.append(rich('p', `「${target.label}」ができた！ 日本からこの月を見ているとき、太陽はどちらにある？`, 'az-space-quiz-q'));
    const row = document.createElement('div');
    row.className = 'az-space-row';
    const result = document.createElement('p');
    result.className = 'az-space-result';
    result.setAttribute('aria-live', 'polite');
    for (const c of SUN_SIDE_CHOICES) {
      row.append(button(c.label, () => {
        if (c.id === sunSideAsSeen(moon.theta) && c.id === target.sunAnswer) {
          moon.done.add(target.id);
          moon.asking = null;
          setRich(result, c.id === 'behind'
            ? '⭕ せいかい！ {満月|まんげつ}のとき、太陽は見ている人のせなかのほう（月と反対がわ）にあるよ。夕方に東から{満月|まんげつ}がのぼるとき、太陽は西にしずむところだね。'
            : '⭕ せいかい！ 月の光っている右がわ（西）に太陽があるよ。夕方の月なら、太陽がしずんだ西のほうだね。');
          row.querySelectorAll('button').forEach((x) => { (x as HTMLButtonElement).disabled = true; });
          syncMoonUi();
          if (moonCleared(moon.done)) {
            showTakeaway('moon-phase',
              '月は自分では光らず、太陽の光を{反射|はんしゃ}してかがやいているよ。光っている{側|がわ}に、いつも太陽がある。太陽と月の{位置|いち}の{関係|かんけい}が変わると、地球から見える光った部分の形が変わる（{満|み}ち{欠|か}け）よ。',
              '/science/grade-6/moon-phases/', '📘 教科書でくわしく読む', !cleared['moon-phase']);
          } else {
            const next = activeTarget();
            if (next) result.append(' ', rich('span', `つぎは「${next.label}」を作ろう。`));
          }
        } else {
          setRich(result, '△ 上の3Dで、月のどちらがわが光っているか見てみよう。光っているがわに太陽があるよ。');
        }
      }));
    }
    moonQ.append(row, result);
  }

  moonRange.addEventListener('input', () => setMoon(Number(moonRange.value), false));
  moonRange.addEventListener('change', () => setMoon(Number(moonRange.value), true));
  root.querySelectorAll<HTMLButtonElement>('[data-az-space-moon-step]').forEach((b) => {
    b.addEventListener('click', () => setMoon(moon.theta + Number(b.dataset.azSpaceMoonStep) * 15, true));
  });

  $('[data-az-space-moon-today]').addEventListener('click', () => {
    const today = todayInJapan();
    setMoon(moonAngle(today, hourInJapan()), false);
    say(`今日（${today.month}月${today.day}日）の月は${moonPhase(moon.theta).name}だよ。「今日の空」で、ほかの日の月も見られるよ。`);
  });

  // ---------- sky pane ----------
  const skyPane = createSkyPane(root, {
    rich: setRich, say,
    changed: () => {
      if (mode !== 'sky') return;
      syncSkyInset();
      canvas.setAttribute('aria-label', describe());
      invalidate();
    },
  });
  function syncSkyInset() {
    setRich(insetPhase, skyPane.moonName(skyPane.moment().moonAngle));
  }

  // ---------- stars pane ----------
  const timeRange = $<HTMLInputElement>('[data-az-space-time]');
  const clockOut = $('[data-az-space-clock]');
  const playBtn = $<HTMLButtonElement>('[data-az-space-play]');
  const starsStatus = $('[data-az-space-stars-status]');
  const shapeQ = $('[data-az-space-shape-q]');
  if (reduced) playBtn.hidden = true;

  function syncStarsUi(full: boolean) {
    timeRange.value = String(Math.round(stars.clock * 2) / 2);
    setRich(clockOut, clockLabel(Math.floor(stars.clock * 2 + 1e-6) / 2));
    playBtn.textContent = stars.playing ? '⏸ 止める' : '▶ はやおくり';
    if (!full) return;
    root.querySelectorAll<HTMLButtonElement>('[data-az-space-look]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.azSpaceLook === stars.view));
    });
    const waited = stars.recordedAt !== null ? stars.clock - stars.recordedAt : 0;
    setRich(starsStatus, stars.recordedAt === null
      ? 'まず「今の位置を{記録|きろく}」をおしてから、時間をすすめよう。'
      : `${clockLabel(stars.recordedAt)}の位置をオレンジの点線で{記録|きろく}したよ（${waited >= 2 ? '2時間以上たった' : `あと${Math.max(0, 2 - waited).toFixed(1)}時間すすめよう`}）。`);
    shapeQ.hidden = !(stars.recordedAt !== null && waited >= 2 - 1e-6);
    canvas.setAttribute('aria-label', describe());
  }

  function setClock(c: number, announce: boolean) {
    stars.clock = Math.max(CLOCK_RANGE.min, Math.min(CLOCK_RANGE.max, c));
    syncStarsUi(true);
    if (announce) announceStars(false);
    invalidate();
  }

  function announceStars(end: boolean) {
    const sky = skyRotation(clockToLst(stars.clock), OBSERVER_LAT);
    const betel = STARS.find((s) => s.id === 'betelgeuse')!;
    const v = toSky(equatorialVector(betel.ra, betel.dec), sky);
    const where = v[1] < 0 ? 'しずんで見えない' : v[0] > 0.25 ? '東の空' : v[0] < -0.25 ? '西の空' : '南の空の高いところ';
    say(`${end ? '朝が近づいてきたよ。' : ''}${clockLabel(stars.clock)}。オリオン{座|ざ}のベテルギウスは${where}。星の集まりは形をたもったまま動いているね。`);
    syncStarsUi(true);
  }

  timeRange.addEventListener('input', () => { stars.playing = false; setClock(Number(timeRange.value), false); });
  timeRange.addEventListener('change', () => setClock(Number(timeRange.value), true));
  $('[data-az-space-hour]').addEventListener('click', () => setClock(stars.clock + 1, true));
  playBtn.addEventListener('click', () => {
    if (stars.clock >= CLOCK_RANGE.max) stars.clock = CLOCK_RANGE.min;
    stars.playing = !stars.playing;
    last = performance.now();
    syncStarsUi(true);
    if (!stars.playing) announceStars(false);
    invalidate();
  });
  $('[data-az-space-record]').addEventListener('click', () => {
    stars.recordedAt = Math.round(stars.clock * 2) / 2;
    stars.shapeAnswer = null;
    $('[data-az-space-shape-result]').textContent = '';
    say(`${clockLabel(stars.recordedAt)}の星の位置を{記録|きろく}したよ。時間をすすめて、くらべてみよう。`);
    syncStarsUi(true);
    invalidate();
  });
  root.querySelectorAll<HTMLButtonElement>('[data-az-space-look]').forEach((b) => {
    b.addEventListener('click', () => {
      stars.view = b.dataset.azSpaceLook as 'south' | 'north';
      groundCam.yaw = 0;
      groundCam.pitch = 0;
      say(stars.view === 'south'
        ? '南の空を見ているよ。左が東、右が西。'
        : '北の空を見ているよ。左が西、右が東。北斗七星とカシオペヤ{座|ざ}のあいだに{北極星|ほっきょくせい}があるよ。');
      syncStarsUi(true);
      invalidate();
    });
  });
  root.querySelectorAll<HTMLButtonElement>('[data-az-space-shape]').forEach((b) => {
    b.addEventListener('click', () => {
      stars.shapeAnswer = b.dataset.azSpaceShape as 'same' | 'changed';
      setRich($('[data-az-space-shape-result]'), stars.shapeAnswer === 'same'
        ? '⭕ そのとおり！ 線でむすんだ星のならび方（形）は変わらず、全体の{位置|いち}だけが変わったね。'
        : '△ オレンジの点線と今の線を、星どうしの{間|あいだ}に注目してくらべてみよう。');
      checkStarsClear();
    });
  });
  root.querySelectorAll<HTMLButtonElement>('[data-az-space-still-star]').forEach((b) => {
    b.addEventListener('click', () => {
      stars.stillAnswer = b.dataset.azSpaceStillStar!;
      setRich($('[data-az-space-still-result]'), stars.stillAnswer === 'polaris'
        ? '⭕ せいかい！ {北極星|ほっきょくせい}はほとんど動かず、北の空の星は{北極星|ほっきょくせい}のまわりを回るように動くよ。'
        : '△ 北の空を見て、時間をすすめてみよう。まわりの星が回っても、ほとんど動かない星があるよ。');
      checkStarsClear();
    });
  });

  function checkStarsClear() {
    if (!starsCleared(stars)) return;
    showTakeaway('stars',
      '星の集まりは、時間がたつと見える{位置|いち}は変わるけれど、ならび方（形）は変わらないよ。南の空の星は東から西へ動き、北の空の星は{北極星|ほっきょくせい}のまわりを回るように動く。ベテルギウスは赤っぽく、リゲルは青白く見えるように、星によって色や明るさがちがうよ。',
      '/science/grade-4/night-sky/', '📘 教科書でくわしく読む', !cleared.stars);
  }

  // ---------- start ----------
  planets.visited.clear();
  renderDestinations();
  renderCard();
  renderVisits();
  syncMoonUi();
  syncStarsUi(true);
  setMode('planets', false);
  if (still) useStill();
  else {
    showHint(HINTS.planets);
    aimOrbitCamera('earth');
    say(`${crew.petId ? '相棒といっしょに' : ''}ロケットで地球を出発する{準備|じゅんび}ができたよ。行き先をえらぼう！`);
  }
  if (!still) {
    // Resize redraws once even when nothing moves (reduced motion).
    new ResizeObserver(() => invalidate()).observe(view);
  }
  invalidate();
}
