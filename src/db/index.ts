import Dexie, { type EntityTable } from "dexie";
import { Budget, Category, LogItem, SavingBucket, SavingPlan } from "../types";

const db = new Dexie("FinPlinDB") as Dexie & {
  categories: EntityTable<Category, "id">;
  budgets: EntityTable<Budget, "id">;
  logs: EntityTable<LogItem, "id">;
  savingBuckets: EntityTable<SavingBucket, "id">;
  savingPlans: EntityTable<SavingPlan, "id">;
};

db.version(1).stores({
  categories: "++id, name",
  budgets: "++id, categoryId, amount, maxAmount, date",
  logs: "++id, time, message"
});

db.version(2)
  .stores({
    categories: "++id, name",
    budgets: "++id, categoryId, amount, maxAmount, date",
    logs: "++id, time, expenseDate, type, categoryId, budgetId, undone, message"
  })
  .upgrade(async (tx) => {
    await tx
      .table("logs")
      .toCollection()
      .modify((log: LogItem) => {
        if (!log.type) {
          log.type = "legacy";
        }
        if (!log.expenseDate && log.time) {
          log.expenseDate = log.time;
        }
        if (log.undone === undefined) {
          log.undone = false;
        }
      });
  });

db.version(3).stores({
  categories: "++id, name",
  budgets: "++id, categoryId, amount, maxAmount, date",
  logs: "++id, time, expenseDate, type, categoryId, budgetId, savingPlanId, undone, message",
  savingBuckets: "++id, name",
  savingPlans: "++id, bucketId, amount, targetAmount, date"
});

export { db };
