"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { triggerBlobDownload } from "@/lib/download";
import {
  CopyButton,
  PanelHeader,
  StudioTabBar,
  useCopyFeedback,
  type TabOption,
} from "@/components/developer/_shared/DeveloperUI";
import {
  SAMPLE_DATASET,
  datasetToDelimited,
  datasetToMarkdown,
  datasetToSql,
  exportWorkbookBlob,
  inferColumnProfile,
  parseSpreadsheetFile,
  type CsvTab,
  type Dataset,
  type SqlDialect,
} from "./csvHelpers";

const TABS: TabOption<CsvTab>[] = [
  { id: "table", label: "Clean & Table", icon: "Table2" },
  { id: "profile", label: "Column Profile", icon: "Activity" },
  { id: "chart", label: "SVG Chart", icon: "Gauge" },
  { id: "export", label: "Export & SQL", icon: "Download" },
];

const HOW_IT_WORKS = [
  "Drop or open any .csv, .tsv, .xlsx, .xls, or .json array file — or explore with the built-in sales dataset.",
  "Search, sort, trim whitespace, remove duplicate rows, and rename or drop columns right in the Clean & Table view.",
  "Inspect per-column data types, missing/unique counts, and numeric stats (min, max, mean, median, std dev) in Column Profile.",
  "Plot crisp SVG bar, line, or histogram charts, then export CSV, TSV, XLSX, JSON, Markdown tables, or PostgreSQL/MySQL/SQLite SQL INSERT scripts.",
];

const FAQS = [
  {
    question: "Can I open real Excel (.xlsx / .xls) files without uploading them?",
    answer:
      "Yes. Spreadsheet parsing and export use SheetJS (xlsx) running completely in browser memory with zero network calls.",
  },
  {
    question: "How does SQL generation infer column types?",
    answer:
      "Each column is scanned across all non-empty rows to detect integer, decimal, boolean, date, or text types, then mapped to PostgreSQL, MySQL, or SQLite DDL with properly escaped batch INSERT statements.",
  },
  {
    question: "Are duplicate removals and trims permanent?",
    answer:
      "Cleaning actions update your in-memory working copy immediately. Click Try sample or re-open your original file at any time to start over.",
  },
];

function CsvStudioInner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as CsvTab | null;
  const validTab = initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "table";

  const [activeTab, setActiveTab] = useState<CsvTab>(validTab);
  const [dataset, setDataset] = useState<Dataset>(SAMPLE_DATASET);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [lastAction, setLastAction] = useState<string>("Loaded sample dataset");

  // Table state
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [renamingCol, setRenamingCol] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  // Chart state
  const [chartType, setChartType] = useState<"bar" | "line" | "histogram">("bar");
  const [xCol, setXCol] = useState<string>("month");
  const [yCol, setYCol] = useState<string>("revenue");

  // Export state
  const [exportFormat, setExportFormat] = useState<"csv" | "tsv" | "json" | "markdown" | "sql">("sql");
  const [sqlTable, setSqlTable] = useState("sales_data");
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>("postgresql");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { copiedKey, copy } = useCopyFeedback();

  useEffect(() => {
    const param = searchParams.get("tab") as CsvTab | null;
    if (param && TABS.some((t) => t.id === param)) {
      const id = setTimeout(() => setActiveTab(param), 0);
      return () => clearTimeout(id);
    }
  }, [searchParams]);

  const loadFiles = useCallback(async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    try {
      setErrorMsg(null);
      const parsed = await parseSpreadsheetFile(file);
      setDataset(parsed);
      setSearch("");
      setSortCol(null);
      if (parsed.columns.length > 0) setXCol(parsed.columns[0]);
      const numericFirst = parsed.columns.find(
        (c) => inferColumnProfile(parsed, c).inferredType === "integer" || inferColumnProfile(parsed, c).inferredType === "decimal"
      );
      if (numericFirst) setYCol(numericFirst);
      else if (parsed.columns[1]) setYCol(parsed.columns[1]);
      setLastAction(`Loaded ${file.name} (${parsed.rows.length} rows)`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to parse file.");
    }
  }, []);

  useHandoffFiles((handoff) => {
    void loadFiles(handoff);
  });

  const profiles = useMemo(
    () => dataset.columns.map((col) => inferColumnProfile(dataset, col)),
    [dataset]
  );

  const filteredSortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = q
      ? dataset.rows.filter((r) =>
          dataset.columns.some((c) => (r[c] ?? "").toLowerCase().includes(q))
        )
      : [...dataset.rows];

    if (sortCol && dataset.columns.includes(sortCol)) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol] ?? "";
        const bv = b[sortCol] ?? "";
        const an = Number(av.replace(/,/g, ""));
        const bn = Number(bv.replace(/,/g, ""));
        const cmp =
          av.trim() !== "" && bv.trim() !== "" && Number.isFinite(an) && Number.isFinite(bn)
            ? an - bn
            : av.localeCompare(bv, undefined, { numeric: true });
        return sortDir === "asc" ? cmp : -cmp;
      });
    }
    return rows;
  }, [dataset, search, sortCol, sortDir]);

  const handleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  const handleTrimWhitespace = () => {
    setDataset((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => {
        const next: Record<string, string> = {};
        for (const c of prev.columns) next[c] = (r[c] ?? "").trim();
        return next;
      }),
    }));
    setLastAction("Trimmed leading/trailing whitespace across all cells");
  };

  const handleDedupe = () => {
    const seen = new Set<string>();
    const kept: Record<string, string>[] = [];
    for (const r of dataset.rows) {
      const key = JSON.stringify(dataset.columns.map((c) => r[c] ?? ""));
      if (!seen.has(key)) {
        seen.add(key);
        kept.push(r);
      }
    }
    const removed = dataset.rows.length - kept.length;
    setDataset((prev) => ({ ...prev, rows: kept }));
    setLastAction(removed > 0 ? `Removed ${removed} duplicate row(s)` : "No duplicate rows found");
  };

  const handleDropColumn = (col: string) => {
    if (dataset.columns.length <= 1) return;
    setDataset((prev) => ({
      ...prev,
      columns: prev.columns.filter((c) => c !== col),
      rows: prev.rows.map((r) => {
        const copyRow = { ...r };
        delete copyRow[col];
        return copyRow;
      }),
    }));
    if (sortCol === col) setSortCol(null);
    setLastAction(`Dropped column "${col}"`);
  };

  const handleCommitRename = (oldName: string) => {
    const nextName = renameDraft.trim();
    setRenamingCol(null);
    if (!nextName || nextName === oldName || dataset.columns.includes(nextName)) return;
    setDataset((prev) => ({
      ...prev,
      columns: prev.columns.map((c) => (c === oldName ? nextName : c)),
      rows: prev.rows.map((r) => {
        const next: Record<string, string> = {};
        for (const c of prev.columns) next[c === oldName ? nextName : c] = r[c] ?? "";
        return next;
      }),
    }));
    if (xCol === oldName) setXCol(nextName);
    if (yCol === oldName) setYCol(nextName);
    setLastAction(`Renamed column "${oldName}" to "${nextName}"`);
  };

  // Chart data calculation
  const safeXCol = dataset.columns.includes(xCol) ? xCol : dataset.columns[0] ?? "";
  const safeYCol = dataset.columns.includes(yCol) ? yCol : dataset.columns[0] ?? "";

  const chartData = useMemo(() => {
    if (chartType === "histogram") {
      const nums = dataset.rows
        .map((r) => Number((r[safeYCol] ?? "").replace(/,/g, "")))
        .filter((n) => Number.isFinite(n));
      if (nums.length === 0) return [];
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      const bins = Math.min(8, Math.max(4, Math.ceil(Math.sqrt(nums.length))));
      const step = max === min ? 1 : (max - min) / bins;
      const counts = Array.from({ length: bins }, () => 0);
      for (const n of nums) {
        const idx = Math.min(bins - 1, Math.floor((n - min) / step));
        counts[idx]++;
      }
      return counts.map((count, i) => ({
        label: `${(min + i * step).toFixed(1)}`,
        value: count,
      }));
    }

    // Group & sum by X label (capped cleanly at 20 buckets)
    const agg = new Map<string, number>();
    for (const r of filteredSortedRows) {
      const label = (r[safeXCol] ?? "(empty)").slice(0, 18);
      const yVal = Number((r[safeYCol] ?? "").replace(/,/g, ""));
      agg.set(label, (agg.get(label) ?? 0) + (Number.isFinite(yVal) ? yVal : 0));
    }
    return Array.from(agg.entries())
      .slice(0, 20)
      .map(([label, value]) => ({ label, value }));
  }, [chartType, dataset.rows, filteredSortedRows, safeXCol, safeYCol]);

  const maxChartVal = Math.max(1, ...chartData.map((d) => d.value));

  const exportText = useMemo(() => {
    const viewData: Dataset = { ...dataset, rows: filteredSortedRows };
    if (exportFormat === "csv") return datasetToDelimited(viewData, ",");
    if (exportFormat === "tsv") return datasetToDelimited(viewData, "\t");
    if (exportFormat === "json") return JSON.stringify(viewData.rows, null, 2);
    if (exportFormat === "markdown") return datasetToMarkdown(viewData);
    return datasetToSql(viewData, sqlTable, sqlDialect);
  }, [dataset, filteredSortedRows, exportFormat, sqlTable, sqlDialect]);

  const downloadSvgChart = () => {
    if (!svgRef.current) return;
    const serialized = new XMLSerializer().serializeToString(svgRef.current);
    triggerBlobDownload(new Blob([serialized], { type: "image/svg+xml" }), `chart-${chartType}.svg`);
  };

  const mcpTools = useMemo(
    () => [
      createAgentFileLoadTool(loadFiles, {
        description: "Load a .csv, .tsv, .xlsx, .xls, or .json array file into CSV Studio.",
      }),
      {
        name: "export_table_as_sql",
        description: "Return SQL CREATE TABLE and INSERT statements for the loaded dataset.",
        inputSchema: {
          type: "object",
          properties: {
            tableName: { type: "string" },
            dialect: { type: "string", enum: ["postgresql", "mysql", "sqlite"] },
          },
        },
        execute: (args: Record<string, unknown>) => {
          const table = String(args.tableName ?? sqlTable);
          const d = (args.dialect as SqlDialect) || sqlDialect;
          setSqlTable(table);
          setSqlDialect(d);
          setExportFormat("sql");
          setActiveTab("export");
          return datasetToSql({ ...dataset, rows: filteredSortedRows }, table, d);
        },
      },
    ],
    [loadFiles, dataset, filteredSortedRows, sqlTable, sqlDialect]
  );
  useWebMCP(mcpTools);

  const numericColumns = profiles.filter(
    (p) => p.inferredType === "integer" || p.inferredType === "decimal"
  );

  return (
    <ToolPageShell
      toolId="csv-studio"
      statusText={`${dataset.sourceName} · ${filteredSortedRows.length}/${dataset.rows.length} rows · ${dataset.columns.length} cols · ${lastAction}`}
      toolState={errorMsg ? "error" : "ready"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <>
          <button
            type="button"
            onClick={() => {
              setDataset(SAMPLE_DATASET);
              setErrorMsg(null);
              setSearch("");
              setSortCol(null);
              setXCol("month");
              setYCol("revenue");
              setLastAction("Loaded sample sales dataset");
            }}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
          >
            <ToolIcon name="Sparkles" size={14} />
            <span>Try sample</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)]"
          >
            <ToolIcon name="Upload" size={14} />
            <span>Open CSV / XLSX</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.xlsx,.xls,.json"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void loadFiles(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
        </>
      }
    >
      {/* Compact drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files.length > 0) void loadFiles(Array.from(e.dataTransfer.files));
        }}
        data-drag-active={dragActive}
        className="neo-dropzone flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
      >
        <div className="flex items-center gap-3 font-semibold">
          <UploadIconButton
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            ariaLabel="Open CSV or Excel file"
          />
          <span>
            Drop a <strong>.csv, .tsv, .xlsx, .xls,</strong> or <strong>.json</strong> array file here
            — active: <span className="font-bold">{dataset.sourceName}</span>
          </span>
        </div>
        <span className="tabular-nums font-bold opacity-75">
          {dataset.rows.length} rows × {dataset.columns.length} columns
        </span>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="border-[3px] border-[var(--border-main)] bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/50 dark:text-rose-100"
        >
          {errorMsg}
        </div>
      )}

      <StudioTabBar
        tabs={TABS}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="CSV Studio views"
      />

      {/* Clean & Table Tab */}
      {activeTab === "table" && (
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title="Data table"
            subtitle={`Showing ${Math.min(filteredSortedRows.length, 200)} of ${filteredSortedRows.length} matching rows`}
            actions={
              <>
                <label className="sr-only" htmlFor="csv-search">
                  Search rows
                </label>
                <input
                  id="csv-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter rows..."
                  className="w-44 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs text-[var(--text-main)]"
                />
                <button
                  type="button"
                  onClick={handleTrimWhitespace}
                  className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  Trim whitespace
                </button>
                <button
                  type="button"
                  onClick={handleDedupe}
                  className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  Drop duplicates
                </button>
              </>
            }
          />
          <div className="max-h-[30rem] overflow-auto">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead className="sticky top-0 z-10 border-b-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                <tr>
                  <th className="border-r border-black/15 px-3 py-2 font-bold text-[var(--text-soft)]">
                    #
                  </th>
                  {dataset.columns.map((col) => (
                    <th key={col} className="border-r border-black/15 px-3 py-2 align-top">
                      {renamingCol === col ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleCommitRename(col);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            aria-label={`Rename column ${col}`}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => handleCommitRename(col)}
                            className="w-24 border border-[var(--border-main)] bg-[var(--bg-panel)] px-1.5 py-0.5 text-xs font-bold"
                          />
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSort(col)}
                            className="inline-flex items-center gap-1 font-bold hover:underline"
                          >
                            <span>{col}</span>
                            {sortCol === col && (
                              <span>{sortDir === "asc" ? "↑" : "↓"}</span>
                            )}
                          </button>
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Rename column ${col}`}
                              title="Rename column"
                              onClick={() => {
                                setRenamingCol(col);
                                setRenameDraft(col);
                              }}
                              className="opacity-50 hover:opacity-100"
                            >
                              <ToolIcon name="Type" size={12} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Drop column ${col}`}
                              title="Drop column"
                              onClick={() => handleDropColumn(col)}
                              disabled={dataset.columns.length <= 1}
                              className="opacity-50 hover:text-rose-600 hover:opacity-100 disabled:opacity-20"
                            >
                              <ToolIcon name="Trash2" size={12} />
                            </button>
                          </span>
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10 font-mono">
                {filteredSortedRows.slice(0, 200).map((row, idx) => (
                  <tr key={idx} className="hover:bg-[var(--bg-panel-muted)]/60">
                    <td className="border-r border-black/10 px-3 py-1.5 text-[var(--text-soft)]">
                      {idx + 1}
                    </td>
                    {dataset.columns.map((col) => (
                      <td key={col} className="max-w-xs truncate border-r border-black/10 px-3 py-1.5">
                        {row[col] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Column Profile Tab */}
      {activeTab === "profile" && (
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title="Per-column statistical profile"
            subtitle={`${dataset.columns.length} columns analyzed`}
          />
          <div className="overflow-auto">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead className="border-b-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                <tr>
                  {["Column", "Inferred type", "Non-empty", "Missing", "Unique", "Min", "Max", "Mean", "Median", "Std dev"].map(
                    (h) => (
                      <th key={h} className="border-r border-black/10 px-3 py-2 font-bold whitespace-nowrap">
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10">
                {profiles.map((p) => (
                  <tr key={p.name} className="hover:bg-[var(--bg-panel-muted)]/50">
                    <td className="border-r border-black/10 px-3 py-2 font-mono font-bold">{p.name}</td>
                    <td className="border-r border-black/10 px-3 py-2">
                      <span className="border border-[var(--border-main)] bg-[var(--color-accent)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--color-accent-ink)]">
                        {p.inferredType}
                      </span>
                    </td>
                    <td className="border-r border-black/10 px-3 py-2">{p.nonEmpty}</td>
                    <td className="border-r border-black/10 px-3 py-2">{p.missing}</td>
                    <td className="border-r border-black/10 px-3 py-2">{p.unique}</td>
                    <td className="border-r border-black/10 px-3 py-2 font-mono">
                      {p.min !== undefined ? p.min.toFixed(2) : "—"}
                    </td>
                    <td className="border-r border-black/10 px-3 py-2 font-mono">
                      {p.max !== undefined ? p.max.toFixed(2) : "—"}
                    </td>
                    <td className="border-r border-black/10 px-3 py-2 font-mono">
                      {p.mean !== undefined ? p.mean.toFixed(2) : "—"}
                    </td>
                    <td className="border-r border-black/10 px-3 py-2 font-mono">
                      {p.median !== undefined ? p.median.toFixed(2) : "—"}
                    </td>
                    <td className="border-r border-black/10 px-3 py-2 font-mono">
                      {p.stdDev !== undefined ? p.stdDev.toFixed(2) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SVG Chart Tab */}
      {activeTab === "chart" && (
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title="SVG chart builder"
            subtitle={chartType === "histogram" ? `Distribution of ${safeYCol}` : `${safeYCol} summed by ${safeXCol}`}
            actions={
              <>
                <select
                  aria-label="Chart type"
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as "bar" | "line" | "histogram")}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold"
                >
                  <option value="bar">Bar chart</option>
                  <option value="line">Line chart</option>
                  <option value="histogram">Histogram</option>
                </select>
                {chartType !== "histogram" && (
                  <label className="inline-flex items-center gap-1 text-xs font-semibold">
                    <span>X</span>
                    <select
                      aria-label="X axis column"
                      value={safeXCol}
                      onChange={(e) => setXCol(e.target.value)}
                      className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold"
                    >
                      {dataset.columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="inline-flex items-center gap-1 text-xs font-semibold">
                  <span>Y</span>
                  <select
                    aria-label="Y axis column"
                    value={safeYCol}
                    onChange={(e) => setYCol(e.target.value)}
                    className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold"
                  >
                    {(numericColumns.length > 0 ? numericColumns.map((p) => p.name) : dataset.columns).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={downloadSvgChart}
                  disabled={chartData.length === 0}
                  className="neo-button inline-flex items-center gap-1.5 bg-[var(--color-accent)] px-3 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="Download" size={13} />
                  <span>Download SVG</span>
                </button>
              </>
            }
          />
          <div className="overflow-x-auto bg-white p-6 text-black">
            {chartData.length === 0 ? (
              <p className="text-sm text-neutral-600">Select a numeric Y column to plot data.</p>
            ) : (
              <svg
                ref={svgRef}
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 760 360"
                className="h-auto w-full max-w-4xl"
                role="img"
                aria-label={`${chartType} chart of ${safeYCol}`}
              >
                <rect x="0" y="0" width="760" height="360" fill="#ffffff" />
                <text x="64" y="28" fontFamily="system-ui, sans-serif" fontSize="14" fontWeight="700" fill="#111111">
                  {chartType === "histogram"
                    ? `Histogram: ${safeYCol}`
                    : `${safeYCol} by ${safeXCol} (${chartType})`}
                </text>
                {/* Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = 300 - t * 240;
                  const val = Math.round(maxChartVal * t);
                  return (
                    <g key={t}>
                      <line x1="64" y1={y} x2="736" y2={y} stroke="#e5e7eb" strokeWidth="1" />
                      <text
                        x="56"
                        y={y + 4}
                        textAnchor="end"
                        fontFamily="ui-monospace, monospace"
                        fontSize="11"
                        fill="#4b5563"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}
                {/* Axes */}
                <line x1="64" y1="60" x2="64" y2="300" stroke="#111111" strokeWidth="2.5" />
                <line x1="64" y1="300" x2="736" y2="300" stroke="#111111" strokeWidth="2.5" />

                {(chartType === "bar" || chartType === "histogram") &&
                  chartData.map((d, i) => {
                    const slot = 660 / chartData.length;
                    const barW = Math.max(12, slot * 0.68);
                    const x = 72 + i * slot + (slot - barW) / 2;
                    const h = (d.value / maxChartVal) * 236;
                    const y = 300 - h;
                    return (
                      <g key={`${d.label}-${i}`}>
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={Math.max(1, h)}
                          fill={chartType === "histogram" ? "#2563eb" : "#f2ef13"}
                          stroke="#111111"
                          strokeWidth="2"
                        />
                        <text
                          x={x + barW / 2}
                          y={y - 6}
                          textAnchor="middle"
                          fontFamily="ui-monospace, monospace"
                          fontSize="10"
                          fontWeight="700"
                          fill="#111111"
                        >
                          {Number.isInteger(d.value) ? d.value : d.value.toFixed(0)}
                        </text>
                        <text
                          x={x + barW / 2}
                          y="320"
                          textAnchor="middle"
                          fontFamily="system-ui, sans-serif"
                          fontSize="10"
                          fill="#374151"
                        >
                          {d.label.length > 9 ? d.label.slice(0, 8) + "…" : d.label}
                        </text>
                      </g>
                    );
                  })}

                {chartType === "line" && (
                  <g>
                    <polyline
                      fill="none"
                      stroke="#111111"
                      strokeWidth="3"
                      points={chartData
                        .map((d, i) => {
                          const x =
                            chartData.length === 1
                              ? 400
                              : 84 + (i / (chartData.length - 1)) * 632;
                          const y = 300 - (d.value / maxChartVal) * 236;
                          return `${x},${y}`;
                        })
                        .join(" ")}
                    />
                    {chartData.map((d, i) => {
                      const x =
                        chartData.length === 1
                          ? 400
                          : 84 + (i / (chartData.length - 1)) * 632;
                      const y = 300 - (d.value / maxChartVal) * 236;
                      return (
                        <g key={`${d.label}-${i}`}>
                          <circle cx={x} cy={y} r="5" fill="#f2ef13" stroke="#111111" strokeWidth="2.5" />
                          <text
                            x={x}
                            y={y - 10}
                            textAnchor="middle"
                            fontFamily="ui-monospace, monospace"
                            fontSize="10"
                            fontWeight="700"
                            fill="#111111"
                          >
                            {Number.isInteger(d.value) ? d.value : d.value.toFixed(0)}
                          </text>
                          <text
                            x={x}
                            y="320"
                            textAnchor="middle"
                            fontFamily="system-ui, sans-serif"
                            fontSize="10"
                            fill="#374151"
                          >
                            {d.label.length > 9 ? d.label.slice(0, 8) + "…" : d.label}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                )}
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Export & SQL Tab */}
      {activeTab === "export" && (
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title="Export formatted data"
            subtitle={`${filteredSortedRows.length} rows (filtered view)`}
            actions={
              <>
                <select
                  aria-label="Export format"
                  value={exportFormat}
                  onChange={(e) =>
                    setExportFormat(e.target.value as "csv" | "tsv" | "json" | "markdown" | "sql")
                  }
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold"
                >
                  <option value="sql">SQL (CREATE + INSERT)</option>
                  <option value="csv">CSV</option>
                  <option value="tsv">TSV</option>
                  <option value="json">JSON array</option>
                  <option value="markdown">Markdown table</option>
                </select>
                {exportFormat === "sql" && (
                  <>
                    <select
                      aria-label="SQL dialect"
                      value={sqlDialect}
                      onChange={(e) => setSqlDialect(e.target.value as SqlDialect)}
                      className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold"
                    >
                      <option value="postgresql">PostgreSQL</option>
                      <option value="mysql">MySQL</option>
                      <option value="sqlite">SQLite</option>
                    </select>
                    <input
                      type="text"
                      aria-label="SQL table name"
                      value={sqlTable}
                      onChange={(e) => setSqlTable(e.target.value)}
                      placeholder="table_name"
                      className="w-32 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 font-mono text-xs font-bold"
                    />
                  </>
                )}
                <CopyButton text={exportText} copiedKey={copiedKey} onCopy={copy} feedbackKey="export" />
                <button
                  type="button"
                  onClick={() => {
                    const ext = exportFormat === "markdown" ? "md" : exportFormat;
                    triggerBlobDownload(
                      new Blob([exportText], { type: "text/plain;charset=utf-8" }),
                      `${sqlTable || "export"}.${ext}`
                    );
                  }}
                  className="neo-button inline-flex items-center gap-1.5 bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  <ToolIcon name="Download" size={13} />
                  <span>Save .{exportFormat === "markdown" ? "md" : exportFormat}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      exportWorkbookBlob({ ...dataset, rows: filteredSortedRows }),
                      `${sqlTable || "export"}.xlsx`
                    )
                  }
                  className="neo-button inline-flex items-center gap-1.5 bg-[var(--color-accent)] px-3 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="FileSpreadsheet" size={13} />
                  <span>Save .xlsx</span>
                </button>
              </>
            }
          />
          <pre className="max-h-[30rem] overflow-auto bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
            {exportText}
          </pre>
        </div>
      )}
    </ToolPageShell>
  );
}

export default function CsvStudioClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading CSV Studio...</div>}>
      <CsvStudioInner />
    </Suspense>
  );
}
