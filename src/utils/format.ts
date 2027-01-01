import { Budget, LogItem, Status } from "../types";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0
});

const inrCompactFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0
});

export const roundMoney = (value: number): number => {
  return Math.round((value + Number.EPSILON) * 100) / 100;
};

export const formatINR = (value: number | undefined | null): string => {
  return inrFormatter.format(roundMoney(Number(value ?? 0)));
};

export const formatINRCompact = (value: number | undefined | null): string => {
  return inrCompactFormatter.format(roundMoney(Number(value ?? 0)));
};

/** Raw number formatted in Indian grouping (without currency symbol, for BigNumber prefix). */
export const formatINRNumber = (value: number | undefined | null): string => {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0
  }).format(Math.round(Number(value ?? 0)));
};

export const getDaysInMonth = (year: number, month: number): number => {
  return new Date(year, month + 1, 0).getDate();
};

export type MonthRelation = "past" | "current" | "future";

export const getMonthRelation = (year: number, month: number): MonthRelation => {
  const now = new Date();
  const currentKey = now.getFullYear() * 12 + now.getMonth();
  const targetKey = year * 12 + month;
  if (targetKey < currentKey) return "past";
  if (targetKey > currentKey) return "future";
  return "current";
};

export interface PacingStats {
  relation: MonthRelation;
  daysInMonth: number;
  daysElapsed: number;
  daysRemaining: number; // includes today when current month
  dailyLimit: number;
  plannedDailyLimit: number;
  avgDailySpend: number;
  projectedSpend: number;
  percentElapsed: number;
  percentSpent: number;
  paceLabel: "On Track" | "Spending Fast" | "Over Budget" | "Under Budget" | "Upcoming";
}

export const calculatePacing = (
  totalBudget: number,
  totalSpent: number,
  year: number,
  month: number
): PacingStats => {
  const now = new Date();
  const daysInMonth = getDaysInMonth(year, month);
  const relation = getMonthRelation(year, month);

  const daysElapsed =
    relation === "past"
      ? daysInMonth
      : relation === "future"
      ? 0
      : now.getDate();

  const daysRemaining =
    relation === "past"
      ? 0
      : relation === "future"
      ? daysInMonth
      : Math.max(1, daysInMonth - now.getDate() + 1);

  const remaining = Math.max(0, roundMoney(totalBudget - totalSpent));
  const plannedDailyLimit = daysInMonth > 0 ? roundMoney(totalBudget / daysInMonth) : 0;
  const dailyLimit =
    relation === "current"
      ? roundMoney(remaining / daysRemaining)
      : relation === "future"
      ? plannedDailyLimit
      : daysInMonth > 0
      ? roundMoney(totalSpent / daysInMonth)
      : 0;

  const avgDailySpend =
    daysElapsed > 0 ? roundMoney(totalSpent / daysElapsed) : 0;
  const projectedSpend =
    relation === "current" && daysElapsed > 0
      ? roundMoney(avgDailySpend * daysInMonth)
      : totalSpent;

  const percentElapsed =
    daysInMonth > 0 ? Math.round((daysElapsed / daysInMonth) * 100) : 0;
  const percentSpent =
    totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;

  let paceLabel: PacingStats["paceLabel"] = "On Track";
  if (relation === "future") {
    paceLabel = "Upcoming";
  } else if (totalBudget > 0 && totalSpent > totalBudget) {
    paceLabel = "Over Budget";
  } else if (relation === "past") {
    paceLabel = totalSpent <= totalBudget ? "Under Budget" : "Over Budget";
  } else if (percentSpent > percentElapsed + 10) {
    paceLabel = "Spending Fast";
  } else {
    paceLabel = "On Track";
  }

  return {
    relation,
    daysInMonth,
    daysElapsed,
    daysRemaining,
    dailyLimit,
    plannedDailyLimit,
    avgDailySpend,
    projectedSpend,
    percentElapsed,
    percentSpent,
    paceLabel
  };
};

export const getBudgetStatus = (budget: Budget): Status => {
  const spent = budget.amount ?? 0;
  const max = budget.maxAmount ?? 0;
  if (spent > max) return "error";
  return max > 0 && spent === max ? "finished" : "active";
};

export const getBudgetStatusLabel = (
  spent: number,
  max: number
): { label: string; type: "green" | "teal" | "warm-gray" | "red" | "purple" } => {
  if (max <= 0 && spent <= 0) return { label: "Unset", type: "warm-gray" };
  if (spent > max) return { label: "Over Budget", type: "red" };
  if (spent === max) return { label: "Maxed", type: "purple" };
  const pct = max > 0 ? (spent / max) * 100 : 0;
  if (pct >= 80) return { label: "Near Limit", type: "warm-gray" };
  return { label: "On Track", type: "green" };
};

export const isSameDay = (a: Date, b: Date): boolean => {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
};

export const getEffectiveLogDate = (log: LogItem): Date => {
  const raw = log.expenseDate ?? log.time;
  return raw instanceof Date ? raw : new Date(raw);
};

export const formatDateHeading = (date: Date): string => {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (isSameDay(date, today)) return "Today";
  if (isSameDay(date, yesterday)) return "Yesterday";

  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
};

export const formatTime = (date: Date): string => {
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
};

export const formatShortDate = (date: Date): string => {
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
};

/** Clamp a Date into a given year/month so adding expenses to a selected month lands inside it. */
export const getDefaultDateForMonth = (year: number, month: number): Date => {
  const now = new Date();
  if (now.getFullYear() === year && now.getMonth() === month) {
    return now;
  }
  return new Date(year, month, 1, 12, 0, 0);
};
