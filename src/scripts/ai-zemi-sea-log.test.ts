// ABOUTME: Tests the sea-creature log (図鑑) kept in an AI Zemi profile.
// ABOUTME: Covers recording sightings and observations, normalisation, and the entries the page shows.
import { describe, expect, it } from 'vitest';
import { createEmptyProfile, normalizeProfile } from './ai-zemi-core';
import { metSeaVisitors, recordSeaVisitor, seaZukanEntries } from './ai-zemi-sea-log';

const day1 = new Date(2026, 11, 21, 10);
const day2 = new Date(2026, 11, 22, 10);

describe('recordSeaVisitor', () => {
  it('records the first day a creature was seen and keeps it on later sightings', () => {
    let p = recordSeaVisitor(createEmptyProfile(), 'イルカ', 'seen', day1);
    p = recordSeaVisitor(p, 'イルカ', 'seen', day2);
    expect(p.seaLog).toEqual({ イルカ: { firstSeen: '2026-12-21' } });
    expect(metSeaVisitors(p)).toEqual(['イルカ']);
  });

  it('marks a close observation, which also counts as meeting the creature', () => {
    let p = recordSeaVisitor(createEmptyProfile(), 'タコ', 'observed', day1);
    p = recordSeaVisitor(p, 'タコ', 'observed', day2);
    expect(p.seaLog?.タコ).toEqual({ firstSeen: '2026-12-21', observed: '2026-12-21' });
  });

  it('ignores names that are not sea visitors and does not change the original profile', () => {
    const before = createEmptyProfile();
    const after = recordSeaVisitor(before, 'ドラゴン', 'seen', day1);
    expect(after).toBe(before);
    expect(recordSeaVisitor(before, 'ラッコ', 'seen', day1)).not.toBe(before);
    expect(before.seaLog).toBeUndefined();
  });
});

describe('normalizeProfile keeps the sea log', () => {
  it('keeps valid entries and drops unknown names or broken dates', () => {
    const p = normalizeProfile({
      seaLog: {
        イルカ: { firstSeen: '2026-12-21', observed: '2026-12-22' },
        クジラ: { firstSeen: 'yesterday' },
        ドラゴン: { firstSeen: '2026-12-21' },
        ラッコ: { firstSeen: '2026-12-20', observed: 5 },
      },
    });
    expect(p.seaLog).toEqual({
      イルカ: { firstSeen: '2026-12-21', observed: '2026-12-22' },
      ラッコ: { firstSeen: '2026-12-20' },
    });
  });

  it('leaves the log out when there is none', () => {
    expect(normalizeProfile({}).seaLog).toBeUndefined();
  });
});

describe('seaZukanEntries', () => {
  it('lists all eight creatures in a fixed order with what the learner has found', () => {
    let p = recordSeaVisitor(createEmptyProfile(), 'イルカ', 'observed', day1);
    p = recordSeaVisitor(p, 'クジラ', 'seen', day2);
    const entries = seaZukanEntries(p);
    expect(entries.map(e => e.name)).toEqual(['ラッコ', 'イルカ', 'ジンベイザメ', 'クジラ', 'ウミガメ', 'タコ', 'イカ', 'アザラシ']);
    expect(entries[1]).toMatchObject({ met: true, observed: true, firstSeen: '2026-12-21', clue: '口の先はどんな形？' });
    expect(entries[3]).toMatchObject({ met: true, observed: false });
    expect(entries[0]).toMatchObject({ met: false, observed: false });
  });
});
