import {
  Button,
  ComposedModal,
  Content,
  FileUploaderDropContainer,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  preview__Card
} from "@carbon/react";

const { Card } = preview__Card;
import {
  ChevronLeft,
  ChevronRight,
  DocumentPdf,
  Download,
  Json,
  TableSplit
} from "@carbon/react/icons";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db } from "../../db";
import { months } from "../../constants";
import {
  exportExcelReport,
  exportJSONBackup,
  exportMonthlyPDF,
  exportYearlyPDF,
  ParsedImport,
  parseImportJSON,
  replaceAllDataFromImport
} from "../../utils/exportImport";

export const DataManagement = () => {
  const [monthIdx, setMonthIdx] = useState<number>(new Date().getMonth());
  const [yearVal, setYearVal] = useState<number>(new Date().getFullYear());
  const [pendingImport, setPendingImport] = useState<ParsedImport | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "success" | "error" | "info";
    title: string;
    subtitle?: string;
  } | null>(null);

  const selectedMonth = months[monthIdx];
  const categoryCount = useLiveQuery(() => db.categories.count(), []) ?? 0;
  const budgetCount = useLiveQuery(() => db.budgets.count(), []) ?? 0;
  const logCount = useLiveQuery(() => db.logs.count(), []) ?? 0;

  const stepMonth = (delta: number) => {
    const next = new Date(yearVal, monthIdx + delta, 1);
    setMonthIdx(next.getMonth());
    setYearVal(next.getFullYear());
  };

  const runAction = async (key: string, fn: () => Promise<void>, successTitle: string) => {
    setBusy(key);
    try {
      await fn();
      setNotice({ kind: "success", title: successTitle });
    } catch (err) {
      setNotice({
        kind: "error",
        title: "Action failed",
        subtitle: err instanceof Error ? err.message : "Unexpected error"
      });
    } finally {
      setBusy(null);
    }
  };

  const handleFileSelected = async (files: FileList | File[]) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseImportJSON(text);
    if (!parsed.valid) {
      setNotice({
        kind: "error",
        title: "Invalid JSON backup",
        subtitle: parsed.error
      });
      return;
    }
    setPendingImport(parsed);
    setConfirmOpen(true);
  };

  const confirmReplaceAll = async () => {
    if (!pendingImport) return;
    setConfirmOpen(false);
    await runAction(
      "import",
      async () => {
        await replaceAllDataFromImport(pendingImport);
        setPendingImport(null);
      },
      `Restored ${pendingImport.categories.length} categories, ${pendingImport.budgets.length} budgets, ${pendingImport.logs.length} logs.`
    );
  };

  return (
    <>
      <ComposedModal open={confirmOpen} onClose={() => setConfirmOpen(false)} size="sm">
        <ModalHeader
          buttonOnClick={() => setConfirmOpen(false)}
          title="Replace all data?"
        />
        <ModalBody>
          <p className="mb-2">
            This will <strong>replace all</strong> local FinPlin data with this backup.
          </p>
          {pendingImport && (
            <div className="surface-card">
              <div className="helper-stat">
                Categories: <strong>{pendingImport.categories.length}</strong>
              </div>
              <div className="helper-stat mt-1">
                Budgets: <strong>{pendingImport.budgets.length}</strong>
              </div>
              <div className="helper-stat mt-1">
                Logs: <strong>{pendingImport.logs.length}</strong>
              </div>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setConfirmOpen(false)}>
            Cancel
          </Button>
          <Button kind="danger" onClick={confirmReplaceAll}>
            Replace All
          </Button>
        </ModalFooter>
      </ComposedModal>

      <Content>
        <div className="page-top">
          <div>
            <h2 className="page-title">Data & Reports</h2>
            <p className="page-subtitle">Export reports or back up your data</p>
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

        <div className="stats-row-3">
          <div className="stat-mini">
            <div className="stat-mini__label">Categories</div>
            <div className="stat-mini__value">{categoryCount}</div>
          </div>
          <div className="stat-mini">
            <div className="stat-mini__label">Budgets</div>
            <div className="stat-mini__value">{budgetCount}</div>
          </div>
          <div className="stat-mini">
            <div className="stat-mini__label">Logs</div>
            <div className="stat-mini__value">{logCount}</div>
          </div>
        </div>

        <div className="month-stepper mt-3">
          <button
            type="button"
            className="month-stepper__btn"
            aria-label="Previous month"
            onClick={() => stepMonth(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <span className="month-stepper__label">
            Report: {selectedMonth.text} {yearVal}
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

        {/* PDF Reports */}
        <Card className="mt-3" density="productive">
          <Card.Header headerMedia={<DocumentPdf size={18} />}>
            <Card.Title>PDF Reports</Card.Title>
          </Card.Header>
          <Card.Body>
            <p className="page-subtitle">
              Visual KPIs, bar charts, and tables.
            </p>
            <div className="stats-row-2 mt-3">
              <Button
                size="sm"
                kind="primary"
                renderIcon={Download}
                disabled={busy !== null}
                onClick={() =>
                  runAction(
                    "pdf-month",
                    () => exportMonthlyPDF(yearVal, monthIdx),
                    `Downloaded ${selectedMonth.text} PDF.`
                  )
                }
              >
                {selectedMonth.text.slice(0, 3)} PDF
              </Button>
              <Button
                size="sm"
                kind="secondary"
                renderIcon={Download}
                disabled={busy !== null}
                onClick={() =>
                  runAction(
                    "pdf-year",
                    () => exportYearlyPDF(yearVal),
                    `Downloaded ${yearVal} PDF.`
                  )
                }
              >
                {yearVal} PDF
              </Button>
            </div>
          </Card.Body>
        </Card>

        {/* Excel Workbook */}
        <Card className="mt-3" density="productive">
          <Card.Header headerMedia={<TableSplit size={18} />}>
            <Card.Title>Excel (.xlsx)</Card.Title>
          </Card.Header>
          <Card.Body>
            <p className="page-subtitle">
              Summary, 12-month overview, category matrix, and logs.
            </p>
            <Button
              size="sm"
              kind="primary"
              className="mt-3"
              renderIcon={Download}
              disabled={busy !== null}
              onClick={() =>
                runAction(
                  "excel",
                  () => exportExcelReport(yearVal, monthIdx),
                  `Downloaded ${yearVal} Excel report.`
                )
              }
            >
              Export Excel
            </Button>
          </Card.Body>
        </Card>

        {/* JSON Export */}
        <Card className="mt-3" density="productive">
          <Card.Header headerMedia={<Json size={18} />}>
            <Card.Title>JSON Backup</Card.Title>
          </Card.Header>
          <Card.Body>
            <p className="page-subtitle">
              Full backup for migration to a new or updated app.
            </p>
            <Button
              size="sm"
              kind="primary"
              className="mt-3"
              renderIcon={Download}
              disabled={busy !== null}
              onClick={() =>
                runAction("json", () => exportJSONBackup(), "Downloaded JSON backup.")
              }
            >
              Export JSON
            </Button>
          </Card.Body>
        </Card>

        {/* JSON Import */}
        <Card className="mt-3" density="productive">
          <Card.Header>
            <Card.Title>Import JSON (Replace All)</Card.Title>
          </Card.Header>
          <Card.Body>
            <p className="page-subtitle mb-3">
              Replaces all existing data after confirmation.
            </p>
            <FileUploaderDropContainer
              accept={[".json", "application/json"]}
              labelText="Tap to select a .json backup file"
              multiple={false}
              onAddFiles={(_ev, { addedFiles }) => {
                if (addedFiles?.length) {
                  handleFileSelected(addedFiles);
                }
              }}
            />
          </Card.Body>
        </Card>
      </Content>
    </>
  );
};
