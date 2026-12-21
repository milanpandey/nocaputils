"use client";

import { useState, useCallback, useRef, useMemo } from "react";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useTrackedObjectUrls } from "@/hooks/useTrackedObjectUrls";
import { formatFileSize } from "@/lib/formatters";
import { canvasToBytes, withPdfDocument } from "@/lib/pdfWorker";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";

const HOW_IT_WORKS = [
  "Drop or select an unencrypted PDF file to inspect its page count and original file size locally.",
  "Pick Low, Medium (Recommended), or High compression, or drag the power slider to preview the estimated output size.",
  "Click Compress PDF Now to re-render each page at the chosen DPI and JPEG quality and repackage it with pdf-lib.",
  "Compare original vs. compressed sizes, customize the output filename if desired, and download directly.",
];

const FAQS = [
  {
    question: "Does PDF compression upload my document anywhere?",
    answer:
      "No. Every page is rendered to an in-memory HTML5 canvas and rebuilt with pdf-lib right inside your browser. Zero bytes are uploaded.",
  },
  {
    question: "What happens to selectable text when I compress a PDF?",
    answer:
      "Because this compressor rasterizes each page to an optimized JPEG image to guarantee predictable size reduction, text becomes part of the page image. Choose Low or Medium presets to keep text crisp for reading and printing.",
  },
  {
    question: "Why won't my PDF load?",
    answer:
      "Password-protected or encrypted PDFs cannot be parsed in the browser without unlocking them first. Remove the password and try again.",
  },
];

export default function CompressPdfClient() {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [compressionLevel, setCompressionLevel] = useState<number>(50);

  const [resultStats, setResultStats] = useState<{
    originalBytes: number;
    compressedBytes: number;
    downloadUrl: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { replaceUrl, revokeUrl } = useTrackedObjectUrls();

  const [exportFileName, setExportFileName] = useState<string>("");

  const handleFileSelect = useCallback(async (selectedFile: File) => {
    if (selectedFile.type !== "application/pdf" && !selectedFile.name.toLowerCase().endsWith(".pdf")) {
      setError("Invalid file format. Please upload a valid PDF document (.pdf)");
      return;
    }

    revokeUrl("result");
    setFile(selectedFile);
    setExportFileName(selectedFile.name.replace(/\.pdf$/i, "") + "_compressed.pdf");
    setError(null);
    setResultStats(null);
    setIsProcessing(true);
    setStatusMsg("Analyzing PDF structure & page count...");

    try {
      const arrayBuffer = await selectedFile.arrayBuffer();
      const numPages = await withPdfDocument(arrayBuffer, async (pdf) => pdf.numPages);
      setPageCount(numPages);
      setStatusMsg("");
    } catch (err) {
      console.error("PDF read error:", err);
      setError("Failed to read PDF document. Please verify the file is unencrypted.");
    } finally {
      setIsProcessing(false);
    }
  }, [revokeUrl]);

  const estimateReductionPct = Math.round(20 + (compressionLevel / 100) * 55);
  const estimatedSizeBytes = file ? Math.round(file.size * (1 - estimateReductionPct / 100)) : 0;

  const compressPdf = useCallback(async () => {
    if (!file) return;

    revokeUrl("result");
    setIsProcessing(true);
    setError(null);
    setStatusMsg("Initializing PDF compression engine...");

    try {
      const { PDFDocument } = await import("pdf-lib");
      const arrayBuffer = await file.arrayBuffer();
      const compressedPdf = await PDFDocument.create();

      const scale = 1.6 - (compressionLevel / 100) * 0.7;
      const jpgQuality = 0.85 - (compressionLevel / 100) * 0.35;

      await withPdfDocument(arrayBuffer, async (pdfDoc) => {
        const totalPages = pdfDoc.numPages;

        for (let p = 1; p <= totalPages; p++) {
          setStatusMsg(`Compressing page ${p} of ${totalPages}...`);
          const page = await pdfDoc.getPage(p);
          const viewport = page.getViewport({ scale });

          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext("2d");

          if (ctx) {
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
            const jpgImageBytes = await canvasToBytes(canvas, "image/jpeg", jpgQuality);
            const embeddedJpg = await compressedPdf.embedJpg(jpgImageBytes);

            const newPage = compressedPdf.addPage([viewport.width / scale, viewport.height / scale]);
            newPage.drawImage(embeddedJpg, {
              x: 0,
              y: 0,
              width: viewport.width / scale,
              height: viewport.height / scale,
            });
          } else {
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      });

      setStatusMsg("Optimizing PDF structure & saving stream...");
      const pdfBytes = await compressedPdf.save();
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" });
      const downloadUrl = replaceUrl("result", URL.createObjectURL(blob));

      setResultStats({
        originalBytes: file.size,
        compressedBytes: blob.size,
        downloadUrl,
      });

      setStatusMsg("");
    } catch (err: unknown) {
      console.error("PDF compression error:", err);
      setError("Failed to compress PDF file. Please verify file integrity.");
    } finally {
      setIsProcessing(false);
    }
  }, [file, compressionLevel, replaceUrl, revokeUrl]);

  useHandoffFiles((files) => {
    if (files[0]) void handleFileSelect(files[0]);
  });

  // ── WebMCP Tool Registration ──────────────────────────────────────────────
  useWebMCP(useMemo(() => [
    {
      name: "load_pdf_by_base64",
      description: "Load a PDF directly using a base64-encoded string, without needing the native file picker dialog.",
      inputSchema: {
        type: "object" as const,
        properties: {
          filename: { type: "string", description: "Name of the PDF file ending in .pdf" },
          base64_data: { type: "string", description: "Base64-encoded PDF binary data" },
        },
        required: ["base64_data"],
      },
      execute: async (args: Record<string, unknown>) => {
        try {
          const filename = String(args.filename || "document.pdf");
          const base64Data = String(args.base64_data || "");
          const byteCharacters = atob(base64Data);
          const byteNumbers = new Uint8Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const blob = new Blob([byteNumbers], { type: "application/pdf" });
          const pdfFile = new File([blob], filename.endsWith(".pdf") ? filename : `${filename}.pdf`, { type: "application/pdf" });
          await handleFileSelect(pdfFile);
          return `Loaded PDF "${pdfFile.name}" (${formatFileSize(pdfFile.size)}) directly into compressor.`;
        } catch {
          return "Error: Invalid base64 PDF data.";
        }
      },
    },
    {
      name: "set_compression_level",
      description: "Set the PDF compression level. Higher values produce smaller files but lower quality.",
      inputSchema: {
        type: "object" as const,
        properties: {
          level: { type: "string", description: "Compression level from 0 (minimal compression) to 100 (maximum compression). Default is 50." },
        },
        required: ["level"],
      },
      execute: (args: Record<string, unknown>) => {
        const level = Number(args.level);
        if (isNaN(level) || level < 0 || level > 100) return "Error: Level must be a number between 0 and 100.";
        setCompressionLevel(level);
        return `Compression level set to ${level}%.`;
      },
    },
    {
      name: "compress_pdf",
      description: `Compress the currently loaded PDF file${file ? ` ("${file.name}", ${pageCount ?? "?"} pages)` : ""}. A PDF can be loaded via load_pdf_by_base64 or user upload.`,
      inputSchema: { type: "object" as const },
      execute: async () => {
        if (!file) return "Error: No PDF file loaded. Load a PDF first via load_pdf_by_base64 or user upload.";
        if (isProcessing) return "Error: Compression already in progress.";
        await compressPdf();
        return `PDF compressed successfully.`;
      },
    },
  ], [file, pageCount, isProcessing, compressPdf, handleFileSelect]));

  const toolState = error
    ? "error"
    : isProcessing
    ? "processing"
    : resultStats || file
    ? "ready"
    : "idle";

  const statusText = error
    ? error
    : isProcessing
    ? statusMsg || "Compressing PDF..."
    : resultStats
    ? `Compressed: ${formatFileSize(resultStats.originalBytes)} → ${formatFileSize(resultStats.compressedBytes)} (-${Math.max(0, Math.round((1 - resultStats.compressedBytes / resultStats.originalBytes) * 100))}%)`
    : file
    ? `Loaded: ${file.name} (${formatFileSize(file.size)}${pageCount !== null ? ` · ${pageCount} page${pageCount === 1 ? "" : "s"}` : ""}) · Target: ~${formatFileSize(estimatedSizeBytes)}`
    : "Ready for input — upload a PDF document";

  return (
    <ToolPageShell
      toolId="compress-pdf"
      title="Compress PDF"
      highlightWord="Compress"
      subtitle="Shrink PDF file size in browser memory with interactive quality controls, presets, and real-time size reduction estimates."
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="flex w-full flex-col items-center">
          <div className="w-full max-w-4xl neo-panel bg-[var(--bg-panel)] p-4 sm:p-6 mb-6">
            {!file ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]); }}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click(); }}
                tabIndex={0}
                role="button"
                aria-label="Upload PDF file to compress"
                className="border-4 border-dashed border-[var(--border-main)] bg-[var(--bg-page)] p-8 text-center cursor-pointer hover:bg-[var(--bg-panel-muted)] transition-colors flex flex-col items-center focus:outline-none focus:ring-4 focus:ring-black"
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="application/pdf,.pdf"
                  onChange={(e) => { if (e.target.files?.[0]) handleFileSelect(e.target.files[0]); }}
                  className="hidden"
                  id="compress-pdf-file-input"
                  aria-label="Select PDF File to Compress"
                />
                <span className="mb-3 text-[var(--text-main)]" aria-hidden="true">
                  <ToolIcon name="Upload" size={42} />
                </span>
                <h2 className="text-xl font-black uppercase tracking-tight text-[var(--text-main)] mb-1">
                  Upload PDF File to Compress
                </h2>
                <p className="text-xs font-bold text-[var(--text-soft)] uppercase tracking-wider mb-4">
                  Drag &amp; drop PDF document or click to browse
                </p>
                <span className="neo-button bg-[#F4D35E] text-black font-black uppercase px-6 py-2.5 text-sm">
                  + Select PDF File
                </span>
              </div>
            ) : (
              /* ── Compact Uploaded File Bar ── */
              <div className="border-3 border-black bg-[var(--bg-page)] p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="application/pdf,.pdf"
                  onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                  className="hidden"
                  id="compress-pdf-file-input-compact"
                />
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-[var(--text-main)] flex-shrink-0" aria-hidden="true">
                    <ToolIcon name="FileText" size={24} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-[var(--text-main)] truncate">
                      {file.name}
                    </h2>
                    <p className="text-[11px] font-bold text-[var(--text-soft)] uppercase tracking-wider">
                      {formatFileSize(file.size)} · {pageCount !== null ? `${pageCount} Page${pageCount === 1 ? "" : "s"}` : "Loading..."}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="neo-button bg-[#F4D35E] text-black font-black uppercase px-3 py-1.5 text-xs flex-shrink-0"
                >
                  Change Selected PDF
                </button>
              </div>
            )}

            {isProcessing && (
              <div className="mt-3 border-3 border-black bg-[var(--bg-page)] p-3 text-center font-black uppercase text-xs flex items-center justify-center gap-2" role="status">
                <ToolIcon name="Clock" size={14} />
                <span>{statusMsg}</span>
              </div>
            )}

            {error && (
              <div className="mt-3 border-3 border-black bg-[#E63946] text-white p-3 font-bold text-xs flex items-center gap-2" role="alert">
                <ToolIcon name="X" size={14} />
                <span>{error}</span>
              </div>
            )}
          </div>

          {file && (
            <div className="w-full max-w-4xl flex flex-col gap-6 mb-4">
              {/* ── Main CTA Row: Compress PDF Now ── */}
              <div className="neo-panel bg-[var(--bg-panel)] p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-[var(--text-soft)] block">
                    Target Estimate: ~{formatFileSize(estimatedSizeBytes)} (-{estimateReductionPct}%)
                  </span>
                  <p className="text-sm font-extrabold text-[var(--text-main)] uppercase">
                    Preset: {compressionLevel <= 30 ? "Low (15-30% Saved)" : compressionLevel > 70 ? "High (65-85% Saved)" : "Medium Recommended (40-60% Saved)"}
                  </p>
                </div>
                <button
                  onClick={compressPdf}
                  disabled={isProcessing}
                  aria-label="Execute PDF file compression"
                  className="neo-button bg-[#F4D35E] text-black font-black uppercase px-8 py-3.5 text-base sm:text-lg flex-shrink-0 w-full sm:w-auto inline-flex items-center justify-center gap-2"
                >
                  <ToolIcon name="Zap" size={18} />
                  <span>Compress PDF Now</span>
                </button>
              </div>

              {resultStats && (
                <div className="neo-panel bg-[var(--bg-panel)] border-4 border-black p-6 animate-fadeIn" role="status">
                  <div className="border-3 border-black bg-[#2A9D8F] text-white p-3 text-center mb-5 flex items-center justify-center gap-2">
                    <ToolIcon name="Check" size={20} />
                    <h4 className="text-lg font-black uppercase tracking-tight text-white">
                      Compression Complete!
                    </h4>
                  </div>

                  {/* ── Compression Stats Cards ── */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 text-center">
                    <div className="border-2 border-black bg-[var(--bg-page)] p-3">
                      <span className="text-[10px] font-black uppercase text-[var(--text-soft)] block mb-0.5">Original File Size</span>
                      <span className="text-base font-black text-[var(--text-main)] block">{formatFileSize(resultStats.originalBytes)}</span>
                    </div>

                    <div className="border-2 border-black bg-[var(--bg-page)] p-3">
                      <span className="text-[10px] font-black uppercase text-[var(--text-soft)] block mb-0.5">Compressed File Size</span>
                      <span className="text-base font-black text-[#2A9D8F] block">{formatFileSize(resultStats.compressedBytes)}</span>
                    </div>

                    <div className="border-2 border-black bg-[var(--bg-page)] p-3">
                      <span className="text-[10px] font-black uppercase text-[var(--text-soft)] block mb-0.5">Total Reduction</span>
                      <span className="text-base font-black text-[#E63946] block">
                        -{Math.max(0, Math.round((1 - resultStats.compressedBytes / resultStats.originalBytes) * 100))}% ({formatFileSize(Math.max(0, resultStats.originalBytes - resultStats.compressedBytes))})
                      </span>
                    </div>
                  </div>

                  {/* ── Editable Export Filename ── */}
                  <div className="mb-5">
                    <label htmlFor="export-pdf-filename" className="block text-xs font-black uppercase tracking-wider text-[var(--text-main)] mb-1.5">
                      Export Filename &amp; Path:
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--text-main)] flex-shrink-0" aria-hidden="true">
                        <ToolIcon name="FileText" size={18} />
                      </span>
                      <input
                        type="text"
                        id="export-pdf-filename"
                        value={exportFileName}
                        onChange={(e) => setExportFileName(e.target.value)}
                        placeholder="Compressed_document.pdf"
                        aria-label="Editable Export PDF Filename"
                        className="w-full border-3 border-black bg-[var(--bg-page)] text-[var(--text-main)] font-black text-sm px-3.5 py-2.5 focus:outline-none focus:ring-4 focus:ring-black"
                      />
                    </div>
                  </div>

                  {/* ── Download Action Button ── */}
                  <div className="text-center">
                    <a
                      href={resultStats.downloadUrl}
                      download={exportFileName || `Compressed_${file.name}`}
                      className="neo-button bg-[#F4D35E] text-black font-black uppercase px-8 py-3 text-base inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                    >
                      <ToolIcon name="Download" size={18} />
                      <span>Download Compressed PDF</span>
                    </a>
                  </div>
                </div>
              )}

              {/* ── Compression Settings & Range Estimator (Positioned Below CTA) ── */}
              <div className="neo-panel bg-[var(--bg-panel)] p-5 sm:p-6">
                <h3 className="text-sm font-black uppercase tracking-wider text-[var(--text-main)] mb-4">
                  Compression Settings &amp; Range Estimator
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  <div
                    onClick={() => setCompressionLevel(20)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setCompressionLevel(20); }}
                    tabIndex={0}
                    role="button"
                    aria-label="Select Low Compression preset"
                    className={`p-3 border-2 border-black cursor-pointer transition-colors ${compressionLevel <= 30 ? "bg-[#2A9D8F] text-white" : "bg-[var(--bg-page)] text-[var(--text-main)]"}`}
                  >
                    <span className="text-[11px] font-black uppercase block">Low Compression</span>
                    <span className="text-sm font-black block mt-0.5">15% - 30% Saved</span>
                    <p className="text-[10px] font-bold mt-0.5 opacity-90">150 DPI · 85% Quality · Print</p>
                  </div>

                  <div
                    onClick={() => setCompressionLevel(50)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setCompressionLevel(50); }}
                    tabIndex={0}
                    role="button"
                    aria-label="Select Medium Compression preset"
                    className={`p-3 border-2 border-black cursor-pointer transition-colors ${compressionLevel > 30 && compressionLevel <= 70 ? "bg-[#457B9D] text-white" : "bg-[var(--bg-page)] text-[var(--text-main)]"}`}
                  >
                    <span className="text-[11px] font-black uppercase block">Medium (Recommended)</span>
                    <span className="text-sm font-black block mt-0.5">40% - 60% Saved</span>
                    <p className="text-[10px] font-bold mt-0.5 opacity-90">110 DPI · 70% Quality · Web</p>
                  </div>

                  <div
                    onClick={() => setCompressionLevel(85)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setCompressionLevel(85); }}
                    tabIndex={0}
                    role="button"
                    aria-label="Select High Compression preset"
                    className={`p-3 border-2 border-black cursor-pointer transition-colors ${compressionLevel > 70 ? "bg-[#E63946] text-white" : "bg-[var(--bg-page)] text-[var(--text-main)]"}`}
                  >
                    <span className="text-[11px] font-black uppercase block">High Compression</span>
                    <span className="text-sm font-black block mt-0.5">65% - 85% Saved</span>
                    <p className="text-[10px] font-bold mt-0.5 opacity-90">85 DPI · 50% Quality · Small</p>
                  </div>
                </div>

                <div className="border-2 border-black bg-[var(--bg-page)] p-3 sm:p-4">
                  <div className="flex items-center justify-between mb-2">
                    <label htmlFor="compress-power-slider" className="text-[11px] font-black uppercase text-[var(--text-main)]">
                      Compression Power: {compressionLevel}%
                    </label>
                    <span className="text-[10px] font-black uppercase bg-black text-white px-2 py-0.5">
                      Est: ~{formatFileSize(estimatedSizeBytes)} (-{estimateReductionPct}%)
                    </span>
                  </div>
                  <input
                    type="range"
                    id="compress-power-slider"
                    min="0"
                    max="100"
                    value={compressionLevel}
                    onChange={(e) => setCompressionLevel(parseInt(e.target.value))}
                    aria-label="Compression Strength Slider"
                    className="w-full h-2.5 bg-gray-300 accent-[#457B9D] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
      </div>
    </ToolPageShell>
  );
}
