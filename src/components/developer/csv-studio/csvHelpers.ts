import * as XLSX from "xlsx";

export type CsvTab = "table" | "profile" | "chart" | "export";
export type SqlDialect = "postgresql" | "mysql" | "sqlite";

export interface Dataset {
  columns: string[];
  rows: Record<string, string>[];
  sourceName: string;
}

export interface ColumnProfile {
  name: string;
  inferredType: "integer" | "decimal" | "boolean" | "date" | "text";
  nonEmpty: number;
  missing: number;
  unique: number;
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  stdDev?: number;
}

export const SAMPLE_DATASET: Dataset = {
  sourceName: "sample-sales.csv",
  columns: ["month", "region", "product", "units", "revenue", "margin_pct", "active"],
  rows: [
    { month: "2026-01", region: "North", product: "Widget Pro", units: "142", revenue: "7100.50", margin_pct: "34.2", active: "true" },
    { month: "2026-01", region: "South", product: "Gadget Lite", units: "98", revenue: "2940.00", margin_pct: "28.5", active: "true" },
    { month: "2026-02", region: "North", product: "Widget Pro", units: "165", revenue: "8250.00", margin_pct: "35.1", active: "true" },
    { month: "2026-02", region: "West", product: "Sensor Kit", units: "74", revenue: "5920.00", margin_pct: "41.0", active: "true" },
    { month: "2026-03", region: "East", product: "Gadget Lite", units: "120", revenue: "3600.00", margin_pct: "29.0", active: "true" },
    { month: "2026-03", region: "North", product: "Sensor Kit", units: "89", revenue: "7120.00", margin_pct: "42.3", active: "false" },
    { month: "2026-04", region: "South", product: "Widget Pro", units: "190", revenue: "9500.00", margin_pct: "36.4", active: "true" },
    { month: "2026-04", region: "West", product: "Gadget Lite", units: "155", revenue: "4650.00", margin_pct: "30.1", active: "true" },
    { month: "2026-05", region: "East", product: "Widget Pro", units: "178", revenue: "8900.00", margin_pct: "35.8", active: "true" },
    { month: "2026-05", region: "South", product: "Sensor Kit", units: "112", revenue: "8960.00", margin_pct: "40.6", active: "true" },
    { month: "2026-06", region: "North", product: "Widget Pro", units: "210", revenue: "10500.00", margin_pct: "37.2", active: "true" },
    { month: "2026-06", region: "West", product: "Sensor Kit", units: "95", revenue: "7600.00", margin_pct: "41.8", active: "true" },
  ],
};

function normalizeRawObjects(objects: Record<string, unknown>[], sourceName: string): Dataset {
  const colSet = new Set<string>();
  for (const obj of objects) {
    for (const k of Object.keys(obj)) colSet.add(k);
  }
  const columns = Array.from(colSet);
  const rows = objects.map((obj) => {
    const row: Record<string, string> = {};
    for (const col of columns) {
      const v = obj[col];
      row[col] = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    }
    return row;
  });
  return { columns, rows, sourceName };
}

export async function parseSpreadsheetFile(file: File): Promise<Dataset> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "json") {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object"
        ? [parsed]
        : [];
    const objs = arr.filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item === "object" && !Array.isArray(item)
    );
    if (objs.length === 0) throw new Error("JSON file must contain an array of objects.");
    return normalizeRawObjects(objs, file.name);
  }

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) throw new Error("No sheets found in file.");
  const sheet = wb.Sheets[firstSheet];
  const objects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  return normalizeRawObjects(objects, file.name);
}

export function inferColumnProfile(dataset: Dataset, col: string): ColumnProfile {
  const values = dataset.rows.map((r) => r[col] ?? "");
  const nonEmptyVals = values.filter((v) => v.trim() !== "");
  const missing = values.length - nonEmptyVals.length;
  const unique = new Set(nonEmptyVals).size;

  const isBool =
    nonEmptyVals.length > 0 &&
    nonEmptyVals.every((v) => /^(true|false|yes|no|0|1)$/i.test(v.trim()));
  const nums = nonEmptyVals.map((v) => Number(v.replace(/,/g, "")));
  const allNums = nonEmptyVals.length > 0 && nums.every((n) => Number.isFinite(n));
  const allInts = allNums && nums.every((n) => Number.isInteger(n));
  const allDates =
    nonEmptyVals.length > 0 &&
    nonEmptyVals.every((v) => /^\d{4}-\d{2}(-\d{2})?/.test(v.trim()) && !Number.isNaN(Date.parse(v.trim())));

  let inferredType: ColumnProfile["inferredType"] = "text";
  if (allNums && !isBool) inferredType = allInts ? "integer" : "decimal";
  else if (isBool) inferredType = "boolean";
  else if (allDates) inferredType = "date";

  const profile: ColumnProfile = {
    name: col,
    inferredType,
    nonEmpty: nonEmptyVals.length,
    missing,
    unique,
  };

  if (allNums) {
    const sorted = [...nums].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);
    const mean = sum / sorted.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    const variance = sorted.reduce((acc, n) => acc + (n - mean) ** 2, 0) / sorted.length;
    profile.min = sorted[0];
    profile.max = sorted[sorted.length - 1];
    profile.mean = mean;
    profile.median = median;
    profile.stdDev = Math.sqrt(variance);
  }

  return profile;
}

export function datasetToDelimited(dataset: Dataset, sep: "," | "\t"): string {
  const esc = (val: string) => {
    const needsQuote = val.includes(sep) || val.includes('"') || val.includes("\n") || val.includes("\r");
    return needsQuote ? `"${val.replace(/"/g, '""')}"` : val;
  };
  const header = dataset.columns.map(esc).join(sep);
  const body = dataset.rows.map((r) => dataset.columns.map((c) => esc(r[c] ?? "")).join(sep));
  return [header, ...body].join("\n");
}

export function datasetToMarkdown(dataset: Dataset): string {
  const esc = (s: string) => (s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const header = `| ${dataset.columns.map(esc).join(" | ")} |`;
  const sep = `| ${dataset.columns.map(() => "---").join(" | ")} |`;
  const body = dataset.rows.map((r) => `| ${dataset.columns.map((c) => esc(r[c] ?? "")).join(" | ")} |`);
  return [header, sep, ...body].join("\n");
}

function quoteIdent(name: string, dialect: SqlDialect): string {
  const clean = name.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1") || "col";
  if (dialect === "mysql") return `\`${clean}\``;
  return `"${clean}"`;
}

function sqlTypeFor(type: ColumnProfile["inferredType"], dialect: SqlDialect): string {
  if (type === "integer") return dialect === "postgresql" ? "BIGINT" : "INTEGER";
  if (type === "decimal") return dialect === "sqlite" ? "REAL" : "DOUBLE PRECISION";
  if (type === "boolean") return dialect === "mysql" ? "TINYINT(1)" : "BOOLEAN";
  if (type === "date") return dialect === "sqlite" ? "TEXT" : "DATE";
  return "TEXT";
}

function sqlLiteral(val: string, type: ColumnProfile["inferredType"], dialect: SqlDialect): string {
  if (val.trim() === "") return "NULL";
  if (type === "integer" || type === "decimal") {
    const n = Number(val.replace(/,/g, ""));
    return Number.isFinite(n) ? String(n) : "NULL";
  }
  if (type === "boolean") {
    const truthy = /^(true|yes|1)$/i.test(val.trim());
    return dialect === "mysql" || dialect === "sqlite" ? (truthy ? "1" : "0") : truthy ? "TRUE" : "FALSE";
  }
  return `'${val.replace(/'/g, "''")}'`;
}

export function datasetToSql(
  dataset: Dataset,
  tableName: string,
  dialect: SqlDialect,
  batchSize = 50
): string {
  const profiles = dataset.columns.map((c) => inferColumnProfile(dataset, c));
  const safeTable = quoteIdent(tableName || "imported_data", dialect);
  const colDefs = profiles
    .map((p) => `  ${quoteIdent(p.name, dialect)} ${sqlTypeFor(p.inferredType, dialect)}`)
    .join(",\n");
  const lines: string[] = [`CREATE TABLE ${safeTable} (\n${colDefs}\n);`, ""];

  if (dataset.rows.length === 0) return lines.join("\n");
  const colsList = dataset.columns.map((c) => quoteIdent(c, dialect)).join(", ");

  for (let i = 0; i < dataset.rows.length; i += batchSize) {
    const chunk = dataset.rows.slice(i, i + batchSize);
    const values = chunk
      .map(
        (r) =>
          `  (${profiles.map((p) => sqlLiteral(r[p.name] ?? "", p.inferredType, dialect)).join(", ")})`
      )
      .join(",\n");
    lines.push(`INSERT INTO ${safeTable} (${colsList}) VALUES\n${values};`);
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function exportWorkbookBlob(dataset: Dataset): Blob {
  const ws = XLSX.utils.json_to_sheet(dataset.rows, { header: dataset.columns });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([out], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
