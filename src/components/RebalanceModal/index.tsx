import {
  Button,
  ComposedModal,
  Dropdown,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput
} from "@carbon/react";
import { useEffect, useMemo, useState } from "react";
import { db } from "../../db";
import { Budget, Category, DropdownItem } from "../../types";
import { formatINR, roundMoney } from "../../utils/format";

interface RebalanceModalProps {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  budgets: Budget[];
  categories: Category[];
  initialToBudgetId?: number;
}

export const RebalanceModal = ({
  open,
  onClose,
  onDone,
  budgets,
  categories,
  initialToBudgetId
}: RebalanceModalProps) => {
  const [fromId, setFromId] = useState<number | null>(null);
  const [toId, setToId] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);

  const items: DropdownItem[] = useMemo(() => {
    return budgets
      .filter((b) => b.id !== undefined)
      .map((b) => {
        const name =
          categories.find((c) => c.id === b.categoryId)?.name ?? "Category";
        const bal = roundMoney((b.maxAmount ?? 0) - (b.amount ?? 0));
        return {
          text: `${name} (${formatINR(bal)} left)`,
          value: b.id!
        };
      })
      .sort((a, b) => a.text.localeCompare(b.text));
  }, [budgets, categories]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setAmount("");
    setToId(initialToBudgetId ?? null);
    setFromId(null);
  }, [open, initialToBudgetId]);

  const fromBudget = budgets.find((b) => b.id === fromId);
  const toBudget = budgets.find((b) => b.id === toId);
  const fromName =
    categories.find((c) => c.id === fromBudget?.categoryId)?.name ?? "source";
  const toName =
    categories.find((c) => c.id === toBudget?.categoryId)?.name ?? "target";

  const parsedAmount = Number(amount);
  const availableFrom = fromBudget
    ? roundMoney(Math.max(0, (fromBudget.maxAmount ?? 0) - (fromBudget.amount ?? 0)))
    : 0;
  const isValid =
    fromBudget &&
    toBudget &&
    fromId !== toId &&
    amount.trim() !== "" &&
    parsedAmount > 0 &&
    parsedAmount <= (fromBudget.maxAmount ?? 0);

  const handleSubmit = async () => {
    if (!fromBudget?.id || !toBudget?.id || !isValid) return;
    if (parsedAmount > (fromBudget.maxAmount ?? 0)) {
      setError(`Cannot move more than ${fromName}'s budget (${formatINR(fromBudget.maxAmount)}).`);
      return;
    }

    const rounded = roundMoney(parsedAmount);
    await db.transaction("rw", db.budgets, db.logs, async () => {
      const f = await db.budgets.get(fromBudget.id!);
      const t = await db.budgets.get(toBudget.id!);
      if (!f || !t) return;

      await db.budgets.update(f.id!, {
        maxAmount: Math.max(0, roundMoney((f.maxAmount ?? 0) - rounded))
      });
      await db.budgets.update(t.id!, {
        maxAmount: roundMoney((t.maxAmount ?? 0) + rounded)
      });
      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(),
        type: "rebalance",
        categoryName: `${fromName} → ${toName}`,
        amount: rounded,
        undone: false,
        message: `Moved ${formatINR(rounded)} budget from ${fromName} to ${toName}`
      });
    });

    onDone(`Moved ${formatINR(rounded)} from ${fromName} to ${toName}.`);
  };

  return (
    <ComposedModal open={open} onClose={onClose} size="sm">
      <ModalHeader buttonOnClick={onClose} title="Rebalance Budget" />
      <ModalBody>
        <p className="page-subtitle mb-3">
          Move money between categories without changing your total monthly budget.
        </p>

        {error && (
          <InlineNotification
            kind="error"
            title={error}
            lowContrast
            className="mb-3"
            onCloseButtonClick={() => setError(null)}
          />
        )}

        <Dropdown
          id="rebalance-from"
          titleText="Move from"
          label="Select source category"
          items={items.filter((i) => i.value !== toId)}
          itemToString={(i) => (i ? i.text : "")}
          selectedItem={items.find((i) => i.value === fromId) ?? null}
          onChange={({ selectedItem }) => setFromId(selectedItem?.value ?? null)}
        />

        {fromBudget && (
          <div className="helper-stat mt-2">
            Unspent available in {fromName}: <strong>{formatINR(availableFrom)}</strong>
          </div>
        )}

        <div className="mt-4">
          <Dropdown
            id="rebalance-to"
            titleText="Move to"
            label="Select target category"
            items={items.filter((i) => i.value !== fromId)}
            itemToString={(i) => (i ? i.text : "")}
            selectedItem={items.find((i) => i.value === toId) ?? null}
            onChange={({ selectedItem }) => setToId(selectedItem?.value ?? null)}
          />
        </div>

        <TextInput
          id="rebalance-amount"
          type="number"
          min="0"
          step="any"
          labelText="Amount to move (₹)"
          placeholder="0"
          className="mt-4"
          value={amount}
          onChange={(ev) => setAmount(ev.target.value)}
        />
      </ModalBody>
      <ModalFooter>
        <Button kind="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button kind="primary" disabled={!isValid} onClick={handleSubmit}>
          Move ₹
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
};
