"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import { withPdfDocument } from "@/lib/pdfWorker";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";

interface PageResult {
  pageNumber: number;
  text: string;
  confidence: number;
}

type OutputFormat = "text" | "markdown";

function formatAsMarkdown(pages: PageResult[]): string {
  return pages
    .map((p) => {
      const cleaned = p.text
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .join("\n")
        .trim();
      if (pages.length > 1) {
        return `## Page ${p.pageNumber}\n\n${cleaned}`;
      }
      return cleaned;
    })
    .join("\n\n---\n\n");
}

function formatOcrError(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  if (typeof err === "string" && err.trim()) {
    return err.trim();
  }
  if (err && typeof err === "object" && "message" in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim()) {
      return msg.trim();
    }
  }
  return "OCR failed to initialize or read the file. Check that the image or PDF is readable and unencrypted, and check the browser console for details.";
}

function drawSampleReceiptCanvas(): Promise<File> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reject(new Error("Canvas 2D context unavailable."));
      return;
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

    ctx.fillStyle = "#111111";
    ctx.font = "bold 44px sans-serif";
    ctx.fillText("NORTHSIDE HARDWARE CO.", 80, 120);

    ctx.font = "28px monospace";
    ctx.fillText("Receipt #INV-2026-0418", 80, 190);
    ctx.fillText("Date: December 19, 2026", 80, 238);
    ctx.fillText("--------------------------------------", 80, 286);
    ctx.fillText("2x Hex Bolt Pack M8        $18.50", 80, 336);
    ctx.fillText("1x Torque Wrench 3/8 in    $64.00", 80, 384);
    ctx.fillText("1x Safety Glasses          $12.00", 80, 432);
    ctx.fillText("--------------------------------------", 80, 476);
    ctx.font = "bold 32px monospace";
    ctx.fillText("TOTAL DUE:                 $94.50", 80, 526);

    canvas.toBlob((blob) => {
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) reject(new Error("Failed to encode sample image."));
      else resolve(new File([blob], "sample-receipt.png", { type: "image/png" }));
    }, "image/png");
  });
}

const HOW_IT_WORKS = [
  "Drop, browse, or paste (Cmd/Ctrl+V) a PNG, JPG, WebP, or BMP image, or load a multi-page scanned PDF.",
  "PDF pages are rasterized locally at 2x resolution via pdfjs-dist so small body text and tables stay sharp.",
  "Tesseract.js WASM runs in the self-hosted browser worker (/workers/tesseract/) to recognize text and report per-page confidence.",
  "Edit the extracted text or Markdown directly, copy it to your clipboard, or export as .txt or .md.",
];

const FAQS = [
  {
    question: "Are my images or scanned PDFs ever uploaded?",
    answer:
      "No. All rasterization and OCR inference execute inside your browser's local WebAssembly worker. Zero document pixels leave your machine.",
  },
  {
    question: "Why does the first run download a language model?",
    answer:
      "While the Tesseract worker and WASM binaries are self-hosted on nocaputils, the English traineddata model is fetched once by Tesseract and cached by your browser so subsequent offline scans run instantly.",
  },
  {
    question: "Can I scan screenshots directly from my clipboard?",
    answer:
      "Yes. Press Cmd+V (macOS) or Ctrl+V (Windows/Linux) anywhere on this page after copying an image or screenshot.",
  },
];

export default function OcrScannerClient() {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [progressLabel, setProgressLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [pages, setPages] = useState<PageResult[]>([]);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>("text");
  const [editedText, setEditedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusText, setStatusText] = useState("Ready · Drop an image/PDF or press Cmd/Ctrl+V to paste");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cleanupPreview = useCallback((url: string | null) => {
    if (url) URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    return () => {
      cleanupPreview(previewUrl);
    };
  }, [cleanupPreview, previewUrl]);

  const handleFiles = useCallback(
    (incoming: File[]) => {
      const f = incoming[0];
      if (!f) return;
      const isPdf = f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
      const isImage =
        f.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name);
      if (!isPdf && !isImage) {
        setError("Unsupported file type. Upload PNG, JPG, WebP, BMP, or PDF.");
        return;
      }

      setFile(f);
      setError(null);
      setPages([]);
      setEditedText("");
      setProgressPct(0);
      setProgressLabel("");
      setPreviewUrl((prev) => {
        cleanupPreview(prev);
        return isImage ? URL.createObjectURL(f) : null;
      });
      setStatusText(`Loaded ${f.name} (${formatFileSize(f.size)}) — click Scan text to run local OCR`);
    },
    [cleanupPreview]
  );

  useHandoffFiles((handed) => {
    handleFiles(handed);
  });

  // Clipboard paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            const pasted = new File([blob], `pasted-${Date.now()}.png`, { type: blob.type });
            handleFiles([pasted]);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFiles]);

  const runOcr = useCallback(
    async (targetFile?: File) => {
      const active = targetFile ?? file;
      if (!active) {
        setError("Select or paste an image or PDF first.");
        return;
      }

      setIsScanning(true);
      setError(null);
      setPages([]);
      setEditedText("");
      setProgressPct(5);
      setProgressLabel("Starting self-hosted Tesseract WASM worker...");
      setStatusText(`Initializing local OCR engine for ${active.name}...`);

      try {
        const { createWorker } = await import("tesseract.js");
        let workerReady = false;
        let rejectInit: ((err: Error) => void) | null = null;
        const initFailure = new Promise<never>((_, reject) => {
          rejectInit = reject;
        });

        const createWorkerPromise = createWorker("eng", 1, {
          workerPath: "/workers/tesseract/worker.min.js",
          corePath: "/workers/tesseract",
          workerBlobURL: false,
          errorHandler: (rawErr) => {
            const detail = formatOcrError(rawErr);
            if (!workerReady && rejectInit) {
              rejectInit(new Error(detail));
            }
          },
          logger: (m) => {
            if (m.status === "recognizing text" && typeof m.progress === "number") {
              setProgressPct(Math.max(10, Math.round(m.progress * 100)));
            } else if (m.status) {
              setProgressLabel(m.status);
            }
          },
        });

        const worker = await Promise.race([createWorkerPromise, initFailure]).catch(
          (err) => {
            createWorkerPromise.then((lateWorker) => lateWorker.terminate()).catch(() => {});
            throw err;
          }
        );
        workerReady = true;

        try {
          const isPdf =
            active.type === "application/pdf" || active.name.toLowerCase().endsWith(".pdf");
          const results: PageResult[] = [];

          if (isPdf) {
            const buf = await active.arrayBuffer();
            await withPdfDocument(buf, async (pdfDoc) => {
              const total = pdfDoc.numPages;
              for (let p = 1; p <= total; p++) {
                setProgressLabel(`Rasterizing and scanning page ${p} of ${total}...`);
                setStatusText(`Scanning PDF page ${p} of ${total} at 2x DPI...`);
                const page = await pdfDoc.getPage(p);
                const viewport = page.getViewport({ scale: 2 });
                const canvas = document.createElement("canvas");
                canvas.width = viewport.width;
                canvas.height = viewport.height;
                try {
                  const ctx = canvas.getContext("2d");
                  if (!ctx) throw new Error("Canvas context unavailable for PDF rendering.");
                  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
                  const ret = await worker.recognize(canvas);
                  results.push({
                    pageNumber: p,
                    text: (ret.data.text || "").trim(),
                    confidence: Number.isFinite(ret.data.confidence) ? Math.round(ret.data.confidence) : 0,
                  });
                  setProgressPct(Math.round((p / total) * 100));
                } finally {
                  canvas.width = 0;
                  canvas.height = 0;
                }
              }
            });
          } else {
            setProgressLabel(`Recognizing text in ${active.name}...`);
            setStatusText(`Scanning ${active.name} locally...`);
            const ret = await worker.recognize(active);
            results.push({
              pageNumber: 1,
              text: (ret.data.text || "").trim(),
              confidence: Number.isFinite(ret.data.confidence) ? Math.round(ret.data.confidence) : 0,
            });
            setProgressPct(100);
          }

          setPages(results);
          const combined =
            outputFormat === "markdown"
              ? formatAsMarkdown(results)
              : results.map((r) => (results.length > 1 ? `--- Page ${r.pageNumber} ---\n${r.text}` : r.text)).join("\n\n");
          setEditedText(combined);

          const avgConf =
            results.length > 0
              ? Math.round(results.reduce((s, r) => s + r.confidence, 0) / results.length)
              : 0;
          setStatusText(
            `OCR complete · ${results.length} page${results.length === 1 ? "" : "s"} · Avg confidence ${avgConf}% · ${combined.length} chars`
          );
        } finally {
          await worker.terminate();
        }
      } catch (err) {
        console.error("Offline OCR failed:", err);
        setError(formatOcrError(err));
        setStatusText("OCR failed — see notice above.");
      } finally {
        setIsScanning(false);
        setProgressLabel("");
      }
    },
    [file, outputFormat]
  );

  const handleFormatSwitch = useCallback(
    (fmt: OutputFormat) => {
      setOutputFormat(fmt);
      if (pages.length > 0) {
        const combined =
          fmt === "markdown"
            ? formatAsMarkdown(pages)
            : pages.map((r) => (pages.length > 1 ? `--- Page ${r.pageNumber} ---\n${r.text}` : r.text)).join("\n\n");
        setEditedText(combined);
      }
    },
    [pages]
  );

  const handleTrySample = useCallback(async () => {
    try {
      const sampleFile = await drawSampleReceiptCanvas();
      handleFiles([sampleFile]);
      await runOcr(sampleFile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate sample receipt.");
    }
  }, [handleFiles, runOcr]);

  const handleCopy = useCallback(async () => {
    if (!editedText) return;
    await navigator.clipboard.writeText(editedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [editedText]);

  const handleDownload = useCallback(
    (ext: "txt" | "md") => {
      if (!editedText) return;
      const base = file ? file.name.replace(/\.[^.]+$/, "") : "ocr-scan";
      triggerBlobDownload(
        new Blob([editedText], { type: ext === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8" }),
        `${base}.${ext}`
      );
    },
    [editedText, file]
  );

  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(handleFiles, {
        description: "Load an image (PNG, JPG, WebP, BMP) or PDF into the Offline OCR Scanner.",
      }),
      {
        name: "run_ocr_scan",
        description: "Run local Tesseract.js OCR on the currently loaded image or PDF.",
        execute: async () => {
          await runOcr();
          return editedText || "OCR completed.";
        },
      },
    ],
    [editedText, handleFiles, runOcr]
  );

  useWebMCP(webMcpTools);

  const avgConfidence =
    pages.length > 0
      ? Math.round(pages.reduce((sum, p) => sum + p.confidence, 0) / pages.length)
      : null;

  const toolState = isScanning ? "processing" : error ? "error" : pages.length > 0 ? "ready" : "idle";

  return (
    <ToolPageShell
      toolId="ocr-scanner"
      caveat="Privacy note: Tesseract's WASM worker runs 100% locally in your browser from self-hosted files, and your document pixels are never uploaded. On the very first scan, Tesseract downloads the English language model once if it is not already cached offline."
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={handleTrySample}
          disabled={isScanning}
          className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] disabled:opacity-50"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Input & Preview Column */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div
            data-drag-active={isDragging}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files.length > 0) handleFiles(Array.from(e.dataTransfer.files));
            }}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            role="button"
            tabIndex={0}
            aria-label="Drop or select image or PDF for OCR"
            className="neo-dropzone flex min-h-[200px] cursor-pointer flex-col items-center justify-center p-6 text-center"
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept="image/png,image/jpeg,image/webp,image/bmp,application/pdf,.pdf"
              onChange={(e) => {
                if (e.target.files?.length) handleFiles(Array.from(e.target.files));
              }}
            />
            <UploadIconButton as="span" className="mb-3" />
            <p className="text-base font-bold text-[var(--text-main)]">
              {file ? file.name : "Drop image or PDF, or paste screenshot"}
            </p>
            <p className="mt-1 text-xs text-[var(--text-soft)] tabular-nums">
              {file
                ? `${formatFileSize(file.size)} · Click to replace`
                : "PNG, JPG, WebP, BMP, PDF · Press Cmd/Ctrl+V to paste"}
            </p>
          </div>

          {previewUrl && (
            <div className="neo-panel p-3">
              <p className="mb-2 text-xs font-bold text-[var(--text-soft)]">Source preview</p>
              <img
                src={previewUrl}
                alt="Loaded OCR source preview"
                className="max-h-72 w-full border border-[var(--border-main)] object-contain bg-white"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => runOcr()}
            disabled={!file || isScanning}
            aria-busy={isScanning}
            className="neo-button inline-flex h-12 items-center justify-center gap-2 bg-[var(--color-accent)] px-6 text-sm font-black text-[var(--color-accent-ink)]"
          >
            <ToolIcon name="ScanText" size={16} />
            <span>{isScanning ? `Scanning... ${progressPct}%` : "Scan text locally"}</span>
          </button>

          {isScanning && (
            <div className="neo-panel p-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold tabular-nums">
                <span className="truncate">{progressLabel || "Processing..."}</span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-3 w-full overflow-hidden border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                <div
                  className="h-full origin-left bg-[var(--color-accent)] transition-transform duration-200"
                  style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, progressPct / 100))})` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-3 text-sm font-semibold">
              {error}
            </div>
          )}
        </div>

        {/* Output Column */}
        <div className="neo-panel flex flex-col gap-3 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[var(--text-main)]">Extracted text</h2>
              {avgConfidence !== null && (
                <span className="border-2 border-[var(--border-main)] bg-[var(--color-success)]/25 px-2 py-0.5 text-xs font-bold tabular-nums">
                  {avgConfidence}% confidence
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(["text", "markdown"] as OutputFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  aria-pressed={outputFormat === fmt}
                  onClick={() => handleFormatSwitch(fmt)}
                  className={`h-8 border-2 border-[var(--border-main)] px-2.5 text-xs font-bold ${
                    outputFormat === fmt
                      ? "bg-[var(--text-main)] text-[var(--bg-panel)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                  }`}
                >
                  {fmt === "text" ? "Plain text" : "Markdown"}
                </button>
              ))}
              <button
                type="button"
                onClick={handleCopy}
                disabled={!editedText}
                className="inline-flex h-8 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] disabled:opacity-40"
              >
                <ToolIcon name={copied ? "Check" : "Copy"} size={12} />
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload("txt")}
                disabled={!editedText}
                className="inline-flex h-8 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold hover:bg-[var(--bg-panel-muted)] disabled:opacity-40"
              >
                <ToolIcon name="Download" size={12} />
                <span>.txt</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownload("md")}
                disabled={!editedText}
                className="inline-flex h-8 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-xs font-bold hover:bg-[var(--bg-panel-muted)] disabled:opacity-40"
              >
                <ToolIcon name="Download" size={12} />
                <span>.md</span>
              </button>
            </div>
          </div>

          <textarea
            aria-label="Editable OCR output"
            rows={16}
            value={editedText}
            onChange={(e) => setEditedText(e.target.value)}
            placeholder="Recognized text will appear here after scanning. You can edit it freely before copying or downloading."
            className="w-full flex-1 border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-4 font-mono text-sm leading-6 text-[var(--text-main)]"
          />

          {pages.length > 1 && (
            <div className="flex flex-wrap gap-2 border-t border-black/15 pt-3 text-xs tabular-nums">
              {pages.map((p) => (
                <span key={p.pageNumber} className="border border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2 py-1 font-semibold">
                  Page {p.pageNumber}: {p.confidence}%
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </ToolPageShell>
  );
}
