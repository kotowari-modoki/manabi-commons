// ABOUTME: Keeps the sea-creature log (図鑑) of an AI Zemi profile: who was met on the map and who was observed.
// ABOUTME: Pure functions over the profile; the page and the map call them through updateProfile.
import {
  localDateKey, SEA_VISITOR_CLUES, SEA_VISITORS,
  type AiZemiProfileV2, type SeaVisitor,
} from './ai-zemi-core';

export type SeaVisitorEvent = 'seen' | 'observed';

export const SEA_VISITOR_ICONS: Record<SeaVisitor, string> = {
  ラッコ: '🦦', イルカ: '🐬', ジンベイザメ: '🦈', クジラ: '🐳',
  ウミガメ: '🐢', タコ: '🐙', イカ: '🦑', アザラシ: '🦭',
};

function isSeaVisitor(name: string): name is SeaVisitor {
  return (SEA_VISITORS as readonly string[]).includes(name);
}

/** Records a sighting; an observation up close also counts as meeting the creature. First dates are kept. */
export function recordSeaVisitor(
  profile: AiZemiProfileV2,
  name: string,
  event: SeaVisitorEvent,
  now: Date = new Date(),
): AiZemiProfileV2 {
  if (!isSeaVisitor(name)) return profile;
  const today = localDateKey(now);
  const current = profile.seaLog?.[name];
  const firstSeen = current?.firstSeen ?? today;
  const observed = current?.observed ?? (event === 'observed' ? today : undefined);
  if (current && current.firstSeen === firstSeen && current.observed === observed) return profile;
  return {
    ...profile,
    seaLog: { ...profile.seaLog, [name]: observed ? { firstSeen, observed } : { firstSeen } },
  };
}

export function metSeaVisitors(profile: AiZemiProfileV2): SeaVisitor[] {
  return SEA_VISITORS.filter(name => profile.seaLog?.[name]);
}

export interface SeaZukanEntry {
  name: SeaVisitor;
  clue: string;
  met: boolean;
  observed: boolean;
  firstSeen: string | null;
}

export function seaZukanEntries(profile: AiZemiProfileV2): SeaZukanEntry[] {
  return SEA_VISITORS.map(name => {
    const entry = profile.seaLog?.[name];
    return {
      name,
      clue: SEA_VISITOR_CLUES[name],
      met: Boolean(entry),
      observed: Boolean(entry?.observed),
      firstSeen: entry?.firstSeen ?? null,
    };
  });
}
