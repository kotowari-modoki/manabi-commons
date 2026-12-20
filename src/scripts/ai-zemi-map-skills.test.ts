// ABOUTME: Checks the island map skill logic: directions, map symbols, scale distances and contours.
// ABOUTME: Guards that every generated question has one clear, correct answer.
import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_GOALS, HILL, MAP_POINTS, MAP_SYMBOLS, bearingDeg, centerOn, contourRings, directionName,
  directionTapQuestions, facilityScaleQuestions, hillContours, hillLayers, hillMesh, mapDistanceCm,
  northAngleDeg, parseRuby, realDistanceM, scaleQuestions, symbolQuestions,
} from './ai-zemi-map-skills';
import { homeView, islands, mapCamera } from './ai-zemi-islands';
import { MASTERY_CURRICULUM } from './ai-zemi-core';

const point = (id: string) => MAP_POINTS.find(p => p.id === id)!;

describe('bearings', () => {
  it('measures clockwise from north, with north toward smaller z', () => {
    expect(bearingDeg({ x: 0, z: 0 }, { x: 0, z: -1 })).toBeCloseTo(0);
    expect(bearingDeg({ x: 0, z: 0 }, { x: 1, z: 0 })).toBeCloseTo(90);
    expect(bearingDeg({ x: 0, z: 0 }, { x: 0, z: 1 })).toBeCloseTo(180);
    expect(bearingDeg({ x: 0, z: 0 }, { x: -1, z: 0 })).toBeCloseTo(270);
    expect(bearingDeg({ x: 0, z: 0 }, { x: 1, z: -1 })).toBeCloseTo(45);
  });

  it('names eight and four directions', () => {
    expect(directionName(0, 8)).toBe('北');
    expect(directionName(44, 8)).toBe('北東');
    expect(directionName(135, 8)).toBe('南東');
    expect(directionName(225, 8)).toBe('南西');
    expect(directionName(315, 8)).toBe('北西');
    expect(directionName(350, 8)).toBe('北');
    expect(directionName(100, 4)).toBe('東');
    expect(directionName(260, 4)).toBe('西');
  });
});

describe('map points', () => {
  it('names each island after its curriculum category', () => {
    for (const cat of MASTERY_CURRICULUM) expect(point(cat.id).label).toBe(`${cat.name}の島`);
  });

  it('places every facility on its island', () => {
    for (const p of MAP_POINTS.filter(p => p.kind === 'facility')) {
      const island = islands.find(i => i.id === p.islandId)!;
      expect(Math.hypot(p.x - island.x, p.z - island.z)).toBeLessThan(island.radius);
    }
  });

  it('gives every symbol a meaning and the origin of its shape', () => {
    for (const s of MAP_SYMBOLS) {
      expect(s.label.length).toBeGreaterThan(0);
      expect(s.origin.length).toBeGreaterThan(5);
    }
  });

  it('asks each facility symbol once with three distinct choices', () => {
    const qs = symbolQuestions();
    expect(qs).toHaveLength(MAP_POINTS.filter(p => p.kind === 'facility').length);
    for (const q of qs) {
      expect(new Set(q.choices).size).toBe(3);
      expect(q.choices).toContain(q.answer);
    }
  });
});

describe('scale', () => {
  it('converts map centimeters with the scale ratio into meters', () => {
    expect(realDistanceM(4, 25000)).toBe(1000);
    expect(realDistanceM(3.5, 10000)).toBe(350);
    expect(realDistanceM(2.5, 50000)).toBe(1250);
  });

  it('asks only pairs whose ruler reading is close to a half centimeter', () => {
    const qs = scaleQuestions();
    expect(qs.length).toBeGreaterThanOrEqual(4);
    for (const q of qs) {
      const measured = mapDistanceCm(point(q.fromId), point(q.toId));
      expect(Math.abs(measured - q.cm)).toBeLessThanOrEqual(0.12);
      expect(q.cm * 2).toBe(Math.round(q.cm * 2));
      expect(q.answerM).toBe(realDistanceM(q.cm, q.scale));
      expect(q.choicesM).toContain(q.answerM);
      expect(new Set(q.choicesM).size).toBe(3);
      for (const m of q.choicesM) expect(Number.isInteger(m)).toBe(true);
    }
  });
});

describe('contours', () => {
  const rings = contourRings({ levels: [10, 20, 30, 40], gentle: 0.6, steep: 0.2 });

  it('nests each higher ring inside the lower one', () => {
    for (let i = 1; i < rings.length; i++) {
      expect(rings[i].west).toBeGreaterThan(rings[i - 1].west);
      expect(rings[i].east).toBeLessThan(rings[i - 1].east);
    }
  });

});

describe('ruby markup', () => {
  it('splits {base|reading} into ruby parts and keeps plain text', () => {
    expect(parseRuby('{方位|ほうい}を見よう')).toEqual([{ base: '方位', rt: 'ほうい' }, 'を見よう']);
    expect(parseRuby('北と{縮尺|しゅくしゃく}')).toEqual(['北と', { base: '縮尺', rt: 'しゅくしゃく' }]);
    expect(parseRuby('ルビなし')).toEqual(['ルビなし']);
  });

  it('gives the plain reading text without braces', () => {
    const plain = (t: string) => parseRuby(t).map(p => (typeof p === 'string' ? p : p.base)).join('');
    for (const s of MAP_SYMBOLS) expect(plain(s.origin)).not.toMatch(/[{}|]/);
  });
});

describe('activity goals', () => {
  it('asks no more questions per round than each activity has', () => {
    expect(ACTIVITY_GOALS.direction).toBeLessThanOrEqual(directionTapQuestions(4).length);
    expect(ACTIVITY_GOALS.direction).toBeLessThanOrEqual(directionTapQuestions(8).length);
    expect(ACTIVITY_GOALS.symbol).toBeLessThanOrEqual(symbolQuestions().length);
    expect(ACTIVITY_GOALS.scale).toBeLessThanOrEqual(facilityScaleQuestions().length);
    expect(ACTIVITY_GOALS.contour).toBeGreaterThan(0);
  });
});

describe('direction tap questions', () => {
  for (const mode of [4, 8] as const) {
    it(`accepts exactly the islands lying in the asked direction (${mode} directions)`, () => {
      const qs = directionTapQuestions(mode);
      expect(qs.length).toBeGreaterThanOrEqual(4);
      for (const q of qs) {
        const from = point(q.fromId);
        expect(from.kind).toBe('facility');
        expect(q.islandIds.length).toBeGreaterThan(0);
        for (const island of MAP_POINTS.filter(p => p.kind === 'island' && p.id !== from.islandId)) {
          const inDirection = directionName(bearingDeg(from, island), mode) === q.answer;
          expect(q.islandIds.includes(island.id)).toBe(inDirection);
        }
      }
    });
  }

  it('uses diagonal directions in the eight-direction set', () => {
    expect(directionTapQuestions(8).some(q => q.answer.length === 2)).toBe(true);
  });

  it('does not ask the same direction twice in a row', () => {
    const answers = directionTapQuestions(4).slice(0, 4).map(q => q.answer);
    expect(new Set(answers).size).toBe(4);
  });
});

describe('facility scale questions', () => {
  it('measures only between two map symbols', () => {
    for (const q of facilityScaleQuestions()) {
      expect(point(q.fromId).kind).toBe('facility');
      expect(point(q.toId).kind).toBe('facility');
    }
  });
});

describe('contour hill', () => {
  it('stacks one layer per contour interval up to the summit', () => {
    const layers = hillLayers();
    expect(layers).toHaveLength(HILL.levels.length - 1);
    expect(layers.map(l => l.height)).toEqual(HILL.levels.slice(0, -1));
    for (let i = 1; i < layers.length; i++) {
      expect(layers[i].rx).toBeLessThan(layers[i - 1].rx);
      expect(layers[i].bottom).toBeCloseTo(layers[i - 1].top);
    }
    const ys = hillMesh().positions.filter((_, i) => i % 3 === 1);
    expect(Math.max(...ys)).toBeCloseTo(HILL.levels[HILL.levels.length - 1] * HILL.yPerMeter);
  });

  it('crowds the contour lines on the east side', () => {
    const lines = hillContours();
    const westGap = lines[1].cx - lines[1].rx - (lines[0].cx - lines[0].rx);
    const eastGap = lines[0].cx + lines[0].rx - (lines[1].cx + lines[1].rx);
    expect(westGap).toBeGreaterThan(eastGap * 1.5);
  });

  it('stays in open water, clear of every island coast', () => {
    const base = hillLayers()[0];
    for (let a = 0; a < 360; a += 10) {
      const r = (a * Math.PI) / 180;
      const x = base.cx + base.rx * Math.cos(r), z = HILL.z + base.rz * Math.sin(r);
      for (const island of islands) expect(Math.hypot(x - island.x, z - island.z)).toBeGreaterThan(island.radius * 1.15);
    }
  });
});

describe('camera helpers', () => {
  it('finds north at the top of the home view and turns it with the map', () => {
    expect(northAngleDeg(mapCamera(homeView, 1.5), 1.5)).toBeCloseTo(0);
    const turned = northAngleDeg(mapCamera({ ...homeView, yaw: 0.5 }, 1.5), 1.5);
    expect(Math.abs(turned)).toBeGreaterThan(20);
    expect(Math.abs(turned)).toBeLessThan(90);
  });

  it('centers a point by offsetting the zoomed view, within the pan limit', () => {
    const v = centerOn(homeView, 0.2, -0.1, 2);
    expect(v.zoom).toBe(2);
    expect(v.offsetX).toBeCloseTo(-0.4);
    expect(v.offsetY).toBeCloseTo(0.2);
    expect(centerOn(homeView, 0.9, 0, 1.5).offsetX).toBeCloseTo(-0.5);
  });
});
