// ABOUTME: Pure, simplified models for the town-systems and changing-quantity labs.
// ABOUTME: Numbers are abstract units for learning, not measurements of a real town.

export const TOWN_FAMILIES = 10;
export const TOWN_LANDFILL_CAPACITY = 240;
export const TOWN_GOAL_YEARS = 15;
const WATER_SUPPLY = { usual: 100, dry: 80 } as const;
const WATER_USE = { usual: 10, saving: 7 };
const WASTE_BAGS = { burned: 10, sortedBurned: 6 };
const LANDFILL_PER_FAMILY = { unsorted: 3, sorted: 1 };

export type TownSeason = keyof typeof WATER_SUPPLY;

export interface TownSystemsPlan {
  savers: number;
  sorters: number;
  season: TownSeason;
}

const families = (n: number) => Math.min(TOWN_FAMILIES, Math.max(0, Math.round(n)));

export function simulateTownSystems(plan: TownSystemsPlan) {
  const savers = families(plan.savers);
  const sorters = families(plan.sorters);
  const supply = WATER_SUPPLY[plan.season];
  const used = savers * WATER_USE.saving + (TOWN_FAMILIES - savers) * WATER_USE.usual;
  const short = Math.max(0, used - supply);
  const water = { supply, used, short, cleanedToRiver: used - short };

  const burned = sorters * WASTE_BAGS.sortedBurned + (TOWN_FAMILIES - sorters) * WASTE_BAGS.burned;
  const landfillPerYear = sorters * LANDFILL_PER_FAMILY.sorted
    + (TOWN_FAMILIES - sorters) * LANDFILL_PER_FAMILY.unsorted;
  const waste = {
    burned,
    recycled: TOWN_FAMILIES * WASTE_BAGS.burned - burned,
    landfillPerYear,
    landfillYears: Math.floor(TOWN_LANDFILL_CAPACITY / landfillPerYear),
  };
  return {
    water,
    waste,
    cleared: plan.season === 'dry' && short === 0 && waste.landfillYears >= TOWN_GOAL_YEARS,
  };
}
