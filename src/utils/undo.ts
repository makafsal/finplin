import { db } from "../db";
import { LogItem } from "../types";
import { formatINR, roundMoney } from "./format";

export interface UndoResult {
  success: boolean;
  message: string;
}

export const canUndoLog = (log: LogItem): boolean => {
  if (log.undone) return false;
  if (log.type === "expense" && log.budgetId && typeof log.amount === "number" && log.amount > 0) {
    return true;
  }
  if (
    log.type === "budget_update" &&
    log.budgetId &&
    typeof log.previousMaxAmount === "number"
  ) {
    return true;
  }
  if (
    log.type === "saving" &&
    log.savingPlanId &&
    typeof log.amount === "number" &&
    log.amount > 0
  ) {
    return true;
  }
  if (
    log.type === "saving_target_update" &&
    log.savingPlanId &&
    typeof log.previousMaxAmount === "number"
  ) {
    return true;
  }
  return false;
};

export const undoLogEntry = async (logId: number): Promise<UndoResult> => {
  return db.transaction("rw", db.budgets, db.savingPlans, db.logs, async () => {
    const log = await db.logs.get(logId);
    if (!log) {
      return { success: false, message: "Log entry not found." };
    }
    if (log.undone) {
      return { success: false, message: "This entry has already been reverted." };
    }

    if (log.type === "expense" && log.budgetId && typeof log.amount === "number") {
      const budget = await db.budgets.get(log.budgetId);
      if (!budget) {
        return {
          success: false,
          message: "Cannot undo because the associated monthly budget was deleted."
        };
      }

      const nextAmount = Math.max(0, roundMoney((budget.amount ?? 0) - log.amount));
      await db.budgets.update(log.budgetId, { amount: nextAmount });

      const undoLogId = await db.logs.add({
        time: new Date(),
        expenseDate: log.expenseDate ?? log.time,
        type: "undo",
        categoryId: log.categoryId,
        categoryName: log.categoryName,
        budgetId: log.budgetId,
        amount: log.amount,
        revertedLogId: log.id,
        undone: false,
        message: `Reverted expense ${formatINR(log.amount)} from ${log.categoryName ?? "category"}`
      });

      await db.logs.update(log.id!, {
        undone: true,
        undoneByLogId: undoLogId as number
      });

      return {
        success: true,
        message: `Reverted ${formatINR(log.amount)} from ${log.categoryName ?? "category"}.`
      };
    }

    if (
      log.type === "budget_update" &&
      log.budgetId &&
      typeof log.previousMaxAmount === "number"
    ) {
      const budget = await db.budgets.get(log.budgetId);
      if (!budget) {
        return {
          success: false,
          message: "Cannot undo because the associated budget was deleted."
        };
      }

      await db.budgets.update(log.budgetId, { maxAmount: log.previousMaxAmount });

      const undoLogId = await db.logs.add({
        time: new Date(),
        expenseDate: new Date(),
        type: "undo",
        categoryId: log.categoryId,
        categoryName: log.categoryName,
        budgetId: log.budgetId,
        previousMaxAmount: log.newMaxAmount,
        newMaxAmount: log.previousMaxAmount,
        revertedLogId: log.id,
        undone: false,
        message: `Reverted ${log.categoryName ?? "category"} budget back to ${formatINR(log.previousMaxAmount)}`
      });

      await db.logs.update(log.id!, {
        undone: true,
        undoneByLogId: undoLogId as number
      });

      return {
        success: true,
        message: `Restored ${log.categoryName ?? "category"} budget to ${formatINR(log.previousMaxAmount)}.`
      };
    }

    if (log.type === "saving" && log.savingPlanId && typeof log.amount === "number") {
      const plan = await db.savingPlans.get(log.savingPlanId);
      if (!plan) {
        return {
          success: false,
          message: "Cannot undo because the associated saving plan was deleted."
        };
      }

      const nextAmount = Math.max(0, roundMoney((plan.amount ?? 0) - log.amount));
      await db.savingPlans.update(log.savingPlanId, { amount: nextAmount });

      const undoLogId = await db.logs.add({
        time: new Date(),
        expenseDate: log.expenseDate ?? log.time,
        type: "undo",
        categoryId: log.categoryId,
        categoryName: log.categoryName,
        savingPlanId: log.savingPlanId,
        amount: log.amount,
        revertedLogId: log.id,
        undone: false,
        message: `Reverted saving ${formatINR(log.amount)} from ${log.categoryName ?? "bucket"}`
      });

      await db.logs.update(log.id!, {
        undone: true,
        undoneByLogId: undoLogId as number
      });

      return {
        success: true,
        message: `Reverted saving ${formatINR(log.amount)} from ${log.categoryName ?? "bucket"}.`
      };
    }

    if (
      log.type === "saving_target_update" &&
      log.savingPlanId &&
      typeof log.previousMaxAmount === "number"
    ) {
      const plan = await db.savingPlans.get(log.savingPlanId);
      if (!plan) {
        return {
          success: false,
          message: "Cannot undo because the associated saving plan was deleted."
        };
      }

      await db.savingPlans.update(log.savingPlanId, {
        targetAmount: log.previousMaxAmount
      });

      const undoLogId = await db.logs.add({
        time: new Date(),
        expenseDate: new Date(),
        type: "undo",
        categoryId: log.categoryId,
        categoryName: log.categoryName,
        savingPlanId: log.savingPlanId,
        previousMaxAmount: log.newMaxAmount,
        newMaxAmount: log.previousMaxAmount,
        revertedLogId: log.id,
        undone: false,
        message: `Reverted ${log.categoryName ?? "bucket"} target back to ${formatINR(log.previousMaxAmount)}`
      });

      await db.logs.update(log.id!, {
        undone: true,
        undoneByLogId: undoLogId as number
      });

      return {
        success: true,
        message: `Restored ${log.categoryName ?? "bucket"} target to ${formatINR(log.previousMaxAmount)}.`
      };
    }

    return {
      success: false,
      message: "This log entry cannot be automatically reverted."
    };
  });
};
