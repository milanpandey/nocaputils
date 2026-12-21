"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { triggerBlobDownload } from "@/lib/download";
import {
  CopyButton,
  PanelHeader,
  StudioTabBar,
  formatBytesCompact,
  useCopyFeedback,
  type TabOption,
} from "@/components/developer/_shared/DeveloperUI";
import {
  FORMAT_SAMPLES,
  GITIGNORE_TEMPLATES,
  SAMPLE_CURL,
  formatOrMinifyCode,
  generateCurlCode,
  parseCurlCommand,
  type CurlTarget,
  type FormatLang,
  type FormatterTab,
} from "./codeFormatterHelpers";

const TABS: TabOption<FormatterTab>[] = [
  { id: "curl", label: "cURL Converter", icon: "Terminal" },
  { id: "format", label: "Format / Minify", icon: "Code2" },
  { id: "gitignore", label: ".gitignore Builder", icon: "FileText" },
];

const CURL_TARGETS: { id: CurlTarget; label: string }[] = [
  { id: "fetch", label: "fetch()" },
  { id: "axios", label: "Axios" },
  { id: "python", label: "Python requests" },
  { id: "go", label: "Go net/http" },
  { id: "rust", label: "Rust reqwest" },
];

const HOW_IT_WORKS = [
  "In cURL Converter, paste any shell cURL command (-X, -H, -d, --data-raw, --json, -u, --compressed) to generate ready-to-run fetch(), Axios, Python requests, Go net/http, or Rust reqwest code.",
  "In Format / Minify, beautify or compact SQL, HTML, CSS, and JavaScript offline with live byte-savings telemetry.",
  "In .gitignore Builder, toggle stacks, operating systems, IDEs, and infra tools to combine clean rules and download a ready-to-commit .gitignore file.",
];

const FAQS = [
  {
    question: "Are secrets or API tokens in my cURL command sent anywhere?",
    answer:
      "Never. Tokenization and code generation happen purely in browser memory using string parsing with zero outbound requests.",
  },
  {
    question: "Does the .gitignore builder fetch templates from GitHub?",
    answer:
      "No. All 14 curated templates (Node, Next.js, Python, Go, Rust, Java, Swift, macOS, Windows, Linux, VS Code, JetBrains, Docker, Terraform) are bundled offline inside this page.",
  },
  {
    question: "Which cURL flags are supported?",
    answer:
      "Method (-X/--request), headers (-H/--header), payloads (-d/--data/--data-raw/--data-binary/--json), Basic auth (-u/--user), --user-agent, --url, and --compressed, including multi-line backslash continuations.",
  },
];

function CodeFormatterInner() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as FormatterTab | null;
  const validTab = initialTab && TABS.some((t) => t.id === initialTab) ? initialTab : "curl";

  const [activeTab, setActiveTab] = useState<FormatterTab>(validTab);
  const { copiedKey, copy } = useCopyFeedback();

  // cURL tab state
  const [curlInput, setCurlInput] = useState(SAMPLE_CURL);
  const [curlTarget, setCurlTarget] = useState<CurlTarget>("fetch");

  // Format/Minify tab state
  const [fmtLang, setFmtLang] = useState<FormatLang>("sql");
  const [fmtMode, setFmtMode] = useState<"beautify" | "minify">("beautify");
  const [fmtInput, setFmtInput] = useState(FORMAT_SAMPLES.sql);

  useHandoffFiles((files) => {
    const f = files[0];
    if (!f) return;
    void f.text().then((text) => {
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      if (text.trimStart().toLowerCase().startsWith("curl ")) {
        setActiveTab("curl");
        setCurlInput(text);
      } else {
        setActiveTab("format");
        setFmtInput(text);
        if (ext === "sql") setFmtLang("sql");
        else if (ext === "html" || ext === "htm") setFmtLang("html");
        else if (ext === "css") setFmtLang("css");
        else if (["js", "jsx", "ts", "tsx", "mjs", "cjs"].includes(ext)) setFmtLang("javascript");
      }
    });
  });

  // .gitignore state
  const [selectedIgnores, setSelectedIgnores] = useState<string[]>([
    "node",
    "nextjs",
    "macos",
    "vscode",
  ]);
  const [customIgnore, setCustomIgnore] = useState("");

  useEffect(() => {
    const param = searchParams.get("tab") as FormatterTab | null;
    if (param && TABS.some((t) => t.id === param)) {
      const id = setTimeout(() => setActiveTab(param), 0);
      return () => clearTimeout(id);
    }
  }, [searchParams]);

  const curlResult = useMemo(() => {
    if (!curlInput.trim()) return { ok: false as const, code: "", error: "" };
    try {
      const parsed = parseCurlCommand(curlInput);
      return { ok: true as const, code: generateCurlCode(parsed, curlTarget), error: "", parsed };
    } catch (err) {
      return {
        ok: false as const,
        code: "",
        error: err instanceof Error ? err.message : "Could not parse cURL command.",
      };
    }
  }, [curlInput, curlTarget]);

  const fmtOutput = useMemo(
    () => formatOrMinifyCode(fmtInput, fmtLang, fmtMode),
    [fmtInput, fmtLang, fmtMode]
  );

  const fmtStats = useMemo(() => {
    const inBytes = new Blob([fmtInput]).size;
    const outBytes = new Blob([fmtOutput]).size;
    const diff = inBytes - outBytes;
    const pct = inBytes > 0 ? Math.round((diff / inBytes) * 100) : 0;
    return { inBytes, outBytes, diff, pct };
  }, [fmtInput, fmtOutput]);

  const gitignoreText = useMemo(() => {
    const sections = GITIGNORE_TEMPLATES.filter((t) => selectedIgnores.includes(t.id)).map(
      (t) => `# === ${t.label} ===\n${t.content}`
    );
    if (customIgnore.trim()) {
      sections.push(`# === Custom ===\n${customIgnore.trim()}`);
    }
    return sections.join("\n\n") + (sections.length ? "\n" : "");
  }, [selectedIgnores, customIgnore]);

  const toggleIgnore = (id: string) => {
    setSelectedIgnores((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const mcpTools = useMemo(
    () => [
      {
        name: "convert_curl",
        description: "Parse a cURL command and convert it into fetch, axios, python, go, or rust code.",
        inputSchema: {
          type: "object",
          properties: {
            curl: { type: "string" },
            target: { type: "string", enum: ["fetch", "axios", "python", "go", "rust"] },
          },
          required: ["curl"],
        },
        execute: (args: Record<string, unknown>) => {
          const raw = String(args.curl ?? "");
          const tgt = (args.target as CurlTarget) || curlTarget;
          setCurlInput(raw);
          setCurlTarget(tgt);
          setActiveTab("curl");
          return generateCurlCode(parseCurlCommand(raw), tgt);
        },
      },
      {
        name: "format_code",
        description: "Beautify or minify SQL, HTML, CSS, or JavaScript.",
        inputSchema: {
          type: "object",
          properties: {
            code: { type: "string" },
            lang: { type: "string", enum: ["sql", "html", "css", "javascript"] },
            mode: { type: "string", enum: ["beautify", "minify"] },
          },
          required: ["code", "lang"],
        },
        execute: (args: Record<string, unknown>) => {
          const l = (args.lang as FormatLang) || "sql";
          const m = args.mode === "minify" ? "minify" : "beautify";
          const c = String(args.code ?? "");
          setFmtLang(l);
          setFmtMode(m);
          setFmtInput(c);
          setActiveTab("format");
          return formatOrMinifyCode(c, l, m);
        },
      },
    ],
    [curlTarget]
  );
  useWebMCP(mcpTools);

  const statusText =
    activeTab === "curl"
      ? curlResult.ok
        ? `Parsed ${curlResult.parsed.method} ${curlResult.parsed.url} → ${curlTarget}`
        : curlResult.error || "Paste a cURL command"
      : activeTab === "format"
        ? `${fmtLang.toUpperCase()} ${fmtMode} · ${formatBytesCompact(fmtStats.inBytes)} → ${formatBytesCompact(fmtStats.outBytes)} (${fmtStats.diff >= 0 ? `-${fmtStats.pct}%` : `+${Math.abs(fmtStats.pct)}%`})`
        : `${selectedIgnores.length} template(s) selected · ${gitignoreText.split("\n").length - 1} lines`;

  return (
    <ToolPageShell
      toolId="code-formatter"
      statusText={statusText}
      toolState={activeTab === "curl" && curlInput.trim() && !curlResult.ok ? "error" : "ready"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            if (activeTab === "curl") setCurlInput(SAMPLE_CURL);
            else if (activeTab === "format") setFmtInput(FORMAT_SAMPLES[fmtLang]);
            else setSelectedIgnores(["node", "nextjs", "docker", "macos", "vscode"]);
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      <StudioTabBar
        tabs={TABS}
        active={activeTab}
        onChange={setActiveTab}
        ariaLabel="Code formatter modes"
      />

      {/* cURL Converter Tab */}
      {activeTab === "curl" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {CURL_TARGETS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={curlTarget === t.id}
                onClick={() => setCurlTarget(t.id)}
                className={`neo-button px-3 py-1.5 text-xs font-bold ${
                  curlTarget === t.id
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="neo-panel overflow-hidden">
              <PanelHeader title="cURL command" />
              <label htmlFor="curl-input" className="sr-only">
                cURL command input
              </label>
              <textarea
                id="curl-input"
                rows={14}
                spellCheck={false}
                value={curlInput}
                onChange={(e) => setCurlInput(e.target.value)}
                placeholder={'curl -X GET "https://api.example.com/items"'}
                className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)] focus:outline-none"
              />
            </div>

            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title={`Output (${CURL_TARGETS.find((t) => t.id === curlTarget)?.label})`}
                actions={
                  <CopyButton text={curlResult.code} copiedKey={copiedKey} onCopy={copy} feedbackKey="curl" />
                }
              />
              {curlResult.error ? (
                <p className="p-4 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {curlResult.error}
                </p>
              ) : (
                <pre className="max-h-[26rem] overflow-auto bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
                  {curlResult.code || "Converted code appears here."}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Format / Minify Tab */}
      {activeTab === "format" && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(["sql", "html", "css", "javascript"] as FormatLang[]).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={fmtLang === l}
                onClick={() => {
                  setFmtLang(l);
                  setFmtInput(FORMAT_SAMPLES[l]);
                }}
                className={`neo-button px-3 py-1.5 text-xs font-bold uppercase ${
                  fmtLang === l
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                }`}
              >
                {l}
              </button>
            ))}
            <span className="mx-1 h-5 w-px bg-black/25 dark:bg-white/25" />
            {(["beautify", "minify"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={fmtMode === m}
                onClick={() => setFmtMode(m)}
                className={`neo-button px-3 py-1.5 text-xs font-bold capitalize ${
                  fmtMode === m
                    ? "bg-[var(--text-main)] text-[var(--bg-panel)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                }`}
              >
                {m}
              </button>
            ))}
            <span className="ml-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1 text-xs font-bold tabular-nums">
              {formatBytesCompact(fmtStats.inBytes)} → {formatBytesCompact(fmtStats.outBytes)} (
              {fmtStats.diff >= 0 ? `saved ${fmtStats.pct}%` : `+${Math.abs(fmtStats.pct)}%`})
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="neo-panel overflow-hidden">
              <PanelHeader title="Source code" subtitle={formatBytesCompact(fmtStats.inBytes)} />
              <label htmlFor="fmt-input" className="sr-only">
                Source code to format or minify
              </label>
              <textarea
                id="fmt-input"
                rows={14}
                spellCheck={false}
                value={fmtInput}
                onChange={(e) => setFmtInput(e.target.value)}
                className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)] focus:outline-none"
              />
            </div>

            <div className="neo-panel overflow-hidden">
              <PanelHeader
                title={fmtMode === "beautify" ? "Beautified output" : "Minified output"}
                subtitle={formatBytesCompact(fmtStats.outBytes)}
                actions={
                  <CopyButton text={fmtOutput} copiedKey={copiedKey} onCopy={copy} feedbackKey="fmt" />
                }
              />
              <pre className="max-h-[26rem] overflow-auto whitespace-pre-wrap break-all bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
                {fmtOutput}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* .gitignore Builder Tab */}
      {activeTab === "gitignore" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="neo-panel p-4 lg:col-span-1">
            <h2 className="mb-3 text-xs font-bold">Select templates ({selectedIgnores.length})</h2>
            <div className="flex flex-wrap gap-2">
              {GITIGNORE_TEMPLATES.map((tpl) => {
                const active = selectedIgnores.includes(tpl.id);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleIgnore(tpl.id)}
                    className={`neo-button px-2.5 py-1.5 text-xs font-bold ${
                      active
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                    }`}
                  >
                    {tpl.label}
                  </button>
                );
              })}
            </div>
            <label className="mt-4 flex flex-col gap-1 text-xs font-bold">
              <span>Custom entries (optional)</span>
              <textarea
                rows={4}
                spellCheck={false}
                value={customIgnore}
                onChange={(e) => setCustomIgnore(e.target.value)}
                placeholder="*.local\nsecrets/"
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-2 font-mono text-xs"
              />
            </label>
          </div>

          <div className="neo-panel overflow-hidden lg:col-span-2">
            <PanelHeader
              title="Combined .gitignore"
              subtitle={`${selectedIgnores.length} stack(s)`}
              actions={
                <>
                  <CopyButton
                    text={gitignoreText}
                    copiedKey={copiedKey}
                    onCopy={copy}
                    feedbackKey="gitignore"
                  />
                  <button
                    type="button"
                    disabled={!gitignoreText.trim()}
                    onClick={() =>
                      triggerBlobDownload(
                        new Blob([gitignoreText], { type: "text/plain;charset=utf-8" }),
                        ".gitignore"
                      )
                    }
                    className="neo-button inline-flex items-center gap-1.5 bg-[var(--color-accent)] px-3 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]"
                  >
                    <ToolIcon name="Download" size={13} />
                    <span>Download .gitignore</span>
                  </button>
                </>
              }
            />
            <pre className="max-h-[30rem] overflow-auto bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)]">
              {gitignoreText || "# Select one or more templates on the left."}
            </pre>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}

export default function CodeFormatterClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading Code Formatter...</div>}>
      <CodeFormatterInner />
    </Suspense>
  );
}
