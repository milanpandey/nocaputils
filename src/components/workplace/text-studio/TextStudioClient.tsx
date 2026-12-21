"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
const noopSubscribe = () => () => {};
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { triggerBlobDownload } from "@/lib/download";
import {
  addLineNumbers,
  collapseSpaces,
  computeTextStats,
  convertAllCases,
  dedupeLines,
  extractEntities,
  htmlToMarkdown,
  inspectUnicode,
  markdownToSafeHtml,
  removeEmptyLines,
  removeLineNumbers,
  smartToStraightQuotes,
  sortLines,
  stripHtmlTags,
  trimLines,
  type EntityKind,
  type SortMode,
} from "./textHelpers";

type TabId = "case" | "clean" | "extract" | "unicode";

const TABS: { id: TabId; label: string }[] = [
  { id: "case", label: "12-way case" },
  { id: "clean", label: "Clean & sort" },
  { id: "extract", label: "Extract entities" },
  { id: "unicode", label: "Unicode & HTML⇄MD" },
];

const SAMPLE_TEXT = `Launch Notes — v4.2 Release 🚀
  Contact: ops@nocaputils.com or design@example.org
Visit https://nocaputils.com/design-tools from 192.168.1.42
“Smart quotes”, zero-width\u200Bspace, NBSP\u00A0here, and #design @milan
  apple
banana
  Apple
cherry
  10 items
2 items`;

const SAMPLE_HTML = `<h1>Hello Markdown</h1>
<p>Convert <strong>sanitized HTML</strong> into <em>clean Markdown</em> with <a href="https://nocaputils.com">links</a>.</p>
<ul><li>Zero uploads</li><li>DOMPurify hardened</li></ul>`;

const HOW_IT_WORKS = [
  "Paste text or drop any .txt, .md, .csv, or .html file to see live words, characters, Intl.Segmenter graphemes, UTF-8 bytes, lines, sentences, and reading/speaking time.",
  "Convert input simultaneously across 12 developer and editorial naming cases with one-click copy per row.",
  "Clean messy lists with line trimming, deduplication, natural/length/random sorting, smart-to-straight quote replacement, HTML stripping, and line numbering.",
  "Extract deduplicated emails, URLs, IPv4 addresses, hashtags, mentions, or numbers, inspect invisible Unicode code points with UTF-8 hex bytes, and convert HTML ⇄ Markdown safely.",
];

const FAQS = [
  {
    question: "How are graphemes different from JavaScript string length?",
    answer:
      "String length counts UTF-16 code units, which splits emoji and accented characters into multiple units. Intl.Segmenter counts actual visual characters (graphemes).",
  },
  {
    question: "Why inspect invisible Unicode characters?",
    answer:
      "Copy-pasting from web docs or PDFs often sneaks in zero-width spaces (U+200B), BOMs (U+FEFF), or non-breaking spaces (U+00A0) that break code, CSVs, and search matches.",
  },
  {
    question: "Is the HTML ⇄ Markdown converter safe against XSS?",
    answer:
      "Yes. Both Markdown-to-HTML (via marked) and HTML-to-Markdown run through DOMPurify before rendering or DOM traversal.",
  },
];

function isValidTab(v: string | null): v is TabId {
  return v === "case" || v === "clean" || v === "extract" || v === "unicode";
}

export default function TextStudioClient() {
  const paramTab = useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get("tab"),
    () => null
  );
  const [selectedTab, setSelectedTab] = useState<TabId | null>(null);
  const activeTab: TabId = selectedTab ?? (isValidTab(paramTab) ? paramTab : "case");

  const [text, setText] = useState(SAMPLE_TEXT);
  const [caseSensitiveDedupe, setCaseSensitiveDedupe] = useState(false);
  const [entityKind, setEntityKind] = useState<EntityKind>("emails");
  const [htmlInput, setHtmlInput] = useState(SAMPLE_HTML);
  const [mdInput, setMdInput] = useState("# Welcome\n\nWrite **Markdown** to produce *sanitized* HTML.");
  const [convDir, setConvDir] = useState<"html2md" | "md2html">("html2md");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("Ready — edit text or switch studio tab");

  const stats = useMemo(() => computeTextStats(text), [text]);
  const caseOutputs = useMemo(() => convertAllCases(text), [text]);
  const extracted = useMemo(() => extractEntities(text, entityKind), [text, entityKind]);
  const unicodeInfo = useMemo(() => inspectUnicode(text, 300), [text]);
  const convertedOutput = useMemo(
    () => (convDir === "html2md" ? htmlToMarkdown(htmlInput) : markdownToSafeHtml(mdInput)),
    [convDir, htmlInput, mdInput]
  );

  const copyText = useCallback((val: string, key: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setStatusMessage(`Copied ${label}`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
    }
  }, []);

  const loadFile = useCallback(async (file: File) => {
    const content = await file.text();
    setText(content);
    setStatusMessage(`Loaded ${file.name} (${content.length} chars)`);
  }, []);

  useHandoffFiles((staged) => {
    if (staged[0]) void loadFile(staged[0]);
  });

  const applyTransform = useCallback((fn: (s: string) => string, label: string) => {
    setText((prev) => fn(prev));
    setStatusMessage(`Applied: ${label}`);
  }, []);

  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(
        async (files) => {
          if (files[0]) await loadFile(files[0]);
        },
        { description: "Load a text, Markdown, CSV, or HTML file into Text Studio." }
      ),
      {
        name: "transform_text_case",
        description: "Convert text into all 12 standard naming cases.",
        inputSchema: {
          type: "object",
          properties: { input: { type: "string" } },
          required: ["input"],
        },
        execute: (args: Record<string, unknown>) => {
          const val = String(args.input ?? "");
          setText(val);
          return JSON.stringify(convertAllCases(val));
        },
      },
    ],
    [loadFile]
  );

  useWebMCP(webMcpTools);

  return (
    <ToolPageShell
      toolId="text-studio"
      statusText={statusMessage}
      toolState="ready"
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setText(SAMPLE_TEXT);
              setStatusMessage("Loaded sample text with smart quotes, zero-width space, emails & URLs");
            }}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
          >
            <ToolIcon name="Sparkles" size={14} />
            <span>Try sample</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
              triggerBlobDownload(blob, "text-studio-output.txt");
              setStatusMessage("Downloaded text-studio-output.txt");
            }}
            className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
          >
            <ToolIcon name="Download" size={14} />
            <span>Download .txt</span>
          </button>
        </div>
      }
    >
      {/* Live Stats Bar */}
      <div className="neo-panel grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 lg:grid-cols-8">
        {[
          { label: "Words", value: stats.words },
          { label: "Chars", value: stats.chars },
          { label: "Graphemes", value: stats.graphemes },
          { label: "UTF-8 bytes", value: stats.utf8Bytes },
          { label: "Lines", value: stats.lines },
          { label: "Sentences", value: stats.sentences },
          { label: "Read time", value: `${stats.readingMinutes}m` },
          { label: "Speak time", value: `${stats.speakingMinutes}m` },
        ].map((item) => (
          <div
            key={item.label}
            className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1.5"
          >
            <p className="text-[10px] font-bold text-[var(--text-soft)]">{item.label}</p>
            <p className="font-mono text-base font-black tabular-nums text-[var(--text-main)]">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Input Editor */}
      <div className="neo-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="text-studio-input" className="text-xs font-bold text-[var(--text-main)]">
            Source text
          </label>
          <div className="flex flex-wrap gap-2">
            <label className="cursor-pointer border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold hover:bg-[var(--bg-panel-muted)]">
              Load file
              <input
                type="file"
                accept=".txt,.md,.csv,.html,.json,.log,text/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadFile(f);
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => copyText(text, "source-text", "source text")}
              className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
            >
              {copiedKey === "source-text" ? "Copied" : "Copy text"}
            </button>
            <button
              type="button"
              onClick={() => {
                setText("");
                setStatusMessage("Cleared source text");
              }}
              className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold hover:bg-[#fee2e2]"
            >
              Clear
            </button>
          </div>
        </div>
        <textarea
          id="text-studio-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder="Paste or type text to analyze, convert, clean, extract, or inspect..."
          className="mt-2 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-3 font-mono text-sm leading-6 text-[var(--text-main)]"
        />
      </div>

      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Text studio modes"
        className="flex flex-wrap gap-2 border-b-[3px] border-[var(--border-main)] pb-3"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setSelectedTab(t.id)}
            className={`border-2 border-[var(--border-main)] px-4 py-2 text-xs font-bold sm:text-sm ${
              activeTab === t.id
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 12-WAY CASE CONVERTER */}
      {activeTab === "case" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {caseOutputs.map((item) => (
            <div key={item.id} className="neo-panel flex flex-col justify-between p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-[var(--text-main)]">{item.label}</span>
                <button
                  type="button"
                  onClick={() => copyText(item.value, `case-${item.id}`, item.label)}
                  className="inline-flex h-7 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 text-[11px] font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name={copiedKey === `case-${item.id}` ? "Check" : "Copy"} size={12} />
                  <span>{copiedKey === `case-${item.id}` ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <pre className="mt-2 max-h-24 overflow-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-2 font-mono text-xs whitespace-pre-wrap break-all text-[var(--text-main)]">
                {item.value || "—"}
              </pre>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: CLEAN & SORT */}
      {activeTab === "clean" && (
        <div className="neo-panel space-y-4 p-5">
          <div>
            <h2 className="text-xs font-bold text-[var(--text-main)]">Cleanup transforms</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyTransform(trimLines, "Trim lines")}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Trim lines
              </button>
              <button
                type="button"
                onClick={() => applyTransform(collapseSpaces, "Collapse spaces")}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Collapse spaces
              </button>
              <button
                type="button"
                onClick={() => applyTransform(removeEmptyLines, "Remove empty lines")}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Remove empty lines
              </button>
              <button
                type="button"
                onClick={() => applyTransform(smartToStraightQuotes, "Smart to straight quotes")}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Smart → straight quotes
              </button>
              <button
                type="button"
                onClick={() => applyTransform(stripHtmlTags, "Strip HTML tags")}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Strip HTML tags
              </button>
              <button
                type="button"
                onClick={() => applyTransform(addLineNumbers, "Add line numbers")}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Add line numbers
              </button>
              <button
                type="button"
                onClick={() => applyTransform(removeLineNumbers, "Remove line numbers")}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                Remove line numbers
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-black/15 pt-4">
            <button
              type="button"
              onClick={() =>
                applyTransform(
                  (s) => dedupeLines(s, caseSensitiveDedupe),
                  `Dedupe lines (${caseSensitiveDedupe ? "case-sensitive" : "case-insensitive"})`
                )
              }
              className="neo-button border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-3.5 py-2 text-xs font-bold text-[var(--color-accent-ink)]"
            >
              Deduplicate lines
            </button>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
              <input
                type="checkbox"
                checked={caseSensitiveDedupe}
                onChange={(e) => setCaseSensitiveDedupe(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-ink)]"
              />
              <span>Case-sensitive</span>
            </label>
          </div>

          <div className="border-t border-black/15 pt-4">
            <h2 className="text-xs font-bold text-[var(--text-main)]">Sort lines</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {(
                [
                  ["az", "A–Z"],
                  ["za", "Z–A"],
                  ["natural", "Natural (1, 2, 10)"],
                  ["length", "By length"],
                  ["reverse", "Reverse"],
                  ["shuffle", "Shuffle"],
                ] as [SortMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => applyTransform((s) => sortLines(s, mode), `Sort ${label}`)}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EXTRACT ENTITIES */}
      {activeTab === "extract" && (
        <div className="neo-panel space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["emails", "Emails"],
                  ["urls", "URLs"],
                  ["ipv4", "IPv4"],
                  ["hashtags", "Hashtags"],
                  ["mentions", "Mentions"],
                  ["numbers", "Numbers"],
                ] as [EntityKind, string][]
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={entityKind === kind}
                  onClick={() => setEntityKind(kind)}
                  className={`border-2 border-[var(--border-main)] px-3 py-1.5 text-xs font-bold ${
                    entityKind === kind
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={extracted.length === 0}
              onClick={() =>
                copyText(extracted.join("\n"), "entities", `${extracted.length} ${entityKind}`)
              }
              className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
            >
              <ToolIcon name={copiedKey === "entities" ? "Check" : "Copy"} size={13} />
              <span>Copy {extracted.length} unique</span>
            </button>
          </div>

          <pre className="min-h-[140px] max-h-72 overflow-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3 font-mono text-xs leading-6 text-[var(--text-main)]">
            {extracted.length > 0 ? extracted.join("\n") : `No ${entityKind} found in source text.`}
          </pre>
        </div>
      )}

      {/* TAB 4: UNICODE INSPECTOR & HTML <-> MD */}
      {activeTab === "unicode" && (
        <div className="space-y-5">
          <div className="neo-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black text-[var(--text-main)]">
                  Invisible whitespace & Unicode code-point inspector
                </h2>
                <p className="text-xs text-[var(--text-soft)]">
                  Highlights NBSP, U+200B, U+FEFF, tabs, CR/LF, and control characters with UTF-8 hex bytes.
                </p>
              </div>
              <span className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-1 text-xs font-black tabular-nums text-[var(--color-accent-ink)]">
                {unicodeInfo.invisibleCount} invisible/control char(s)
              </span>
            </div>

            <div className="mt-3 flex max-h-56 flex-wrap gap-1.5 overflow-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
              {unicodeInfo.items.map((item) => (
                <div
                  key={item.index}
                  className={`flex flex-col border px-1.5 py-1 font-mono text-[10px] leading-tight ${
                    item.invisible
                      ? "border-[#991b1b] bg-[#fee2e2] text-[#7f1d1d]"
                      : "border-black/20 bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  <span className="font-black">{item.label}</span>
                  <span className="opacity-80 tabular-nums">{item.codePoint}</span>
                  <span className="opacity-70 tabular-nums">{item.utf8Hex}</span>
                </div>
              ))}
            </div>
            {unicodeInfo.truncated && (
              <p className="mt-2 text-xs font-semibold text-[var(--text-soft)]">
                Showing first 300 code points to keep inspection instant.
              </p>
            )}
          </div>

          {/* HTML <-> Markdown Converter */}
          <div className="neo-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-pressed={convDir === "html2md"}
                  onClick={() => setConvDir("html2md")}
                  className={`border-2 border-[var(--border-main)] px-3 py-1.5 text-xs font-bold ${
                    convDir === "html2md"
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  HTML → Markdown
                </button>
                <button
                  type="button"
                  aria-pressed={convDir === "md2html"}
                  onClick={() => setConvDir("md2html")}
                  className={`border-2 border-[var(--border-main)] px-3 py-1.5 text-xs font-bold ${
                    convDir === "md2html"
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  Markdown → Safe HTML
                </button>
              </div>
              <button
                type="button"
                onClick={() => copyText(convertedOutput, "conv-out", "converted output")}
                className="inline-flex h-8 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                <ToolIcon name={copiedKey === "conv-out" ? "Check" : "Copy"} size={12} />
                <span>Copy output</span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="conv-in" className="text-xs font-bold">
                  {convDir === "html2md" ? "Input HTML (sanitized)" : "Input Markdown"}
                </label>
                <textarea
                  id="conv-in"
                  value={convDir === "html2md" ? htmlInput : mdInput}
                  onChange={(e) =>
                    convDir === "html2md"
                      ? setHtmlInput(e.target.value)
                      : setMdInput(e.target.value)
                  }
                  rows={7}
                  className="mt-1.5 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-2.5 font-mono text-xs leading-5"
                />
              </div>
              <div>
                <p className="text-xs font-bold">
                  {convDir === "html2md" ? "Markdown output" : "DOMPurify-sanitized HTML"}
                </p>
                <pre className="mt-1.5 h-[166px] overflow-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-2.5 font-mono text-xs leading-5 whitespace-pre-wrap break-words">
                  {convertedOutput}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
