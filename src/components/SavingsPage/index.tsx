import {
  ActionableNotification,
  Button,
  ComposedModal,
  Content,
  Dropdown,
  IconButton,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  preview__BigNumber as BigNumber,
  preview__Card,
  ProgressBar,
  Tag,
  TextInput
} from "@carbon/react";
import {
  Add,
  ArrowLeft,
  Checkmark,
  ChevronLeft,
  ChevronRight,
  Close,
  Copy,
  Edit,
  Settings,
  TrashCan
} from "@carbon/react/icons";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { db } from "../../db";
import { months } from "../../constants";
import { LogItem, SavingBucket, SavingPlan } from "../../types";
import { formatINR, roundMoney } from "../../utils/format";
import { calculateSavingsStreak } from "../../utils/discipline";
import { undoLogEntry } from "../../utils/undo";
import { SavingModal } from "../SavingModal";

const { Card } = preview__Card;

interface PlanTargetRowProps {
  plan: SavingPlan;
  name: string;
  onSave: (targetAmount: number) => void;
  onDelete: () => void;
}

const PlanTargetRow = ({ plan, name, onSave, onDelete }: PlanTargetRowProps) => {
  const saved = String(plan.targetAmount ?? "");
  const [draft, setDraft] = useState(saved);
  const isDirty = draft !== saved;
  const isValid = draft.trim() !== "" && Number(draft) >= 0;

  return (
    <div className="alloc-row">
      <div className="alloc-row__info">
        <div className="alloc-row__name">{name}</div>
        <div className="alloc-row__spent">Saved: {formatINR(plan.amount ?? 0)}</div>
      </div>
      <div className="alloc-row__input">
        <TextInput
          type="number"
          size="sm"
          min="0"
          step="any"
          id={`plan_${plan.id}`}
          labelText={`Target for ${name}`}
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
          <IconButton label="Delete" size="sm" kind="ghost" onClick={onDelete}>
            <TrashCan />
          </IconButton>
        )}
      </div>
    </div>
  );
};

export const SavingsPage = () => {
  const navigate = useNavigate();
  const [monthIdx, setMonthIdx] = useState<number>(new Date().getMonth());
  const [yearVal, setYearVal] = useState<number>(new Date().getFullYear());
  const [logOpen, setLogOpen] = useState(false);
  const [quickBucketId, setQuickBucketId] = useState<number | undefined>();
  const [manageOpen, setManageOpen] = useState(false);
  const [newBucketName, setNewBucketName] = useState("");
  const [editingBucket, setEditingBucket] = useState<SavingBucket | null>(null);
  const [editBucketDraft, setEditBucketDraft] = useState("");
  const [newPlanBucket, setNewPlanBucket] = useState<SavingBucket | null>(null);
  const [newPlanTarget, setNewPlanTarget] = useState("");
  const [notice, setNotice] = useState<{
    kind: "success" | "error" | "info" | "warning";
    title: string;
    subtitle?: string;
    undoLogId?: number;
  } | null>(null);

  const selectedMonth = months[monthIdx];
  const buckets = useLiveQuery(() => db.savingBuckets.toArray(), []) ?? [];
  const allPlans = useLiveQuery(() => db.savingPlans.toArray(), []) ?? [];

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const stepMonth = (delta: number) => {
    const next = new Date(yearVal, monthIdx + delta, 1);
    setMonthIdx(next.getMonth());
    setYearVal(next.getFullYear());
  };

  const bucketMap = useMemo(() => {
    const map = new Map<number, string>();
    buckets.forEach((b) => map.set(b.id, b.name ?? "Unnamed"));
    return map;
  }, [buckets]);

  const monthPlans = useMemo(
    () =>
      allPlans.filter(
        (p) => p.date?.getFullYear() === yearVal && p.date?.getMonth() === monthIdx
      ),
    [allPlans, yearVal, monthIdx]
  );

  const totals = useMemo(() => {
    const saved = roundMoney(monthPlans.reduce((s, p) => s + (p.amount ?? 0), 0));
    const target = roundMoney(monthPlans.reduce((s, p) => s + (p.targetAmount ?? 0), 0));
    const ytdSaved = roundMoney(
      allPlans
        .filter((p) => p.date?.getFullYear() === yearVal)
        .reduce((s, p) => s + (p.amount ?? 0), 0)
    );
    const pct = target > 0 ? Math.round((saved / target) * 100) : 0;
    return { saved, target, left: roundMoney(target - saved), ytdSaved, pct };
  }, [monthPlans, allPlans, yearVal]);

  const streak = useMemo(() => calculateSavingsStreak(allPlans), [allPlans]);

  const availableBuckets = useMemo(
    () =>
      buckets
        .filter((b) => !monthPlans.some((p) => p.bucketId === b.id))
        .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    [buckets, monthPlans]
  );

  const handleAddBucket = async () => {
    const trimmed = newBucketName.trim();
    if (!trimmed) return;
    const dup = buckets.some(
      (b) => (b.name ?? "").trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      setNotice({ kind: "error", title: `"${trimmed}" already exists.` });
      return;
    }
    await db.savingBuckets.add({ name: trimmed });
    setNewBucketName("");
    setNotice({ kind: "success", title: `Added bucket "${trimmed}"` });
  };

  const handleUpdateBucket = async () => {
    if (!editingBucket) return;
    const trimmed = editBucketDraft.trim();
    if (!trimmed) return;
    await db.savingBuckets.update(editingBucket.id, { name: trimmed });
    setEditingBucket(null);
    setEditBucketDraft("");
  };

  const handleDeleteBucket = async (bucket: SavingBucket) => {
    const used = allPlans.filter((p) => p.bucketId === bucket.id).length;
    if (used > 0) {
      setNotice({
        kind: "warning",
        title: `Cannot delete "${bucket.name}"`,
        subtitle: `Used in ${used} month(s). Remove those targets first.`
      });
      return;
    }
    if (!window.confirm(`Delete bucket "${bucket.name}"?`)) return;
    await db.savingBuckets.delete(bucket.id);
  };

  const handleAddPlan = async () => {
    if (!newPlanBucket) return;
    const targetAmount = roundMoney(Number(newPlanTarget));
    await db.transaction("rw", db.savingPlans, db.logs, async () => {
      const id = await db.savingPlans.add({
        bucketId: newPlanBucket.id,
        amount: 0,
        targetAmount,
        date: new Date(yearVal, monthIdx, 1)
      });
      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(yearVal, monthIdx, 1),
        type: "saving_target_create",
        categoryId: newPlanBucket.id,
        categoryName: newPlanBucket.name,
        savingPlanId: id as number,
        newMaxAmount: targetAmount,
        undone: false,
        message: `Set ${newPlanBucket.name} saving target to ${formatINR(targetAmount)}`
      });
    });
    setNewPlanBucket(null);
    setNewPlanTarget("");
    setNotice({ kind: "success", title: `Added target for ${newPlanBucket.name}` });
  };

  const handleUpdatePlan = async (plan: SavingPlan, targetAmount: number) => {
    const name = (plan.bucketId ? bucketMap.get(plan.bucketId) : undefined) ?? "Bucket";
    const prev = roundMoney(plan.targetAmount ?? 0);
    await db.transaction("rw", db.savingPlans, db.logs, async () => {
      await db.savingPlans.update(plan.id!, { targetAmount });
      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(),
        type: "saving_target_update",
        categoryId: plan.bucketId,
        categoryName: name,
        savingPlanId: plan.id,
        previousMaxAmount: prev,
        newMaxAmount: targetAmount,
        undone: false,
        message: `Updated ${name} target from ${formatINR(prev)} to ${formatINR(targetAmount)}`
      });
    });
    setNotice({ kind: "success", title: `Updated ${name} target to ${formatINR(targetAmount)}` });
  };

  const handleDeletePlan = async (plan: SavingPlan) => {
    const name = (plan.bucketId ? bucketMap.get(plan.bucketId) : undefined) ?? "Bucket";
    if (!window.confirm(`Delete ${name} target (saved ${formatINR(plan.amount ?? 0)})?`)) {
      return;
    }
    await db.transaction("rw", db.savingPlans, db.logs, async () => {
      await db.savingPlans.delete(plan.id!);
      await db.logs.add({
        time: new Date(),
        expenseDate: new Date(),
        type: "saving_target_delete",
        categoryId: plan.bucketId,
        categoryName: name,
        savingPlanId: plan.id,
        amount: plan.amount ?? 0,
        previousMaxAmount: plan.targetAmount ?? 0,
        undone: false,
        message: `Deleted ${name} saving target`
      });
    });
    setNotice({ kind: "info", title: `Deleted ${name} target` });
  };

  const handleCopyPrevious = async () => {
    const previous = new Date(yearVal, monthIdx - 1, 1);
    const source = allPlans.filter(
      (p) =>
        p.date?.getFullYear() === previous.getFullYear() &&
        p.date?.getMonth() === previous.getMonth()
    );
    if (source.length === 0) {
      setNotice({ kind: "warning", title: "No saving targets in previous month." });
      return;
    }
    await db.savingPlans.bulkAdd(
      source.map((p) => ({
        bucketId: p.bucketId,
        amount: 0,
        targetAmount: p.targetAmount,
        date: new Date(yearVal, monthIdx, 1)
      }))
    );
    setNotice({ kind: "success", title: `Copied ${source.length} target(s).` });
  };

  const handleSaved = (createdLog?: LogItem) => {
    setLogOpen(false);
    setQuickBucketId(undefined);
    if (createdLog?.id) {
      setNotice({
        kind: "success",
        title: `Saved ${formatINR(createdLog.amount)}`,
        subtitle: createdLog.categoryName + (createdLog.note ? ` · ${createdLog.note}` : ""),
        undoLogId: createdLog.id
      });
    }
  };

  const handleUndoToast = async () => {
    if (!notice?.undoLogId) return;
    const res = await undoLogEntry(notice.undoLogId);
    setNotice({
      kind: res.success ? "info" : "error",
      title: res.success ? "Reverted" : "Undo failed",
      subtitle: res.message
    });
  };

  return (
    <>
      <SavingModal
        open={logOpen}
        onCancel={() => {
          setLogOpen(false);
          setQuickBucketId(undefined);
        }}
        onSave={handleSaved}
        plans={monthPlans}
        buckets={buckets}
        initialBucketId={quickBucketId}
        selectedYear={yearVal}
        selectedMonth={monthIdx}
      />

      {/* Manage Custom Buckets & Targets Modal */}
      <ComposedModal open={manageOpen} onClose={() => setManageOpen(false)} size="sm">
        <ModalHeader
          buttonOnClick={() => setManageOpen(false)}
          title="Saving Buckets & Targets"
        />
        <ModalBody>
          <div className="chart-card__title mb-2">Custom buckets</div>
          <div className="row-actions" style={{ gap: "0.45rem" }}>
            <div className="flex-grow-1">
              <TextInput
                id="new-saving-bucket"
                size="sm"
                labelText="New bucket"
                hideLabel
                placeholder="e.g. SIP, Emergency, FD..."
                value={newBucketName}
                onChange={(ev) => setNewBucketName(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") handleAddBucket();
                }}
              />
            </div>
            <IconButton
              label="Add bucket"
              size="sm"
              kind="primary"
              disabled={!newBucketName.trim()}
              onClick={handleAddBucket}
            >
              <Add />
            </IconButton>
          </div>

          <div className="log-list mt-3">
            {buckets.length === 0 ? (
              <p className="page-subtitle">No custom buckets yet. Add one above.</p>
            ) : (
              buckets.map((b) => (
                <div key={b.id} className="alloc-row">
                  {editingBucket?.id === b.id ? (
                    <>
                      <div className="flex-grow-1">
                        <TextInput
                          id={`edit-bucket-${b.id}`}
                          size="sm"
                          labelText="Edit bucket"
                          hideLabel
                          value={editBucketDraft}
                          onChange={(ev) => setEditBucketDraft(ev.target.value)}
                        />
                      </div>
                      <IconButton label="Save" size="sm" kind="primary" onClick={handleUpdateBucket}>
                        <Checkmark />
                      </IconButton>
                      <IconButton label="Cancel" size="sm" kind="ghost" onClick={() => setEditingBucket(null)}>
                        <Close />
                      </IconButton>
                    </>
                  ) : (
                    <>
                      <div className="alloc-row__info">
                        <div className="alloc-row__name">{b.name}</div>
                      </div>
                      <div className="alloc-row__actions">
                        <IconButton
                          label="Edit"
                          size="sm"
                          kind="ghost"
                          onClick={() => {
                            setEditingBucket(b);
                            setEditBucketDraft(b.name ?? "");
                          }}
                        >
                          <Edit />
                        </IconButton>
                        <IconButton
                          label="Delete"
                          size="sm"
                          kind="ghost"
                          onClick={() => handleDeleteBucket(b)}
                        >
                          <TrashCan />
                        </IconButton>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>

          {monthPlans.length > 0 && (
            <>
              <div className="chart-card__title mt-4 mb-2">
                {selectedMonth.text} targets
              </div>
              <div className="log-list">
                {monthPlans.map((plan) => (
                  <PlanTargetRow
                    key={`${plan.id}-${plan.targetAmount}`}
                    plan={plan}
                    name={(plan.bucketId ? bucketMap.get(plan.bucketId) : undefined) ?? "Bucket"}
                    onSave={(val) => handleUpdatePlan(plan, val)}
                    onDelete={() => handleDeletePlan(plan)}
                  />
                ))}
              </div>
            </>
          )}
        </ModalBody>
        <ModalFooter>
          <Button kind="primary" onClick={() => setManageOpen(false)}>
            Done
          </Button>
        </ModalFooter>
      </ComposedModal>

      {notice && (
        <div className="toast-floating">
          <ActionableNotification
            kind={notice.kind === "warning" ? "warning" : notice.kind}
            title={notice.title}
            subtitle={notice.subtitle}
            lowContrast
            inline={false}
            actionButtonLabel={notice.undoLogId ? "Undo" : undefined}
            onActionButtonClick={notice.undoLogId ? handleUndoToast : undefined}
            onCloseButtonClick={() => setNotice(null)}
          />
        </div>
      )}

      <Content>
        <div className="page-top">
          <div className="row-actions" style={{ gap: "0.4rem" }}>
            <IconButton
              label="Back to Home"
              kind="ghost"
              size="sm"
              onClick={() => navigate("/")}
            >
              <ArrowLeft />
            </IconButton>
            <div>
              <h2 className="page-title">Savings</h2>
              <p className="page-subtitle">Monthly goals, separate from spending</p>
            </div>
          </div>
          <IconButton
            label="Manage saving buckets"
            kind="ghost"
            size="sm"
            onClick={() => setManageOpen(true)}
          >
            <Settings />
          </IconButton>
        </div>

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

        {/* Hero Card */}
        <Card className="home-hero mt-3" density="productive">
          <Card.Body>
            <div className="home-hero__top">
              <div className="big-number-inr">
                <BigNumber
                  label="Saved This Month"
                  value={totals.saved}
                  locale="en-IN"
                  fractionDigits={0}
                  size="lg"
                />
                <div className="home-hero__sub">
                  YTD {yearVal}: {formatINR(totals.ytdSaved)}
                  {streak.currentStreak > 0
                    ? ` · ${streak.currentStreak} mo streak`
                    : streak.longestStreak > 0
                    ? ` · Best streak: ${streak.longestStreak} mo`
                    : ""}
                </div>
              </div>
              <Tag
                type={totals.target > 0 && totals.saved >= totals.target ? "green" : "teal"}
                size="sm"
              >
                {totals.target > 0 ? `${totals.pct}%` : "No Goal"}
              </Tag>
            </div>

            {totals.target > 0 && (
              <div className="pacing-wrap slim-progress">
                <ProgressBar
                  label="Savings goal progress"
                  hideLabel
                  max={totals.target}
                  value={Math.min(totals.saved, totals.target)}
                  status={totals.saved >= totals.target ? "finished" : "active"}
                />
                <div className="pacing-meta">
                  <span>Goal: {formatINR(totals.target)}</span>
                  <span>
                    {totals.left > 0
                      ? `${formatINR(totals.left)} remaining`
                      : `Exceeded by ${formatINR(Math.abs(totals.left))}`}
                  </span>
                </div>
              </div>
            )}
          </Card.Body>
        </Card>

        {/* Add monthly target */}
        {buckets.length > 0 && (
          <Card className="mt-3" density="productive">
            <Card.Header>
              <Card.Title>Set monthly target</Card.Title>
            </Card.Header>
            <Card.Body>
              <div className="row-actions" style={{ gap: "0.45rem" }}>
                <div className="flex-grow-1" style={{ minWidth: 0 }}>
                  <Dropdown
                    id="saving-plan-bucket"
                    size="sm"
                    titleText=""
                    label={availableBuckets.length === 0 ? "All added" : "Bucket"}
                    disabled={availableBuckets.length === 0}
                    items={availableBuckets}
                    itemToString={(i) => i?.name ?? ""}
                    selectedItem={newPlanBucket}
                    onChange={({ selectedItem }) => setNewPlanBucket(selectedItem ?? null)}
                  />
                </div>
                <div style={{ width: "6.75rem", flexShrink: 0 }}>
                  <TextInput
                    id="new-saving-target"
                    size="sm"
                    type="number"
                    min="0"
                    step="any"
                    labelText="Target"
                    hideLabel
                    placeholder="₹ Goal"
                    value={newPlanTarget}
                    onChange={(ev) => setNewPlanTarget(ev.target.value)}
                  />
                </div>
                <IconButton
                  label="Add target"
                  size="sm"
                  kind="primary"
                  disabled={!newPlanBucket || !(Number(newPlanTarget) > 0)}
                  onClick={handleAddPlan}
                >
                  <Add />
                </IconButton>
              </div>
            </Card.Body>
          </Card>
        )}

        {/* Bucket Progress List */}
        {buckets.length === 0 ? (
          <div className="empty-state mt-3">
            <h5 className="chart-card__title">Create your saving buckets</h5>
            <p className="page-subtitle">
              Add custom buckets (like SIP, Emergency, FD, or Gold) and set monthly goals.
            </p>
            <Button size="sm" className="mt-3" onClick={() => setManageOpen(true)}>
              Add Buckets
            </Button>
          </div>
        ) : monthPlans.length === 0 ? (
          <div className="empty-state mt-3">
            <p className="page-subtitle">
              No saving targets set for {selectedMonth.text}.
            </p>
            <button
              type="button"
              className="filter-chip filter-chip--active mt-3"
              onClick={handleCopyPrevious}
            >
              <Copy size={13} style={{ marginRight: "0.3rem", verticalAlign: "middle" }} />
              Copy previous month
            </button>
          </div>
        ) : (
          <div className="budget-grid mt-3">
            {monthPlans.map((plan) => {
              const name = (plan.bucketId ? bucketMap.get(plan.bucketId) : undefined) ?? "Bucket";
              const saved = roundMoney(plan.amount ?? 0);
              const target = roundMoney(plan.targetAmount ?? 0);
              const pct = target > 0 ? Math.round((saved / target) * 100) : 0;
              const hit = target > 0 && saved >= target;

              return (
                <Card key={plan.id} className="b-row" density="productive">
                  <Card.Body>
                    <div className="b-row__head">
                      <div className="b-row__title-wrap">
                        <span
                          className="b-row__dot"
                          style={{ backgroundColor: hit ? "#42be65" : "#4589ff" }}
                        />
                        <span className="b-row__name">{name}</span>
                      </div>
                      <div className="b-row__right">
                        <span className="b-row__pct">{pct}%</span>
                        <button
                          type="button"
                          className="b-row__add-btn"
                          aria-label={`Log saving to ${name}`}
                          onClick={() => {
                            setQuickBucketId(plan.bucketId);
                            setLogOpen(true);
                          }}
                        >
                          <Add size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="slim-progress mt-2">
                      <ProgressBar
                        label={name}
                        hideLabel
                        max={target > 0 ? target : 1}
                        value={Math.min(saved, target > 0 ? target : 1)}
                        status={hit ? "finished" : "active"}
                        size="small"
                      />
                    </div>

                    <div className="b-row__foot mt-2">
                      <span className="b-row__figures">
                        <strong>{formatINR(saved)}</strong> / {formatINR(target)}
                      </span>
                      <span className="b-row__daily">
                        {hit ? (
                          <span className="b-row__status-ok">Goal met!</span>
                        ) : (
                          `${formatINR(roundMoney(target - saved))} left`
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

      <button
        type="button"
        className="fab-add"
        aria-label="Log saving"
        disabled={monthPlans.length === 0}
        onClick={() => {
          setQuickBucketId(undefined);
          setLogOpen(true);
        }}
      >
        <Add size={24} />
      </button>

      {notice && (
        <div style={{ display: "none" }}>
          <InlineNotification kind="info" title="" lowContrast hideCloseButton />
        </div>
      )}
    </>
  );
};
