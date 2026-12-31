// ABOUTME: Pure, simplified models for the town-systems and changing-quantity labs.
// ABOUTME: Numbers are abstract units for learning, not measurements of a real town.

export const TOWN_FAMILIES = 10;
export const TOWN_LANDFILL_CAPACITY = 540;
export const TOWN_GOAL_YEARS = 15;
const WATER_SUPPLY = { usual: 100, dry: 80 } as const;
const WATER_USE = { usual: 10, saving: 7 };
const WASTE_BAGS = { burned: 10, sortedBurned: 6 };
// Ash from burned bags fills the landfill: every 2 burned bags fill 1 unit a year.
const BURNED_BAGS_PER_LANDFILL_UNIT = 2;

/** Years the landfill lasts when every family sorts its waste. */
export const TOWN_LANDFILL_LONGEST_YEARS = Math.floor(
  TOWN_LANDFILL_CAPACITY / (TOWN_FAMILIES * WASTE_BAGS.sortedBurned / BURNED_BAGS_PER_LANDFILL_UNIT),
);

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
  const landfillPerYear = burned / BURNED_BAGS_PER_LANDFILL_UNIT;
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

const RULES = {
  times3plus1: { label: '□×3＋1', value: (n: number) => n * 3 + 1 },
  times4: { label: '□×4', value: (n: number) => n * 4 },
  plus3: { label: '□＋3', value: (n: number) => n + 3 },
  times2: { label: '□×2', value: (n: number) => n * 2 },
  plus2: { label: '□＋2', value: (n: number) => n + 2 },
  times2plus1: { label: '□×2＋1', value: (n: number) => n * 2 + 1 },
};

export type PatternRuleId = keyof typeof RULES;
const rules = (...ids: PatternRuleId[]) => ids.map(id => ({ id, label: RULES[id].label }));

// Matchsticks: squares in one row share a side, so each new square adds 3 sticks.
// Water: the tank deepens 2 cm every minute.
export const PATTERN_SCENES = {
  matches: { answer: 'times3plus1', proportional: false, rules: rules('times3plus1', 'times4', 'plus3') },
  water: { answer: 'times2', proportional: true, rules: rules('times2', 'plus2', 'times2plus1') },
} as const;

export type PatternScene = keyof typeof PATTERN_SCENES;
export const PATTERN_MAX = 8;
export const PATTERN_MIN_ROWS = 3;

export function ruleValue(rule: PatternRuleId, n: number) {
  return RULES[rule].value(n);
}

export function patternValue(scene: PatternScene, n: number) {
  return ruleValue(PATTERN_SCENES[scene].answer, n);
}

export type PatternCheck =
  | { status: 'need-more' | 'proportion-wrong' | 'correct' }
  | { status: 'rule-wrong'; row: { n: number; actual: number; predicted: number } };

export function checkPatternRule(
  scene: PatternScene, measured: number[], rule: PatternRuleId, proportional: boolean,
): PatternCheck {
  const rows = [...new Set(measured)].sort((a, b) => a - b);
  if (rows.length < PATTERN_MIN_ROWS) return { status: 'need-more' };
  // Two different straight-line rules agree on at most one row, so three rows always expose a wrong rule.
  const broken = rows.find(n => ruleValue(rule, n) !== patternValue(scene, n));
  if (broken !== undefined) {
    return { status: 'rule-wrong', row: { n: broken, actual: patternValue(scene, broken), predicted: ruleValue(rule, broken) } };
  }
  return proportional === PATTERN_SCENES[scene].proportional ? { status: 'correct' } : { status: 'proportion-wrong' };
}
