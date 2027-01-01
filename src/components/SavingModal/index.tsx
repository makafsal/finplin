import {
  Button,
  ComposedModal,
  DatePicker,
  DatePickerInput,
  Dropdown,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput
} from "@carbon/react";
import { useEffect, useState } from "react";
import { DropdownItem, LogItem, SavingBucket, SavingPlan } from "../../types";
import { db } from "../../db";
import {
  formatINR,
  getDefaultDateForMonth,
  roundMoney
} from "../../utils/format";

interface SavingModalProps {
  open: boolean;
  onCancel: () => void;
  onSave: (createdLog?: LogItem) => void;
  plans: SavingPlan[];
  buckets: SavingBucket[];
  initialBucketId?: number;
  selectedYear: number;
  selectedMonth: number;
}

export const SavingModal = ({
  open,
  onCancel,
  onSave,
  plans,
  buckets,
  initialBucketId,
  selectedYear,
  selectedMonth
}: SavingModalProps) => {
  const [bucketItem, setBucketItem] = useState<DropdownItem | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<SavingPlan | undefined>();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [entryDate, setEntryDate] = useState<Date>(new Date());

  const bucketItems: DropdownItem[] = plans
    .map((p) => {
      const b = buckets.find((x) => x.id === p.bucketId);
      return b?.name ? { text: b.name, value: b.id } : null;
    })
    .filter((i): i is DropdownItem => i !== null)
    .sort((a, b) => a.text.localeCompare(b.text));

  useEffect(() => {
    if (!open) return;
    setEntryDate(getDefaultDateForMonth(selectedYear, selectedMonth));
    if (initialBucketId) {
      const b = buckets.find((x) => x.id === initialBucketId);
      setBucketItem(b?.name ? { text: b.name, value: b.id } : null);
      setSelectedPlan(plans.find((p) => p.bucketId === initialBucketId));
    } else {
      setBucketItem(null);
      setSelectedPlan(undefined);
    }
  }, [open, initialBucketId, plans, buckets, selectedYear, selectedMonth]);

  const reset = () => {
    setBucketItem(null);
    setSelectedPlan(undefined);
    setAmount("");
    setNote("");
  };

  const close = () => {
    reset();
    onCancel();
  };

  const parsedAmount = Number(amount);
  const isValid =
    amount.trim() !== "" && !Number.isNaN(parsedAmount) && parsedAmount > 0;

  const onSubmit = async () => {
    if (!selectedPlan || !isValid) return;

    const rounded = roundMoney(parsedAmount);
    const trimmedNote = note.trim();
    const bucketName = bucketItem?.text ?? "Saving";
    const now = new Date();
    let createdLog: LogItem | undefined;

    await db.transaction("rw", db.savingPlans, db.logs, async () => {
      const current = await db.savingPlans.get(selectedPlan.id!);
      await db.savingPlans.update(selectedPlan.id!, {
        amount: roundMoney((current?.amount ?? 0) + rounded)
      });

      const entry: LogItem = {
        time: now,
        expenseDate: entryDate,
        type: "saving",
        categoryId: selectedPlan.bucketId,
        categoryName: bucketName,
        savingPlanId: selectedPlan.id,
        amount: rounded,
        note: trimmedNote || undefined,
        undone: false,
        message: trimmedNote
          ? `Saved ${formatINR(rounded)} to ${bucketName} (${trimmedNote})`
          : `Saved ${formatINR(rounded)} to ${bucketName}`
      };

      const id = await db.logs.add(entry);
      createdLog = { ...entry, id: id as number };
    });

    reset();
    onSave(createdLog);
  };

  const currentSaved = selectedPlan?.amount ?? 0;
  const target = selectedPlan?.targetAmount ?? 0;
  const leftToGoal = roundMoney(target - currentSaved);

  return (
    <ComposedModal open={open} onClose={close} size="sm">
      <ModalHeader buttonOnClick={close} title="Log a saving" />
      <ModalBody>
        <Dropdown
          id="saving-bucket-select"
          titleText="Saving bucket"
          label="Select bucket"
          items={bucketItems}
          itemToString={(i) => (i ? i.text : "")}
          selectedItem={bucketItem}
          onChange={({ selectedItem }) => {
            setBucketItem(selectedItem ?? null);
            setSelectedPlan(plans.find((p) => p.bucketId === selectedItem?.value));
          }}
        />

        {selectedPlan && (
          <div className="helper-stat mt-3">
            {leftToGoal > 0
              ? `${formatINR(leftToGoal)} left to hit ${formatINR(target)} target`
              : `Target achieved (${formatINR(currentSaved)} / ${formatINR(target)})`}
          </div>
        )}

        <TextInput
          id="saving-amount-input"
          labelText="Amount (₹)"
          placeholder="0"
          className="mt-4"
          type="number"
          min="0"
          step="any"
          value={amount}
          onChange={(ev) => setAmount(ev.target.value)}
        />

        <DatePicker
          datePickerType="single"
          className="mt-4"
          value={entryDate}
          dateFormat="d M Y"
          onChange={(dates) => {
            if (dates && dates[0]) setEntryDate(dates[0]);
          }}
        >
          <DatePickerInput
            id="saving-date-input"
            labelText="Date"
            placeholder="dd mmm yyyy"
          />
        </DatePicker>

        <TextInput
          id="saving-note-input"
          labelText="Note (optional)"
          placeholder="e.g. Monthly SIP installment"
          className="mt-4"
          value={note}
          onChange={(ev) => setNote(ev.target.value)}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" && selectedPlan && isValid) onSubmit();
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
          disabled={!selectedPlan || !isValid}
        >
          Save
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
};
