// ABOUTME: Tests the AI Zemi explorer avatar and companion pet SVG builder.
// ABOUTME: Covers equipment layers, pet placement, fallbacks, and accessible labelling.
import { describe, expect, it } from 'vitest';
import { buildAvatarSvg } from './ai-zemi-avatar';

const base = { hat: null, outfit: 'starter', item: null } as const;

describe('buildAvatarSvg', () => {
  it('draws the explorer alone and centred when no pet is chosen', () => {
    const svg = buildAvatarSvg(base, null);
    expect(svg).toContain('data-az-av="kid"');
    expect(svg).toContain('translate(100 0)');
    expect(svg).not.toContain('data-az-av="pet"');
    expect(svg).toMatch(/role="img" aria-label="[^"]*探検家/);
  });

  it.each(['hat-explorer', 'hat-leaf', 'hat-space'])('draws the %s hat', (hat) => {
    expect(buildAvatarSvg({ ...base, hat }, null)).toContain(`data-az-part="${hat}"`);
  });

  it.each(['outfit-lab', 'outfit-nature', 'outfit-star'])('draws the %s outfit', (outfit) => {
    expect(buildAvatarSvg({ ...base, outfit }, null)).toContain(`data-az-part="${outfit}"`);
  });

  it.each(['item-loupe', 'item-compass', 'item-tablet'])('puts the %s in hand', (item) => {
    expect(buildAvatarSvg({ ...base, item }, null)).toContain(`data-az-part="${item}"`);
  });

  it.each(['pet-owl', 'pet-fox', 'pet-penguin'])('places the %s beside a shifted explorer', (pet) => {
    const svg = buildAvatarSvg(base, pet);
    expect(svg).toContain(`data-az-part="${pet}"`);
    expect(svg).toContain('translate(72 0)');
    expect(svg).toContain('data-az-av="pet"');
  });

  it('falls back to the starter outfit and ignores unknown parts', () => {
    const svg = buildAvatarSvg({ hat: 'hat-x', outfit: 'outfit-x', item: 'item-x' }, 'pet-x');
    expect(svg).toContain('data-az-part="starter"');
    expect(svg).not.toContain('data-az-part="hat-x"');
    expect(svg).not.toContain('data-az-av="pet"');
  });

  it('names the worn parts in the label for screen readers', () => {
    const svg = buildAvatarSvg({ hat: 'hat-leaf', outfit: 'outfit-lab', item: 'item-loupe' }, 'pet-owl');
    expect(svg).toMatch(/aria-label="[^"]*リーフ帽[^"]*白衣[^"]*ルーペ[^"]*フクロウ/);
  });
});
