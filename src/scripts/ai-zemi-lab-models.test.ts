// ABOUTME: Tests the simplified town-systems and changing-quantity lab models.
// ABOUTME: Keeps the numbers children see small, whole and consistent with the clear rules.

import { describe, expect, it } from 'vitest';
import { simulateTownSystems } from './ai-zemi-lab-models';

describe('town systems lab', () => {
  it('sends enough water on a usual day even when no family saves water', () => {
    const run = simulateTownSystems({ savers: 0, sorters: 0, season: 'usual' });
    expect(run.water).toEqual({ supply: 100, used: 100, short: 0, cleanedToRiver: 100 });
  });

  it('needs at least 7 of 10 families saving water in a dry summer', () => {
    expect(simulateTownSystems({ savers: 6, sorters: 10, season: 'dry' }).water)
      .toMatchObject({ supply: 80, used: 82, short: 2 });
    expect(simulateTownSystems({ savers: 7, sorters: 10, season: 'dry' }).water)
      .toMatchObject({ used: 79, short: 0 });
  });

  it('turns sorted waste into resources and makes the landfill last longer', () => {
    expect(simulateTownSystems({ savers: 0, sorters: 0, season: 'usual' }).waste)
      .toEqual({ burned: 100, recycled: 0, landfillPerYear: 30, landfillYears: 8 });
    expect(simulateTownSystems({ savers: 0, sorters: 10, season: 'usual' }).waste)
      .toEqual({ burned: 60, recycled: 40, landfillPerYear: 10, landfillYears: 24 });
    expect(simulateTownSystems({ savers: 0, sorters: 6, season: 'usual' }).waste.landfillYears).toBe(13);
    expect(simulateTownSystems({ savers: 0, sorters: 7, season: 'usual' }).waste.landfillYears).toBe(15);
  });

  it('clears only when a dry summer has no shortage and the landfill lasts 15 years', () => {
    expect(simulateTownSystems({ savers: 7, sorters: 7, season: 'dry' }).cleared).toBe(true);
    expect(simulateTownSystems({ savers: 10, sorters: 6, season: 'dry' }).cleared).toBe(false);
    expect(simulateTownSystems({ savers: 6, sorters: 10, season: 'dry' }).cleared).toBe(false);
    expect(simulateTownSystems({ savers: 10, sorters: 10, season: 'usual' }).cleared).toBe(false);
  });

  it('keeps family counts inside 0 to 10', () => {
    expect(simulateTownSystems({ savers: 15, sorters: -3, season: 'usual' }))
      .toEqual(simulateTownSystems({ savers: 10, sorters: 0, season: 'usual' }));
  });
});
