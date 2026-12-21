"use client";

import { useState, useCallback, useRef, useMemo } from "react";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useTrackedObjectUrls } from "@/hooks/useTrackedObjectUrls";
import { formatFileSize } from "@/lib/formatters";
import { triggerBlobDownload } from "@/lib/download";
import { withPdfDocument, canvasToBytes } from "@/lib/pdfWorker";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";

const HOW_IT_WORKS = [
  "Drop or select up to 5 unencrypted PDF documents to generate first-page thumbnails and inspect page counts.",
  "Use the Up and Down buttons to arrange the exact top-to-bottom merge sequence, or remove any file from the queue.",
  "Leave compression off for lossless vector merging via pdf-lib, or enable compression and pick High Quality, Balanced, or Max Compression.",
  "Click Download Merged PDF to consolidate and save the combined document straight from browser memory.",
];

const FAQS = [
  {
    question: "Does merging PDFs preserve selectable text and vector graphics?",
    answer:
      "Yes, when compression is disabled (default), pdf-lib copies original PDF pages directly without rasterizing text or graphics.",
  },
  {
    question: "Are my PDF files uploaded anywhere?",
    answer:
      "No. Thumbnail rendering, page copying, and optional compression all execute strictly in your browser with zero server uploads.",
  },
  {
    question: "How many PDFs can I merge at once?",
    answer:
      "You can combine up to 5 PDF files in a single merge queue. For reordering, rotating, or deleting individual pages inside a single PDF, use the PDF Page Manager.",
  },
];

export interface PdfFileItem {
  id: string;
  file: File;
  name: string;
  sizeFormatted: string;
  sizeBytes: number;
  pageCount: number;
  previewUrl: string;
}

export default function PdfMergeClient() {
  const [pdfItems, setPdfItems] = useState<PdfFileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hasUserEdited, setHasUserEdited] = useState(false);

  // Sub-action / Compression Settings
  const [enableCompression, setEnableCompression] = useState(false);
  const [compressionPreset, setCompressionPreset] = useState<"original" | "balanced" | "max">("balanced");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { createUrl, revokeUrl } = useTrackedObjectUrls();

  const handleFilesUpload = useCallback(async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(
      f => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );

    if (fileArray.length === 0) {
      setError("Invalid file selection. Please select valid Microsoft PDF documents (.pdf).");
      return;
    }

    if (pdfItems.length + fileArray.length > 5) {
      setError("Maximum limit is 5 PDF files per merge operation.");
    }

    const availableSlots = 5 - pdfItems.length;
    const filesToProcess = fileArray.slice(0, availableSlots);

    setIsProcessing(true);
    setError(null);
    setStatusMsg(`Loading ${filesToProcess.length} PDF file(s)...`);

    try {
      const newItems: PdfFileItem[] = [];

      for (let i = 0; i < filesToProcess.length; i++) {
        const file = filesToProcess[i];
        setStatusMsg(`Analyzing page structure & preview for ${file.name}...`);

        const arrayBuffer = await file.arrayBuffer();
        const itemId = `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        const { pageCount, previewUrl } = await withPdfDocument(arrayBuffer, async (pdfDoc) => {
          let thumbUrl = "";
          try {
            const page = await pdfDoc.getPage(1);
            const viewport = page.getViewport({ scale: 0.5 });
            const canvas = document.createElement("canvas");
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              await page.render({ canvas, canvasContext: ctx, viewport }).promise;
              const bytes = await canvasToBytes(canvas, "image/jpeg", 0.8);
              thumbUrl = createUrl(`preview-${itemId}`, new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
            }
          } catch (e) {
            console.warn("Page preview generation skipped:", e);
          }
          return { pageCount: pdfDoc.numPages, previewUrl: thumbUrl };
        });

        newItems.push({
          id: itemId,
          file,
          name: file.name,
          sizeFormatted: formatFileSize(file.size),
          sizeBytes: file.size,
          pageCount,
          previewUrl,
        });
      }

      setPdfItems(prev => [...prev, ...newItems]);
      setStatusMsg("");
    } catch (err: unknown) {
      console.error("PDF upload error:", err);
      setError("Failed to process PDF document. Please verify files are unencrypted.");
    } finally {
      setIsProcessing(false);
    }
  }, [createUrl, pdfItems.length]);

  const moveUp = (index: number) => {
    if (index === 0) return;
    setHasUserEdited(true);
    setPdfItems(prev => {
      const updated = [...prev];
      const temp = updated[index - 1];
      updated[index - 1] = updated[index];
      updated[index] = temp;
      return updated;
    });
  };

  const moveDown = (index: number) => {
    if (index === pdfItems.length - 1) return;
    setHasUserEdited(true);
    setPdfItems(prev => {
      const updated = [...prev];
      const temp = updated[index + 1];
      updated[index + 1] = updated[index];
      updated[index] = temp;
      return updated;
    });
  };

  const removeItem = (id: string) => {
    setHasUserEdited(true);
    revokeUrl(`preview-${id}`);
    setPdfItems(prev => prev.filter(item => item.id !== id));
  };

  const totalPages = pdfItems.reduce((sum, item) => sum + item.pageCount, 0);
  const totalSizeBytes = pdfItems.reduce((sum, item) => sum + item.sizeBytes, 0);

  const estimatedFinalSizeBytes = enableCompression
    ? Math.round(totalSizeBytes * (compressionPreset === "max" ? 0.35 : compressionPreset === "balanced" ? 0.55 : 0.80))
    : totalSizeBytes;

  const mergePdfs = useCallback(async () => {
    if (pdfItems.length === 0) return;

    setIsProcessing(true);
    setError(null);
    setStatusMsg("Initializing PDF consolidation engine...");

    try {
      const { PDFDocument } = await import("pdf-lib");
      const mergedPdf = await PDFDocument.create();

      if (enableCompression) {
        const scale = compressionPreset === "max" ? 1.0 : compressionPreset === "balanced" ? 1.4 : 1.8;
        const jpgQuality = compressionPreset === "max" ? 0.55 : compressionPreset === "balanced" ? 0.75 : 0.88;

        let processedPages = 0;
        for (const item of pdfItems) {
          const buffer = await item.file.arrayBuffer();
          await withPdfDocument(buffer, async (pdfDoc) => {
            for (let p = 1; p <= pdfDoc.numPages; p++) {
              processedPages++;
              setStatusMsg(`Compressing & merging page ${processedPages} of ${totalPages}...`);
              const page = await pdfDoc.getPage(p);
              const viewport = page.getViewport({ scale });

              const canvas = document.createElement("canvas");
              canvas.width = viewport.width;
              canvas.height = viewport.height;
              const ctx = canvas.getContext("2d");

              if (ctx) {
                await page.render({ canvas, canvasContext: ctx, viewport }).promise;
                const jpgImageBytes = await canvasToBytes(canvas, "image/jpeg", jpgQuality);
                const embeddedJpg = await mergedPdf.embedJpg(jpgImageBytes);

                const newPage = mergedPdf.addPage([viewport.width / scale, viewport.height / scale]);
                newPage.drawImage(embeddedJpg, {
                  x: 0,
                  y: 0,
                  width: viewport.width / scale,
                  height: viewport.height / scale,
                });
              }
            }
          });
        }
      } else {
        for (let i = 0; i < pdfItems.length; i++) {
          const item = pdfItems[i];
          setStatusMsg(`Merging file ${i + 1} of ${pdfItems.length}: ${item.name}...`);
          const fileBuffer = await item.file.arrayBuffer();
          const pdf = await PDFDocument.load(fileBuffer);
          const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
          for (const page of copiedPages) {
            mergedPdf.addPage(page);
          }
        }
      }

      setStatusMsg("Finalizing consolidated PDF document...");
      const mergedPdfBytes = await mergedPdf.save();

      const blob = new Blob([new Uint8Array(mergedPdfBytes)], { type: "application/pdf" });
      triggerBlobDownload(blob, `Merged_Document_${Date.now()}.pdf`);

      setStatusMsg("");
    } catch (err: unknown) {
      console.error("PDF Merge error:", err);
      setError("Failed to merge PDF documents. Please verify files are unencrypted.");
    } finally {
      setIsProcessing(false);
    }
  }, [pdfItems, enableCompression, compressionPreset, totalPages]);

  useHandoffFiles((files) => {
    void handleFilesUpload(files);
  });

  // ── WebMCP Tool Registration ──────────────────────────────────────────────
  useWebMCP(useMemo(() => [
    {
      name: "add_pdf_by_base64",
      description: "Add a PDF directly to the merge queue using a base64-encoded string, without needing the native file picker dialog.",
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
          const filename = String(args.filename || `document_${pdfItems.length + 1}.pdf`);
          const base64Data = String(args.base64_data || "");
          const byteCharacters = atob(base64Data);
          const byteNumbers = new Uint8Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const blob = new Blob([byteNumbers], { type: "application/pdf" });
          const pdfFile = new File([blob], filename.endsWith(".pdf") ? filename : `${filename}.pdf`, { type: "application/pdf" });
          await handleFilesUpload([pdfFile]);
          return `Added PDF "${pdfFile.name}" (${formatFileSize(pdfFile.size)}) directly to merge queue.`;
        } catch {
          return "Error: Invalid base64 PDF data.";
        }
      },
    },
    {
      name: "configure_pdf_merge",
      description: "Enable or disable compression and set the compression preset for merging PDFs.",
      inputSchema: {
        type: "object" as const,
        properties: {
          compression: { type: "string", enum: ["true", "false"], description: "Enable compression (renders pages as JPEG images for smaller file size)" },
          preset: { type: "string", enum: ["original", "balanced", "max"], description: "Compression quality: original (high quality), balanced, or max (smallest size)" },
        },
      },
      execute: (args: Record<string, unknown>) => {
        if (args.compression === "true") setEnableCompression(true);
        else if (args.compression === "false") setEnableCompression(false);
        if (args.preset === "original" || args.preset === "balanced" || args.preset === "max") {
          setCompressionPreset(args.preset);
        }
        return `PDF merge configured: compression=${args.compression ?? enableCompression}, preset=${args.preset ?? compressionPreset}`;
      },
    },
    {
      name: "merge_pdfs",
      description: `Merge the ${pdfItems.length} currently loaded PDF file(s) into a single document and download. PDFs can be added via add_pdf_by_base64 or user upload.`,
      inputSchema: { type: "object" as const },
      execute: async () => {
        if (pdfItems.length === 0) return "Error: No PDF files loaded. Add PDF files first via add_pdf_by_base64 or user upload.";
        if (isProcessing) return "Error: Merge already in progress.";
        await mergePdfs();
        return `Merged ${pdfItems.length} PDF(s) into a single document (${totalPages} total pages).`;
      },
    },
  ], [pdfItems.length, totalPages, isProcessing, enableCompression, compressionPreset, mergePdfs, handleFilesUpload]));

  const toolState = error
    ? "error"
    : isProcessing
    ? "processing"
    : pdfItems.length > 0
    ? "ready"
    : "idle";

  const statusText = error
    ? error
    : isProcessing
    ? statusMsg || "Merging PDFs..."
    : pdfItems.length > 0
    ? `${pdfItems.length}/5 PDFs queued · ${totalPages} total pages · Est. output: ~${formatFileSize(estimatedFinalSizeBytes)}`
    : "Ready for input — upload up to 5 PDF documents";

  return (
    <ToolPageShell
      toolId="pdf-merge"
      title="PDF Merge"
      highlightWord="Merge"
      subtitle="Combine up to 5 PDF files into a single consolidated document locally. Reorder files in sequence and toggle optional compression."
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
              aria-label="Upload PDF files to merge (Up to 5 files)"
              className="border-4 border-dashed border-[var(--border-main)] bg-[var(--bg-page)] p-8 text-center cursor-pointer hover:bg-[var(--bg-panel-muted)] transition-colors flex flex-col items-center focus:outline-none focus:ring-4 focus:ring-black"
            >
              <input
                type="file"
                ref={fileInputRef}
                multiple
                accept="application/pdf,.pdf"
                onChange={(e) => e.target.files && handleFilesUpload(e.target.files)}
                className="hidden"
                id="pdf-merge-file-input"
                aria-label="Select PDF files to merge"
              />
              <span className="mb-3 text-[var(--text-main)]" aria-hidden="true">
                <ToolIcon name="Layers" size={42} />
              </span>
              <h2 className="text-xl font-black uppercase tracking-tight text-[var(--text-main)] mb-1">
                Upload PDFs to Merge (Up to 5 Files)
              </h2>
              <p className="text-xs font-bold text-[var(--text-soft)] uppercase tracking-wider mb-4">
                Drag &amp; drop PDF documents or click to browse
              </p>
              <span className="neo-button bg-[#457B9D] text-white font-black uppercase px-6 py-2.5 text-sm">
                + Add PDF Files ({pdfItems.length}/5 uploaded)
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

          {pdfItems.length > 0 && (
            <div className="w-full max-w-4xl neo-panel bg-[var(--bg-panel)] p-6 sm:p-8 mb-4">
              <div className="border-4 border-black bg-[var(--bg-page)] p-6 mb-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h3 className="text-xl font-black uppercase text-[var(--text-main)]">
                      Merge Queue ({pdfItems.length} Files)
                    </h3>
                    {hasUserEdited && (
                      <div className="flex items-center gap-2 bg-black text-white px-3 py-1 border-2 border-black text-[11px] font-black uppercase tracking-wider" role="status">
                        <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#10B981]"></span>
                        </span>
                        <span>Live Sync Active</span>
                      </div>
                    )}
                  </div>
                  <p className="text-xs font-bold uppercase text-[var(--text-soft)] tracking-wider mt-1">
                    Total Pages: <strong>{totalPages}</strong> | Input Size: <strong>{formatFileSize(totalSizeBytes)}</strong>
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1">
                  <button
                    onClick={mergePdfs}
                    disabled={isProcessing}
                    aria-label="Download consolidated merged PDF document"
                    className="neo-button bg-[#E63946] text-white font-black uppercase px-8 py-3 text-base flex items-center gap-2"
                  >
                    <ToolIcon name="Download" size={18} />
                    <span>Download Merged PDF</span>
                  </button>
                  <span className="text-[11px] font-black uppercase text-[#2A9D8F]">
                    Estimated Output Size: ~{formatFileSize(estimatedFinalSizeBytes)}
                  </span>
                </div>
              </div>

              <div className="border-3 border-black bg-[var(--bg-page)] p-5 mb-8">
                <div className="flex items-center justify-between mb-3">
                  <label htmlFor="enable-compression-check" className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      id="enable-compression-check"
                      checked={enableCompression}
                      onChange={(e) => {
                        setEnableCompression(e.target.checked);
                        setHasUserEdited(true);
                      }}
                      className="w-5 h-5 accent-[#457B9D] border-2 border-black focus:ring-2 focus:ring-black"
                    />
                    <span className="text-sm font-black uppercase text-[var(--text-main)]">
                      Enable File Compression Sub-Action
                    </span>
                  </label>

                  <span className="text-[10px] font-black uppercase bg-[#457B9D] text-white px-2 py-0.5">
                    {enableCompression ? "Compression Active" : "Uncompressed Vector Mode"}
                  </span>
                </div>

                {enableCompression && (
                  <div className="mt-4 pt-4 border-t-2 border-black grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div
                      onClick={() => { setCompressionPreset("original"); setHasUserEdited(true); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { setCompressionPreset("original"); setHasUserEdited(true); } }}
                      tabIndex={0}
                      role="button"
                      aria-label="Select High Quality compression preset"
                      className={`p-3 border-2 border-black cursor-pointer ${compressionPreset === "original" ? "bg-[#457B9D] text-white" : "bg-[var(--bg-panel)] text-[var(--text-main)]"}`}
                    >
                      <h4 className="font-black text-xs uppercase">High Quality</h4>
                      <p className="text-[11px] font-bold mt-1 opacity-90">1.8x Scale · 88% Quality · Best for Printing</p>
                    </div>

                    <div
                      onClick={() => { setCompressionPreset("balanced"); setHasUserEdited(true); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { setCompressionPreset("balanced"); setHasUserEdited(true); } }}
                      tabIndex={0}
                      role="button"
                      aria-label="Select Balanced compression preset"
                      className={`p-3 border-2 border-black cursor-pointer ${compressionPreset === "balanced" ? "bg-[#2A9D8F] text-white" : "bg-[var(--bg-panel)] text-[var(--text-main)]"}`}
                    >
                      <h4 className="font-black text-xs uppercase">Balanced (Recommended)</h4>
                      <p className="text-[11px] font-bold mt-1 opacity-90">1.4x Scale · 75% Quality · Ideal Email Attachment</p>
                    </div>

                    <div
                      onClick={() => { setCompressionPreset("max"); setHasUserEdited(true); }}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { setCompressionPreset("max"); setHasUserEdited(true); } }}
                      tabIndex={0}
                      role="button"
                      aria-label="Select Max Compression preset"
                      className={`p-3 border-2 border-black cursor-pointer ${compressionPreset === "max" ? "bg-[#E63946] text-white" : "bg-[var(--bg-panel)] text-[var(--text-main)]"}`}
                    >
                      <h4 className="font-black text-xs uppercase">Max Compression</h4>
                      <p className="text-[11px] font-bold mt-1 opacity-90">1.0x Scale · 55% Quality · Smallest File (~70% reduction)</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-4">
                <h4 className="text-sm font-black uppercase text-[var(--text-main)] tracking-wider">
                  Set Merge Sequence (Order Top to Bottom):
                </h4>

                {pdfItems.map((item, idx) => (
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
                          className="bg-black text-white px-2 py-0.5 text-xs font-black uppercase disabled:opacity-30 hover:bg-[#457B9D] focus:ring-2 focus:ring-white"
                          title="Move Up"
                        >
                          ▲
                        </button>
                        <button
                          onClick={() => moveDown(idx)}
                          disabled={idx === pdfItems.length - 1}
                          aria-label={`Move ${item.name} down in merge queue`}
                          className="bg-black text-white px-2 py-0.5 text-xs font-black uppercase disabled:opacity-30 hover:bg-[#457B9D] focus:ring-2 focus:ring-white"
                          title="Move Down"
                        >
                          ▼
                        </button>
                      </div>

                      <div className="w-12 h-16 border-2 border-black bg-black overflow-hidden flex items-center justify-center shrink-0">
                        {item.previewUrl ? (
                          <img src={item.previewUrl} alt={`Thumbnail preview of ${item.name}`} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-white" aria-hidden="true">
                            <ToolIcon name="FileText" size={18} />
                          </span>
                        )}
                      </div>

                      <div>
                        <span className="bg-black text-[#FFF] px-2 py-0.5 text-[10px] font-black uppercase mr-2">
                          #{idx + 1}
                        </span>
                        <span className="font-black text-sm text-[var(--text-main)] break-all">
                          {item.name}
                        </span>
                        <div className="text-xs font-bold text-[var(--text-soft)] uppercase mt-0.5">
                          {item.pageCount} Page(s) · {item.sizeFormatted}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.name} from queue`}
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
