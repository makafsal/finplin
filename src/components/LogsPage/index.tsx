import {
  Content,
  InlineNotification,
  Search
} from "@carbon/react";
import { Undo } from "@carbon/react/icons";
import { useLiveQuery } from "dexie-react-hooks";
import _ from "lodash";
import { useMemo, useState } from "react";
import { db } from "../../db";
import { LogItem, LogType } from "../../types";
import {
  formatDateHeading,
  formatINR,
  formatTime,
  getEffectiveLogDate,
  roundMoney
} from "../../utils/format";
import { canUndoLog, undoLogEntry } from "../../utils/undo";

const TYPE_CHIPS: Array<{ label: string; value: string }> = [
  { label: "All", value: "all" },
  { label: "Expenses", value: "expense" },
  { label: "Savings", value: "saving" },
  { label: "Budgets", value: "budget" },
  { label: "Undo", value: "undo" },
  { label: "Active Only", value: "active_only" }
];

const getTypeLabel = (type?: LogType): string => {
  switch (type) {
    case "expense":
      return "Expense";
    case "saving":
      return "Saving";
    case "saving_target_create":
      return "Goal+";
    case "saving_target_update":
      return "Goal";
    case "saving_target_delete":
      return "Goal Removed";
    case "budget_create":
      return "Budget+";
    case "budget_update":
      return "Budget";
    case "budget_delete":
      return "Removed";
    case "rebalance":
      return "Rebalance";
    case "undo":
      return "Undo";
    default:
      return "Legacy";
  }
};

export const Logs = () => {
  const [search, setSearch] = useState("");
  const [filterKey, setFilterKey] = useState("all");
  const [notice, setNotice] = useState<{
    kind: "success" | "error";
    title: string;
    subtitle?: string;
  } | null>(null);

  const allLogs = useLiveQuery(() => db.logs.toArray(), []) ?? [];

  const filteredLogs = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = allLogs.filter((log) => {
      if (filterKey === "active_only" && log.undone) return false;
      if (filterKey === "expense" && log.type !== "expense") return false;
      if (
        filterKey === "saving" &&
        log.type !== "saving" &&
        log.type !== "saving_target_create" &&
        log.type !== "saving_target_update" &&
        log.type !== "saving_target_delete"
      ) {
        return false;
      }
      if (
        filterKey === "budget" &&
        log.type !== "budget_create" &&
        log.type !== "budget_update" &&
        log.type !== "budget_delete"
      ) {
        return false;
      }
      if (filterKey === "undo" && log.type !== "undo") return false;

      if (term) {
        const hay = `${log.message} ${log.categoryName ?? ""} ${log.note ?? ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });

    return _.orderBy(list, [(l) => l.time?.getTime?.() ?? 0], "desc");
  }, [allLogs, search, filterKey]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, { heading: string; items: LogItem[] }>();
    filteredLogs.forEach((log) => {
      const d = getEffectiveLogDate(log);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      if (!groups.has(key)) {
        groups.set(key, { heading: formatDateHeading(d), items: [] });
      }
      groups.get(key)!.items.push(log);
    });
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredLogs]);

  const activeTotal = useMemo(
    () =>
      roundMoney(
        filteredLogs.reduce(
          (sum, l) =>
            l.type === "expense" && !l.undone && typeof l.amount === "number"
              ? sum + l.amount
              : sum,
          0
        )
      ),
    [filteredLogs]
  );

  const handleUndo = async (log: LogItem) => {
    if (!log.id) return;
    const msg =
      log.type === "expense"
        ? `Revert ${formatINR(log.amount)} from ${log.categoryName ?? "category"}?`
        : `Revert ${log.categoryName ?? "category"} budget back to ${formatINR(
            log.previousMaxAmount
          )}?`;

    if (!window.confirm(msg)) return;

    const result = await undoLogEntry(log.id);
    setNotice({
      kind: result.success ? "success" : "error",
      title: result.success ? "Entry reverted" : "Could not undo",
      subtitle: result.message
    });
  };

  return (
    <Content>
      <div className="page-top">
        <div>
          <h2 className="page-title">Activity Logs</h2>
          <p className="page-subtitle">
            {filteredLogs.length} entries · {formatINR(activeTotal)} expenses
          </p>
        </div>
      </div>

      {notice && (
        <div className="mb-3">
          <InlineNotification
            kind={notice.kind}
            title={notice.title}
            subtitle={notice.subtitle}
            lowContrast
            onCloseButtonClick={() => setNotice(null)}
          />
        </div>
      )}

      <Search
        id="logs-search"
        size="sm"
        labelText="Search logs"
        placeholder="Search category or note..."
        value={search}
        onChange={(ev) => setSearch(ev.target.value)}
      />

      <div className="filter-chips mt-2">
        {TYPE_CHIPS.map((chip) => (
          <button
            key={chip.value}
            type="button"
            className={`filter-chip ${
              filterKey === chip.value ? "filter-chip--active" : ""
            }`}
            onClick={() => setFilterKey(chip.value)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {groupedByDate.length === 0 ? (
        <div className="empty-state mt-4">
          <p className="page-subtitle">No entries found.</p>
        </div>
      ) : (
        groupedByDate.map(([dateKey, group]) => (
          <div key={dateKey}>
            <div className="log-group-title">{group.heading}</div>
            <div className="log-list">
              {group.items.map((log) => {
                const reversible = canUndoLog(log);
                const logTime = log.time instanceof Date ? log.time : new Date(log.time);
                const title = log.categoryName || getTypeLabel(log.type);
                const subtitle = log.note || (log.categoryName ? getTypeLabel(log.type) : log.message);

                return (
                  <div
                    key={log.id}
                    className={`log-item ${log.undone ? "log-item--undone" : ""}`}
                  >
                    <div className="log-item__left">
                      <div
                        className="log-item__title"
                        style={{
                          textDecoration: log.undone ? "line-through" : "none"
                        }}
                      >
                        {title}
                      </div>
                      <div className="log-item__meta">
                        <span>{formatTime(logTime)}</span>
                        <span>·</span>
                        <span>{subtitle}</span>
                        {log.undone && <span className="text-danger">· Reverted</span>}
                      </div>
                    </div>

                    <div className="log-item__right">
                      {typeof log.amount === "number" ? (
                        <span
                          className={`log-item__amount ${
                            log.type === "undo" ? "text-positive" : ""
                          }`}
                        >
                          {log.type === "undo" ? "+" : ""}
                          {formatINR(log.amount)}
                        </span>
                      ) : typeof log.newMaxAmount === "number" ? (
                        <span className="log-item__amount">
                          {formatINR(log.newMaxAmount)}
                        </span>
                      ) : null}

                      {reversible && (
                        <button
                          type="button"
                          className="log-item__undo-btn"
                          onClick={() => handleUndo(log)}
                        >
                          <Undo size={12} />
                          <span>Undo</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}
    </Content>
  );
};
