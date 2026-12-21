"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { triggerBlobDownload } from "@/lib/download";
import {
  CopyButton,
  PanelHeader,
  useCopyFeedback,
} from "@/components/developer/_shared/DeveloperUI";
import {
  CODE_THEMES,
  SAMPLE_SNIPPETS,
  parseHighlightedLines,
  renderCodeToPngBlob,
  renderCodeToSvg,
  tokenColor,
  tokenizeLine,
  type CodeLang,
  type ThemeId,
  type WindowChrome,
} from "./codeThemeHelpers";

const LANG_OPTIONS: { id: CodeLang; label: string }[] = [
  { id: "typescript", label: "JS / TypeScript" },
  { id: "python", label: "Python" },
  { id: "go", label: "Go" },
  { id: "rust", label: "Rust" },
  { id: "sql", label: "SQL" },
  { id: "json", label: "JSON" },
  { id: "html", label: "HTML / CSS" },
  { id: "bash", label: "Bash" },
];

const HOW_IT_WORKS = [
  "Paste your code snippet or choose a language preset to load a clean example.",
  "Pick one of six high-contrast themes, window chrome style (macOS, minimal, or none), filename title, padding, font size, and line numbers.",
  "Highlight specific lines using comma-separated ranges such as 2,4-6 to call attention to key logic.",
  "Export a crisp 2x Retina PNG rendered directly onto HTML5 Canvas or a lossless vector SVG — zero server rendering.",
];

const FAQS = [
  {
    question: "How is the PNG rendered without external libraries or a backend?",
    answer:
      "Every token, window frame, shadow, and line highlight is drawn natively onto an offscreen HTML5 Canvas at 2x scale, producing sharp images ready for slides, docs, and social posts.",
  },
  {
    question: "Can I edit the exported SVG in Figma or Illustrator?",
    answer:
      "Yes. The SVG export emits pure vector rectangles, text nodes, and tspan color runs with zero rasterized bitmaps.",
  },
  {
    question: "Does syntax highlighting download any grammars?",
    answer:
      "No. The built-in lightweight tokenizer supports JS/TS, Python, Go, Rust, SQL, JSON, HTML/CSS, and Bash with zero network requests.",
  },
];

function CodeToImageInner() {
  const [lang, setLang] = useState<CodeLang>("typescript");
  const [code, setCode] = useState(SAMPLE_SNIPPETS.typescript.code);
  const [filename, setFilename] = useState(SAMPLE_SNIPPETS.typescript.filename);
  const [themeId, setThemeId] = useState<ThemeId>("dark-brutal");
  const [chrome, setChrome] = useState<WindowChrome>("macos");
  const [lineNumbers, setLineNumbers] = useState(true);
  const [highlightSpec, setHighlightSpec] = useState("2,4");
  const [padding, setPadding] = useState(36);
  const [fontSize, setFontSize] = useState(14);
  const [exportStatus, setExportStatus] = useState<string>("Ready to export 2x PNG or SVG");

  const { copiedKey, copy } = useCopyFeedback();

  useHandoffFiles((files) => {
    const f = files[0];
    if (!f) return;
    void f.text().then((text) => {
      setCode(text);
      setFilename(f.name);
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      const langMap: Record<string, CodeLang> = {
        ts: "typescript",
        tsx: "typescript",
        js: "typescript",
        jsx: "typescript",
        mjs: "typescript",
        py: "python",
        go: "go",
        rs: "rust",
        sql: "sql",
        json: "json",
        html: "html",
        css: "html",
        sh: "bash",
        bash: "bash",
      };
      if (langMap[ext]) setLang(langMap[ext]);
    });
  });
  const theme = CODE_THEMES[themeId];
  const highlighted = useMemo(() => parseHighlightedLines(highlightSpec), [highlightSpec]);
  const lines = useMemo(() => code.replace(/\t/g, "  ").split("\n"), [code]);

  const renderOpts = useMemo(
    () => ({
      code,
      lang,
      theme,
      chrome,
      filename,
      lineNumbers,
      highlightSpec,
      padding,
      fontSize,
    }),
    [code, lang, theme, chrome, filename, lineNumbers, highlightSpec, padding, fontSize]
  );

  const svgString = useMemo(() => renderCodeToSvg(renderOpts), [renderOpts]);

  const handleExportPng = useCallback(async () => {
    try {
      setExportStatus("Rendering 2x PNG...");
      const blob = await renderCodeToPngBlob(renderOpts, 2);
      const base = (filename.trim() || "snippet").replace(/[^a-zA-Z0-9_.-]/g, "_");
      triggerBlobDownload(blob, `${base}.png`);
      setExportStatus(`Exported ${base}.png (${Math.round(blob.size / 1024)} KB)`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : "PNG export failed.");
    }
  }, [renderOpts, filename]);

  const handleExportSvg = useCallback(() => {
    const base = (filename.trim() || "snippet").replace(/[^a-zA-Z0-9_.-]/g, "_");
    triggerBlobDownload(new Blob([svgString], { type: "image/svg+xml" }), `${base}.svg`);
    setExportStatus(`Exported ${base}.svg (${Math.round(svgString.length / 1024)} KB)`);
  }, [svgString, filename]);

  const mcpTools = useMemo(
    () => [
      {
        name: "set_code_snippet",
        description: "Set the code snippet, language, theme, and optional highlight lines for rendering.",
        inputSchema: {
          type: "object",
          properties: {
            code: { type: "string" },
            lang: { type: "string", enum: LANG_OPTIONS.map((l) => l.id) },
            theme: { type: "string", enum: Object.keys(CODE_THEMES) },
            filename: { type: "string" },
            highlightLines: { type: "string" },
          },
          required: ["code"],
        },
        execute: (args: Record<string, unknown>) => {
          setCode(String(args.code ?? ""));
          if (args.lang && LANG_OPTIONS.some((l) => l.id === args.lang)) {
            setLang(args.lang as CodeLang);
          }
          if (args.theme && String(args.theme) in CODE_THEMES) {
            setThemeId(args.theme as ThemeId);
          }
          if (typeof args.filename === "string") setFilename(args.filename);
          if (typeof args.highlightLines === "string") setHighlightSpec(args.highlightLines);
          return "Updated code snippet preview.";
        },
      },
    ],
    []
  );
  useWebMCP(mcpTools);

  return (
    <ToolPageShell
      toolId="code-to-image"
      statusText={`${lines.length} lines · ${theme.name} · ${exportStatus}`}
      toolState="ready"
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <>
          <button
            type="button"
            onClick={() => {
              const sample = SAMPLE_SNIPPETS[lang];
              setCode(sample.code);
              setFilename(sample.filename);
              setHighlightSpec("2,4");
              setExportStatus(`Loaded ${sample.filename} sample`);
            }}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)]"
          >
            <ToolIcon name="Sparkles" size={14} />
            <span>Try sample</span>
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)]"
          >
            <ToolIcon name="Download" size={14} />
            <span>Export SVG</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportPng()}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
          >
            <ToolIcon name="ImageIcon" size={14} />
            <span>Export 2x PNG</span>
          </button>
        </>
      }
    >
      {/* Controls bar */}
      <div className="neo-panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs font-bold">
          <span>Language</span>
          <select
            value={lang}
            onChange={(e) => {
              const nextLang = e.target.value as CodeLang;
              setLang(nextLang);
              setFilename(SAMPLE_SNIPPETS[nextLang].filename);
            }}
            className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-semibold"
          >
            {LANG_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-bold">
          <span>Theme</span>
          <select
            value={themeId}
            onChange={(e) => setThemeId(e.target.value as ThemeId)}
            className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-semibold"
          >
            {Object.values(CODE_THEMES).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-bold">
          <span>Window chrome</span>
          <select
            value={chrome}
            onChange={(e) => setChrome(e.target.value as WindowChrome)}
            className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="macos">macOS dots</option>
            <option value="minimal">Minimal bar</option>
            <option value="none">None</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-bold">
          <span>Filename title</span>
          <input
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            placeholder="index.ts"
            className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-bold">
          <span>Highlight lines (e.g. 2,4-6)</span>
          <input
            type="text"
            value={highlightSpec}
            onChange={(e) => setHighlightSpec(e.target.value)}
            placeholder="2,4-6"
            className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-bold">
          <span className="flex justify-between tabular-nums">
            <span>Padding</span>
            <span>{padding}px</span>
          </span>
          <input
            type="range"
            min={12}
            max={72}
            step={4}
            value={padding}
            onChange={(e) => setPadding(Number(e.target.value))}
            className="accent-black dark:accent-yellow-300"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-bold">
          <span className="flex justify-between tabular-nums">
            <span>Font size</span>
            <span>{fontSize}px</span>
          </span>
          <input
            type="range"
            min={11}
            max={22}
            step={1}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="accent-black dark:accent-yellow-300"
          />
        </label>

        <label className="flex items-center gap-2 self-end pb-1.5 text-xs font-bold">
          <input
            type="checkbox"
            checked={lineNumbers}
            onChange={(e) => setLineNumbers(e.target.checked)}
            className="h-4 w-4 accent-black dark:accent-yellow-300"
          />
          <span>Show line numbers</span>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Source Editor */}
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title="Code editor"
            subtitle={`${lines.length} lines`}
            actions={
              <CopyButton text={svgString} label="Copy SVG" copiedKey={copiedKey} onCopy={copy} feedbackKey="svg" />
            }
          />
          <label htmlFor="code-to-image-input" className="sr-only">
            Code input
          </label>
          <textarea
            id="code-to-image-input"
            rows={15}
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="block w-full resize-y bg-[var(--bg-panel)] p-4 font-mono text-xs leading-6 text-[var(--text-main)] focus:outline-none"
          />
        </div>

        {/* Live Preview */}
        <div className="neo-panel overflow-hidden">
          <PanelHeader title="Live preview" subtitle="Exports at 2x resolution" />
          <div
            className="flex min-h-[20rem] items-center justify-center overflow-auto"
            style={{ backgroundColor: theme.backdrop, padding }}
          >
            <div
              className="w-full min-w-[20rem] overflow-hidden"
              style={{
                backgroundColor: theme.surface,
                border: `3px solid ${theme.border}`,
                boxShadow: "6px 6px 0 0 rgba(0,0,0,0.45)",
              }}
            >
              {chrome !== "none" && (
                <div
                  className="relative flex h-10 items-center px-4"
                  style={{ borderBottom: `1px solid ${theme.muted}55` }}
                >
                  {chrome === "macos" && (
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full bg-[#ff5f56]" />
                      <span className="h-3 w-3 rounded-full bg-[#ffbd2e]" />
                      <span className="h-3 w-3 rounded-full bg-[#27c93f]" />
                    </div>
                  )}
                  {filename.trim() && (
                    <span
                      className="pointer-events-none absolute inset-x-0 text-center font-mono text-xs font-semibold"
                      style={{ color: theme.muted }}
                    >
                      {filename}
                    </span>
                  )}
                </div>
              )}
              <div className="overflow-x-auto py-4 font-mono" style={{ fontSize, lineHeight: 1.62 }}>
                {lines.map((line, idx) => {
                  const lineNum = idx + 1;
                  const isHl = highlighted.has(lineNum);
                  return (
                    <div
                      key={idx}
                      className="flex whitespace-pre px-5"
                      style={{
                        backgroundColor: isHl ? theme.highlightBg : "transparent",
                        borderLeft: isHl ? `4px solid ${theme.highlightBar}` : "4px solid transparent",
                      }}
                    >
                      {lineNumbers && (
                        <span
                          className="mr-4 inline-block w-7 shrink-0 select-none text-right tabular-nums"
                          style={{ color: theme.muted, fontSize: Math.max(10, fontSize - 1) }}
                        >
                          {lineNum}
                        </span>
                      )}
                      <span>
                        {line.length === 0
                          ? " "
                          : tokenizeLine(line, lang).map((tok, tIdx) => (
                              <span key={tIdx} style={{ color: tokenColor(tok.kind, theme) }}>
                                {tok.text}
                              </span>
                            ))}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
}

export default function CodeToImageClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading Code to Image Studio...</div>}>
      <CodeToImageInner />
    </Suspense>
  );
}
