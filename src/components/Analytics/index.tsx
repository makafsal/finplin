import {
  Content,
  ContentSwitcher,
  Dropdown,
  Switch
} from "@carbon/react";
import {
  DonutChart,
  GroupedBarChart,
  LineChart,
  ScaleTypes
} from "@carbon/charts-react";
import { ChevronLeft, ChevronRight } from "@carbon/react/icons";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db } from "../../db";
import { months } from "../../constants";
import {
  calculatePacing,
  formatINR,
  getDaysInMonth,
  getEffectiveLogDate,
  roundMoney
} from "../../utils/format";
import {
  calculateSaveBenchmark,
  calculateSavingsStreak
} from "../../utils/discipline";

export const Analytics = () => {
  const [viewMode, setViewMode] = useState<"monthly" | "yearly">("monthly");
  const [monthIdx, setMonthIdx] = useState<number>(new Date().getMonth());
  const [yearVal, setYearVal] = useState<number>(new Date().getFullYear());
  const [drillCategoryId, setDrillCategoryId] = useState<number | null>(null);

  const selectedMonth = months[monthIdx];
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const budgets = useLiveQuery(() => db.budgets.toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.logs.toArray(), []) ?? [];
  const savingBuckets = useLiveQuery(() => db.savingBuckets.toArray(), []) ?? [];
  const savingPlans = useLiveQuery(() => db.savingPlans.toArray(), []) ?? [];

  const bucketMap = useMemo(() => {
    const map = new Map<number, string>();
    savingBuckets.forEach((b) => map.set(b.id, b.name ?? "Bucket"));
    return map;
  }, [savingBuckets]);

  const categoryKindMap = useMemo(() => {
    const map = new Map<number, "essential" | "discretionary">();
    categories.forEach((c) => map.set(c.id, c.kind ?? "essential"));
    return map;
  }, [categories]);

  const streak = useMemo(() => calculateSavingsStreak(savingPlans), [savingPlans]);

  const monthSavings = useMemo(() => {
    const items = savingPlans.filter(
      (p) => p.date?.getFullYear() === yearVal && p.date?.getMonth() === monthIdx
    );
    const saved = roundMoney(items.reduce((s, p) => s + (p.amount ?? 0), 0));
    const target = roundMoney(items.reduce((s, p) => s + (p.targetAmount ?? 0), 0));
    return { saved, target };
  }, [savingPlans, yearVal, monthIdx]);

  const yearSavingPlans = useMemo(
    () => savingPlans.filter((p) => p.date?.getFullYear() === yearVal),
    [savingPlans, yearVal]
  );

  const yearlySavingTotal = useMemo(
    () => roundMoney(yearSavingPlans.reduce((s, p) => s + (p.amount ?? 0), 0)),
    [yearSavingPlans]
  );

  const savingsVsSpendingYearly = useMemo(() => {
    const rows: Array<{ group: string; key: string; value: number }> = [];
    months.forEach((m) => {
      const spendItems = budgets.filter(
        (b) => b.date?.getFullYear() === yearVal && b.date?.getMonth() === m.value
      );
      const saveItems = yearSavingPlans.filter(
        (p) => p.date?.getMonth() === m.value
      );
      rows.push({
        group: "Spending",
        key: m.text.slice(0, 3),
        value: roundMoney(spendItems.reduce((s, b) => s + (b.amount ?? 0), 0))
      });
      rows.push({
        group: "Savings",
        key: m.text.slice(0, 3),
        value: roundMoney(saveItems.reduce((s, p) => s + (p.amount ?? 0), 0))
      });
    });
    return rows;
  }, [budgets, yearSavingPlans, yearVal]);

  const cumulativeSavingsData = useMemo(() => {
    const rows: Array<{ group: string; key: string; value: number }> = [];
    let running = 0;
    months.forEach((m) => {
      const monthSum = yearSavingPlans
        .filter((p) => p.date?.getMonth() === m.value)
        .reduce((s, p) => s + (p.amount ?? 0), 0);
      running = roundMoney(running + monthSum);
      rows.push({ group: "Cumulative Saved", key: m.text.slice(0, 3), value: running });
    });
    return rows;
  }, [yearSavingPlans]);

  const yearlySavingDonut = useMemo(() => {
    const totals = new Map<string, number>();
    yearSavingPlans.forEach((p) => {
      const name = (p.bucketId ? bucketMap.get(p.bucketId) : undefined) ?? "Other";
      totals.set(name, roundMoney((totals.get(name) ?? 0) + (p.amount ?? 0)));
    });
    return Array.from(totals.entries())
      .filter(([, val]) => val > 0)
      .map(([group, value]) => ({ group, value }));
  }, [yearSavingPlans, bucketMap]);

  const stepPeriod = (delta: number) => {
    if (viewMode === "yearly") {
      setYearVal((y) => y + delta);
    } else {
      const next = new Date(yearVal, monthIdx + delta, 1);
      setMonthIdx(next.getMonth());
      setYearVal(next.getFullYear());
    }
  };

  const categoryMap = useMemo(() => {
    const map = new Map<number, string>();
    categories.forEach((c) => map.set(c.id, c.name ?? "Unnamed"));
    return map;
  }, [categories]);

  // Monthly data
  const monthBudgets = useMemo(
    () =>
      budgets.filter(
        (b) =>
          b.date?.getFullYear() === yearVal && b.date?.getMonth() === monthIdx
      ),
    [budgets, yearVal, monthIdx]
  );

  const prevMonthInfo = useMemo(() => {
    const d = new Date(yearVal, monthIdx - 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  }, [yearVal, monthIdx]);

  const prevMonthBudgets = useMemo(
    () =>
      budgets.filter(
        (b) =>
          b.date?.getFullYear() === prevMonthInfo.year &&
          b.date?.getMonth() === prevMonthInfo.month
      ),
    [budgets, prevMonthInfo]
  );

  const monthTotals = useMemo(() => {
    const totalBudget = roundMoney(
      monthBudgets.reduce((s, b) => s + (b.maxAmount ?? 0), 0)
    );
    const totalSpent = roundMoney(
      monthBudgets.reduce((s, b) => s + (b.amount ?? 0), 0)
    );
    const overCount = monthBudgets.filter(
      (b) => (b.amount ?? 0) > (b.maxAmount ?? 0)
    ).length;
    const savingsRate =
      totalBudget > 0 ? Math.round(((totalBudget - totalSpent) / totalBudget) * 100) : 0;
    const pacing = calculatePacing(totalBudget, totalSpent, yearVal, monthIdx);
    return {
      totalBudget,
      totalSpent,
      overCount,
      onTrackCount: monthBudgets.length - overCount,
      savingsRate,
      pacing
    };
  }, [monthBudgets, yearVal, monthIdx]);

  const budgetVsActualData = useMemo(() => {
    const rows: Array<{ group: string; key: string; value: number }> = [];
    monthBudgets.forEach((b) => {
      const name = (b.categoryId ? categoryMap.get(b.categoryId) : undefined) ?? "Other";
      rows.push({ group: "Budget", key: name, value: roundMoney(b.maxAmount ?? 0) });
      rows.push({ group: "Spent", key: name, value: roundMoney(b.amount ?? 0) });
    });
    return rows;
  }, [monthBudgets, categoryMap]);

  const monthlyDonutData = useMemo(
    () =>
      monthBudgets
        .filter((b) => (b.amount ?? 0) > 0)
        .map((b) => ({
          group: (b.categoryId ? categoryMap.get(b.categoryId) : undefined) ?? "Other",
          value: roundMoney(b.amount ?? 0)
        })),
    [monthBudgets, categoryMap]
  );

  // Combined outflow donut: every spending category + Savings
  const monthlyOutflowDonut = useMemo(() => {
    const items = [...monthlyDonutData];
    if (monthSavings.saved > 0) {
      items.push({ group: "Savings", value: monthSavings.saved });
    }
    return items;
  }, [monthlyDonutData, monthSavings.saved]);

  const monthlyOutflowTotal = useMemo(
    () => roundMoney(monthTotals.totalSpent + monthSavings.saved),
    [monthTotals.totalSpent, monthSavings.saved]
  );

  const monthDiscipline = useMemo(() => {
    const saveRatio =
      monthlyOutflowTotal > 0
        ? Math.round((monthSavings.saved / monthlyOutflowTotal) * 100)
        : 0;
    const label =
      saveRatio >= 30
        ? "Excellent"
        : saveRatio >= 20
        ? "Good"
        : saveRatio >= 10
        ? "Building"
        : "Needs Focus";
    const colorClass =
      saveRatio >= 30
        ? "text-positive"
        : saveRatio >= 20
        ? "text-positive"
        : saveRatio >= 10
        ? "text-warning"
        : "text-danger";

    const topCat =
      monthlyDonutData.length > 0
        ? [...monthlyDonutData].sort((a, b) => b.value - a.value)[0]
        : null;
    const topCatPct =
      topCat && monthlyOutflowTotal > 0
        ? Math.round((topCat.value / monthlyOutflowTotal) * 100)
        : 0;

    const monthPlans = savingPlans.filter(
      (p) => p.date?.getFullYear() === yearVal && p.date?.getMonth() === monthIdx
    );
    const goalsHit = monthPlans.filter(
      (p) => (p.targetAmount ?? 0) > 0 && (p.amount ?? 0) >= (p.targetAmount ?? 0)
    ).length;

    return {
      saveRatio,
      label,
      colorClass,
      topCat,
      topCatPct,
      goalsHit,
      goalsTotal: monthPlans.length
    };
  }, [monthlyOutflowTotal, monthSavings.saved, monthlyDonutData, savingPlans, yearVal, monthIdx]);

  const monthBenchmark = useMemo(
    () => calculateSaveBenchmark(budgets, savingPlans, yearVal, monthDiscipline.saveRatio),
    [budgets, savingPlans, yearVal, monthDiscipline.saveRatio]
  );

  const monthSplit = useMemo(() => {
    let needs = 0;
    let wants = 0;
    monthBudgets.forEach((b) => {
      const amt = b.amount ?? 0;
      const kind = (b.categoryId ? categoryKindMap.get(b.categoryId) : undefined) ?? "essential";
      if (kind === "discretionary") wants += amt;
      else needs += amt;
    });
    const saved = monthSavings.saved;
    const total = needs + wants + saved;
    return {
      needs: roundMoney(needs),
      wants: roundMoney(wants),
      saved: roundMoney(saved),
      needsPct: total > 0 ? Math.round((needs / total) * 100) : 0,
      wantsPct: total > 0 ? Math.round((wants / total) * 100) : 0,
      savedPct: total > 0 ? Math.round((saved / total) * 100) : 0
    };
  }, [monthBudgets, categoryKindMap, monthSavings.saved]);

  const burnDownData = useMemo(() => {
    const days = getDaysInMonth(yearVal, monthIdx);
    const dailyTotals = new Array<number>(days).fill(0);

    logs.forEach((log) => {
      if (log.type !== "expense" || log.undone || typeof log.amount !== "number") return;
      const d = getEffectiveLogDate(log);
      if (d.getFullYear() === yearVal && d.getMonth() === monthIdx) {
        dailyTotals[d.getDate() - 1] += log.amount;
      }
    });

    const rows: Array<{ group: string; key: string; value: number }> = [];
    let cumulative = 0;
    const targetPerDay = days > 0 ? monthTotals.totalBudget / days : 0;

    for (let day = 1; day <= days; day += 1) {
      cumulative = roundMoney(cumulative + dailyTotals[day - 1]);
      rows.push({
        group: "Ideal Pace",
        key: String(day),
        value: roundMoney(targetPerDay * day)
      });
      if (
        monthTotals.pacing.relation !== "future" &&
        day <= (monthTotals.pacing.relation === "current" ? new Date().getDate() : days)
      ) {
        rows.push({
          group: "Actual",
          key: String(day),
          value: cumulative
        });
      }
    }
    return rows;
  }, [logs, yearVal, monthIdx, monthTotals]);

  const momRows = useMemo(() => {
    const ids = new Set<number>();
    monthBudgets.forEach((b) => b.categoryId && ids.add(b.categoryId));
    prevMonthBudgets.forEach((b) => b.categoryId && ids.add(b.categoryId));

    return Array.from(ids).map((catId) => {
      const curr = monthBudgets.find((b) => b.categoryId === catId)?.amount ?? 0;
      const prev = prevMonthBudgets.find((b) => b.categoryId === catId)?.amount ?? 0;
      const diff = roundMoney(curr - prev);
      const pct = prev > 0 ? Math.round((diff / prev) * 100) : curr > 0 ? 100 : 0;
      return {
        id: catId,
        name: categoryMap.get(catId) ?? "Deleted",
        curr: roundMoney(curr),
        prev: roundMoney(prev),
        diff,
        pct
      };
    });
  }, [monthBudgets, prevMonthBudgets, categoryMap]);

  // Yearly data
  const yearBudgets = useMemo(
    () => budgets.filter((b) => b.date?.getFullYear() === yearVal),
    [budgets, yearVal]
  );

  const yearlySplit = useMemo(() => {
    let needs = 0;
    let wants = 0;
    yearBudgets.forEach((b) => {
      const amt = b.amount ?? 0;
      const kind = (b.categoryId ? categoryKindMap.get(b.categoryId) : undefined) ?? "essential";
      if (kind === "discretionary") wants += amt;
      else needs += amt;
    });
    const saved = yearlySavingTotal;
    const total = needs + wants + saved;
    return {
      needs: roundMoney(needs),
      wants: roundMoney(wants),
      saved: roundMoney(saved),
      needsPct: total > 0 ? Math.round((needs / total) * 100) : 0,
      wantsPct: total > 0 ? Math.round((wants / total) * 100) : 0,
      savedPct: total > 0 ? Math.round((saved / total) * 100) : 0
    };
  }, [yearBudgets, categoryKindMap, yearlySavingTotal]);

  const yearlyTotals = useMemo(() => {
    const totalBudget = roundMoney(
      yearBudgets.reduce((s, b) => s + (b.maxAmount ?? 0), 0)
    );
    const totalSpent = roundMoney(
      yearBudgets.reduce((s, b) => s + (b.amount ?? 0), 0)
    );
    const balance = roundMoney(totalBudget - totalSpent);
    const activeMonths = new Set(
      yearBudgets.map((b) => b.date?.getMonth()).filter((m) => m !== undefined)
    ).size;
    return {
      totalBudget,
      totalSpent,
      balance,
      avgMonthlySpend: activeMonths > 0 ? roundMoney(totalSpent / activeMonths) : 0,
      activeMonths,
      savingsRate: totalBudget > 0 ? Math.round((balance / totalBudget) * 100) : 0
    };
  }, [yearBudgets]);

  const yearlyTrendData = useMemo(() => {
    const rows: Array<{ group: string; key: string; value: number }> = [];
    months.forEach((m) => {
      const items = yearBudgets.filter((b) => b.date?.getMonth() === m.value);
      rows.push({
        group: "Budget",
        key: m.text.slice(0, 3),
        value: roundMoney(items.reduce((s, b) => s + (b.maxAmount ?? 0), 0))
      });
      rows.push({
        group: "Spent",
        key: m.text.slice(0, 3),
        value: roundMoney(items.reduce((s, b) => s + (b.amount ?? 0), 0))
      });
    });
    return rows;
  }, [yearBudgets]);

  const yearlyDonutData = useMemo(() => {
    const totals = new Map<string, number>();
    yearBudgets.forEach((b) => {
      const name = (b.categoryId ? categoryMap.get(b.categoryId) : undefined) ?? "Other";
      totals.set(name, roundMoney((totals.get(name) ?? 0) + (b.amount ?? 0)));
    });
    return Array.from(totals.entries())
      .filter(([, val]) => val > 0)
      .map(([group, value]) => ({ group, value }));
  }, [yearBudgets, categoryMap]);

  const yearlyOutflowDonut = useMemo(() => {
    const items = [...yearlyDonutData];
    if (yearlySavingTotal > 0) {
      items.push({ group: "Savings", value: yearlySavingTotal });
    }
    return items;
  }, [yearlyDonutData, yearlySavingTotal]);

  const yearlyOutflowTotal = useMemo(
    () => roundMoney(yearlyTotals.totalSpent + yearlySavingTotal),
    [yearlyTotals.totalSpent, yearlySavingTotal]
  );

  const activeDrillCategoryId = drillCategoryId ?? categories[0]?.id ?? null;

  const categoryHistoryData = useMemo(() => {
    if (!activeDrillCategoryId) return [];
    const name = categoryMap.get(activeDrillCategoryId) ?? "Category";
    const rows: Array<{ group: string; key: string; value: number }> = [];
    months.forEach((m) => {
      const item = yearBudgets.find(
        (b) => b.categoryId === activeDrillCategoryId && b.date?.getMonth() === m.value
      );
      rows.push({
        group: `${name} Spent`,
        key: m.text.slice(0, 3),
        value: roundMoney(item?.amount ?? 0)
      });
      rows.push({
        group: `${name} Budget`,
        key: m.text.slice(0, 3),
        value: roundMoney(item?.maxAmount ?? 0)
      });
    });
    return rows;
  }, [activeDrillCategoryId, yearBudgets, categoryMap]);

  const categoryDropdownItems = useMemo(
    () => categories.map((c) => ({ text: c.name ?? "Unnamed", value: c.id })),
    [categories]
  );

  return (
    <Content>
      <div className="page-top">
        <h2 className="page-title">Analytics</h2>
        <div style={{ width: "160px" }}>
          <ContentSwitcher
            size="sm"
            selectedIndex={viewMode === "monthly" ? 0 : 1}
            onChange={({ name }) =>
              setViewMode(name === "yearly" ? "yearly" : "monthly")
            }
          >
            <Switch name="monthly" text="Month" />
            <Switch name="yearly" text="Year" />
          </ContentSwitcher>
        </div>
      </div>

      <div className="month-stepper">
        <button
          type="button"
          className="month-stepper__btn"
          aria-label="Previous"
          onClick={() => stepPeriod(-1)}
        >
          <ChevronLeft size={18} />
        </button>
        <span className="month-stepper__label">
          {viewMode === "monthly" ? `${selectedMonth.text} ${yearVal}` : String(yearVal)}
        </span>
        <button
          type="button"
          className="month-stepper__btn"
          aria-label="Next"
          onClick={() => stepPeriod(1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {viewMode === "monthly" ? (
        <>
          <div className="stats-row-2 mt-3">
            <div className="stat-mini">
              <div className="stat-mini__label">Savings Rate</div>
              <div
                className={`stat-mini__value ${
                  monthTotals.savingsRate < 0 ? "text-danger" : "text-positive"
                }`}
              >
                {monthTotals.savingsRate}%
              </div>
              <div className="stat-mini__meta">
                Left: {formatINR(monthTotals.totalBudget - monthTotals.totalSpent)}
              </div>
            </div>
            <div className="stat-mini">
              <div className="stat-mini__label">Avg Daily</div>
              <div className="stat-mini__value">
                {formatINR(monthTotals.pacing.avgDailySpend)}
              </div>
              <div className="stat-mini__meta">
                Target: {formatINR(monthTotals.pacing.plannedDailyLimit)}/d
              </div>
            </div>
            <div className="stat-mini">
              <div className="stat-mini__label">Projected</div>
              <div
                className={`stat-mini__value ${
                  monthTotals.pacing.projectedSpend > monthTotals.totalBudget
                    ? "text-danger"
                    : ""
                }`}
              >
                {formatINR(monthTotals.pacing.projectedSpend)}
              </div>
              <div className="stat-mini__meta">
                Budget: {formatINR(monthTotals.totalBudget)}
              </div>
            </div>
            <div className="stat-mini">
              <div className="stat-mini__label">On Track</div>
              <div className="stat-mini__value">
                {monthTotals.onTrackCount} / {monthBudgets.length}
              </div>
              <div className="stat-mini__meta">
                {monthTotals.overCount} over budget
              </div>
            </div>
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Spending vs. Savings</div>
            <div className="chart-card__subtitle">
              {selectedMonth.text} {yearVal} · Financial discipline snapshot
            </div>
            <div className="stats-row-2">
              <div className="stat-mini">
                <div className="stat-mini__label">Saved</div>
                <div className="stat-mini__value text-positive">
                  {formatINR(monthSavings.saved)}
                </div>
                <div className="stat-mini__meta">
                  Goal: {formatINR(monthSavings.target)} ({monthDiscipline.goalsHit}/
                  {monthDiscipline.goalsTotal} hit)
                </div>
              </div>
              <div className="stat-mini">
                <div className="stat-mini__label">Save Ratio</div>
                <div className={`stat-mini__value ${monthDiscipline.colorClass}`}>
                  {monthDiscipline.saveRatio}%
                </div>
                <div className="stat-mini__meta">{monthDiscipline.label}</div>
              </div>
            </div>
            {monthDiscipline.topCat && (
              <div className="home-hero__sub mt-2">
                Biggest spend: <strong>{monthDiscipline.topCat.group}</strong> (
                {formatINR(monthDiscipline.topCat.value)} · {monthDiscipline.topCatPct}% of
                total outflow)
              </div>
            )}
            <div className="stats-row-2 mt-2">
              <div className="stat-mini">
                <div className="stat-mini__label">Savings Streak</div>
                <div className="stat-mini__value">
                  {streak.currentStreak} mo
                </div>
                <div className="stat-mini__meta">
                  Best: {streak.longestStreak} mo
                </div>
              </div>
              <div className="stat-mini">
                <div className="stat-mini__label">{yearVal} Benchmark</div>
                <div
                  className={`stat-mini__value ${
                    monthBenchmark.deltaFromAvg > 0
                      ? "text-positive"
                      : monthBenchmark.deltaFromAvg < 0
                      ? "text-danger"
                      : ""
                  }`}
                >
                  {monthBenchmark.deltaFromAvg > 0 ? "+" : ""}
                  {monthBenchmark.deltaFromAvg}% vs avg
                </div>
                <div className="stat-mini__meta">
                  Avg {monthBenchmark.avgSaveRatio}%
                  {monthBenchmark.bestMonthLabel
                    ? ` · Best ${monthBenchmark.bestMonthLabel} (${monthBenchmark.bestMonthRatio}%)`
                    : ""}
                </div>
              </div>
            </div>
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Needs / Wants / Savings</div>
            <div className="chart-card__subtitle">
              Target guide: 50% Needs · 30% Wants · 20% Savings
            </div>
            <div className="stats-row-3">
              <div className="stat-mini">
                <div className="stat-mini__label">Needs</div>
                <div className="stat-mini__value">{monthSplit.needsPct}%</div>
                <div className="stat-mini__meta">{formatINR(monthSplit.needs)}</div>
              </div>
              <div className="stat-mini">
                <div className="stat-mini__label">Wants</div>
                <div className="stat-mini__value">{monthSplit.wantsPct}%</div>
                <div className="stat-mini__meta">{formatINR(monthSplit.wants)}</div>
              </div>
              <div className="stat-mini">
                <div className="stat-mini__label">Saved</div>
                <div className="stat-mini__value text-positive">
                  {monthSplit.savedPct}%
                </div>
                <div className="stat-mini__meta">{formatINR(monthSplit.saved)}</div>
              </div>
            </div>
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Money Flow (Categories + Savings)</div>
            <div className="chart-card__subtitle">
              Share of every rupee spent or saved
            </div>
            {monthlyOutflowDonut.length === 0 ? (
              <p className="page-subtitle">No spending or savings logged this month.</p>
            ) : (
              <DonutChart
                data={monthlyOutflowDonut}
                options={{
                  theme: "g100",
                  height: "250px",
                  color: { scale: { Savings: "#42be65" } },
                  donut: {
                    center: {
                      label: "Total Flow",
                      number: Math.round(monthlyOutflowTotal)
                    }
                  },
                  toolbar: { enabled: false }
                }}
              />
            )}
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Budget vs. Actual</div>
            <div className="chart-card__subtitle">
              {selectedMonth.text} {yearVal}
            </div>
            {budgetVsActualData.length === 0 ? (
              <p className="page-subtitle">No budget data for this month.</p>
            ) : (
              <GroupedBarChart
                data={budgetVsActualData}
                options={{
                  theme: "g100",
                  height: "240px",
                  axes: {
                    left: { mapsTo: "value" },
                    bottom: { scaleType: ScaleTypes.LABELS, mapsTo: "key" }
                  },
                  color: { scale: { Budget: "#4589ff", Spent: "#42be65" } },
                  toolbar: { enabled: false }
                }}
              />
            )}
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Spending Share</div>
            <div className="chart-card__subtitle">By category</div>
            {monthlyDonutData.length === 0 ? (
              <p className="page-subtitle">No expenses logged this month.</p>
            ) : (
              <DonutChart
                data={monthlyDonutData}
                options={{
                  theme: "g100",
                  height: "240px",
                  donut: {
                    center: {
                      label: "Spent",
                      number: Math.round(monthTotals.totalSpent)
                    }
                  },
                  toolbar: { enabled: false }
                }}
              />
            )}
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Burn-Down Pace</div>
            <div className="chart-card__subtitle">
              Actual cumulative vs. ideal linear pace
            </div>
            {monthTotals.totalBudget === 0 ? (
              <p className="page-subtitle">Allocate budgets to view pace.</p>
            ) : (
              <LineChart
                data={burnDownData}
                options={{
                  theme: "g100",
                  height: "230px",
                  axes: {
                    bottom: { mapsTo: "key", scaleType: ScaleTypes.LABELS },
                    left: { mapsTo: "value", scaleType: ScaleTypes.LINEAR }
                  },
                  color: { scale: { "Ideal Pace": "#757575", Actual: "#0f62fe" } },
                  toolbar: { enabled: false }
                }}
              />
            )}
          </div>

          {momRows.length > 0 && (
            <div className="mt-3">
              <div className="log-group-title">
                vs. {months[prevMonthInfo.month].text}
              </div>
              <div className="log-list">
                {momRows.map((row) => (
                  <div key={row.id} className="log-item">
                    <div className="log-item__left">
                      <div className="log-item__title">{row.name}</div>
                      <div className="log-item__meta">
                        Prev: {formatINR(row.prev)} → Now: {formatINR(row.curr)}
                      </div>
                    </div>
                    <div className="log-item__right">
                      <span
                        className={`log-item__amount ${
                          row.diff > 0
                            ? "text-danger"
                            : row.diff < 0
                            ? "text-positive"
                            : ""
                        }`}
                      >
                        {row.diff > 0 ? "+" : ""}
                        {row.pct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="stats-row-2 mt-3">
            <div className="stat-mini">
              <div className="stat-mini__label">Annual Budget</div>
              <div className="stat-mini__value">{formatINR(yearlyTotals.totalBudget)}</div>
              <div className="stat-mini__meta">{yearlyTotals.activeMonths} active months</div>
            </div>
            <div className="stat-mini">
              <div className="stat-mini__label">Annual Spent</div>
              <div className="stat-mini__value">{formatINR(yearlyTotals.totalSpent)}</div>
              <div className="stat-mini__meta">
                Avg {formatINR(yearlyTotals.avgMonthlySpend)}/mo
              </div>
            </div>
            <div className="stat-mini">
              <div className="stat-mini__label">Balance</div>
              <div
                className={`stat-mini__value ${
                  yearlyTotals.balance < 0 ? "text-danger" : "text-positive"
                }`}
              >
                {formatINR(yearlyTotals.balance)}
              </div>
            </div>
            <div className="stat-mini">
              <div className="stat-mini__label">Savings Rate</div>
              <div
                className={`stat-mini__value ${
                  yearlyTotals.savingsRate < 0 ? "text-danger" : "text-positive"
                }`}
              >
                {yearlyTotals.savingsRate}%
              </div>
            </div>
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Annual 50/30/20 Split ({yearVal})</div>
            <div className="chart-card__subtitle">
              Needs · Wants · Savings across {yearVal}
            </div>
            <div className="stats-row-3">
              <div className="stat-mini">
                <div className="stat-mini__label">Needs</div>
                <div className="stat-mini__value">{yearlySplit.needsPct}%</div>
                <div className="stat-mini__meta">{formatINR(yearlySplit.needs)}</div>
              </div>
              <div className="stat-mini">
                <div className="stat-mini__label">Wants</div>
                <div className="stat-mini__value">{yearlySplit.wantsPct}%</div>
                <div className="stat-mini__meta">{formatINR(yearlySplit.wants)}</div>
              </div>
              <div className="stat-mini">
                <div className="stat-mini__label">Saved</div>
                <div className="stat-mini__value text-positive">
                  {yearlySplit.savedPct}%
                </div>
                <div className="stat-mini__meta">{formatINR(yearlySplit.saved)}</div>
              </div>
            </div>
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">
              Spending vs. Savings ({yearVal})
            </div>
            <div className="chart-card__subtitle">
              Total saved: {formatINR(yearlySavingTotal)} · Total spent:{" "}
              {formatINR(yearlyTotals.totalSpent)}
            </div>
            <GroupedBarChart
              data={savingsVsSpendingYearly}
              options={{
                theme: "g100",
                height: "240px",
                axes: {
                  left: { mapsTo: "value" },
                  bottom: { scaleType: ScaleTypes.LABELS, mapsTo: "key" }
                },
                color: { scale: { Spending: "#fa4d56", Savings: "#42be65" } },
                toolbar: { enabled: false }
              }}
            />
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Cumulative Savings ({yearVal})</div>
            <div className="chart-card__subtitle">Running yearly total</div>
            <LineChart
              data={cumulativeSavingsData}
              options={{
                theme: "g100",
                height: "220px",
                axes: {
                  bottom: { mapsTo: "key", scaleType: ScaleTypes.LABELS },
                  left: { mapsTo: "value", scaleType: ScaleTypes.LINEAR }
                },
                color: { scale: { "Cumulative Saved": "#42be65" } },
                toolbar: { enabled: false }
              }}
            />
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">
              Annual Money Flow (Categories + Savings)
            </div>
            <div className="chart-card__subtitle">
              {yearVal} share of every rupee spent or saved
            </div>
            {yearlyOutflowDonut.length === 0 ? (
              <p className="page-subtitle">No spending or savings logged in {yearVal}.</p>
            ) : (
              <DonutChart
                data={yearlyOutflowDonut}
                options={{
                  theme: "g100",
                  height: "250px",
                  color: { scale: { Savings: "#42be65" } },
                  donut: {
                    center: {
                      label: "Total Flow",
                      number: Math.round(yearlyOutflowTotal)
                    }
                  },
                  toolbar: { enabled: false }
                }}
              />
            )}
          </div>

          {yearlySavingDonut.length > 0 && (
            <div className="chart-card mt-3">
              <div className="chart-card__title">Savings Allocation</div>
              <div className="chart-card__subtitle">{yearVal} by bucket</div>
              <DonutChart
                data={yearlySavingDonut}
                options={{
                  theme: "g100",
                  height: "230px",
                  donut: {
                    center: {
                      label: "Saved",
                      number: Math.round(yearlySavingTotal)
                    }
                  },
                  toolbar: { enabled: false }
                }}
              />
            </div>
          )}

          <div className="chart-card mt-3">
            <div className="chart-card__title">12-Month Trend ({yearVal})</div>
            <div className="chart-card__subtitle">Budget vs. Spent</div>
            <GroupedBarChart
              data={yearlyTrendData}
              options={{
                theme: "g100",
                height: "250px",
                axes: {
                  left: { mapsTo: "value" },
                  bottom: { scaleType: ScaleTypes.LABELS, mapsTo: "key" }
                },
                color: { scale: { Budget: "#4589ff", Spent: "#42be65" } },
                toolbar: { enabled: false }
              }}
            />
          </div>

          <div className="chart-card mt-3">
            <div className="chart-card__title">Annual Category Share</div>
            <div className="chart-card__subtitle">{yearVal} spending breakdown</div>
            {yearlyDonutData.length === 0 ? (
              <p className="page-subtitle">No expenses logged in {yearVal}.</p>
            ) : (
              <DonutChart
                data={yearlyDonutData}
                options={{
                  theme: "g100",
                  height: "240px",
                  donut: {
                    center: {
                      label: "Spent",
                      number: Math.round(yearlyTotals.totalSpent)
                    }
                  },
                  toolbar: { enabled: false }
                }}
              />
            )}
          </div>

          <div className="chart-card mt-3">
            <div className="page-top" style={{ marginBottom: "0.5rem" }}>
              <div className="chart-card__title">Category History</div>
              <div style={{ width: "145px" }}>
                <Dropdown
                  id="analytics-drill-category"
                  size="sm"
                  titleText=""
                  label="Category"
                  items={categoryDropdownItems}
                  itemToString={(i) => (i ? i.text : "")}
                  selectedItem={
                    categoryDropdownItems.find((i) => i.value === activeDrillCategoryId) ??
                    null
                  }
                  onChange={({ selectedItem }) =>
                    setDrillCategoryId(selectedItem?.value ?? null)
                  }
                />
              </div>
            </div>
            {categoryHistoryData.length === 0 ? (
              <p className="page-subtitle">Add a category to view history.</p>
            ) : (
              <LineChart
                data={categoryHistoryData}
                options={{
                  theme: "g100",
                  height: "220px",
                  axes: {
                    bottom: { mapsTo: "key", scaleType: ScaleTypes.LABELS },
                    left: { mapsTo: "value", scaleType: ScaleTypes.LINEAR }
                  },
                  toolbar: { enabled: false }
                }}
              />
            )}
          </div>
        </>
      )}
    </Content>
  );
};
