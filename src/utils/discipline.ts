import { months } from "../constants";
import { Budget, SavingPlan } from "../types";
import { roundMoney } from "./format";

export interface StreakInfo {
  currentStreak: number;
  longestStreak: number;
}

/**
 * Compute consecutive months where total saved >= total monthly saving target (> 0).
 */
export const calculateSavingsStreak = (plans: SavingPlan[]): StreakInfo => {
  const byMonth = new Map<string, { saved: number; target: number }>();

  plans.forEach((p) => {
    if (!p.date) return;
    const d = p.date instanceof Date ? p.date : new Date(p.date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const curr = byMonth.get(key) ?? { saved: 0, target: 0 };
    byMonth.set(key, {
      saved: roundMoney(curr.saved + (p.amount ?? 0)),
      target: roundMoney(curr.target + (p.targetAmount ?? 0))
    });
  });

  const sortedKeys = Array.from(byMonth.keys()).sort();
  let longest = 0;
  let running = 0;

  for (const key of sortedKeys) {
    const val = byMonth.get(key)!;
    if (val.target > 0 && val.saved >= val.target) {
      running += 1;
      if (running > longest) longest = running;
    } else if (val.target > 0) {
      running = 0;
    }
  }

  // Current streak walks backwards from the latest month with a target
  let current = 0;
  for (let i = sortedKeys.length - 1; i >= 0; i -= 1) {
    const val = byMonth.get(sortedKeys[i])!;
    if (val.target <= 0) continue;
    if (val.saved >= val.target) {
      current += 1;
    } else {
      break;
    }
  }

  return { currentStreak: current, longestStreak: longest };
};

export interface BenchmarkInfo {
  avgSaveRatio: number;
  bestMonthLabel: string | null;
  bestMonthRatio: number;
  deltaFromAvg: number;
  monthsSampled: number;
}

/**
 * Compare a selected month's save ratio against the full year's average & personal best.
 */
export const calculateSaveBenchmark = (
  budgets: Budget[],
  plans: SavingPlan[],
  year: number,
  currentSaveRatio: number
): BenchmarkInfo => {
  const ratios: Array<{ monthIdx: number; ratio: number }> = [];

  months.forEach((m) => {
    const spent = budgets
      .filter((b) => b.date?.getFullYear() === year && b.date?.getMonth() === m.value)
      .reduce((s, b) => s + (b.amount ?? 0), 0);
    const saved = plans
      .filter((p) => p.date?.getFullYear() === year && p.date?.getMonth() === m.value)
      .reduce((s, p) => s + (p.amount ?? 0), 0);

    const total = spent + saved;
    if (total > 0) {
      ratios.push({
        monthIdx: m.value,
        ratio: Math.round((saved / total) * 100)
      });
    }
  });

  if (ratios.length === 0) {
    return {
      avgSaveRatio: 0,
      bestMonthLabel: null,
      bestMonthRatio: 0,
      deltaFromAvg: 0,
      monthsSampled: 0
    };
  }

  const avgSaveRatio = Math.round(
    ratios.reduce((s, r) => s + r.ratio, 0) / ratios.length
  );
  const best = ratios.reduce((a, b) => (b.ratio > a.ratio ? b : a));

  return {
    avgSaveRatio,
    bestMonthLabel: months[best.monthIdx].text.slice(0, 3),
    bestMonthRatio: best.ratio,
    deltaFromAvg: currentSaveRatio - avgSaveRatio,
    monthsSampled: ratios.length
  };
};
