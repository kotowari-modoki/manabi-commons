// ABOUTME: Checks the 3D explorer and companions: every shop item changes the model, and the pair moves sensibly.
// ABOUTME: Runs on the plain meshes and placements, without a GPU.
import { describe, expect, it } from 'vitest';
import { avatarPose } from './ai-zemi-avatar-scene';
import { LEG, buildArm, buildEyes, buildKid, buildPet, hexToRgb } from './ai-zemi-characters';

const starter = { hat: null, outfit: 'starter', item: null };
const size = (equipped: Parameters<typeof buildKid>[0]) => buildKid(equipped).positions.length;
const models = {
  kid: buildKid(starter, { legs: true }), arm: buildArm('starter'), pet: buildPet('pet-fox'),
  eyes: { kid: [buildEyes('kid'), buildEyes('kid', false)], pet: [buildEyes('pet-fox'), buildEyes('pet-fox', false)] },
} as Parameters<typeof avatarPose>[0];

describe('3D characters', () => {
  it('gives every hat, outfit and held item its own shape', () => {
    const counts = [
      starter,
      ...['hat-explorer', 'hat-leaf', 'hat-space'].map(hat => ({ ...starter, hat })),
      ...['outfit-lab', 'outfit-nature', 'outfit-star'].map(outfit => ({ ...starter, outfit })),
      ...['item-loupe', 'item-compass', 'item-tablet'].map(item => ({ ...starter, item })),
    ].map(size);
    expect(new Set(counts).size).toBe(counts.length);
  });

  it('stands on the soles and faces forward', () => {
    const { positions } = models.kid;
    expect(Math.min(...positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(-LEG, 1);
    const eyes = buildEyes('kid').positions.filter((_, i) => i % 3 === 2);
    expect(Math.min(...eyes)).toBeGreaterThan(0.15);
  });

  it('has the proportions of a small child: a head as tall as the rest, and eyes in its lower half', () => {
    const y = (values: number[]) => values.filter((_, i) => i % 3 === 1);
    const top = Math.max(...y(models.kid.positions)), eyes = y(buildEyes('kid').positions);
    const middle = (Math.max(...eyes) + Math.min(...eyes)) / 2, height = top + LEG;
    expect((middle + LEG) / height).toBeLessThan(0.66);
    expect(Math.max(...eyes) - Math.min(...eyes)).toBeGreaterThan(height * 0.09);
  });

  it('keeps every eye on the front of its face, open or closed', () => {
    for (const who of ['kid', 'pet-owl', 'pet-fox', 'pet-penguin']) {
      for (const open of [true, false]) {
        const { positions, normals } = buildEyes(who, open);
        expect(Math.min(...positions.filter((_, i) => i % 3 === 2))).toBeGreaterThan(0.12);
        expect(normals.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('returns no companion for an unknown id', () => {
    expect(buildPet(null)).toBeNull();
    expect(buildPet('pet-x')).toBeNull();
    expect(hexToRgb('#ff0000')).toEqual([1, 0, 0]);
  });

  it('jumps after a tap and lands on the same spot', () => {
    const height = (jumped: number) => avatarPose(models, 0.2, jumped)[0].items[0].at[1];
    expect(height(0.35)).toBeGreaterThan(height(Infinity) + 0.2);
    expect(height(0.8)).toBe(height(Infinity));
  });

  it('closes the eyes for a moment only', () => {
    const closed = Array.from({ length: 460 }, (_, i) => avatarPose(models, i / 100)[1].shape === models.eyes.kid[1]).filter(Boolean).length;
    expect(closed).toBeGreaterThan(5);
    expect(closed).toBeLessThan(40);
  });
});
