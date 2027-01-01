import {
  Button,
  ComposedModal,
  DatePicker,
  DatePickerInput,
  Dropdown,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput
} from "@carbon/react";
import { useEffect, useState } from "react";
import { Budget, DropdownItem, ExpenseModalProps, LogItem } from "../../types";
import { db } from "../../db";
import {
  formatINR,
  getDefaultDateForMonth,
  roundMoney
} from "../../utils/format";

export const ExpenseModal = ({
  open,
  onSave,
  onCancel,
  budgets,
  initialCategoryId,
  selectedMonth,
  selectedYear
}: ExpenseModalProps) => {
  const [categoryItems, setCategoryItems] = useState<DropdownItem[]>([]);
  const [categoryItem, setCategoryItem] = useState<DropdownItem | null>(null);
  const [selectedBudget, setSelectedBudget] = useState<Budget | undefined>();
  const [amount, setAmount] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [expenseDate, setExpenseDate] = useState<Date>(new Date());

  useEffect(() => {
    if (!open) return;

    const targetYear = selectedYear?.value ?? new Date().getFullYear();
    const targetMonth = selectedMonth?.value ?? new Date().getMonth();
    setExpenseDate(getDefaultDateForMonth(targetYear, targetMonth));

    const loadItems = async () => {
      const ids = (budgets ?? []).flatMap((b) =>
        b.categoryId ? [b.categoryId] : []
      );
      const found = await db.categories.bulkGet(ids);

      const items = found.flatMap((c) =>
        c?.name ? [{ text: c.name, value: c.id }] : []
      );
      items.sort((a, b) => a.text.localeCompare(b.text));
      setCategoryItems(items);

      if (initialCategoryId) {
        const preselected = items.find((i) => i.value === initialCategoryId) ?? null;
        setCategoryItem(preselected);
        setSelectedBudget(
          budgets?.find((b) => b.categoryId === initialCategoryId)
        );
      } else {
        setCategoryItem(null);
        setSelectedBudget(undefined);
      }
    };

    loadItems();
  }, [budgets, open, initialCategoryId, selectedMonth, selectedYear]);

  const reset = () => {
    setSelectedBudget(undefined);
    setCategoryItem(null);
    setAmount("");
    setNote("");
  };

  const close = () => {
    reset();
    onCancel?.();
  };

  const parsedAmount = Number(amount);
  const isValidAmount = amount.trim() !== "" && !Number.isNaN(parsedAmount) && parsedAmount > 0;
  const currentSpent = selectedBudget?.amount ?? 0;
  const maxBudget = selectedBudget?.maxAmount ?? 0;
  const willExceed =
    selectedBudget && isValidAmount && currentSpent + parsedAmount > maxBudget;

  const onSubmit = async () => {
    if (!selectedBudget || !isValidAmount) return;

    const rounded = roundMoney(parsedAmount);
    const trimmedNote = note.trim();
    const categoryName = categoryItem?.text ?? "Category";
    const now = new Date();

    let createdLog: LogItem | undefined;

    await db.transaction("rw", db.budgets, db.logs, async () => {
      // Read the stored total so a stale screen cannot overwrite it.
      const current = await db.budgets.get(selectedBudget.id!);

      await db.budgets.update(selectedBudget.id!, {
        amount: roundMoney((current?.amount || 0) + rounded)
      });

      const entry: LogItem = {
        time: now,
        expenseDate,
        type: "expense",
        categoryId: selectedBudget.categoryId,
        categoryName,
        budgetId: selectedBudget.id,
        amount: rounded,
        note: trimmedNote || undefined,
        undone: false,
        message: trimmedNote
          ? `Added expense ${formatINR(rounded)} to ${categoryName} (${trimmedNote})`
          : `Added expense ${formatINR(rounded)} to ${categoryName}`
      };

      const id = await db.logs.add(entry);
      createdLog = { ...entry, id: id as number };
    });

    reset();
    onSave?.(createdLog);
  };

  return (
    <ComposedModal open={open} onClose={close} size="sm">
      <ModalHeader buttonOnClick={close} title="Add an expense" />
      <ModalBody>
        <Dropdown
          id="expense-category"
          titleText="Category"
          label="Select category"
          items={categoryItems}
          itemToString={(item) => (item ? item.text : "")}
          selectedItem={categoryItem}
          onChange={({ selectedItem }) => {
            setCategoryItem(selectedItem ?? null);
            const _budget = budgets?.find(
              (budget) => budget?.categoryId === selectedItem?.value
            );
            setSelectedBudget(_budget);
          }}
        />

        {selectedBudget && (
          <div className="mt-3 helper-stat">
            Remaining balance:{" "}
            <strong>
              {formatINR(roundMoney((maxBudget ?? 0) - currentSpent))}
            </strong>{" "}
            of {formatINR(maxBudget)}
          </div>
        )}

        <TextInput
          id="amount-input"
          labelText="Amount (₹)"
          placeholder="0"
          className="mt-5"
          type="number"
          min="0"
          step="any"
          value={amount}
          onChange={(ev) => setAmount(ev.target.value)}
        />

        {willExceed && (
          <InlineNotification
            className="mt-3"
            kind="warning"
            lowContrast
            hideCloseButton
            title="Over budget"
            subtitle={`This will exceed your ${categoryItem?.text} budget by ${formatINR(
              roundMoney(currentSpent + parsedAmount - maxBudget)
            )}.`}
          />
        )}

        <DatePicker
          datePickerType="single"
          className="mt-5"
          value={expenseDate}
          dateFormat="d M Y"
          onChange={(dates) => {
            if (dates && dates[0]) {
              setExpenseDate(dates[0]);
            }
          }}
        >
          <DatePickerInput
            id="expense-date-input"
            labelText="Date"
            placeholder="dd mmm yyyy"
          />
        </DatePicker>

        <TextInput
          id="expense-note-input"
          labelText="Note (optional)"
          placeholder="e.g. Grocery run at local market"
          className="mt-5"
          value={note}
          onChange={(ev) => setNote(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && selectedBudget && isValidAmount) {
              onSubmit();
            }
          }}
        />
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={close}>
          Cancel
        </Button>
        <Button
          kind="primary"
          onClick={onSubmit}
          disabled={!selectedBudget || !isValidAmount}
        >
          Save
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
};
