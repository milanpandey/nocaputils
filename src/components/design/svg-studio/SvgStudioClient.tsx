"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import {
  buildCssSvgDataUri,
  DEFAULT_OPTIMIZE_OPTIONS,
  inspectSvg,
  optimizeSvg,
  rasterizeSvg,
  SAMPLE_SVG,
  sanitizeSvg,
  utf8Bytes,
  type SvgOptimizeOptions,
} from "./svgHelpers";

type Backdrop = "checker" | "light" | "dark";

const HOW_IT_WORKS = [
  "Drop or paste any SVG to preview it safely through DOMPurify with checkered, light, or dark backdrops.",
  "Audit structure and security risks including <script> tags, inline event handlers, <foreignObject>, and external http(s) references.",
  "Strip XML prologs, comments, metadata, editor namespaces (inkscape/sodipodi/sketch), collapse whitespace, and round numeric path precision.",
  "Rasterize the sanitized vector onto HTML5 Canvas at 1×, 2×, 4×, or custom pixel dimensions and export PNG, WebP, or a CSS data URI.",
];

const FAQS = [
  {
    question: "Why sanitize SVGs before previewing or rasterizing?",
    answer:
      "SVGs are XML documents that can contain executable <script> tags and inline on* event handlers. This studio runs every preview through DOMPurify with strict SVG profiles before rendering.",
  },
  {
    question: "Does the optimizer alter how my vector looks?",
    answer:
      "Stripping comments, metadata, and editor namespaces is lossless. Rounding decimals to 2–3 places keeps visual geometry nearly identical while dramatically shrinking path data.",
  },
  {
    question: "Are my SVG files uploaded anywhere?",
    answer:
      "No. Inspection, optimization, DOMPurify sanitization, and Canvas rasterization execute 100% locally in your browser memory.",
  },
];

export default function SvgStudioClient() {
  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceSvg, setSourceSvg] = useState(SAMPLE_SVG);
  const [fileName, setFileName] = useState("sample-badge.svg");
  const [opts, setOpts] = useState<SvgOptimizeOptions>(DEFAULT_OPTIMIZE_OPTIONS);
  const [backdrop, setBackdrop] = useState<Backdrop>("checker");
  const [scale, setScale] = useState<1 | 2 | 4 | "custom">(2);
  const [customWidth, setCustomWidth] = useState(512);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Ready — inspect, optimize, or rasterize SVG");

  const inspection = useMemo(() => inspectSvg(sourceSvg), [sourceSvg]);
  const sanitized = useMemo(() => sanitizeSvg(sourceSvg), [sourceSvg]);
  const optimized = useMemo(() => optimizeSvg(sanitized || sourceSvg, opts), [sanitized, sourceSvg, opts]);
  const optimizedBytes = useMemo(() => utf8Bytes(optimized), [optimized]);
  const savingsBytes = Math.max(0, inspection.originalBytes - optimizedBytes);
  const savingsPct =
    inspection.originalBytes > 0
      ? ((inspection.originalBytes - optimizedBytes) / inspection.originalBytes) * 100
      : 0;
  const dataUri = useMemo(() => buildCssSvgDataUri(optimized), [optimized]);

  const targetWidth =
    scale === "custom" ? Math.max(16, customWidth) : Math.max(16, inspection.width * scale);
  const targetHeight = Math.max(
    16,
    Math.round(targetWidth * (inspection.height / Math.max(1, inspection.width)))
  );

  const loadFile = useCallback(async (file: File) => {
    const text = await file.text();
    setSourceSvg(text);
    setFileName(file.name || "vector.svg");
    setStatusMessage(`Loaded ${file.name} (${formatFileSize(file.size)})`);
  }, []);

  useHandoffFiles((staged) => {
    if (staged[0]) void loadFile(staged[0]);
  });

  const copyText = useCallback((val: string, key: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setStatusMessage(`Copied ${label}`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    }
  }, []);

  const handleDownloadSvg = useCallback(() => {
    const base = fileName.replace(/\.svg$/i, "");
    const blob = new Blob([optimized], { type: "image/svg+xml;charset=utf-8" });
    triggerBlobDownload(blob, `${base}.min.svg`);
    setStatusMessage(`Downloaded ${base}.min.svg (${formatFileSize(optimizedBytes)})`);
  }, [fileName, optimized, optimizedBytes]);

  const handleRasterExport = useCallback(
    async (format: "image/png" | "image/webp") => {
      if (!inspection.valid) return;
      setBusy(true);
      try {
        const blob = await rasterizeSvg(sanitized, targetWidth, targetHeight, format);
        const ext = format === "image/png" ? "png" : "webp";
        const base = fileName.replace(/\.svg$/i, "");
        triggerBlobDownload(blob, `${base}-${targetWidth}x${targetHeight}.${ext}`);
        setStatusMessage(
          `Exported ${ext.toUpperCase()} (${targetWidth}×${targetHeight}, ${formatFileSize(blob.size)})`
        );
      } catch (err) {
        setStatusMessage(err instanceof Error ? err.message : "Raster export failed");
      } finally {
        setBusy(false);
      }
    },
    [inspection.valid, sanitized, targetWidth, targetHeight, fileName]
  );

  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(
        async (files) => {
          if (files[0]) await loadFile(files[0]);
        },
        { description: "Load an SVG file (utf8 or base64) to audit, optimize, and rasterize." }
      ),
      {
        name: "optimize_svg",
        description: "Optimize and security-audit the currently loaded SVG and return metrics.",
        execute: () =>
          JSON.stringify({
            valid: inspection.valid,
            originalBytes: inspection.originalBytes,
            optimizedBytes,
            savingsPercent: Number(savingsPct.toFixed(1)),
            findings: inspection.findings,
            optimizedSvg: optimized,
          }),
      },
    ],
    [loadFile, inspection, optimizedBytes, savingsPct, optimized]
  );

  useWebMCP(webMcpTools);

  const backdropStyle: React.CSSProperties =
    backdrop === "light"
      ? { backgroundColor: "#FFFFFF" }
      : backdrop === "dark"
        ? { backgroundColor: "#111827" }
        : {
            backgroundColor: "#F5F3ED",
            backgroundImage:
              "linear-gradient(45deg, #dcd7ca 25%, transparent 25%), linear-gradient(-45deg, #dcd7ca 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #dcd7ca 75%), linear-gradient(-45deg, transparent 75%, #dcd7ca 75%)",
            backgroundSize: "16px 16px",
            backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
          };

  return (
    <ToolPageShell
      toolId="svg-studio"
      statusText={statusMessage}
      toolState={busy ? "processing" : inspection.valid ? "ready" : "error"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            setSourceSvg(SAMPLE_SVG);
            setFileName("sample-badge.svg");
            setStatusMessage("Loaded bloated sample SVG with Inkscape metadata");
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      {/* Top Drop + Source Stats */}
      <div
        data-drag-active={isDragging ? "true" : "false"}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void loadFile(f);
        }}
        className="neo-dropzone flex flex-wrap items-center justify-between gap-3 px-4 py-3"
      >
        <div className="flex items-center gap-3 text-sm font-bold">
          <UploadIconButton
            size="sm"
            onClick={() => svgInputRef.current?.click()}
            ariaLabel="Open SVG file"
          />
          <span>Drop an SVG file here, paste XML below, or pick from disk</span>
        </div>
        <label className="neo-button cursor-pointer bg-[var(--color-accent)] px-3.5 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]">
          Open SVG
          <input
            ref={svgInputRef}
            type="file"
            accept=".svg,image/svg+xml"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadFile(f);
              e.target.value = "";
            }}
          />
        </label>
      </div>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Safe Preview + Security Inspector */}
        <div className="space-y-4 lg:col-span-6">
          <div className="neo-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-[var(--text-main)]">
                Safe DOMPurify preview
              </h2>
              <div className="flex gap-1">
                {(["checker", "light", "dark"] as Backdrop[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={backdrop === b}
                    onClick={() => setBackdrop(b)}
                    className={`border-2 border-[var(--border-main)] px-2.5 py-1 text-xs font-bold capitalize ${
                      backdrop === b
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="mt-3 flex h-64 items-center justify-center overflow-auto border-[3px] border-[var(--border-main)] p-4 [&_svg]:max-h-full [&_svg]:max-w-full"
              style={backdropStyle}
              dangerouslySetInnerHTML={{
                __html: inspection.valid ? sanitized : "",
              }}
            />

            {!inspection.valid && (
              <p className="mt-2 text-xs font-bold text-[#991b1b]">{inspection.error}</p>
            )}

            {/* Structure Stats */}
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {[
                { label: "Dimensions", val: `${inspection.width}×${inspection.height}` },
                { label: "viewBox", val: inspection.viewBox },
                { label: "Elements", val: String(inspection.elementCount) },
                { label: "Paths", val: String(inspection.pathCount) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1.5"
                >
                  <p className="text-[10px] font-bold text-[var(--text-soft)]">{stat.label}</p>
                  <p className="truncate font-mono text-xs font-black tabular-nums text-[var(--text-main)]">
                    {stat.val}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Security Inspector */}
          <div className="neo-panel p-4">
            <h2 className="flex items-center gap-2 text-sm font-black text-[var(--text-main)]">
              <ToolIcon name="ShieldCheck" size={16} />
              <span>Security & structure audit</span>
            </h2>
            {inspection.findings.length === 0 ? (
              <p className="mt-2 border-2 border-[var(--border-main)] bg-[#dcfce7] px-3 py-2 text-xs font-bold text-[#14532d]">
                No scripts, inline event handlers, foreignObject tags, or external URLs detected.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {inspection.findings.map((f, i) => (
                  <li
                    key={i}
                    className={`border-2 border-[var(--border-main)] px-3 py-2 text-xs ${
                      f.severity === "high"
                        ? "bg-[#fee2e2] text-[#7f1d1d]"
                        : "bg-[#fef9c3] text-[#713f12]"
                    }`}
                  >
                    <p className="font-black">
                      [{f.severity.toUpperCase()}] {f.rule}
                    </p>
                    <p className="mt-0.5 font-medium">{f.detail}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Rasterizer */}
          <div className="neo-panel p-4">
            <h2 className="text-sm font-black text-[var(--text-main)]">
              Canvas rasterizer & CSS data URI
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {([1, 2, 4, "custom"] as const).map((s) => (
                <button
                  key={String(s)}
                  type="button"
                  aria-pressed={scale === s}
                  onClick={() => setScale(s)}
                  className={`border-2 border-[var(--border-main)] px-3 py-1.5 text-xs font-bold ${
                    scale === s
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  {s === "custom" ? "Custom px" : `${s}×`}
                </button>
              ))}
              {scale === "custom" && (
                <label className="flex items-center gap-1.5 text-xs font-bold">
                  <span>W:</span>
                  <input
                    type="number"
                    min={16}
                    max={4096}
                    value={customWidth}
                    onChange={(e) => setCustomWidth(Number(e.target.value))}
                    className="h-8 w-20 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs tabular-nums"
                  />
                </label>
              )}
              <span className="font-mono text-xs font-bold text-[var(--text-soft)] tabular-nums">
                Output: {targetWidth}×{targetHeight}px
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !inspection.valid}
                onClick={() => void handleRasterExport("image/png")}
                className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Download" size={13} />
                <span>Export PNG</span>
              </button>
              <button
                type="button"
                disabled={busy || !inspection.valid}
                onClick={() => void handleRasterExport("image/webp")}
                className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="Download" size={13} />
                <span>Export WebP</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(dataUri, "data-uri", "CSS data URI")}
                className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name={copiedKey === "data-uri" ? "Check" : "Copy"} size={13} />
                <span>Copy CSS data URI</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Source Editor + Optimizer Controls + Output */}
        <div className="space-y-4 lg:col-span-6">
          {/* Byte Savings Banner */}
          <div className="neo-panel grid grid-cols-3 gap-2 p-4 text-center">
            <div>
              <p className="text-[11px] font-bold text-[var(--text-soft)]">Original</p>
              <p className="font-mono text-lg font-black tabular-nums text-[var(--text-main)]">
                {inspection.originalBytes} B
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-[var(--text-soft)]">Optimized</p>
              <p className="font-mono text-lg font-black tabular-nums text-[var(--text-main)]">
                {optimizedBytes} B
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-[var(--text-soft)]">Savings</p>
              <p className="font-mono text-lg font-black tabular-nums text-[#15803d]">
                {savingsPct.toFixed(1)}% ({savingsBytes} B)
              </p>
            </div>
          </div>

          {/* Optimizer Options */}
          <div className="neo-panel p-4">
            <h2 className="text-sm font-black text-[var(--text-main)]">Optimizer options</h2>
            <div className="mt-3 grid grid-cols-1 gap-2 text-xs font-semibold sm:grid-cols-2">
              {(
                [
                  ["stripXmlProlog", "Strip XML prolog & DOCTYPE"],
                  ["stripComments", "Strip XML comments"],
                  ["stripMetadata", "Strip <metadata>, <title>, <desc>"],
                  ["stripEditorNamespaces", "Strip inkscape/sodipodi/sketch ns"],
                  ["collapseWhitespace", "Collapse whitespace"],
                  ["roundDecimals", "Round numeric path precision"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={opts[key]}
                    onChange={(e) => setOpts((prev) => ({ ...prev, [key]: e.target.checked }))}
                    className="h-4 w-4 accent-[var(--color-ink)]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            {opts.roundDecimals && (
              <div className="mt-3 flex items-center gap-3 text-xs font-bold">
                <label htmlFor="svg-decimals">Decimal precision:</label>
                <input
                  id="svg-decimals"
                  type="range"
                  min={1}
                  max={4}
                  value={opts.decimals}
                  onChange={(e) => setOpts((prev) => ({ ...prev, decimals: Number(e.target.value) }))}
                  className="w-28 accent-[var(--color-ink)]"
                />
                <span className="font-mono tabular-nums">{opts.decimals}</span>
              </div>
            )}
          </div>

          {/* Source XML */}
          <div className="neo-panel p-4">
            <label htmlFor="svg-source" className="text-xs font-bold text-[var(--text-main)]">
              Input SVG XML
            </label>
            <textarea
              id="svg-source"
              value={sourceSvg}
              onChange={(e) => setSourceSvg(e.target.value)}
              spellCheck={false}
              rows={8}
              className="mt-1.5 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-2.5 font-mono text-xs leading-5 text-[var(--text-main)]"
            />
          </div>

          {/* Optimized Output */}
          <div className="neo-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-[var(--text-main)]">Optimized SVG output</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => copyText(optimized, "opt-svg", "optimized SVG")}
                  className="inline-flex h-8 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name={copiedKey === "opt-svg" ? "Check" : "Copy"} size={12} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="neo-button inline-flex h-8 items-center gap-1.5 bg-[var(--color-accent)] px-2.5 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="Download" size={12} />
                  <span>Download .svg</span>
                </button>
              </div>
            </div>
            <pre className="mt-2 max-h-48 overflow-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-2.5 font-mono text-[11px] leading-5 whitespace-pre-wrap break-all text-[var(--text-main)]">
              {optimized}
            </pre>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
}
