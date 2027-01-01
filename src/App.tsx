import {
  ActionableNotification,
  Button,
  Content,
  OverflowMenu,
  OverflowMenuItem,
  preview__BigNumber as BigNumber,
  preview__Card,
  ProgressBar,
  Search,
  Tag
} from "@carbon/react";

const { Card } = preview__Card;
import {
  Add,
  ArrowsHorizontal,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  SortAscending,
  Wallet
} from "@carbon/react/icons";
import { useLiveQuery } from "dexie-react-hooks";
import _ from "lodash";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { db } from "./db";
import { Budget, LogItem } from "./types";
import { months, years } from "./constants";
import { ExpenseModal } from "./components/ExpenseModal";
import { RebalanceModal } from "./components/RebalanceModal";
import {
  calculatePacing,
  formatINR,
  getBudgetStatus,
  getEffectiveLogDate,
  isSameDay,
  roundMoney
} from "./utils/format";
import { undoLogEntry } from "./utils/undo";
import "./App.scss";

type SortKey =
  | "pct-desc"
  | "balance-asc"
  | "balance-desc"
  | "spent-desc"
  | "max-desc"
  | "name-asc";

const SORT_LABELS: Record<SortKey, string> = {
  "pct-desc": "% Used (High → Low)",
  "balance-asc": "Balance (Low → High)",
  "balance-desc": "Balance (High → Low)",
  "spent-desc": "Spent (High → Low)",
  "max-desc": "Budget (High → Low)",
  "name-asc": "Name (A → Z)"
};

function App() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [quickCategoryId, setQuickCategoryId] = useState<number | undefined>();
  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  const [rebalanceToId, setRebalanceToId] = useState<number | undefined>();
  const [monthIdx, setMonthIdx] = useState<number>(new Date().getMonth());
  const [yearVal, setYearVal] = useState<number>(new Date().getFullYear());
  const [searchTerm, setSearchTerm] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("pct-desc");
  const [toast, setToast] = useState<{
    kind: "success" | "error" | "info";
    title: string;
    subtitle?: string;
    undoLogId?: number;
  } | null>(null);

  const selectedMonth = months[monthIdx];
  const selectedYear = useMemo(
    () => years.find((y) => y.value === yearVal) ?? { text: String(yearVal), value: yearVal },
    [yearVal]
  );

  const allCategories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const allBudgets = useLiveQuery(() => db.budgets.toArray(), []) ?? [];
  const allLogs = useLiveQuery(() => db.logs.toArray(), []) ?? [];
  const allSavingPlans = useLiveQuery(() => db.savingPlans.toArray(), []) ?? [];

  const savingSummary = useMemo(() => {
    const items = allSavingPlans.filter(
      (p) => p.date?.getFullYear() === yearVal && p.date?.getMonth() === monthIdx
    );
    const saved = roundMoney(items.reduce((s, p) => s + (p.amount ?? 0), 0));
    const target = roundMoney(items.reduce((s, p) => s + (p.targetAmount ?? 0), 0));
    const pct = target > 0 ? Math.round((saved / target) * 100) : 0;
    return { saved, target, pct, count: items.length };
  }, [allSavingPlans, yearVal, monthIdx]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const stepMonth = (delta: number) => {
    const next = new Date(yearVal, monthIdx + delta, 1);
    setMonthIdx(next.getMonth());
    setYearVal(next.getFullYear());
  };

  const categoryMap = useMemo(() => {
    const map = new Map<number, string>();
    allCategories.forEach((c) => map.set(c.id, c.name ?? "Unnamed"));
    return map;
  }, [allCategories]);

  const fixedCategoryIds = useMemo(() => {
    const set = new Set<number>();
    allCategories.forEach((c) => {
      if (c.isFixed) set.add(c.id);
    });
    return set;
  }, [allCategories]);

  const monthBudgets = useMemo(
    () =>
      allBudgets.filter(
        (item: Budget) =>
          item.date?.getFullYear() === yearVal &&
          item.date?.getMonth() === monthIdx
      ),
    [allBudgets, yearVal, monthIdx]
  );

  const totals = useMemo(() => {
    let spent = 0;
    let budget = 0;
    let variableSpent = 0;
    let variableBudget = 0;
    let hasFixed = false;

    monthBudgets.forEach((b) => {
      const s = b.amount ?? 0;
      const m = b.maxAmount ?? 0;
      spent += s;
      budget += m;
      if (b.categoryId && fixedCategoryIds.has(b.categoryId)) {
        hasFixed = true;
      } else {
        variableSpent += s;
        variableBudget += m;
      }
    });
    spent = roundMoney(spent);
    budget = roundMoney(budget);
    return {
      spent,
      budget,
      remaining: roundMoney(budget - spent),
      variableSpent: roundMoney(variableSpent),
      variableBudget: roundMoney(variableBudget),
      hasFixed
    };
  }, [monthBudgets, fixedCategoryIds]);

  const spentToday = useMemo(() => {
    const today = new Date();
    let total = 0;
    allLogs.forEach((log) => {
      if (log.type === "expense" && !log.undone && typeof log.amount === "number") {
        if (isSameDay(getEffectiveLogDate(log), today)) {
          total += log.amount;
        }
      }
    });
    return roundMoney(total);
  }, [allLogs]);

  const pacing = useMemo(
    () => calculatePacing(totals.budget, totals.spent, yearVal, monthIdx),
    [totals.budget, totals.spent, yearVal, monthIdx]
  );

  // Daily limit excludes fixed bills (Rent, WiFi, EMIs) when any are marked Fixed
  const variablePacing = useMemo(
    () =>
      totals.hasFixed
        ? calculatePacing(totals.variableBudget, totals.variableSpent, yearVal, monthIdx)
        : pacing,
    [totals.hasFixed, totals.variableBudget, totals.variableSpent, yearVal, monthIdx, pacing]
  );

  const visibleBudgets = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const filtered = monthBudgets.filter((b) => {
      if (!query) return true;
      const name = (b.categoryId ? categoryMap.get(b.categoryId) : "") ?? "";
      return name.toLowerCase().includes(query);
    });

    switch (sortKey) {
      case "balance-asc":
        return _.orderBy(filtered, [(b) => (b.maxAmount ?? 0) - (b.amount ?? 0)], "asc");
      case "balance-desc":
        return _.orderBy(filtered, [(b) => (b.maxAmount ?? 0) - (b.amount ?? 0)], "desc");
      case "pct-desc":
        return _.orderBy(
          filtered,
          [(b) => ((b.maxAmount ?? 0) > 0 ? (b.amount ?? 0) / (b.maxAmount ?? 1) : 0)],
          "desc"
        );
      case "max-desc":
        return _.orderBy(filtered, [(b) => b.maxAmount ?? 0], "desc");
      case "spent-desc":
        return _.orderBy(filtered, [(b) => b.amount ?? 0], "desc");
      case "name-asc":
      default:
        return _.orderBy(
          filtered,
          [(b) => (b.categoryId ? categoryMap.get(b.categoryId) ?? "" : "")],
          "asc"
        );
    }
  }, [monthBudgets, searchTerm, sortKey, categoryMap]);

  const openExpenseModal = (categoryId?: number) => {
    setQuickCategoryId(categoryId);
    setOpen(true);
  };

  const handleExpenseSaved = (createdLog?: LogItem) => {
    setOpen(false);
    setQuickCategoryId(undefined);
    if (createdLog?.id) {
      setToast({
        kind: "success",
        title: `Added ${formatINR(createdLog.amount)}`,
        subtitle: createdLog.categoryName + (createdLog.note ? ` · ${createdLog.note}` : ""),
        undoLogId: createdLog.id
      });
    }
  };

  const handleUndoToast = async () => {
    if (!toast?.undoLogId) return;
    const result = await undoLogEntry(toast.undoLogId);
    setToast({
      kind: result.success ? "info" : "error",
      title: result.success ? "Reverted" : "Undo failed",
      subtitle: result.message
    });
  };

  const dailyLabel =
    pacing.relation === "current"
      ? "Daily Limit"
      : pacing.relation === "future"
      ? "Planned Daily"
      : "Avg Daily Spend";

  const dailySub =
    pacing.relation === "current"
      ? `${formatINR(spentToday)} spent today · ${pacing.daysRemaining}d left${
          totals.hasFixed ? " · excl. fixed" : ""
        }`
      : pacing.relation === "future"
      ? `Spread over ${pacing.daysInMonth} days${totals.hasFixed ? " · excl. fixed" : ""}`
      : `Across ${pacing.daysInMonth} days`;

  const paceTagType =
    pacing.paceLabel === "Over Budget"
      ? "red"
      : pacing.paceLabel === "Spending Fast"
      ? "warm-gray"
      : pacing.paceLabel === "Upcoming"
      ? "cool-gray"
      : "green";

  return (
    <>
      <ExpenseModal
        open={open}
        onCancel={() => {
          setOpen(false);
          setQuickCategoryId(undefined);
        }}
        budgets={monthBudgets}
        initialCategoryId={quickCategoryId}
        selectedMonth={selectedMonth}
        selectedYear={selectedYear}
        onSave={handleExpenseSaved}
      />

      <RebalanceModal
        open={rebalanceOpen}
        onClose={() => {
          setRebalanceOpen(false);
          setRebalanceToId(undefined);
        }}
        onDone={(msg) => {
          setRebalanceOpen(false);
          setRebalanceToId(undefined);
          setToast({ kind: "info", title: "Rebalanced", subtitle: msg });
        }}
        budgets={monthBudgets}
        categories={allCategories}
        initialToBudgetId={rebalanceToId}
      />

      {toast && (
        <div className="toast-floating">
          <ActionableNotification
            kind={toast.kind}
            title={toast.title}
            subtitle={toast.subtitle}
            lowContrast
            inline={false}
            actionButtonLabel={toast.undoLogId ? "Undo" : undefined}
            onActionButtonClick={toast.undoLogId ? handleUndoToast : undefined}
            onCloseButtonClick={() => setToast(null)}
          />
        </div>
      )}

      <Content>
        {/* Compact Month Stepper */}
        <div className="month-stepper">
          <button
            type="button"
            className="month-stepper__btn"
            aria-label="Previous month"
            onClick={() => stepMonth(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <span className="month-stepper__label">
            {selectedMonth.text} {yearVal}
          </span>
          <button
            type="button"
            className="month-stepper__btn"
            aria-label="Next month"
            onClick={() => stepMonth(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Single Clean Hero Carbon v12 Card with BigNumber (NO i button) */}
        <Card className="home-hero mt-3" density="productive">
          <Card.Body>
            <div className="home-hero__top">
              <div className="big-number-inr">
                <BigNumber
                  label={dailyLabel}
                  value={variablePacing.dailyLimit}
                  locale="en-IN"
                  fractionDigits={0}
                  size="lg"
                />
                <div className="home-hero__sub">{dailySub}</div>
              </div>
              <Tag type={paceTagType} size="sm">
                {pacing.paceLabel}
              </Tag>
            </div>

            {totals.budget > 0 && (
              <div className="pacing-wrap slim-progress">
                <ProgressBar
                  label="Monthly budget progress"
                  hideLabel
                  max={totals.budget}
                  value={Math.min(totals.spent, totals.budget)}
                  status={getBudgetStatus({
                    amount: totals.spent,
                    maxAmount: totals.budget
                  })}
                />
                {pacing.relation === "current" && (
                  <div
                    className="pacing-marker"
                    style={{ left: `${Math.min(100, pacing.percentElapsed)}%` }}
                  />
                )}
                <div className="pacing-meta">
                  <span>{pacing.percentSpent}% spent</span>
                  {pacing.relation === "current" && (
                    <span>
                      Day {pacing.daysElapsed}/{pacing.daysInMonth} · Proj{" "}
                      {formatINR(pacing.projectedSpend)}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="home-hero__stats">
              <div>
                <div className="home-hero__stat-label">Budget</div>
                <div className="home-hero__stat-val">{formatINR(totals.budget)}</div>
              </div>
              <div>
                <div className="home-hero__stat-label">Spent</div>
                <div className="home-hero__stat-val">{formatINR(totals.spent)}</div>
              </div>
              <div>
                <div className="home-hero__stat-label">Left</div>
                <div
                  className={`home-hero__stat-val ${
                    totals.remaining < 0
                      ? "text-danger"
                      : totals.remaining > 0
                      ? "text-positive"
                      : ""
                  }`}
                >
                  {formatINR(totals.remaining)}
                </div>
              </div>
            </div>
          </Card.Body>
        </Card>

        {/* Savings Glance Card (separate from spending budget) */}
        <button
          type="button"
          className="savings-glance mt-3"
          onClick={() => navigate("/savings")}
        >
          <div className="b-row__head">
            <div className="b-row__title-wrap">
              <span className="b-row__dot" style={{ backgroundColor: "#42be65" }} />
              <span className="b-row__name">Savings Goal</span>
            </div>
            <div className="b-row__right">
              <span className="b-row__figures" style={{ fontSize: "0.82rem" }}>
                <strong>{formatINR(savingSummary.saved)}</strong>
                {savingSummary.target > 0
                  ? ` / ${formatINR(savingSummary.target)}`
                  : ""}
              </span>
              <ArrowRight size={15} />
            </div>
          </div>
          {savingSummary.target > 0 ? (
            <div className="slim-progress mt-2">
              <ProgressBar
                label="Savings goal"
                hideLabel
                max={savingSummary.target}
                value={Math.min(savingSummary.saved, savingSummary.target)}
                status={
                  savingSummary.saved >= savingSummary.target
                    ? "finished"
                    : "active"
                }
                size="small"
              />
            </div>
          ) : (
            <div className="home-hero__sub" style={{ marginTop: "0.25rem", textAlign: "left" }}>
              Tap to set monthly saving buckets & goals
            </div>
          )}
        </button>

        {/* Compact Search + Sort */}
        {monthBudgets.length > 0 && (
          <div className="budget-toolbar mt-3">
            <div className="flex-grow-1">
              <Search
                id="home-category-search"
                size="sm"
                labelText="Filter categories"
                placeholder="Search category..."
                value={searchTerm}
                onChange={(ev) => setSearchTerm(ev.target.value)}
              />
            </div>
            {monthBudgets.length >= 2 && (
              <button
                type="button"
                className="b-row__add-btn"
                aria-label="Rebalance budgets"
                title="Rebalance budgets"
                onClick={() => {
                  setRebalanceToId(undefined);
                  setRebalanceOpen(true);
                }}
              >
                <ArrowsHorizontal size={15} />
              </button>
            )}
            <OverflowMenu
              size="sm"
              renderIcon={SortAscending}
              flipped
              iconDescription={`Sort: ${SORT_LABELS[sortKey]}`}
            >
              {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                <OverflowMenuItem
                  key={key}
                  itemText={SORT_LABELS[key]}
                  onClick={() => setSortKey(key)}
                />
              ))}
            </OverflowMenu>
          </div>
        )}

        {/* Budget List */}
        {monthBudgets.length === 0 ? (
          <div className="empty-state mt-3">
            <Wallet size={28} />
            <h5 className="mt-2">No budgets for {selectedMonth.text}</h5>
            <p className="page-subtitle mt-1">
              Add categories or copy from the previous month.
            </p>
            <Button
              size="sm"
              kind="primary"
              className="mt-3"
              onClick={() => navigate("/budget")}
            >
              Set Budgets
            </Button>
          </div>
        ) : visibleBudgets.length === 0 ? (
          <div className="empty-state mt-3">
            <p className="page-subtitle">No match for &ldquo;{searchTerm}&rdquo;</p>
          </div>
        ) : (
          <div className="budget-grid mt-3">
            {visibleBudgets.map((budget) => {
              const name =
                (budget.categoryId ? categoryMap.get(budget.categoryId) : undefined) ??
                "Deleted category";
              const spent = roundMoney(budget.amount ?? 0);
              const max = roundMoney(budget.maxAmount ?? 0);
              const remaining = roundMoney(max - spent);
              const pct = max > 0 ? Math.round((spent / max) * 100) : 0;
              const catDaily =
                pacing.relation === "current"
                  ? roundMoney(Math.max(0, remaining) / pacing.daysRemaining)
                  : pacing.relation === "future"
                  ? roundMoney(max / pacing.daysInMonth)
                  : roundMoney(spent / pacing.daysInMonth);

              const dotClass =
                spent > max
                  ? "b-row__dot b-row__dot--danger"
                  : max > 0 && spent === max
                  ? "b-row__dot b-row__dot--maxed"
                  : pct >= 80
                  ? "b-row__dot b-row__dot--warn"
                  : "b-row__dot";

              return (
                <Card key={budget.id} className="b-row" density="productive">
                  <Card.Body>
                    <div className="b-row__head">
                      <div className="b-row__title-wrap">
                        <span className={dotClass} />
                        <span className="b-row__name">
                        {name}
                        {budget.categoryId && fixedCategoryIds.has(budget.categoryId) && (
                          <span className="text-muted" style={{ fontSize: "0.68rem", marginLeft: "0.35rem" }}>
                            Fixed
                          </span>
                        )}
                      </span>
                      </div>
                      <div className="b-row__right">
                        <span className="b-row__pct">{pct}%</span>
                        <button
                          type="button"
                          className="b-row__add-btn"
                          aria-label={`Add expense to ${name}`}
                          onClick={() => openExpenseModal(budget.categoryId)}
                        >
                          <Add size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="slim-progress mt-2">
                      <ProgressBar
                        label={name}
                        hideLabel
                        max={max > 0 ? max : 1}
                        value={Math.min(spent, max > 0 ? max : 1)}
                        status={getBudgetStatus(budget)}
                        size="small"
                      />
                    </div>

                    <div className="b-row__foot mt-2">
                      <span className="b-row__figures">
                        <strong>{formatINR(spent)}</strong> / {formatINR(max)}
                      </span>
                      <span className="b-row__daily">
                        {remaining < 0 ? (
                          <button
                            type="button"
                            className="log-item__undo-btn"
                            style={{ color: "#fa4d56", padding: 0 }}
                            onClick={() => {
                              setRebalanceToId(budget.id);
                              setRebalanceOpen(true);
                            }}
                          >
                            Over {formatINR(Math.abs(remaining))} · Move ₹
                          </button>
                        ) : (
                          <>
                            <span className="b-row__status-ok">
                              {formatINR(remaining)} left
                            </span>
                            {pacing.relation === "current" && ` · ${formatINR(catDaily)}/d`}
                          </>
                        )}
                      </span>
                    </div>
                  </Card.Body>
                </Card>
              );
            })}
          </div>
        )}
      </Content>

      {/* Thumb-friendly Floating Add Expense button */}
      <button
        type="button"
        className="fab-add"
        aria-label="Add expense"
        disabled={monthBudgets.length === 0}
        onClick={() => openExpenseModal()}
      >
        <Add size={24} />
      </button>
    </>
  );
}

export default App;
