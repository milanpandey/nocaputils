"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import {
  CopyButton,
  PanelHeader,
  StudioTabBar,
  useCopyFeedback,
  type TabOption,
} from "@/components/developer/_shared/DeveloperUI";
import {
  SAMPLE_JSON,
  evaluateJsonPath,
  flattenObject,
  generateJsonSchema,
  generateTypeScript,
  jsonToXml,
  jsonToYaml,
  locateJsonError,
  sortKeysDeep,
  unflattenObject,
  xmlToJson,
  yamlToJson,
  type JsonTab,
} from "./jsonHelpers";

const TABS: TabOption<JsonTab>[] = [
  { id: "format", label: "Format & Transform", icon: "Braces" },
  { id: "tree", label: "Tree & Table", icon: "Table2" },
  { id: "query", label: "JSONPath Query", icon: "Search" },
  { id: "types", label: "TS & Schema", icon: "Code2" },
  { id: "convert", label: "YAML / XML", icon: "RefreshCw" },
];

const HOW_IT_WORKS = [
  "Paste JSON, YAML, or XML directly, drag and drop a local file, or click Try sample.",
  "Switch tabs to beautify/minify/flatten JSON, explore collapsible trees or object tables, run JSONPath queries, infer TypeScript interfaces and JSON Schema Draft-07, or convert to YAML/XML.",
  "Validation errors report exact line and column coordinates without sending any data over the network.",
  "Copy results with one click or download formatted .json, .yaml, .xml, .ts, or .schema.json files.",
];

const FAQS = [
  {
    question: "Does this tool upload my JSON, YAML, or XML files?",
    answer:
      "No. Parsing, validation, JSONPath evaluation, schema inference, and YAML/XML conversions run completely inside your browser using JavaScript, js-yaml, and the native DOMParser API.",
  },
  {
    question: "What JSONPath syntax is supported?",
    answer:
      "Dot notation ($.users), bracket indices (items[0]), slices (users[0:2]), wildcards ($.users[*].email), quoted keys ($['my-key']), and recursive descent ($..email).",
  },
  {
    question: "How accurate are the inferred TypeScript interfaces and JSON Schema?",
    answer:
      "Objects inside arrays are merged to detect optional fields and union types automatically. String formats like email, uri, date, and date-time are annotated in JSON Schema Draft-07.",
  },
];

function JsonTreeNode({
  label,
  value,
  depth,
}: {
  label?: string;
  value: unknown;
  depth: number;
}) {
  const [open, setOpen] = useState(depth < 2);
  const isObject = value !== null && typeof value === "object";
  const isArray = Array.isArray(value);

  if (!isObject) {
    let colorClass = "text-[var(--text-main)]";
    let rendered = String(value);
    if (typeof value === "string") {
      colorClass = "text-emerald-700 dark:text-emerald-400";
      rendered = `"${value}"`;
    } else if (typeof value === "number") {
      colorClass = "text-blue-700 dark:text-blue-400";
    } else if (typeof value === "boolean") {
      colorClass = "text-amber-700 dark:text-amber-400";
    } else if (value === null) {
      colorClass = "text-rose-700 dark:text-rose-400";
      rendered = "null";
    }
    return (
      <div className="flex items-baseline gap-1.5 py-0.5 font-mono text-xs" style={{ paddingLeft: depth * 16 }}>
        {label !== undefined && (
          <span className="font-semibold text-[var(--text-main)]">{label}:</span>
        )}
        <span className={`break-all ${colorClass}`}>{rendered}</span>
      </div>
    );
  }

  const entries = isArray
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);
  const summary = isArray ? `Array(${value.length})` : `Object(${entries.length})`;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 py-0.5 text-left font-mono text-xs hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
        style={{ paddingLeft: depth * 16 }}
      >
        <ToolIcon name={open ? "ChevronDown" : "ChevronRight"} size={13} />
        {label !== undefined && <span className="font-bold">{label}:</span>}
        <span className="opacity-70 tabular-nums">{summary}</span>
      </button>
      {open &&
        entries.map(([k, v]) => (
          <JsonTreeNode key={k} label={isArray ? `[${k}]` : k} value={v} depth={depth + 1} />
        ))}
    </div>
  );
}

function detectTableCandidates(data: unknown): { label: string; rows: Record<string, unknown>[] }[] {
  const candidates: { label: string; rows: Record<string, unknown>[] }[] = [];
  const check = (val: unknown, label: string) => {
    if (
      Array.isArray(val) &&
      val.length > 0 &&
      val.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))
    ) {
      candidates.push({ label, rows: val as Record<string, unknown>[] });
    }
  };
  check(data, "$");
  if (data !== null && typeof data === "object" && !Array.isArray(data)) {
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      check(v, `$.${k}`);
    }
  }
  return candidates;
}

function JsonStudioInner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as JsonTab | null;
  const validTab = initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "format";

  const [activeTab, setActiveTab] = useState<JsonTab>(validTab);
  const [input, setInput] = useState<string>(SAMPLE_JSON);
  const [indent, setIndent] = useState<"2" | "4" | "tab">("2");
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Query tab
  const [queryExpr, setQueryExpr] = useState("$.users[*].email");

  // Types tab
  const [rootTypeName, setRootTypeName] = useState("Root");
  const [typeMode, setTypeMode] = useState<"ts" | "schema">("ts");

  // Tree/Table tab
  const [treeViewMode, setTreeViewMode] = useState<"tree" | "table">("tree");
  const [tablePathIdx, setTablePathIdx] = useState(0);

  // Convert tab
  const [convertDir, setConvertDir] = useState<"json-yaml" | "yaml-json" | "json-xml" | "xml-json">("json-yaml");
  const [convertInput, setConvertInput] = useState<string>("");
  const [xmlRootTag, setXmlRootTag] = useState("root");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { copiedKey, copy } = useCopyFeedback();

  useEffect(() => {
    const param = searchParams.get("tab") as JsonTab | null;
    if (param && TABS.some((t) => t.id === param)) {
      const id = setTimeout(() => setActiveTab(param), 0);
      return () => clearTimeout(id);
    }
  }, [searchParams]);

  const loadFiles = useCallback(async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    setFileName(file.name);
    if (ext === "yaml" || ext === "yml") {
      setActiveTab("convert");
      setConvertDir("yaml-json");
      setConvertInput(text);
    } else if (ext === "xml") {
      setActiveTab("convert");
      setConvertDir("xml-json");
      setConvertInput(text);
    } else {
      setInput(text);
    }
  }, []);

  useHandoffFiles((handoff) => {
    void loadFiles(handoff);
  });

  const parsedResult = useMemo(() => {
    if (!input.trim()) return { ok: false as const, empty: true, data: null as unknown, error: null };
    try {
      const data = JSON.parse(input) as unknown;
      return { ok: true as const, empty: false, data, error: null };
    } catch (err) {
      return {
        ok: false as const,
        empty: false,
        data: null as unknown,
        error: locateJsonError(input, err),
      };
    }
  }, [input]);

  const indentValue = indent === "tab" ? "\t" : Number(indent);

  const applyTransform = useCallback(
    (kind: "beautify" | "minify" | "sort" | "flatten" | "unflatten") => {
      if (!parsedResult.ok) return;
      let next: unknown = parsedResult.data;
      if (kind === "sort") next = sortKeysDeep(next);
      else if (kind === "flatten") next = flattenObject(next);
      else if (kind === "unflatten") {
        if (next && typeof next === "object" && !Array.isArray(next)) {
          next = unflattenObject(next as Record<string, unknown>);
        }
      }
      setInput(
        kind === "minify" ? JSON.stringify(next) : JSON.stringify(next, null, indentValue)
      );
    },
    [parsedResult, indentValue]
  );

  // Query output
  const queryOutput = useMemo(() => {
    if (!parsedResult.ok) return { error: "Fix JSON syntax first.", matches: [] as unknown[], text: "" };
    try {
      const matches = evaluateJsonPath(parsedResult.data, queryExpr);
      return {
        error: null,
        matches,
        text: JSON.stringify(matches, null, 2),
      };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Invalid JSONPath expression.",
        matches: [],
        text: "",
      };
    }
  }, [parsedResult, queryExpr]);

  // Types output
  const typesOutput = useMemo(() => {
    if (!parsedResult.ok) return "";
    if (typeMode === "ts") return generateTypeScript(parsedResult.data, rootTypeName || "Root");
    return JSON.stringify(generateJsonSchema(parsedResult.data, rootTypeName || "Root"), null, 2);
  }, [parsedResult, typeMode, rootTypeName]);

  // Table candidates
  const tableCandidates = useMemo(
    () => (parsedResult.ok ? detectTableCandidates(parsedResult.data) : []),
    [parsedResult]
  );
  const activeTable = tableCandidates[Math.min(tablePathIdx, Math.max(0, tableCandidates.length - 1))];
  const tableColumns = useMemo(() => {
    if (!activeTable) return [];
    const set = new Set<string>();
    for (const row of activeTable.rows) {
      for (const k of Object.keys(row)) set.add(k);
    }
    return Array.from(set);
  }, [activeTable]);

  // Convert output
  const convertSource =
    convertDir === "json-yaml" || convertDir === "json-xml"
      ? convertInput || input
      : convertInput;

  const convertResult = useMemo(() => {
    if (!convertSource.trim()) return { ok: false as const, text: "", error: "" };
    try {
      if (convertDir === "json-yaml") {
        return { ok: true as const, text: jsonToYaml(JSON.parse(convertSource)), error: "" };
      }
      if (convertDir === "yaml-json") {
        return {
          ok: true as const,
          text: JSON.stringify(yamlToJson(convertSource), null, indentValue),
          error: "",
        };
      }
      if (convertDir === "json-xml") {
        return {
          ok: true as const,
          text: jsonToXml(JSON.parse(convertSource), xmlRootTag || "root"),
          error: "",
        };
      }
      return {
        ok: true as const,
        text: JSON.stringify(xmlToJson(convertSource), null, indentValue),
        error: "",
      };
    } catch (err) {
      return {
        ok: false as const,
        text: "",
        error: err instanceof Error ? err.message : "Conversion error.",
      };
    }
  }, [convertDir, convertSource, indentValue, xmlRootTag]);

  // Stats
  const stats = useMemo(() => {
    const bytes = new Blob([input]).size;
    const lines = input ? input.split("\n").length : 0;
    return { bytes, lines };
  }, [input]);

  const mcpTools = useMemo(
    () => [
      createAgentFileLoadTool(loadFiles, {
        description: "Load a local .json, .yaml, .yml, or .xml file into JSON Studio.",
      }),
      {
        name: "format_json",
        description: "Set JSON input and optionally sort keys, minify, or beautify.",
        inputSchema: {
          type: "object",
          properties: {
            json: { type: "string" },
            action: { type: "string", enum: ["beautify", "minify", "sort", "flatten"] },
          },
          required: ["json"],
        },
        execute: (args: Record<string, unknown>) => {
          const raw = String(args.json ?? "");
          const parsed = JSON.parse(raw) as unknown;
          const action = String(args.action ?? "beautify");
          const out =
            action === "minify"
              ? JSON.stringify(parsed)
              : action === "sort"
                ? JSON.stringify(sortKeysDeep(parsed), null, 2)
                : action === "flatten"
                  ? JSON.stringify(flattenObject(parsed), null, 2)
                  : JSON.stringify(parsed, null, 2);
          setInput(out);
          setActiveTab("format");
          return out;
        },
      },
      {
        name: "query_jsonpath",
        description: "Evaluate a JSONPath expression against the current JSON document.",
        inputSchema: {
          type: "object",
          properties: { path: { type: "string" } },
          required: ["path"],
        },
        execute: (args: Record<string, unknown>) => {
          const path = String(args.path ?? "$");
          setQueryExpr(path);
          setActiveTab("query");
          if (!parsedResult.ok) return "Error: current JSON is invalid.";
          return JSON.stringify(evaluateJsonPath(parsedResult.data, path), null, 2);
        },
      },
    ],
    [loadFiles, parsedResult]
  );
  useWebMCP(mcpTools);

  const toolState = parsedResult.empty
    ? "idle"
    : parsedResult.ok
      ? "ready"
      : "error";

  const statusText = parsedResult.empty
    ? "Paste JSON, YAML, or XML to begin"
    : parsedResult.ok
      ? `Valid JSON · ${formatFileSize(stats.bytes)} · ${stats.lines} lines${fileName ? ` · ${fileName}` : ""}`
      : `Syntax error${
          parsedResult.error?.line ? ` at line ${parsedResult.error.line}, column ${parsedResult.error.column}` : ""
        }`;

  return (
    <ToolPageShell
      toolId="json-studio"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <>
          <button
            type="button"
            onClick={() => {
              setInput(SAMPLE_JSON);
              setFileName("sample.json");
              setConvertInput("");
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
            <span>Open file</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.yaml,.yml,.xml,.txt"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void loadFiles(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
        </>
      }
    >
      <StudioTabBar
        tabs={TABS}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="JSON Studio modes"
      />

      {/* Error banner for main JSON editor */}
      {activeTab !== "convert" && !parsedResult.empty && !parsedResult.ok && parsedResult.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-[3px] border-[var(--border-main)] bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/50 dark:text-rose-100"
        >
          <span>
            Invalid JSON
            {parsedResult.error.line !== null
              ? ` (Line ${parsedResult.error.line}, Col ${parsedResult.error.column})`
              : ""}
            : {parsedResult.error.message}
          </span>
        </div>
      )}

      {/* Format & Transform Tab */}
      {activeTab === "format" && (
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
          className={`neo-panel overflow-hidden ${dragActive ? "ring-4 ring-[var(--color-accent)]" : ""}`}
        >
          <PanelHeader
            title="JSON editor"
            subtitle={`${formatFileSize(stats.bytes)} · ${stats.lines} lines`}
            actions={
              <>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-soft)]">
                  <span>Indent</span>
                  <select
                    aria-label="Indentation"
                    value={indent}
                    onChange={(e) => setIndent(e.target.value as "2" | "4" | "tab")}
                    className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold text-[var(--text-main)]"
                  >
                    <option value="2">2 spaces</option>
                    <option value="4">4 spaces</option>
                    <option value="tab">Tab</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={!parsedResult.ok}
                  onClick={() => applyTransform("beautify")}
                  className="neo-button bg-[var(--color-accent)] px-3 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  Beautify
                </button>
                <button
                  type="button"
                  disabled={!parsedResult.ok}
                  onClick={() => applyTransform("minify")}
                  className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  Minify
                </button>
                <button
                  type="button"
                  disabled={!parsedResult.ok}
                  onClick={() => applyTransform("sort")}
                  className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  Sort keys
                </button>
                <button
                  type="button"
                  disabled={!parsedResult.ok}
                  onClick={() => applyTransform("flatten")}
                  className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  Flatten
                </button>
                <button
                  type="button"
                  disabled={!parsedResult.ok}
                  onClick={() => applyTransform("unflatten")}
                  className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  Unflatten
                </button>
                <CopyButton text={input} copiedKey={copiedKey} onCopy={copy} feedbackKey="json" />
                <button
                  type="button"
                  disabled={!input}
                  onClick={() =>
                    triggerBlobDownload(
                      new Blob([input], { type: "application/json" }),
                      fileName && fileName.endsWith(".json") ? fileName : "formatted.json"
                    )
                  }
                  className="neo-button inline-flex items-center gap-1.5 bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  <ToolIcon name="Download" size={13} />
                  <span>Save .json</span>
                </button>
              </>
            }
          />
          <label htmlFor="json-studio-input" className="sr-only">
            JSON input
          </label>
          <textarea
            id="json-studio-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={18}
            spellCheck={false}
            placeholder='{"hello": "world"}'
            className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)] focus:outline-none"
          />
        </div>
      )}

      {/* Tree & Table Tab */}
      {activeTab === "tree" && (
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title="Interactive explorer"
            subtitle={
              tableCandidates.length > 0
                ? `${tableCandidates.length} table view(s) detected`
                : "Collapsible tree"
            }
            actions={
              <>
                <button
                  type="button"
                  aria-pressed={treeViewMode === "tree"}
                  onClick={() => setTreeViewMode("tree")}
                  className={`neo-button px-3 py-1.5 text-xs font-bold ${
                    treeViewMode === "tree"
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  Tree view
                </button>
                <button
                  type="button"
                  aria-pressed={treeViewMode === "table"}
                  disabled={tableCandidates.length === 0}
                  onClick={() => setTreeViewMode("table")}
                  className={`neo-button px-3 py-1.5 text-xs font-bold ${
                    treeViewMode === "table"
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  Table view
                </button>
                {treeViewMode === "table" && tableCandidates.length > 1 && (
                  <select
                    aria-label="Choose array to tabulate"
                    value={tablePathIdx}
                    onChange={(e) => setTablePathIdx(Number(e.target.value))}
                    className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold"
                  >
                    {tableCandidates.map((c, idx) => (
                      <option key={c.label} value={idx}>
                        {c.label} ({c.rows.length} rows)
                      </option>
                    ))}
                  </select>
                )}
              </>
            }
          />
          {!parsedResult.ok ? (
            <p className="p-6 text-sm text-[var(--text-soft)]">
              Enter valid JSON in the Format &amp; Transform tab to explore it.
            </p>
          ) : treeViewMode === "tree" ? (
            <div className="max-h-[34rem] overflow-auto p-4">
              <JsonTreeNode value={parsedResult.data} depth={0} />
            </div>
          ) : activeTable ? (
            <div className="max-h-[34rem] overflow-auto">
              <table className="w-full border-collapse text-left font-mono text-xs tabular-nums">
                <thead className="sticky top-0 border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                  <tr>
                    <th className="border-r border-black/15 px-3 py-2 font-bold text-[var(--text-soft)]">
                      #
                    </th>
                    {tableColumns.map((col) => (
                      <th key={col} className="border-r border-black/15 px-3 py-2 font-bold">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {activeTable.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-[var(--bg-panel-muted)]/60">
                      <td className="border-r border-black/10 px-3 py-2 text-[var(--text-soft)]">
                        {rIdx}
                      </td>
                      {tableColumns.map((col) => (
                        <td key={col} className="max-w-xs truncate border-r border-black/10 px-3 py-2">
                          {row[col] === undefined
                            ? ""
                            : typeof row[col] === "object" && row[col] !== null
                              ? JSON.stringify(row[col])
                              : String(row[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-6 text-sm text-[var(--text-soft)]">
              No arrays of objects found at the top two levels.
            </p>
          )}
        </div>
      )}

      {/* JSONPath Query Tab */}
      {activeTab === "query" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel p-4">
            <label htmlFor="jsonpath-input" className="mb-2 block text-xs font-bold">
              JSONPath expression
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="jsonpath-input"
                type="text"
                value={queryExpr}
                onChange={(e) => setQueryExpr(e.target.value)}
                placeholder="$.users[*].email"
                className="flex-1 min-w-[14rem] border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 font-mono text-sm text-[var(--text-main)]"
              />
              {["$.users[*].email", "$.users[0].name", "$.users[0:2]", "$..id", "$.limits.allowedOrigins[*]"].map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQueryExpr(preset)}
                    className="neo-button bg-[var(--bg-panel-muted)] px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--text-main)]"
                  >
                    {preset}
                  </button>
                )
              )}
            </div>
          </div>
          <div className="neo-panel overflow-hidden">
            <PanelHeader
              title="Query matches"
              subtitle={
                queryOutput.error
                  ? queryOutput.error
                  : `${queryOutput.matches.length} result(s)`
              }
              actions={
                <CopyButton
                  text={queryOutput.text}
                  copiedKey={copiedKey}
                  onCopy={copy}
                  feedbackKey="query"
                />
              }
            />
            <pre className="max-h-[28rem] overflow-auto bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
              {queryOutput.error ? queryOutput.error : queryOutput.text || "[]"}
            </pre>
          </div>
        </div>
      )}

      {/* Types & Schema Tab */}
      {activeTab === "types" && (
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title={typeMode === "ts" ? "TypeScript interfaces" : "JSON Schema Draft-07"}
            actions={
              <>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-soft)]">
                  <span>Root name</span>
                  <input
                    type="text"
                    value={rootTypeName}
                    onChange={(e) => setRootTypeName(e.target.value)}
                    className="w-28 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 font-mono text-xs font-bold text-[var(--text-main)]"
                  />
                </label>
                <button
                  type="button"
                  aria-pressed={typeMode === "ts"}
                  onClick={() => setTypeMode("ts")}
                  className={`neo-button px-3 py-1.5 text-xs font-bold ${
                    typeMode === "ts"
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  TypeScript
                </button>
                <button
                  type="button"
                  aria-pressed={typeMode === "schema"}
                  onClick={() => setTypeMode("schema")}
                  className={`neo-button px-3 py-1.5 text-xs font-bold ${
                    typeMode === "schema"
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  JSON Schema
                </button>
                <CopyButton text={typesOutput} copiedKey={copiedKey} onCopy={copy} feedbackKey="types" />
                <button
                  type="button"
                  disabled={!typesOutput}
                  onClick={() =>
                    triggerBlobDownload(
                      new Blob([typesOutput], { type: "text/plain;charset=utf-8" }),
                      typeMode === "ts" ? `${rootTypeName || "Root"}.ts` : `${rootTypeName || "Root"}.schema.json`
                    )
                  }
                  className="neo-button inline-flex items-center gap-1.5 bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                >
                  <ToolIcon name="Download" size={13} />
                  <span>Download</span>
                </button>
              </>
            }
          />
          <pre className="max-h-[32rem] overflow-auto bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
            {typesOutput || "Fix JSON syntax to generate types."}
          </pre>
        </div>
      )}

      {/* YAML / XML Convert Tab */}
      {activeTab === "convert" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "json-yaml", label: "JSON → YAML" },
                { id: "yaml-json", label: "YAML → JSON" },
                { id: "json-xml", label: "JSON → XML" },
                { id: "xml-json", label: "XML → JSON" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={convertDir === opt.id}
                onClick={() => {
                  setConvertDir(opt.id);
                  if (opt.id === "yaml-json" && convertDir === "json-yaml" && convertResult.ok) {
                    setConvertInput(convertResult.text);
                  } else if (opt.id === "xml-json" && convertDir === "json-xml" && convertResult.ok) {
                    setConvertInput(convertResult.text);
                  } else {
                    setConvertInput("");
                  }
                }}
                className={`neo-button px-3 py-1.5 text-xs font-bold ${
                  convertDir === opt.id
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
            {convertDir === "json-xml" && (
              <label className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-soft)]">
                <span>Root tag</span>
                <input
                  type="text"
                  value={xmlRootTag}
                  onChange={(e) => setXmlRootTag(e.target.value)}
                  className="w-24 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 font-mono text-xs font-bold text-[var(--text-main)]"
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title={
                  convertDir.startsWith("json")
                    ? "JSON source"
                    : convertDir.startsWith("yaml")
                      ? "YAML source"
                      : "XML source"
                }
              />
              <label htmlFor="convert-source" className="sr-only">
                Conversion source
              </label>
              <textarea
                id="convert-source"
                rows={16}
                spellCheck={false}
                value={convertSource}
                onChange={(e) => setConvertInput(e.target.value)}
                placeholder={
                  convertDir === "yaml-json"
                    ? "name: nocaputils\nlocal: true"
                    : convertDir === "xml-json"
                      ? "<root><item>value</item></root>"
                      : '{"hello": "world"}'
                }
                className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)] focus:outline-none"
              />
            </div>

            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title={
                  convertDir.endsWith("yaml")
                    ? "YAML output"
                    : convertDir.endsWith("xml")
                      ? "XML output"
                      : "JSON output"
                }
                actions={
                  <>
                    <CopyButton
                      text={convertResult.text}
                      copiedKey={copiedKey}
                      onCopy={copy}
                      feedbackKey="convert"
                    />
                    <button
                      type="button"
                      disabled={!convertResult.ok}
                      onClick={() => {
                        const ext = convertDir.endsWith("yaml")
                          ? "yaml"
                          : convertDir.endsWith("xml")
                            ? "xml"
                            : "json";
                        triggerBlobDownload(
                          new Blob([convertResult.text], { type: "text/plain;charset=utf-8" }),
                          `converted.${ext}`
                        );
                      }}
                      className="neo-button inline-flex items-center gap-1.5 bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold text-[var(--text-main)]"
                    >
                      <ToolIcon name="Download" size={13} />
                      <span>Save</span>
                    </button>
                  </>
                }
              />
              {convertResult.error ? (
                <p className="p-4 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {convertResult.error}
                </p>
              ) : (
                <pre className="max-h-[28rem] overflow-auto bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
                  {convertResult.text || "Output appears here automatically."}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}

export default function JsonStudioClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading JSON Studio...</div>}>
      <JsonStudioInner />
    </Suspense>
  );
}
