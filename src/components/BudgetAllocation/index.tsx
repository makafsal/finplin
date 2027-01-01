import { useMemo, useState } from "react";
import {
  Content,
  Dropdown,
  IconButton,
  InlineNotification,
  preview__Card,
  TextInput
} from "@carbon/react";

const { Card } = preview__Card;
import {
  Add,
  Checkmark,
  ChevronLeft,
  ChevronRight,
  Close,
  Copy,
  TrashCan
} from "@carbon/react/icons";
import { useLiveQuery } from "dexie-react-hooks";
import { Budget, Category } from "../../types";
import { db } from "../../db";
import { months } from "../../constants";
import { formatINR, roundMoney } from "../../utils/format";

interface BudgetRowProps {
  budget: Budget;
  name: string;
  onSave: (maxAmount: number) => void;
  onDelete: () => void;
}

const BudgetRow = ({ budget, name, onSave, onDelete }: BudgetRowProps) => {
  const saved = String(budget.maxAmount ?? "");
  const [draft, setDraft] = useState(saved);
  const isDirty = draft !== saved;
  const isValid = draft.trim() !== "" && Number(draft) >= 0;

  return (
    <div className="alloc-row">
      <div className="alloc-row__info">
        <div className="alloc-row__name">{name}</div>
        <div className="alloc-row__spent">
          Spent: {formatINR(budget.amount ?? 0)}
        </div>
      </div>
      <div className="alloc-row__input">
        <TextInput
          type="number"
          size="sm"
          min="0"
          step="any"
          id={`budget_${budget.id}`}
          labelText={`Budget for ${name}`}
          hideLabel
          value={draft}
          onChange={(ev) => setDraft(ev.target.value)}
        />
      </div>
      <div className="alloc-row__actions">
        {isDirty ? (
          <>
            <IconButton
              label="Save"
              size="sm"
              kind="primary"
              disabled={!isValid}
              onClick={() => onSave(roundMoney(Number(draft)))}
            >
              <Checkmark />
            </IconButton>
            <IconButton
              label="Cancel"
              size="sm"
              kind="ghost"
              onClick={() => setDraft(saved)}
            >
              <Close />
            </IconButton>
          </>
        ) : (
          <IconButton
            label="Delete"
            size="sm"
            kind="ghost"
            onClick={onDelete}
          >
            <TrashCan />
          </IconButton>
        )}
      </div>
    </div>
  );
};

export const BudgetAllocation = () => {
  const [monthIdx, setMonthIdx] = useState<number>(new Date().getMonth());
  const [yearVal, setYearVal] = useState<number>(new Date().getFullYear());
  const [newCategory, setNewCategory] = useState<Category | null>(null);
  const [newAmount, setNewAmount] = useState("");
  const [notice, setNotice] = useState<{
    kind: "success" | "info" | "warning";
    title: string;
  } | null>(null);

  const selectedMonth = months[monthIdx];
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const allBudgets = useLiveQuery(() => db.budgets.toArray(), []) ?? [];

  const stepMonth = (delta: number) => {
    const next = new Date(yearVal, monthIdx + delta, 1);
    setMonthIdx(next.getMonth());
    setYearVal(next.getFullYear());
  };

  const budgets = useMemo(
    () =>
      allBudgets.filter(
        (item) =>
          item.date?.getFullYear() === yearVal &&
          item.date?.getMonth() === monthIdx
      ),
    [allBudgets, yearVal, monthIdx]
  );

  const totalAllocated = useMemo(
    () => roundMoney(budgets.reduce((sum, b) => sum + (b.maxAmount ?? 0), 0)),
    [budgets]
  );
  const totalSpent = useMemo(
    () => roundMoney(budgets.reduce((sum, b) => sum + (b.amount ?? 0), 0)),
    [budgets]
  );

  const available = useMemo(
    () =>
      categories
        .filter((category) => !budgets.some((b) => b.categoryId === category.id))
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    [categories, budgets]
  );

  const getName = (categoryId?: number) =>
    categories.find((c) => c.id === categoryId)?.name ?? "Deleted category";

  const onCreateBudget = async () => {
    if (!newCategory) return;
    const maxAmount = roundMoney(Number(newAmount));

    await db.transaction("rw", db.budgets, db.logs, async () => {
      const id = await db.budgets.add({
        amount: 0,
        maxAmount,
        categoryId: newCategory.id,
        date: new Date(yearVal, monthIdx, 1)
      });

      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(yearVal, monthIdx, 1),
        type: "budget_create",
        categoryId: newCategory.id,
        categoryName: newCategory.name,
        budgetId: id as number,
        newMaxAmount: maxAmount,
        undone: false,
        message: `Allocated ${formatINR(maxAmount)} for ${newCategory.name} (${selectedMonth.text} ${yearVal})`
      });
    });

    setNotice({
      kind: "success",
      title: `Added ${newCategory.name} (${formatINR(maxAmount)})`
    });
    setNewCategory(null);
    setNewAmount("");
  };

  const onUpdateBudget = async (budget: Budget, maxAmount: number) => {
    const name = getName(budget.categoryId);
    const prev = roundMoney(budget.maxAmount ?? 0);

    await db.transaction("rw", db.budgets, db.logs, async () => {
      await db.budgets.update(budget.id!, { maxAmount });
      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(),
        type: "budget_update",
        categoryId: budget.categoryId,
        categoryName: name,
        budgetId: budget.id,
        previousMaxAmount: prev,
        newMaxAmount: maxAmount,
        undone: false,
        message: `Updated ${name} budget from ${formatINR(prev)} to ${formatINR(maxAmount)}`
      });
    });

    setNotice({ kind: "success", title: `Updated ${name} to ${formatINR(maxAmount)}` });
  };

  const onDelete = async (budget: Budget) => {
    const name = getName(budget.categoryId);
    if (!window.confirm(`Delete ${name} budget (spent ${formatINR(budget.amount ?? 0)})?`)) {
      return;
    }

    await db.transaction("rw", db.budgets, db.logs, async () => {
      await db.budgets.delete(budget.id!);
      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(),
        type: "budget_delete",
        categoryId: budget.categoryId,
        categoryName: name,
        budgetId: budget.id,
        amount: budget.amount ?? 0,
        previousMaxAmount: budget.maxAmount ?? 0,
        undone: false,
        message: `Deleted ${name} budget (${formatINR(budget.maxAmount ?? 0)})`
      });
    });

    setNotice({ kind: "info", title: `Deleted ${name}` });
  };

  const onCopyPreviousBudget = async () => {
    const previous = new Date(yearVal, monthIdx - 1, 1);
    const source = allBudgets.filter(
      (item) =>
        item.date?.getFullYear() === previous.getFullYear() &&
        item.date?.getMonth() === previous.getMonth()
    );

    if (source.length === 0) {
      setNotice({
        kind: "warning",
        title: "No budgets in the previous month."
      });
      return;
    }

    await db.transaction("rw", db.budgets, db.logs, async () => {
      await db.budgets.bulkAdd(
        source.map((item) => ({
          amount: 0,
          maxAmount: item.maxAmount,
          categoryId: item.categoryId,
          date: new Date(yearVal, monthIdx, 1)
        }))
      );
      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(yearVal, monthIdx, 1),
        type: "budget_create",
        undone: false,
        message: `Copied ${source.length} budget(s) to ${selectedMonth.text} ${yearVal}`
      });
    });

    setNotice({ kind: "success", title: `Copied ${source.length} budget(s).` });
  };

  return (
    <Content>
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

      {notice && (
        <div className="mt-2">
          <InlineNotification
            kind={notice.kind}
            title={notice.title}
            lowContrast
            onCloseButtonClick={() => setNotice(null)}
          />
        </div>
      )}

      <div className="stats-row-2 mt-3">
        <div className="stat-mini">
          <div className="stat-mini__label">Total Allocated</div>
          <div className="stat-mini__value">{formatINR(totalAllocated)}</div>
        </div>
        <div className="stat-mini">
          <div className="stat-mini__label">Total Spent</div>
          <div className="stat-mini__value">{formatINR(totalSpent)}</div>
        </div>
      </div>

      {/* Add Allocation Card */}
      <Card className="mt-3" density="productive">
        <Card.Header>
          <Card.Title>Add category budget</Card.Title>
        </Card.Header>
        <Card.Body>
          <div className="row-actions" style={{ gap: "0.45rem" }}>
            <div className="flex-grow-1" style={{ minWidth: 0 }}>
              <Dropdown
                id="allocation-category"
                size="sm"
                titleText=""
                label={available.length === 0 ? "All added" : "Category"}
                disabled={available.length === 0}
                items={available}
                itemToString={(item) => item?.name ?? ""}
                selectedItem={newCategory}
                onChange={({ selectedItem }) => setNewCategory(selectedItem ?? null)}
              />
            </div>
            <div style={{ width: "6.75rem", flexShrink: 0 }}>
              <TextInput
                type="number"
                size="sm"
                min="0"
                step="any"
                id="new_budget_amount"
                labelText="Limit"
                hideLabel
                placeholder="₹ Limit"
                value={newAmount}
                onChange={(ev) => setNewAmount(ev.target.value)}
              />
            </div>
            <IconButton
              label="Add budget"
              size="sm"
              kind="primary"
              onClick={onCreateBudget}
              disabled={!newCategory || !(Number(newAmount) > 0)}
            >
              <Add />
            </IconButton>
          </div>
        </Card.Body>
      </Card>

      {/* Existing Rows */}
      <div className="log-list mt-3">
        {budgets.length === 0 ? (
          <div className="empty-state">
            <p className="page-subtitle">No budgets for {selectedMonth.text} yet.</p>
            <button
              type="button"
              className="filter-chip filter-chip--active mt-3"
              onClick={onCopyPreviousBudget}
            >
              <Copy size={13} style={{ marginRight: "0.3rem", verticalAlign: "middle" }} />
              Copy previous month
            </button>
          </div>
        ) : (
          budgets.map((budget) => (
            <BudgetRow
              key={`${budget.id}-${budget.maxAmount}`}
              budget={budget}
              name={getName(budget.categoryId)}
              onSave={(maxAmount) => onUpdateBudget(budget, maxAmount)}
              onDelete={() => onDelete(budget)}
            />
          ))
        )}
      </div>
    </Content>
  );
};
