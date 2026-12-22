// ABOUTME: Clear conditions for the second challenge of the eco-power, ecosystem, garden and lever labs.
// ABOUTME: The second challenge is stored as its own mission (e.g. sim:garden-2) so first-challenge progress stays as it was.

import { TOWN_BUDGET, simulateEcoPowerTown, simulateEcosystemCycles, simulateGarden, type MeadowPopulation, type TownPlan } from './ai-zemi-core';

export type LabChallenge = 1 | 2;
export const SECOND_CHALLENGE_LABS = ['eco-power', 'ecosystem', 'garden', 'lever'] as const;

export function labMissionId(lab: string, challenge: LabChallenge) {
  return challenge === 2 ? `${lab}-2` : lab;
}

export const GARDEN_SECOND_FENCE = 24;

export function checkGardenSecond(height: number, width: number) {
  const perimeter = 2 * (height + width);
  const area = height * width;
  // With a 24 m fence the sides add up to 12 m; 6 m × 6 m gives the most squares.
  return { perimeter, area, cleared: perimeter === GARDEN_SECOND_FENCE && area === 36 };
}

/** The fence is a fixed material: 20 m for the first challenge, 24 m for the second. */
export const GARDEN_FENCES = { 1: 20, 2: GARDEN_SECOND_FENCE } as const;
const GARDEN_MAX_SIDE = 9;

/** Heights a learner can pick so that both sides stay between 1 m and 9 m. */
export function gardenHeightRange(challenge: LabChallenge) {
  const half = GARDEN_FENCES[challenge] / 2;
  return { min: Math.max(1, half - GARDEN_MAX_SIDE), max: Math.min(GARDEN_MAX_SIDE, half - 1) };
}

/** With the whole fence used, choosing the height decides the width. */
export function gardenWithFence(challenge: LabChallenge, requestedHeight: number) {
  const { min, max } = gardenHeightRange(challenge);
  const height = Math.min(max, Math.max(min, Math.round(requestedHeight)));
  const width = GARDEN_FENCES[challenge] / 2 - height;
  const run = challenge === 2 ? checkGardenSecond(height, width) : simulateGarden(height, width);
  return { height, width, ...run };
}

export interface TwoHookPlan {
  weights: number;
  arm: number;
  weights2: number;
  arm2: number;
}

export function checkLeverTwoHooks(plan: TwoHookPlan) {
  const left = 3 * 2;
  const right = plan.weights * plan.arm + plan.weights2 * plan.arm2;
  const down: 'left' | 'right' | 'level' = left === right ? 'level' : left > right ? 'left' : 'right';
  const samePlace = plan.arm === plan.arm2;
  return { left, right, down, samePlace, cleared: down === 'level' && !samePlace };
}

export const POWER_WEATHERS = ['sunny', 'windy', 'cloudy'] as const;

export function checkEcoPowerAllWeather(plan: Omit<TownPlan, 'weather'>) {
  const days = POWER_WEATHERS.map(weather => ({ weather, ...simulateEcoPowerTown({ ...plan, weather }) }));
  const cost = days[0].cost;
  return { days, cost, cleared: cost <= TOWN_BUDGET && days.every(day => day.unmet === 0) };
}

// The shown run is 20 turns; a longer hidden run makes sure a slowly shrinking island cannot clear.
export const ECOSYSTEM_LONG_RUN_TURNS = 60;

export function checkEcosystemDryDays(plan: MeadowPopulation) {
  const run = simulateEcosystemCycles({ ...plan, rain: 'dry' });
  const lastsLongRun = simulateEcosystemCycles({ ...plan, rain: 'dry' }, ECOSYSTEM_LONG_RUN_TURNS).survived;
  return { ...run, lastsLongRun, cleared: run.cleared && lastsLongRun };
}
