import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { db } from "../db";
import { months } from "../constants";
import { Budget, Category, ExportBundle, LogItem, SavingBucket, SavingPlan } from "../types";
import {
  calculatePacing,
  formatINR,
  formatShortDate,
  formatTime,
  getBudgetStatusLabel,
  getEffectiveLogDate,
  roundMoney
} from "./format";

const triggerDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

// ---------------- JSON EXPORT / IMPORT ----------------

export const exportJSONBackup = async () => {
  const [categories, budgets, logs, savingBuckets, savingPlans] = await Promise.all([
    db.categories.toArray(),
    db.budgets.toArray(),
    db.logs.toArray(),
    db.savingBuckets.toArray(),
    db.savingPlans.toArray()
  ]);

  const bundle: ExportBundle = {
    app: "finplin",
    schemaVersion: 3,
    exportedAt: new Date().toISOString(),
    currency: "INR",
    data: {
      categories,
      budgets: budgets.map((b) => ({
        ...b,
        date: b.date ? b.date.toISOString() : undefined
      })),
      logs: logs.map((l) => ({
        ...l,
        time: (l.time instanceof Date ? l.time : new Date(l.time)).toISOString(),
        expenseDate: l.expenseDate
          ? (l.expenseDate instanceof Date
              ? l.expenseDate
              : new Date(l.expenseDate)
            ).toISOString()
          : undefined
      })),
      savingBuckets,
      savingPlans: savingPlans.map((p) => ({
        ...p,
        date: p.date ? p.date.toISOString() : undefined
      }))
    }
  };

  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: "application/json"
  });
  triggerDownload(blob, `finplin-backup-${stamp}.json`);
};

export interface ParsedImport {
  valid: boolean;
  error?: string;
  categories: Category[];
  budgets: Budget[];
  logs: LogItem[];
  savingBuckets: SavingBucket[];
  savingPlans: SavingPlan[];
  exportedAt?: string;
  schemaVersion?: number;
}

export const parseImportJSON = (rawText: string): ParsedImport => {
  try {
    const parsed = JSON.parse(rawText);
    const data = parsed?.data ?? parsed;

    if (
      !data ||
      !Array.isArray(data.categories) ||
      !Array.isArray(data.budgets) ||
      !Array.isArray(data.logs)
    ) {
      return {
        valid: false,
        error:
          "Invalid backup format. Expected categories, budgets, and logs arrays.",
        categories: [],
        budgets: [],
        logs: [],
        savingBuckets: [],
        savingPlans: []
      };
    }

    const categories: Category[] = data.categories.map((c: Category) => ({
      id: c.id,
      name: typeof c.name === "string" ? c.name : "Unnamed"
    }));

    const budgets: Budget[] = data.budgets.map((b: Record<string, unknown>) => ({
      id: typeof b.id === "number" ? b.id : undefined,
      categoryId: typeof b.categoryId === "number" ? b.categoryId : undefined,
      amount: typeof b.amount === "number" ? roundMoney(b.amount) : 0,
      maxAmount: typeof b.maxAmount === "number" ? roundMoney(b.maxAmount) : 0,
      date: b.date ? new Date(String(b.date)) : undefined
    }));

    const logs: LogItem[] = data.logs.map((l: Record<string, unknown>) => {
      const time = l.time ? new Date(String(l.time)) : new Date();
      return {
        id: typeof l.id === "number" ? l.id : undefined,
        time,
        expenseDate: l.expenseDate ? new Date(String(l.expenseDate)) : time,
        type: (typeof l.type === "string" ? l.type : "legacy") as LogItem["type"],
        categoryId: typeof l.categoryId === "number" ? l.categoryId : undefined,
        categoryName: typeof l.categoryName === "string" ? l.categoryName : undefined,
        budgetId: typeof l.budgetId === "number" ? l.budgetId : undefined,
        amount: typeof l.amount === "number" ? roundMoney(l.amount) : undefined,
        previousMaxAmount:
          typeof l.previousMaxAmount === "number"
            ? roundMoney(l.previousMaxAmount)
            : undefined,
        newMaxAmount:
          typeof l.newMaxAmount === "number" ? roundMoney(l.newMaxAmount) : undefined,
        note: typeof l.note === "string" ? l.note : undefined,
        undone: Boolean(l.undone),
        undoneByLogId:
          typeof l.undoneByLogId === "number" ? l.undoneByLogId : undefined,
        revertedLogId:
          typeof l.revertedLogId === "number" ? l.revertedLogId : undefined,
        savingPlanId:
          typeof l.savingPlanId === "number" ? l.savingPlanId : undefined,
        message: typeof l.message === "string" ? l.message : ""
      };
    });

    const savingBuckets: SavingBucket[] = Array.isArray(data.savingBuckets)
      ? data.savingBuckets.map((b: SavingBucket) => ({
          id: b.id,
          name: typeof b.name === "string" ? b.name : "Unnamed"
        }))
      : [];

    const savingPlans: SavingPlan[] = Array.isArray(data.savingPlans)
      ? data.savingPlans.map((p: Record<string, unknown>) => ({
          id: typeof p.id === "number" ? p.id : undefined,
          bucketId: typeof p.bucketId === "number" ? p.bucketId : undefined,
          amount: typeof p.amount === "number" ? roundMoney(p.amount) : 0,
          targetAmount:
            typeof p.targetAmount === "number" ? roundMoney(p.targetAmount) : 0,
          date: p.date ? new Date(String(p.date)) : undefined
        }))
      : [];

    return {
      valid: true,
      categories,
      budgets,
      logs,
      savingBuckets,
      savingPlans,
      exportedAt: typeof parsed?.exportedAt === "string" ? parsed.exportedAt : undefined,
      schemaVersion:
        typeof parsed?.schemaVersion === "number" ? parsed.schemaVersion : 1
    };
  } catch {
    return {
      valid: false,
      error: "Could not parse JSON file. Please verify the file is valid JSON.",
      categories: [],
      budgets: [],
      logs: [],
      savingBuckets: [],
      savingPlans: []
    };
  }
};

export const replaceAllDataFromImport = async (parsed: ParsedImport) => {
  await db.transaction(
    "rw",
    [db.categories, db.budgets, db.logs, db.savingBuckets, db.savingPlans],
    async () => {
      await db.categories.clear();
      await db.budgets.clear();
      await db.logs.clear();
      await db.savingBuckets.clear();
      await db.savingPlans.clear();

      if (parsed.categories.length > 0) {
        await db.categories.bulkPut(parsed.categories);
      }
      if (parsed.budgets.length > 0) {
        await db.budgets.bulkPut(parsed.budgets);
      }
      if (parsed.logs.length > 0) {
        await db.logs.bulkPut(parsed.logs);
      }
      if (parsed.savingBuckets.length > 0) {
        await db.savingBuckets.bulkPut(parsed.savingBuckets);
      }
      if (parsed.savingPlans.length > 0) {
        await db.savingPlans.bulkPut(parsed.savingPlans);
      }
    }
  );
};

// ---------------- EXCEL EXPORT (.xlsx) ----------------

export const exportExcelReport = async (year: number, month: number) => {
  const [categories, budgets, logs] = await Promise.all([
    db.categories.toArray(),
    db.budgets.toArray(),
    db.logs.toArray()
  ]);

  const categoryMap = new Map<number, string>();
  categories.forEach((c) => categoryMap.set(c.id, c.name ?? "Unnamed"));

  const yearBudgets = budgets.filter((b) => b.date?.getFullYear() === year);
  const monthBudgets = yearBudgets.filter((b) => b.date?.getMonth() === month);

  const annualBudget = roundMoney(
    yearBudgets.reduce((s, b) => s + (b.maxAmount ?? 0), 0)
  );
  const annualSpent = roundMoney(
    yearBudgets.reduce((s, b) => s + (b.amount ?? 0), 0)
  );
  const annualBalance = roundMoney(annualBudget - annualSpent);

  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryRows = [
    ["FinPlin Financial Summary Report"],
    ["Currency", "INR (₹)"],
    ["Report Year", year],
    ["Focused Month", `${months[month].text} ${year}`],
    ["Generated On", formatShortDate(new Date())],
    [],
    ["Metric", "Value (INR)"],
    ["Annual Total Budget", annualBudget],
    ["Annual Total Spent", annualSpent],
    ["Annual Balance / Savings", annualBalance],
    [
      "Annual Utilization (%)",
      annualBudget > 0 ? Math.round((annualSpent / annualBudget) * 100) : 0
    ],
    ["Total Categories", categories.length],
    ["Total Log Entries", logs.length]
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary["!cols"] = [{ wch: 28 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, "Summary");

  // Sheet 2: Yearly Overview (12 months)
  const yearlyRows = months.map((m) => {
    const items = yearBudgets.filter((b) => b.date?.getMonth() === m.value);
    const budget = roundMoney(items.reduce((s, b) => s + (b.maxAmount ?? 0), 0));
    const spent = roundMoney(items.reduce((s, b) => s + (b.amount ?? 0), 0));
    const balance = roundMoney(budget - spent);
    const pct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
    return {
      Month: m.text,
      "Budget (INR)": budget,
      "Spent (INR)": spent,
      "Balance (INR)": balance,
      "Utilization (%)": pct
    };
  });
  const wsYearly = XLSX.utils.json_to_sheet(yearlyRows);
  wsYearly["!cols"] = [{ wch: 14 }, { wch: 15 }, { wch: 15 }, { wch: 15 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(wb, wsYearly, "Yearly Overview");

  // Sheet 3: Category × Month Matrix
  const matrixRows = categories.map((c) => {
    const row: Record<string, string | number> = { Category: c.name ?? "Unnamed" };
    let total = 0;
    months.forEach((m) => {
      const item = yearBudgets.find(
        (b) => b.categoryId === c.id && b.date?.getMonth() === m.value
      );
      const val = roundMoney(item?.amount ?? 0);
      row[m.text.slice(0, 3)] = val;
      total += val;
    });
    row["Year Total"] = roundMoney(total);
    return row;
  });
  const wsMatrix = XLSX.utils.json_to_sheet(matrixRows);
  wsMatrix["!cols"] = [
    { wch: 20 },
    ...months.map(() => ({ wch: 10 })),
    { wch: 14 }
  ];
  XLSX.utils.book_append_sheet(wb, wsMatrix, "Category Matrix");

  // Sheet 4: Selected Month Detail
  const monthRows = monthBudgets.map((b) => {
    const spent = roundMoney(b.amount ?? 0);
    const max = roundMoney(b.maxAmount ?? 0);
    const balance = roundMoney(max - spent);
    const pct = max > 0 ? Math.round((spent / max) * 100) : 0;
    return {
      Category: (b.categoryId ? categoryMap.get(b.categoryId) : undefined) ?? "Deleted",
      "Budget (INR)": max,
      "Spent (INR)": spent,
      "Remaining (INR)": balance,
      "Used (%)": pct,
      Status: getBudgetStatusLabel(spent, max).label
    };
  });
  const wsMonth = XLSX.utils.json_to_sheet(
    monthRows.length > 0
      ? monthRows
      : [{ Category: "No budgets allocated for this month" }]
  );
  wsMonth["!cols"] = [
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 10 },
    { wch: 14 }
  ];
  XLSX.utils.book_append_sheet(
    wb,
    wsMonth,
    `${months[month].text.slice(0, 3)} ${year}`
  );

  // Sheet 5: Savings vs Spending (Yearly)
  const allSavingPlans = await db.savingPlans.toArray();
  const yearSavingPlans = allSavingPlans.filter(
    (p) => p.date?.getFullYear() === year
  );
  const savingsRows = months.map((m) => {
    const spentItems = yearBudgets.filter((b) => b.date?.getMonth() === m.value);
    const saveItems = yearSavingPlans.filter((p) => p.date?.getMonth() === m.value);
    const spent = roundMoney(spentItems.reduce((s, b) => s + (b.amount ?? 0), 0));
    const saved = roundMoney(saveItems.reduce((s, p) => s + (p.amount ?? 0), 0));
    const target = roundMoney(
      saveItems.reduce((s, p) => s + (p.targetAmount ?? 0), 0)
    );
    return {
      Month: m.text,
      "Saving Target (INR)": target,
      "Saved (INR)": saved,
      "Spent (INR)": spent,
      "Save Ratio (%)":
        saved + spent > 0 ? Math.round((saved / (saved + spent)) * 100) : 0
    };
  });
  const wsSavings = XLSX.utils.json_to_sheet(savingsRows);
  wsSavings["!cols"] = [
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 }
  ];
  XLSX.utils.book_append_sheet(wb, wsSavings, "Savings vs Spending");

  // Sheet 6: Transactions / Logs
  const logRows = logs
    .sort(
      (a, b) =>
        (b.time instanceof Date ? b.time.getTime() : 0) -
        (a.time instanceof Date ? a.time.getTime() : 0)
    )
    .map((l) => {
      const d = getEffectiveLogDate(l);
      return {
        Date: formatShortDate(d),
        Time: formatTime(l.time instanceof Date ? l.time : new Date(l.time)),
        Type: l.type ?? "legacy",
        Category: l.categoryName ?? "",
        "Amount (INR)": typeof l.amount === "number" ? l.amount : "",
        Note: l.note ?? "",
        Message: l.message,
        Reverted: l.undone ? "Yes" : "No"
      };
    });
  const wsLogs = XLSX.utils.json_to_sheet(
    logRows.length > 0 ? logRows : [{ Message: "No logs recorded" }]
  );
  wsLogs["!cols"] = [
    { wch: 14 },
    { wch: 10 },
    { wch: 14 },
    { wch: 18 },
    { wch: 14 },
    { wch: 24 },
    { wch: 36 },
    { wch: 10 }
  ];
  XLSX.utils.book_append_sheet(wb, wsLogs, "Logs");

  XLSX.writeFile(wb, `finplin-report-${year}-${String(month + 1).padStart(2, "0")}.xlsx`);
};

// ---------------- PDF EXPORT (.pdf) ----------------

// Note: standard Helvetica PDF font doesn't include the ₹ glyph; use "INR " safely in PDF text.
const formatPDFMoney = (amount: number): string => {
  return `INR ${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0
  }).format(roundMoney(amount))}`;
};

const drawHeaderBanner = (doc: jsPDF, title: string, subtitle: string) => {
  doc.setFillColor(22, 22, 22);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 30, "F");
  doc.setTextColor(244, 244, 244);
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text("FinPlin", 14, 13);
  doc.setFontSize(12);
  doc.setFont("helvetica", "normal");
  doc.text(title, 14, 22);
  doc.setTextColor(168, 168, 168);
  doc.setFontSize(9);
  doc.text(subtitle, doc.internal.pageSize.getWidth() - 14, 22, { align: "right" });
};

const drawKpiRow = (
  doc: jsPDF,
  y: number,
  kpis: Array<{ label: string; value: string; accent?: [number, number, number] }>
) => {
  const pageW = doc.internal.pageSize.getWidth();
  const gap = 4;
  const totalW = pageW - 28;
  const boxW = (totalW - gap * (kpis.length - 1)) / kpis.length;

  kpis.forEach((kpi, idx) => {
    const x = 14 + idx * (boxW + gap);
    doc.setFillColor(244, 244, 244);
    doc.roundedRect(x, y, boxW, 20, 2, 2, "F");
    if (kpi.accent) {
      doc.setFillColor(...kpi.accent);
      doc.rect(x, y, 2, 20, "F");
    }
    doc.setTextColor(111, 111, 111);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "normal");
    doc.text(kpi.label.toUpperCase(), x + 5, y + 7);
    doc.setTextColor(22, 22, 22);
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text(kpi.value, x + 5, y + 15);
  });
};

export const exportMonthlyPDF = async (year: number, month: number) => {
  const [categories, budgets, logs] = await Promise.all([
    db.categories.toArray(),
    db.budgets.toArray(),
    db.logs.toArray()
  ]);

  const categoryMap = new Map<number, string>();
  categories.forEach((c) => categoryMap.set(c.id, c.name ?? "Unnamed"));

  const monthBudgets = budgets.filter(
    (b) => b.date?.getFullYear() === year && b.date?.getMonth() === month
  );
  const totalBudget = roundMoney(monthBudgets.reduce((s, b) => s + (b.maxAmount ?? 0), 0));
  const totalSpent = roundMoney(monthBudgets.reduce((s, b) => s + (b.amount ?? 0), 0));
  const remaining = roundMoney(totalBudget - totalSpent);
  const pacing = calculatePacing(totalBudget, totalSpent, year, month);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const monthLabel = `${months[month].text} ${year}`;

  drawHeaderBanner(
    doc,
    `Monthly Budget Report — ${monthLabel}`,
    `Generated ${formatShortDate(new Date())}`
  );

  drawKpiRow(doc, 38, [
    { label: "Total Budget", value: formatPDFMoney(totalBudget), accent: [15, 98, 254] },
    { label: "Total Spent", value: formatPDFMoney(totalSpent), accent: [69, 137, 255] },
    {
      label: "Remaining",
      value: formatPDFMoney(remaining),
      accent: remaining < 0 ? [218, 30, 40] : [25, 128, 56]
    },
    {
      label: "Daily Avg / Limit",
      value: formatPDFMoney(pacing.dailyLimit),
      accent: [138, 63, 252]
    }
  ]);

  // Visual horizontal bar chart of Budget vs. Spent per category
  let y = 68;
  doc.setTextColor(22, 22, 22);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text("Category Utilization Visual", 14, y);
  y += 6;

  if (monthBudgets.length === 0) {
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(111, 111, 111);
    doc.text("No budgets allocated for this month.", 14, y + 4);
    y += 12;
  } else {
    const barX = 62;
    const barW = 108;
    monthBudgets.slice(0, 12).forEach((b) => {
      const name = (b.categoryId ? categoryMap.get(b.categoryId) : undefined) ?? "Deleted";
      const spent = b.amount ?? 0;
      const max = b.maxAmount ?? 0;
      const pct = max > 0 ? spent / max : 0;

      doc.setFontSize(8.5);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(22, 22, 22);
      doc.text(name.slice(0, 22), 14, y + 4);

      doc.setFillColor(224, 224, 224);
      doc.rect(barX, y, barW, 5, "F");

      const fillW = Math.min(barW, Math.max(0, pct * barW));
      if (pct > 1) {
        doc.setFillColor(218, 30, 40);
      } else if (pct >= 0.8) {
        doc.setFillColor(241, 194, 27);
      } else {
        doc.setFillColor(15, 98, 254);
      }
      doc.rect(barX, y, fillW, 5, "F");

      doc.setTextColor(82, 82, 82);
      doc.text(`${Math.round(pct * 100)}%`, barX + barW + 3, y + 4);
      y += 8;
    });
  }

  // Category Breakdown Table
  autoTable(doc, {
    startY: Math.max(y + 4, 90),
    head: [["Category", "Budget", "Spent", "Remaining", "% Used", "Status"]],
    body:
      monthBudgets.length > 0
        ? monthBudgets.map((b) => {
            const spent = roundMoney(b.amount ?? 0);
            const max = roundMoney(b.maxAmount ?? 0);
            const bal = roundMoney(max - spent);
            const pct = max > 0 ? `${Math.round((spent / max) * 100)}%` : "0%";
            return [
              (b.categoryId ? categoryMap.get(b.categoryId) : undefined) ?? "Deleted",
              formatPDFMoney(max),
              formatPDFMoney(spent),
              formatPDFMoney(bal),
              pct,
              getBudgetStatusLabel(spent, max).label
            ];
          })
        : [["No budgets allocated", "-", "-", "-", "-", "-"]],
    headStyles: { fillColor: [22, 22, 22], textColor: [244, 244, 244] },
    styles: { fontSize: 8.5 }
  });

  // Recent Transactions Table for the month
  const monthExpenses = logs
    .filter((l) => {
      if (l.type !== "expense" || l.undone) return false;
      const d = getEffectiveLogDate(l);
      return d.getFullYear() === year && d.getMonth() === month;
    })
    .sort((a, b) => getEffectiveLogDate(b).getTime() - getEffectiveLogDate(a).getTime());

  const nextY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 150;
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(22, 22, 22);
  doc.text("Logged Expenses (Active)", 14, nextY + 10);

  autoTable(doc, {
    startY: nextY + 14,
    head: [["Date", "Category", "Note", "Amount"]],
    body:
      monthExpenses.length > 0
        ? monthExpenses.map((e) => [
            formatShortDate(getEffectiveLogDate(e)),
            e.categoryName ?? "-",
            e.note ?? "-",
            formatPDFMoney(e.amount ?? 0)
          ])
        : [["-", "No active expense logs for this month", "-", "-"]],
    headStyles: { fillColor: [57, 57, 57], textColor: [244, 244, 244] },
    styles: { fontSize: 8 }
  });

  doc.save(`finplin-monthly-${year}-${String(month + 1).padStart(2, "0")}.pdf`);
};

export const exportYearlyPDF = async (year: number) => {
  const [categories, budgets] = await Promise.all([
    db.categories.toArray(),
    db.budgets.toArray()
  ]);

  const categoryMap = new Map<number, string>();
  categories.forEach((c) => categoryMap.set(c.id, c.name ?? "Unnamed"));

  const yearBudgets = budgets.filter((b) => b.date?.getFullYear() === year);
  const annualBudget = roundMoney(yearBudgets.reduce((s, b) => s + (b.maxAmount ?? 0), 0));
  const annualSpent = roundMoney(yearBudgets.reduce((s, b) => s + (b.amount ?? 0), 0));
  const annualBalance = roundMoney(annualBudget - annualSpent);
  const savingsRate =
    annualBudget > 0 ? Math.round((annualBalance / annualBudget) * 100) : 0;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  drawHeaderBanner(
    doc,
    `Yearly Financial Report — ${year}`,
    `Generated ${formatShortDate(new Date())}`
  );

  drawKpiRow(doc, 38, [
    { label: "Annual Budget", value: formatPDFMoney(annualBudget), accent: [15, 98, 254] },
    { label: "Annual Spent", value: formatPDFMoney(annualSpent), accent: [69, 137, 255] },
    {
      label: "Annual Balance",
      value: formatPDFMoney(annualBalance),
      accent: annualBalance < 0 ? [218, 30, 40] : [25, 128, 56]
    },
    { label: "Savings Rate", value: `${savingsRate}%`, accent: [138, 63, 252] }
  ]);

  // Draw 12-month Budget vs. Spent Vertical Bar Chart
  const chartX = 18;
  const chartY = 74;
  const chartW = 176;
  const chartH = 52;

  doc.setTextColor(22, 22, 22);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text(`12-Month Budget vs. Spent (${year})`, 14, chartY - 4);

  const monthlySummaries = months.map((m) => {
    const items = yearBudgets.filter((b) => b.date?.getMonth() === m.value);
    const budget = roundMoney(items.reduce((s, b) => s + (b.maxAmount ?? 0), 0));
    const spent = roundMoney(items.reduce((s, b) => s + (b.amount ?? 0), 0));
    return { month: m.text, short: m.text.slice(0, 3), budget, spent };
  });

  const maxVal = Math.max(
    1,
    ...monthlySummaries.map((m) => Math.max(m.budget, m.spent))
  );

  doc.setDrawColor(200, 200, 200);
  doc.line(chartX, chartY + chartH, chartX + chartW, chartY + chartH);

  const slotW = chartW / 12;
  monthlySummaries.forEach((m, i) => {
    const baseX = chartX + i * slotW + 2;
    const bH = (m.budget / maxVal) * (chartH - 4);
    const sH = (m.spent / maxVal) * (chartH - 4);

    doc.setFillColor(69, 137, 255);
    doc.rect(baseX, chartY + chartH - bH, 4.5, bH, "F");

    doc.setFillColor(66, 190, 101);
    doc.rect(baseX + 5, chartY + chartH - sH, 4.5, sH, "F");

    doc.setTextColor(82, 82, 82);
    doc.setFontSize(7);
    doc.text(m.short, baseX + 1.5, chartY + chartH + 4.5);
  });

  // Legend
  doc.setFillColor(69, 137, 255);
  doc.rect(148, chartY - 7, 3.5, 3.5, "F");
  doc.setFontSize(7.5);
  doc.setTextColor(82, 82, 82);
  doc.text("Budget", 153, chartY - 4);

  doc.setFillColor(66, 190, 101);
  doc.rect(170, chartY - 7, 3.5, 3.5, "F");
  doc.text("Spent", 175, chartY - 4);

  // Monthly Table
  autoTable(doc, {
    startY: chartY + chartH + 12,
    head: [["Month", "Budget", "Spent", "Balance", "% Used"]],
    body: monthlySummaries.map((m) => [
      m.month,
      formatPDFMoney(m.budget),
      formatPDFMoney(m.spent),
      formatPDFMoney(roundMoney(m.budget - m.spent)),
      m.budget > 0 ? `${Math.round((m.spent / m.budget) * 100)}%` : "0%"
    ]),
    headStyles: { fillColor: [22, 22, 22], textColor: [244, 244, 244] },
    styles: { fontSize: 8.5 }
  });

  // Top Categories
  const catTotals = new Map<string, { budget: number; spent: number }>();
  yearBudgets.forEach((b) => {
    const name = (b.categoryId ? categoryMap.get(b.categoryId) : undefined) ?? "Deleted";
    const existing = catTotals.get(name) ?? { budget: 0, spent: 0 };
    catTotals.set(name, {
      budget: roundMoney(existing.budget + (b.maxAmount ?? 0)),
      spent: roundMoney(existing.spent + (b.amount ?? 0))
    });
  });

  const sortedCats = Array.from(catTotals.entries()).sort((a, b) => b[1].spent - a[1].spent);
  const nextY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180;

  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(22, 22, 22);
  doc.text("Annual Category Totals", 14, nextY + 10);

  autoTable(doc, {
    startY: nextY + 14,
    head: [["Category", "Annual Budget", "Annual Spent", "Balance"]],
    body:
      sortedCats.length > 0
        ? sortedCats.map(([name, val]) => [
            name,
            formatPDFMoney(val.budget),
            formatPDFMoney(val.spent),
            formatPDFMoney(roundMoney(val.budget - val.spent))
          ])
        : [["No data for this year", "-", "-", "-"]],
    headStyles: { fillColor: [57, 57, 57], textColor: [244, 244, 244] },
    styles: { fontSize: 8.5 }
  });

  doc.save(`finplin-yearly-${year}.pdf`);
};

export { formatINR };
