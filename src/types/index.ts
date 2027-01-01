export type CategoryKind = "essential" | "discretionary";

export interface Category {
  id: number;
  name?: string;
  kind?: CategoryKind;
  isFixed?: boolean;
}

export interface Budget {
  id?: number;
  categoryId?: number;
  amount?: number;
  maxAmount?: number;
  date?: Date;
}

export interface CategoryModalProps {
  open?: boolean;
  onCancel?: () => void;
  onAdd?: (item: Omit<Category, "id">) => void;
  onUpdate?: (item: Category) => void;
  category?: Category;
}

export interface ExpenseModalProps {
  open?: boolean;
  onCancel?: () => void;
  onSave?: (createdLog?: LogItem) => void;
  budgets?: Budget[];
  initialCategoryId?: number;
  selectedMonth?: DropdownItem | null;
  selectedYear?: DropdownItem | null;
}

export interface DropdownItem {
  text: string;
  value: number;
}

export type Status = "active" | "finished" | "error";

export type LogType =
  | "expense"
  | "budget_create"
  | "budget_update"
  | "budget_delete"
  | "saving"
  | "saving_target_create"
  | "saving_target_update"
  | "saving_target_delete"
  | "rebalance"
  | "undo"
  | "legacy";

export interface SavingBucket {
  id: number;
  name?: string;
}

export interface SavingPlan {
  id?: number;
  bucketId?: number;
  amount?: number;
  targetAmount?: number;
  date?: Date;
}

export interface LogItem {
  id?: number;
  time: Date;
  expenseDate?: Date;
  type?: LogType;
  categoryId?: number;
  categoryName?: string;
  budgetId?: number;
  savingPlanId?: number;
  amount?: number;
  previousMaxAmount?: number;
  newMaxAmount?: number;
  note?: string;
  undone?: boolean;
  undoneByLogId?: number;
  revertedLogId?: number;
  message: string;
}

export interface ExportBundle {
  app: "finplin";
  schemaVersion: number;
  exportedAt: string;
  currency: "INR";
  data: {
    categories: Category[];
    budgets: Array<{
      id?: number;
      categoryId?: number;
      amount?: number;
      maxAmount?: number;
      date?: string;
    }>;
    logs: Array<
      Omit<LogItem, "time" | "expenseDate"> & {
        time: string;
        expenseDate?: string;
      }
    >;
    savingBuckets?: SavingBucket[];
    savingPlans?: Array<{
      id?: number;
      bucketId?: number;
      amount?: number;
      targetAmount?: number;
      date?: string;
    }>;
  };
}
