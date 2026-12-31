// ABOUTME: Deterministic juice stand model for AI Zemi Day 3 (price, stock, weather and eco cups).
// ABOUTME: One-day and five-day results share the rules that decide clears and the learner's feedback.

export const JUICE_UNIT_COST = 80;
export const JUICE_ECO_EXTRA = 10;
export const JUICE_FIXED_COST = 400;
/** One-day challenge: profit and at most this many cups left over. */
export const JUICE_DAY_MAX_LEFTOVER = 5;
/** Five-day challenge: total profit and at most this share of the stock left over. */
export const JUICE_WEEK_MAX_LOSS_RATE = 20;

/** Starts with too much stock, so neither challenge is met until the learner changes the plan. */
export const JUICE_START = { price: 150, stock: 50 } as const;

export const JUICE_WEATHER = {
  sunny: { label: '☀️ 晴れ', demand: 1.2 },
  cloudy: { label: '☁️ くもり', demand: 1 },
  rainy: { label: '☔ 雨', demand: 0.65 },
} as const;

export const JUICE_WEEK = [
  { day: 1, label: '晴れ ☀️', demand: 1.2 },
  { day: 2, label: 'くもり ☁️', demand: 1 },
  { day: 3, label: 'あつい晴れ ☀️🔥', demand: 1.4 },
  { day: 4, label: '雨 ☔', demand: 0.65 },
  { day: 5, label: '晴れ ☀️', demand: 1.15 },
] as const;

export interface JuiceDayPlan {
  price: number;
  stock: number;
  /** How many more (or fewer) people want juice than on a cloudy day. */
  weather: number;
  eco: boolean;
}

function demandFor(price: number, weather: number, eco: boolean) {
  const base = Math.max(0, Math.round((310 - price) / 5));
  return Math.max(0, Math.round((base + (eco ? 3 : 0)) * weather));
}

export function simulateJuiceDay({ price, stock, weather, eco }: JuiceDayPlan) {
  const demand = demandFor(price, weather, eco);
  const sold = Math.min(stock, demand);
  const leftover = stock - sold;
  const missed = Math.max(0, demand - stock);
  const revenue = sold * price;
  const totalCost = stock * (JUICE_UNIT_COST + (eco ? JUICE_ECO_EXTRA : 0)) + JUICE_FIXED_COST;
  const profit = revenue - totalCost;
  const lossRate = stock > 0 ? Math.round((leftover / stock) * 100) : 0;
  return {
    demand, sold, leftover, missed, revenue, totalCost, profit, lossRate,
    achieved: profit > 0 && leftover <= JUICE_DAY_MAX_LEFTOVER,
  };
}

export type JuiceDay = ReturnType<typeof simulateJuiceDay>;

export function simulateJuiceWeek({ price, stocks, eco }: { price: number; stocks: readonly number[]; eco: boolean }) {
  const days = JUICE_WEEK.map((w, i) => simulateJuiceDay({ price, stock: stocks[i], weather: w.demand, eco }));
  const sum = (key: 'profit' | 'sold' | 'leftover' | 'missed') => days.reduce((acc, d) => acc + d[key], 0);
  const totalStock = stocks.slice(0, JUICE_WEEK.length).reduce((acc, s) => acc + s, 0);
  const totalLeftover = sum('leftover');
  const totalProfit = sum('profit');
  const lossRate = totalStock > 0 ? Math.round((totalLeftover / totalStock) * 100) : 0;
  return {
    days,
    totalProfit,
    totalSold: sum('sold'),
    totalLeftover,
    totalMissed: sum('missed'),
    totalStock,
    lossRate,
    achieved: totalProfit > 0 && lossRate <= JUICE_WEEK_MAX_LOSS_RATE,
  };
}

export type JuicePrediction = 'profit' | 'leftover' | 'soldout';

/**
 * Turns a run into facts that match the three predictions, using the same rule as the challenge
 * of that scope: more than 5 cups for one day, more than 20% of the stock for five days.
 */
export function describeJuiceOutcome(
  run: { profit?: number; totalProfit?: number; leftover?: number; totalLeftover?: number; missed?: number; totalMissed?: number; lossRate: number; achieved: boolean },
  scope: 'day' | 'week',
) {
  const profit = run.totalProfit ?? run.profit ?? 0;
  const leftover = run.totalLeftover ?? run.leftover ?? 0;
  const missed = run.totalMissed ?? run.missed ?? 0;
  const tooMuchLeftover = scope === 'day' ? leftover > JUICE_DAY_MAX_LEFTOVER : run.lossRate > JUICE_WEEK_MAX_LOSS_RATE;
  const facts: Record<JuicePrediction, boolean> = {
    profit: run.achieved,
    leftover: tooMuchLeftover,
    soldout: missed > 0,
  };
  const leftoverRule = scope === 'day' ? `${JUICE_DAY_MAX_LEFTOVER}杯` : `ロス${JUICE_WEEK_MAX_LOSS_RATE}%`;
  const leftoverAmount = scope === 'day' ? `${leftover}杯` : `${leftover}杯・ロス${run.lossRate}%`;
  const lines = [
    profit > 0 ? `黒字（+${profit}円）` : profit === 0 ? '利益は0円' : `赤字（${profit}円）`,
    `売れ残り ${leftoverAmount}（${tooMuchLeftover ? `${leftoverRule}をこえた` : `${leftoverRule}以下`}）`,
    missed > 0 ? `売り切れて ${missed}人が買えなかった` : '売り切れはなかった',
  ];
  return { facts, lines };
}
