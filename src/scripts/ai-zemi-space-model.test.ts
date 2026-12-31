// ABOUTME: Unit tests for the space trip's learning model: Moon phases, the turning night sky, planets and comets.
// ABOUTME: Checks that the lit side of the Moon faces the Sun and that star patterns keep their shape as they move.
import { describe, expect, it } from 'vitest';
import { cross, dot, normalize, sub, type Vec3 } from './ai-zemi-space-math';
import {
  CONSTELLATIONS,
  MOON_TARGETS,
  PLANETS,
  PLANET_QUIZ,
  STARS,
  altAz,
  angularDistanceDeg,
  clockToLst,
  cometState,
  equatorialVector,
  illuminatedFraction,
  moonCleared,
  moonPhase,
  moonPosition,
  normalizeDeg,
  planetsCleared,
  skyRotation,
  starsCleared,
  sunSideAsSeen,
  toSky,
  OBSERVER_LAT,
} from './ai-zemi-space-model';

const SUN_DIR: Vec3 = [1, 0, 0];

/** Which side of the Moon looks lit to someone on Earth facing the Moon, with north (+Y) up. */
function litSideSeenFromEarth(theta: number): 'right' | 'left' | 'none' {
  const forward = normalize(moonPosition(theta, 6));
  const right = normalize(cross(forward, [0, 1, 0]));
  const k = dot(SUN_DIR, right);
  if (Math.abs(k) < 1e-6) return 'none';
  return k > 0 ? 'right' : 'left';
}

describe('Moon phases', () => {
  it('normalizes angles into 0..360', () => {
    expect(normalizeDeg(-30)).toBe(330);
    expect(normalizeDeg(725)).toBe(5);
  });

  it('lights none of the face at new moon and all of it at full moon', () => {
    expect(illuminatedFraction(0)).toBeCloseTo(0, 6);
    expect(illuminatedFraction(90)).toBeCloseTo(0.5, 6);
    expect(illuminatedFraction(180)).toBeCloseTo(1, 6);
    expect(illuminatedFraction(270)).toBeCloseTo(0.5, 6);
  });

  it('names the phases by the angle between the Sun and the Moon', () => {
    expect(moonPhase(0).id).toBe('new');
    expect(moonPhase(40).id).toBe('waxing-crescent');
    expect(moonPhase(90).id).toBe('first-quarter');
    expect(moonPhase(135).id).toBe('waxing-gibbous');
    expect(moonPhase(180).id).toBe('full');
    expect(moonPhase(270).id).toBe('last-quarter');
    expect(moonPhase(320).id).toBe('waning-crescent');
  });

  it('says the lit side faces the Sun, matching the 3D geometry seen from Japan', () => {
    for (const theta of [30, 60, 90, 120, 150, 210, 240, 270, 300, 330]) {
      expect(moonPhase(theta).litSide).toBe(litSideSeenFromEarth(theta));
    }
  });

  it('orbits counter-clockwise as seen from above the North Pole', () => {
    const a = moonPosition(0, 6);
    const b = moonPosition(10, 6);
    // Seen from +Y, counter-clockwise turns +X toward -Z.
    expect(cross(a, b)[1]).toBeGreaterThan(0);
  });

  it('says where the Sun is when we look at each phase', () => {
    expect(sunSideAsSeen(40)).toBe('right');
    expect(sunSideAsSeen(90)).toBe('right');
    expect(sunSideAsSeen(180)).toBe('behind');
    expect(sunSideAsSeen(270)).toBe('left');
    expect(sunSideAsSeen(3)).toBe('same');
  });

  it('clears the Moon challenge only when every target is made and its Sun question answered', () => {
    const ids = MOON_TARGETS.map((t) => t.id);
    expect(ids).toEqual(['waxing-crescent', 'first-quarter', 'full']);
    for (const t of MOON_TARGETS) {
      expect(t.accepts(t.example)).toBe(true);
      expect(sunSideAsSeen(t.example)).toBe(t.sunAnswer);
    }
    expect(MOON_TARGETS[2].accepts(90)).toBe(false);
    expect(moonCleared(new Set(['waxing-crescent', 'first-quarter']))).toBe(false);
    expect(moonCleared(new Set(ids))).toBe(true);
  });
});

describe('the night sky', () => {
  const byId = (id: string) => STARS.find((s) => s.id === id)!;

  it('keeps the rotation a pure rotation', () => {
    const m = skyRotation(clockToLst(21), OBSERVER_LAT);
    const col = (i: number): Vec3 => [m[i * 3], m[i * 3 + 1], m[i * 3 + 2]];
    for (let i = 0; i < 3; i += 1) {
      expect(dot(col(i), col(i))).toBeCloseTo(1, 6);
      for (let j = i + 1; j < 3; j += 1) expect(dot(col(i), col(j))).toBeCloseTo(0, 6);
    }
  });

  it('puts a star on the meridian at the zenith when its declination equals the latitude', () => {
    const v = toSky(equatorialVector(6, OBSERVER_LAT), skyRotation(6, OBSERVER_LAT));
    expect(altAz(v).altDeg).toBeCloseTo(90, 4);
  });

  it('keeps the shape of a constellation while it moves across the sky', () => {
    const early = skyRotation(clockToLst(19), OBSERVER_LAT);
    const late = skyRotation(clockToLst(23), OBSERVER_LAT);
    const a = byId('betelgeuse');
    const b = byId('rigel');
    const at = (s: typeof a, m: number[]) => toSky(equatorialVector(s.ra, s.dec), m);
    expect(angularDistanceDeg(at(a, early), at(b, early))).toBeCloseTo(angularDistanceDeg(at(a, late), at(b, late)), 6);
    const moved = angularDistanceDeg(at(a, early), at(a, late));
    expect(moved).toBeGreaterThan(30);
  });

  it('turns 15 degrees an hour around the pole', () => {
    const v = equatorialVector(5.9, 0);
    const moved = angularDistanceDeg(toSky(v, skyRotation(clockToLst(20), OBSERVER_LAT)), toSky(v, skyRotation(clockToLst(21), OBSERVER_LAT)));
    expect(moved).toBeCloseTo(15, 3);
  });

  it('keeps Polaris nearly still and at about the observer latitude above the north horizon', () => {
    const polaris = equatorialVector(byId('polaris').ra, byId('polaris').dec);
    const p19 = toSky(polaris, skyRotation(clockToLst(19), OBSERVER_LAT));
    const p05 = toSky(polaris, skyRotation(clockToLst(29), OBSERVER_LAT));
    expect(angularDistanceDeg(p19, p05)).toBeLessThan(2);
    const { altDeg, azDeg } = altAz(p19);
    expect(Math.abs(altDeg - OBSERVER_LAT)).toBeLessThan(1);
    expect(Math.min(azDeg, 360 - azDeg)).toBeLessThan(2);
  });

  it('shows Orion high in the south on a winter evening, rising from the east earlier', () => {
    const betel = byId('betelgeuse');
    const south = altAz(toSky(equatorialVector(betel.ra, betel.dec), skyRotation(clockToLst(22), OBSERVER_LAT)));
    expect(south.altDeg).toBeGreaterThan(40);
    expect(Math.abs(south.azDeg - 180)).toBeLessThan(25);
    const early = altAz(toSky(equatorialVector(betel.ra, betel.dec), skyRotation(clockToLst(18), OBSERVER_LAT)));
    expect(early.azDeg).toBeGreaterThan(70);
    expect(early.azDeg).toBeLessThan(130);
  });

  it('draws every constellation line between catalogued stars', () => {
    const ids = new Set(STARS.map((s) => s.id));
    for (const c of CONSTELLATIONS) {
      for (const [a, b] of c.lines) {
        expect(ids.has(a)).toBe(true);
        expect(ids.has(b)).toBe(true);
      }
    }
  });

  it('colours Betelgeuse reddish and Rigel bluish', () => {
    const [br, , bb] = byId('betelgeuse').rgb;
    const [rr, , rb] = byId('rigel').rgb;
    expect(br).toBeGreaterThan(bb);
    expect(rb).toBeGreaterThan(rr);
  });

  it('clears the star challenge after recording, waiting two hours and answering both questions', () => {
    const base = { recordedAt: 19, clock: 21, shapeAnswer: 'same', stillAnswer: 'polaris' } as const;
    expect(starsCleared(base)).toBe(true);
    expect(starsCleared({ ...base, recordedAt: null })).toBe(false);
    expect(starsCleared({ ...base, clock: 20 })).toBe(false);
    expect(starsCleared({ ...base, shapeAnswer: 'changed' })).toBe(false);
    expect(starsCleared({ ...base, stillAnswer: 'betelgeuse' })).toBe(false);
  });
});

describe('planets', () => {
  it('lists the eight planets in order from the Sun', () => {
    expect(PLANETS.map((p) => p.id)).toEqual(['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
    PLANETS.forEach((p, i) => {
      expect(p.order).toBe(i + 1);
      if (i > 0) {
        expect(p.au).toBeGreaterThan(PLANETS[i - 1].au);
        expect(p.orbit).toBeGreaterThan(PLANETS[i - 1].orbit + PLANETS[i - 1].radius);
      }
    });
  });

  it('marks the inner four as rocky and Jupiter as the largest', () => {
    expect(PLANETS.slice(0, 4).every((p) => p.kind === 'rocky')).toBe(true);
    expect(PLANETS.slice(4).every((p) => p.kind !== 'rocky')).toBe(true);
    const biggest = [...PLANETS].sort((a, b) => b.diameter - a.diameter)[0];
    expect(biggest.id).toBe('jupiter');
    expect(PLANETS.find((p) => p.id === 'earth')!.diameter).toBe(1);
  });

  it('compresses distances in the 3D view much more for far planets', () => {
    const earth = PLANETS.find((p) => p.id === 'earth')!;
    const neptune = PLANETS.find((p) => p.id === 'neptune')!;
    expect(neptune.orbit / earth.orbit).toBeLessThan(neptune.au / earth.au / 5);
  });

  it('accepts only right answers in the quiz and clears after four visits and every question', () => {
    for (const q of PLANET_QUIZ) expect(q.choices.some((c) => c.id === q.answer)).toBe(true);
    expect(planetsCleared(new Set(['earth', 'mars', 'jupiter']), PLANET_QUIZ.length)).toBe(false);
    expect(planetsCleared(new Set(['earth', 'mars', 'jupiter', 'saturn']), PLANET_QUIZ.length - 1)).toBe(false);
    expect(planetsCleared(new Set(['earth', 'mars', 'jupiter', 'saturn']), PLANET_QUIZ.length)).toBe(true);
  });
});

describe('comet', () => {
  it('points the tail away from the Sun all around its orbit', () => {
    for (let t = 0; t < 1; t += 0.1) {
      const c = cometState(t);
      const fromSun = normalize(sub(c.pos, [0, 0, 0]));
      expect(dot(c.tail, fromSun)).toBeGreaterThan(0.999);
    }
  });

  it('grows a longer tail near the Sun', () => {
    let near = cometState(0);
    let far = cometState(0);
    for (let t = 0; t < 1; t += 0.02) {
      const c = cometState(t);
      if (c.sunDistance < near.sunDistance) near = c;
      if (c.sunDistance > far.sunDistance) far = c;
    }
    expect(near.tailLength).toBeGreaterThan(far.tailLength);
  });
});
