"use client";

import { useState, useCallback, useRef, useMemo } from "react";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { formatFileSize } from "@/lib/formatters";
import { triggerBlobDownload } from "@/lib/download";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import * as XLSX from "xlsx";

const HOW_IT_WORKS = [
  "Drop or select up to 5 Excel (.xlsx, .xls) or CSV (.csv) files to inspect their worksheet tabs and combined size.",
  "Use the Up and Down controls to arrange the exact serial order in which workbook tabs should appear.",
  "Choose your export format: modern .XLSX, legacy .XLS, or single-sheet .CSV.",
  "Click Download Merged Excel to generate the consolidated workbook directly in browser memory via SheetJS.",
];

const FAQS = [
  {
    question: "Are my spreadsheets uploaded to a server?",
    answer:
      "No. Sheet parsing, tab deduplication, and workbook export execute locally in your browser using SheetJS (xlsx). Zero bytes leave your device.",
  },
  {
    question: "What happens if two files share the same worksheet tab name?",
    answer:
      "Each tab is prefixed with its source filename and truncated to Excel's 31-character tab limit. Any remaining collisions receive a numeric suffix automatically so no data is overwritten.",
  },
  {
    question: "Why does CSV export only include the first sheet?",
    answer:
      "The CSV format supports only a single flat table without tabs. Choose .XLSX or .XLS to preserve all worksheet tabs in one workbook.",
  },
];

export interface ExcelFileItem {
  id: string;
  file: File;
  name: string;
  sizeFormatted: string;
  sizeBytes: number;
  sheetNames: string[];
  sheetCount: number;
  workbook: XLSX.WorkBook;
}

export default function MergeExcelClient() {
  const [excelItems, setExcelItems] = useState<ExcelFileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [outputFormat, setOutputFormat] = useState<"xlsx" | "xls" | "csv">("xlsx");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilesUpload = useCallback(async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(f => {
      const ext = f.name.toLowerCase();
      return ext.endsWith(".xlsx") || ext.endsWith(".xls") || ext.endsWith(".csv");
    });

    if (fileArray.length === 0) {
      setError("Invalid file selection. Please select valid Microsoft Excel (.xlsx, .xls) or CSV (.csv) workbooks.");
      return;
    }

    if (excelItems.length + fileArray.length > 5) {
      setError("Maximum limit is 5 Excel/CSV files per merge operation.");
    }

    const availableSlots = 5 - excelItems.length;
    const filesToProcess = fileArray.slice(0, availableSlots);

    setIsProcessing(true);
    setError(null);
    setStatusMsg(`Reading ${filesToProcess.length} Excel file(s)...`);

    try {
      const newItems: ExcelFileItem[] = [];

      for (let i = 0; i < filesToProcess.length; i++) {
        const file = filesToProcess[i];
        setStatusMsg(`Parsing worksheet tabs for ${file.name}...`);

        const arrayBuffer = await file.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer, { type: "array" });
        const sheetNames = workbook.SheetNames;

        newItems.push({
          id: `excel_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          file,
          name: file.name,
          sizeFormatted: formatFileSize(file.size),
          sizeBytes: file.size,
          sheetNames,
          sheetCount: sheetNames.length,
          workbook,
        });
      }

      setExcelItems(prev => [...prev, ...newItems]);
      setStatusMsg("");
    } catch (err: unknown) {
      console.error("Excel read error:", err);
      setError("Failed to read Excel workbook. Please verify file integrity.");
    } finally {
      setIsProcessing(false);
    }
  }, [excelItems]);

  const moveUp = (index: number) => {
    if (index === 0) return;
    setExcelItems(prev => {
      const updated = [...prev];
      const temp = updated[index - 1];
      updated[index - 1] = updated[index];
      updated[index] = temp;
      return updated;
    });
  };

  const moveDown = (index: number) => {
    if (index === excelItems.length - 1) return;
    setExcelItems(prev => {
      const updated = [...prev];
      const temp = updated[index + 1];
      updated[index + 1] = updated[index];
      updated[index] = temp;
      return updated;
    });
  };

  const removeItem = (id: string) => {
    setExcelItems(prev => prev.filter(item => item.id !== id));
  };

  const totalSheets = excelItems.reduce((sum, item) => sum + item.sheetCount, 0);
  const totalSizeBytes = excelItems.reduce((sum, item) => sum + item.sizeBytes, 0);

  const mergeWorkbooks = useCallback(async () => {
    if (excelItems.length === 0) return;

    setIsProcessing(true);
    setError(null);
    setStatusMsg("Building master Excel workbook...");

    try {
      const masterWorkbook = XLSX.utils.book_new();
      const usedSheetNames = new Set<string>();

      for (let i = 0; i < excelItems.length; i++) {
        const item = excelItems[i];
        const prefix = item.name.replace(/\.[^/.]+$/, "").substring(0, 12);

        for (const sheetName of item.sheetNames) {
          const worksheet = item.workbook.Sheets[sheetName];
          if (!worksheet) continue;

          let candidateName = `${prefix}_${sheetName}`.substring(0, 31);
          let counter = 1;
          while (usedSheetNames.has(candidateName)) {
            candidateName = `${prefix}_${sheetName}_${counter}`.substring(0, 31);
            counter++;
          }
          usedSheetNames.add(candidateName);

          XLSX.utils.book_append_sheet(masterWorkbook, worksheet, candidateName);
        }
      }

      setStatusMsg("Exporting consolidated Excel binary stream...");
      const bookType = outputFormat === "csv" ? "csv" : outputFormat === "xls" ? "biff8" : "xlsx";
      const fileExt = outputFormat === "csv" ? "csv" : outputFormat === "xls" ? "xls" : "xlsx";

      const outBuffer = XLSX.write(masterWorkbook, { bookType, type: "array" });
      const blob = new Blob([new Uint8Array(outBuffer)], { type: "application/octet-stream" });
      triggerBlobDownload(blob, `Merged_Workbook_${Date.now()}.${fileExt}`);

      setStatusMsg(
        outputFormat === "csv" && totalSheets > 1
          ? "Note: CSV format only supports a single sheet; exported the first worksheet tab."
          : ""
      );
    } catch (err: unknown) {
      console.error("Excel Merge error:", err);
      setError("Failed to merge Excel workbooks.");
    } finally {
      setIsProcessing(false);
    }
  }, [excelItems, outputFormat, totalSheets]);

  useHandoffFiles((files) => {
    void handleFilesUpload(files);
  });

  // ── WebMCP Tool Registration ──────────────────────────────────────────────
  useWebMCP(useMemo(() => [
    {
      name: "add_csv_content",
      description: "Add a spreadsheet to the merge queue directly using CSV text or raw data, without needing the native file picker dialog.",
      inputSchema: {
        type: "object" as const,
        properties: {
          filename: {
            type: "string",
            description: "Name for the spreadsheet file ending in .csv (e.g. 'q1_sales.csv', 'inventory.csv')",
          },
          csv_text: {
            type: "string",
            description: "The complete comma-separated values (CSV) text with headers and rows",
          },
        },
        required: ["filename", "csv_text"],
      },
      execute: async (args: Record<string, unknown>) => {
        const filename = String(args.filename || "data.csv");
        const csvText = String(args.csv_text || "");
        const actualName = filename.endsWith(".csv") ? filename : `${filename}.csv`;
        const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
        const file = new File([blob], actualName, { type: "text/csv" });
        await handleFilesUpload([file]);
        return `Added spreadsheet "${actualName}" (${formatFileSize(file.size)}) directly to merge queue.`;
      },
    },
    {
      name: "set_output_format",
      description: "Set the output format for the merged Excel workbook.",
      inputSchema: {
        type: "object" as const,
        properties: {
          format: {
            type: "string",
            enum: ["xlsx", "xls", "csv"],
            description: "Desired output format: xlsx (modern Excel), xls (legacy Excel 97-2004), or csv (first sheet only).",
          },
        },
        required: ["format"],
      },
      execute: (args: Record<string, unknown>) => {
        const format = args.format as "xlsx" | "xls" | "csv";
        if (format === "xlsx" || format === "xls" || format === "csv") {
          setOutputFormat(format);
          return `Output format set to ${format.toUpperCase()}.`;
        }
        return "Error: Format must be 'xlsx', 'xls', or 'csv'.";
      },
    },
    {
      name: "merge_excel_files",
      description: `Merge the ${excelItems.length} currently loaded Excel/CSV file(s) into a unified workbook and trigger download. Spreadsheets can be added via add_csv_content or user upload.`,
      inputSchema: { type: "object" as const },
      execute: async () => {
        if (excelItems.length === 0) return "Error: No Excel/CSV files loaded. Add spreadsheets first via add_csv_content or upload.";
        if (isProcessing) return "Error: Merge already in progress.";
        await mergeWorkbooks();
        return `Successfully merged ${excelItems.length} workbook(s) (${totalSheets} total sheets) into .${outputFormat} file.`;
      },
    },
  ], [excelItems.length, totalSheets, outputFormat, isProcessing, mergeWorkbooks, handleFilesUpload]));

  const toolState = error
    ? "error"
    : isProcessing
    ? "processing"
    : excelItems.length > 0
    ? "ready"
    : "idle";

  const statusText = error
    ? error
    : isProcessing
    ? statusMsg || "Processing spreadsheets..."
    : excelItems.length > 0
    ? `${excelItems.length}/5 files queued · ${totalSheets} total tab${totalSheets !== 1 ? "s" : ""} · ${formatFileSize(totalSizeBytes)} · Export: .${outputFormat}`
    : "Ready for input — up to 5 .xlsx, .xls, or .csv files";

  return (
    <ToolPageShell
      toolId="merge-excel"
      title="Merge Excel"
      subtitle="Combine up to 5 Excel and CSV workbooks into a single multi-tab master workbook locally, preserving all sheet tabs in your exact order."
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="flex w-full flex-col items-center">
          <div className="w-full max-w-4xl neo-panel bg-[var(--bg-panel)] p-8 sm:p-10 mb-6">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files) handleFilesUpload(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click(); }}
              tabIndex={0}
              role="button"
              aria-label="Upload Excel or CSV files to merge (Up to 5 files)"
              className="border-4 border-dashed border-[var(--border-main)] bg-[var(--bg-page)] p-8 text-center cursor-pointer hover:bg-[var(--bg-panel-muted)] transition-colors flex flex-col items-center focus:outline-none focus:ring-4 focus:ring-black"
            >
              <input
                type="file"
                ref={fileInputRef}
                multiple
                accept=".xlsx,.xls,.csv"
                onChange={(e) => {
                  if (e.target.files) handleFilesUpload(e.target.files);
                }}
                className="hidden"
                id="merge-excel-input"
                aria-label="Select Excel or CSV files"
              />
              <span className="mb-3 text-[var(--text-main)]" aria-hidden="true">
                <ToolIcon name="FileSpreadsheet" size={42} />
              </span>
              <h2 className="text-xl font-black uppercase tracking-tight text-[var(--text-main)] mb-1">
                Upload Excel / CSV Files to Merge (Up to 5)
              </h2>
              <p className="text-xs font-bold text-[var(--text-soft)] uppercase tracking-wider mb-4">
                Drag &amp; drop .xlsx, .xls, or .csv workbooks or click to browse
              </p>
              <span className="neo-button bg-[#9C27B0] text-white font-black uppercase px-6 py-2.5 text-sm">
                + Add Excel Files ({excelItems.length}/5 uploaded)
              </span>
            </div>

            {isProcessing && (
              <div className="mt-4 border-4 border-black bg-[var(--bg-page)] p-4 text-center font-black uppercase text-sm flex items-center justify-center gap-2" role="status">
                <ToolIcon name="Clock" size={16} />
                <span>{statusMsg}</span>
              </div>
            )}

            {error && (
              <div className="mt-4 border-4 border-black bg-[#E63946] text-white p-4 font-bold text-sm flex items-center gap-2" role="alert">
                <ToolIcon name="X" size={16} />
                <span>{error}</span>
              </div>
            )}
          </div>

          {excelItems.length > 0 && (
            <div className="w-full max-w-4xl neo-panel bg-[var(--bg-panel)] p-6 sm:p-8 mb-4">
              <div className="border-4 border-black bg-[var(--bg-page)] p-6 mb-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h3 className="text-xl font-black uppercase text-[var(--text-main)]">
                    Master Workbook Summary
                  </h3>
                  <p className="text-xs font-bold uppercase text-[var(--text-soft)] tracking-wider mt-1">
                    Input Files: <strong>{excelItems.length}</strong> | Total Sheet Tabs: <strong className="text-[#9C27B0] font-black">{totalSheets} Tabs</strong> | Combined Size: <strong>{formatFileSize(totalSizeBytes)}</strong>
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <select
                    value={outputFormat}
                    onChange={(e) => setOutputFormat(e.target.value as "xlsx" | "xls" | "csv")}
                    aria-label="Select Output File Format"
                    className="border-3 border-black p-2.5 font-bold text-sm bg-[var(--bg-panel)] text-[var(--text-main)] uppercase focus:ring-2 focus:ring-black"
                  >
                    <option value="xlsx">Format: .XLSX (Modern Excel)</option>
                    <option value="xls">Format: .XLS (Legacy Excel)</option>
                    <option value="csv">Format: .CSV (Single File Data)</option>
                  </select>

                  <button
                    onClick={mergeWorkbooks}
                    disabled={isProcessing}
                    aria-label="Download merged Excel workbook"
                    className="neo-button bg-[#9C27B0] text-white font-black uppercase px-6 py-3 text-sm flex items-center gap-2 whitespace-nowrap"
                  >
                    <ToolIcon name="Download" size={16} />
                    <span>Download Merged Excel</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-4">
                <h4 className="text-sm font-black uppercase text-[var(--text-main)] tracking-wider">
                  Set Workbook Tab Order (Serial Sequence):
                </h4>

                {excelItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="border-3 border-black bg-[var(--bg-page)] p-4 flex flex-col sm:flex-row items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4 w-full sm:w-auto">
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => moveUp(idx)}
                          disabled={idx === 0}
                          aria-label={`Move ${item.name} up in merge queue`}
                          className="bg-black text-white px-2 py-0.5 text-xs font-black uppercase disabled:opacity-30 hover:bg-[#9C27B0] focus:ring-2 focus:ring-white"
                          title="Move Up"
                        >
                          ▲
                        </button>
                        <button
                          onClick={() => moveDown(idx)}
                          disabled={idx === excelItems.length - 1}
                          aria-label={`Move ${item.name} down in merge queue`}
                          className="bg-black text-white px-2 py-0.5 text-xs font-black uppercase disabled:opacity-30 hover:bg-[#9C27B0] focus:ring-2 focus:ring-white"
                          title="Move Down"
                        >
                          ▼
                        </button>
                      </div>

                      <div className="w-12 h-12 border-2 border-black bg-[#9C27B0] text-white flex items-center justify-center shrink-0" aria-hidden="true">
                        <ToolIcon name="Table2" size={22} />
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="bg-black text-white px-2 py-0.5 text-[10px] font-black uppercase">
                            #{idx + 1}
                          </span>
                          <span className="font-black text-sm text-[var(--text-main)] break-all">
                            {item.name}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[var(--text-soft)] uppercase mt-1">
                          {item.sheetCount} Tab(s) [{item.sheetNames.join(", ")}] · {item.sizeFormatted}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove workbook ${item.name}`}
                      className="text-xs font-black uppercase bg-[#E63946] text-white px-3 py-1.5 border-2 border-black hover:bg-black self-end sm:self-center"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
      </div>
    </ToolPageShell>
  );
}
