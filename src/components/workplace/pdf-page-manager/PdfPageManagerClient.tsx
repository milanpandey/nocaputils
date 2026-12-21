"use client";

import { useState, useCallback, useRef } from "react";
import { withPdfDocument, canvasToBytes } from "@/lib/pdfWorker";
import { triggerBlobDownload } from "@/lib/download";
import { useTrackedObjectUrls } from "@/hooks/useTrackedObjectUrls";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";

const HOW_IT_WORKS = [
  "Drop or choose any unencrypted PDF to render visual thumbnail previews for every page via PDF.js.",
  "Reorder pages with the previous/next buttons, rotate individual pages in 90-degree increments, or mark pages for deletion (undo anytime).",
  "Click Download Modified PDF to save the reordered, rotated, and filtered PDF using lossless pdf-lib page copying.",
  "Or click Split Pages to ZIP to export every active page as its own numbered single-page PDF bundled inside a ZIP archive.",
];

const FAQS = [
  {
    question: "Are my PDF pages uploaded to a server?",
    answer:
      "No. Thumbnail rendering, page rotation, reordering, deletion, and ZIP splitting all run locally in your browser memory.",
  },
  {
    question: "Does rotating or reordering reduce PDF text quality?",
    answer:
      "No. Both Download Modified PDF and Split Pages to ZIP copy the original vector pages with pdf-lib and update page rotation metadata losslessly.",
  },
  {
    question: "Can I restore a page I accidentally deleted?",
    answer:
      "Yes. Deleted pages stay dimmed in the grid with an Undo button so you can restore them before exporting.",
  },
];

interface PageItem {
  pageIndex: number; // original 0-based index
  rotation: number;  // 0, 90, 180, 270
  deleted: boolean;
  thumbnailUrl: string;
}

export default function PdfPageManagerClient() {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { createUrl, revokePrefix } = useTrackedObjectUrls();

  const handleFileSelect = useCallback(async (selectedFile: File) => {
    if (selectedFile.type !== "application/pdf" && !selectedFile.name.toLowerCase().endsWith(".pdf")) {
      setError("Invalid file format. Please upload a PDF document (.pdf).");
      return;
    }

    setFile(selectedFile);
    setError(null);
    setSuccessMsg(null);
    setIsLoading(true);
    setStatusMsg("Loading PDF and generating page thumbnails...");
    revokePrefix("page-");

    try {
      const arrayBuffer = await selectedFile.arrayBuffer();
      const items = await withPdfDocument(arrayBuffer, async (pdfDoc) => {
        const totalPages = pdfDoc.numPages;
        const rendered: PageItem[] = [];

        for (let i = 1; i <= totalPages; i++) {
          setStatusMsg(`Rendering thumbnail for page ${i} of ${totalPages}...`);
          const page = await pdfDoc.getPage(i);
          const viewport = page.getViewport({ scale: 0.4 });

          const canvas = document.createElement("canvas");
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext("2d");

          let thumbnailUrl = "";
          if (ctx) {
            await page.render({ canvas, canvasContext: ctx, viewport }).promise;
            const bytes = await canvasToBytes(canvas, "image/jpeg", 0.7);
            thumbnailUrl = createUrl(`page-${i - 1}`, new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
          }

          rendered.push({
            pageIndex: i - 1,
            rotation: 0,
            deleted: false,
            thumbnailUrl,
          });
        }
        return rendered;
      });

      setPages(items);
      setStatusMsg("");
    } catch (err: unknown) {
      console.error("PDF load error:", err);
      setError("Failed to load PDF. Please verify the file is valid and unencrypted.");
    } finally {
      setIsLoading(false);
    }
  }, [createUrl, revokePrefix]);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  useHandoffFiles((files) => {
    if (files[0]) void handleFileSelect(files[0]);
  });

  const rotatePage = (idx: number) => {
    setPages(prev => prev.map((p, i) =>
      i === idx ? { ...p, rotation: (p.rotation + 90) % 360 } : p
    ));
  };

  const toggleDelete = (idx: number) => {
    setPages(prev => prev.map((p, i) =>
      i === idx ? { ...p, deleted: !p.deleted } : p
    ));
  };

  const moveUp = (idx: number) => {
    if (idx === 0) return;
    setPages(prev => {
      const updated = [...prev];
      const temp = updated[idx - 1];
      updated[idx - 1] = updated[idx];
      updated[idx] = temp;
      return updated;
    });
  };

  const moveDown = (idx: number) => {
    if (idx === pages.length - 1) return;
    setPages(prev => {
      const updated = [...prev];
      const temp = updated[idx + 1];
      updated[idx + 1] = updated[idx];
      updated[idx] = temp;
      return updated;
    });
  };

  const activePages = pages.filter(p => !p.deleted);

  const downloadModifiedPdf = useCallback(async () => {
    if (!file || activePages.length === 0) return;

    setIsProcessing(true);
    setError(null);
    setSuccessMsg(null);
    setStatusMsg("Initializing PDF engine...");

    try {
      const { PDFDocument, degrees } = await import("pdf-lib");

      const arrayBuffer = await file.arrayBuffer();
      const srcDoc = await PDFDocument.load(arrayBuffer);
      const outDoc = await PDFDocument.create();

      for (let i = 0; i < activePages.length; i++) {
        const pg = activePages[i];
        setStatusMsg(`Processing page ${i + 1} of ${activePages.length}...`);

        const [copiedPage] = await outDoc.copyPages(srcDoc, [pg.pageIndex]);

        if (pg.rotation !== 0) {
          const currentRotation = copiedPage.getRotation().angle;
          copiedPage.setRotation(degrees(currentRotation + pg.rotation));
        }

        outDoc.addPage(copiedPage);
      }

      setStatusMsg("Finalizing PDF...");
      const pdfBytes = await outDoc.save();

      const blob = new Blob([new Uint8Array(pdfBytes)], { type: "application/pdf" });
      const baseName = file.name.replace(/\.pdf$/i, "");
      triggerBlobDownload(blob, `${baseName}_modified.pdf`);

      setSuccessMsg("Modified PDF downloaded successfully!");
      setStatusMsg("");
    } catch (err: unknown) {
      console.error("PDF modify error:", err);
      setError("Failed to process PDF. Please verify the file is unencrypted.");
    } finally {
      setIsProcessing(false);
    }
  }, [file, activePages]);

  const splitToZip = useCallback(async () => {
    if (!file || activePages.length === 0) return;

    setIsProcessing(true);
    setError(null);
    setSuccessMsg(null);
    setStatusMsg("Preparing individual page exports...");

    try {
      const { PDFDocument, degrees } = await import("pdf-lib");
      const JSZip = (await import("jszip")).default;

      const arrayBuffer = await file.arrayBuffer();
      const srcDoc = await PDFDocument.load(arrayBuffer);
      const zip = new JSZip();

      for (let i = 0; i < activePages.length; i++) {
        const pg = activePages[i];
        setStatusMsg(`Exporting page ${i + 1} of ${activePages.length}...`);

        const singleDoc = await PDFDocument.create();
        const [copiedPage] = await singleDoc.copyPages(srcDoc, [pg.pageIndex]);

        if (pg.rotation !== 0) {
          const currentRotation = copiedPage.getRotation().angle;
          copiedPage.setRotation(degrees(currentRotation + pg.rotation));
        }

        singleDoc.addPage(copiedPage);
        const pageBytes = await singleDoc.save();
        zip.file(`page_${String(i + 1).padStart(3, "0")}.pdf`, pageBytes);
      }

      setStatusMsg("Compressing ZIP archive...");
      const zipBlob = await zip.generateAsync({ type: "blob" });

      const baseName = file.name.replace(/\.pdf$/i, "");
      triggerBlobDownload(zipBlob, `${baseName}_split_pages.zip`);

      setSuccessMsg(`${activePages.length} pages exported as individual PDFs in a ZIP archive!`);
      setStatusMsg("");
    } catch (err: unknown) {
      console.error("PDF split error:", err);
      setError("Failed to split PDF pages. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  }, [file, activePages]);

  const resetAll = () => {
    revokePrefix("page-");
    setFile(null);
    setPages([]);
    setError(null);
    setSuccessMsg(null);
    setStatusMsg("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const toolState = error
    ? "error"
    : isLoading || isProcessing
    ? "processing"
    : pages.length > 0
    ? "ready"
    : "idle";

  const statusText = error
    ? error
    : isLoading || (isProcessing && statusMsg)
    ? statusMsg
    : successMsg
    ? successMsg
    : pages.length > 0
    ? `${file?.name ?? "PDF"} · ${pages.length} total pages · ${activePages.length} active · ${pages.length - activePages.length} removed`
    : "Ready for input — upload a PDF to organize pages";

  return (
    <ToolPageShell
      toolId="pdf-page-manager"
      title="PDF Page Manager"
      subtitle="Reorder, rotate, delete, or split individual pages from any PDF document with visual thumbnails — 100% offline in your browser."
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="flex w-full flex-col items-center">
          {/* Upload Zone */}
          <div className="w-full max-w-5xl neo-panel bg-[var(--bg-panel)] p-8 sm:p-10 mb-6">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click(); }}
              tabIndex={0}
              role="button"
              aria-label="Upload a PDF document to manage pages"
              className="border-4 border-dashed border-[var(--border-main)] bg-[var(--bg-page)] p-10 text-center cursor-pointer hover:bg-[var(--bg-panel-muted)] transition-colors flex flex-col items-center focus:outline-none focus:ring-4 focus:ring-black"
            >
              <input
                type="file"
                ref={fileInputRef}
                accept="application/pdf,.pdf"
                onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                className="hidden"
                id="pdf-page-manager-file-input"
                aria-label="Select PDF File"
              />
              <span className="mb-4 text-[var(--text-main)]" aria-hidden="true">
                <ToolIcon name="FolderKanban" size={44} />
              </span>
              <h2 className="text-2xl font-black uppercase tracking-tight text-[var(--text-main)] mb-2">
                {file ? file.name : "Select or Drop a PDF File"}
              </h2>
              <p className="text-sm font-bold text-[var(--text-soft)] uppercase tracking-wider mb-6">
                {file
                  ? `${(file.size / (1024 * 1024)).toFixed(2)} MB · ${pages.length} Pages`
                  : "Upload any standard PDF document"
                }
              </p>
              <span className="neo-button bg-[#2A9D8F] text-white font-black uppercase px-8 py-3 text-sm">
                {file ? "Change PDF" : "Choose PDF Document"}
              </span>
            </div>

            {(isLoading || (isProcessing && statusMsg)) && (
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

            {successMsg && (
              <div className="mt-4 border-4 border-black bg-[#2A9D8F] text-white p-6 text-center animate-fadeIn flex flex-col items-center gap-2" role="status">
                <ToolIcon name="Check" size={28} />
                <h3 className="text-xl font-black uppercase tracking-tight">{successMsg}</h3>
              </div>
            )}
          </div>

          {/* Page Thumbnails & Actions */}
          {pages.length > 0 && !isLoading && (
            <div className="w-full max-w-5xl neo-panel bg-[var(--bg-panel)] p-6 sm:p-8 mb-4">
              {/* Stats & Action Bar */}
              <div className="border-4 border-black bg-[var(--bg-page)] p-5 mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h3 className="text-xl font-black uppercase text-[var(--text-main)]">
                    Page Editor ({pages.length} Total · {activePages.length} Active)
                  </h3>
                  <p className="text-xs font-bold uppercase text-[var(--text-soft)] tracking-wider mt-1">
                    {pages.length - activePages.length > 0
                      ? `${pages.length - activePages.length} page(s) marked for deletion`
                      : "Use controls below each page to reorder, rotate, or remove"
                    }
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={downloadModifiedPdf}
                    disabled={isProcessing || activePages.length === 0}
                    className="neo-button bg-[#2A9D8F] text-white font-black uppercase px-6 py-2.5 text-sm flex items-center gap-2 disabled:opacity-40"
                  >
                    <ToolIcon name="Download" size={15} />
                    <span>Download Modified PDF</span>
                  </button>
                  <button
                    onClick={splitToZip}
                    disabled={isProcessing || activePages.length === 0}
                    className="neo-button bg-[#457B9D] text-white font-black uppercase px-6 py-2.5 text-sm flex items-center gap-2 disabled:opacity-40"
                  >
                    <ToolIcon name="Archive" size={15} />
                    <span>Split Pages to ZIP</span>
                  </button>
                  <button
                    onClick={resetAll}
                    disabled={isProcessing}
                    className="neo-button bg-[#E63946] text-white font-black uppercase px-6 py-2.5 text-sm disabled:opacity-40 inline-flex items-center gap-1.5"
                  >
                    <ToolIcon name="X" size={14} />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Thumbnail Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {pages.map((pg, idx) => (
                  <div
                    key={`page-${pg.pageIndex}-${idx}`}
                    className={`border-3 border-black bg-[var(--bg-page)] p-3 flex flex-col items-center gap-2 relative transition-opacity ${pg.deleted ? "opacity-40" : ""}`}
                  >
                    {/* Page Number Badge */}
                    <div className="absolute top-1 left-1 bg-black text-white px-2 py-0.5 text-[10px] font-black uppercase z-10">
                      #{idx + 1}
                    </div>

                    {/* Deleted Overlay */}
                    {pg.deleted && (
                      <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                        <div className="bg-[#E63946] text-white px-3 py-1 text-xs font-black uppercase rotate-[-12deg] border-2 border-black shadow-[3px_3px_0_0_#000]">
                          Removed
                        </div>
                      </div>
                    )}

                    {/* Thumbnail */}
                    <div
                      className="w-full aspect-[3/4] border-2 border-black bg-white overflow-hidden flex items-center justify-center"
                      style={{ transform: `rotate(${pg.rotation}deg)` }}
                    >
                      {pg.thumbnailUrl ? (
                        <img
                          src={pg.thumbnailUrl}
                          alt={`Page ${pg.pageIndex + 1} thumbnail`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-black" aria-hidden="true">
                          <ToolIcon name="FileText" size={24} />
                        </span>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex gap-1 w-full justify-center flex-wrap">
                      <button
                        onClick={() => moveUp(idx)}
                        disabled={idx === 0}
                        className="bg-black text-white px-2 py-1 text-[10px] font-black uppercase disabled:opacity-30 hover:bg-[#457B9D]"
                        title="Move Up"
                        aria-label={`Move page ${idx + 1} up`}
                      >
                        <ToolIcon name="ArrowLeft" size={12} />
                      </button>
                      <button
                        onClick={() => moveDown(idx)}
                        disabled={idx === pages.length - 1}
                        className="bg-black text-white px-2 py-1 text-[10px] font-black uppercase disabled:opacity-30 hover:bg-[#457B9D]"
                        title="Move Down"
                        aria-label={`Move page ${idx + 1} down`}
                      >
                        <ToolIcon name="ArrowRight" size={12} />
                      </button>
                      <button
                        onClick={() => rotatePage(idx)}
                        className="bg-[#F77F00] text-white px-2 py-1 text-[10px] font-black uppercase hover:bg-[#E76F51] inline-flex items-center gap-0.5"
                        title={`Rotate (currently ${pg.rotation}°)`}
                        aria-label={`Rotate page ${idx + 1}`}
                      >
                        <ToolIcon name="RefreshCw" size={11} />
                        {pg.rotation > 0 ? <span>{pg.rotation}°</span> : null}
                      </button>
                      <button
                        onClick={() => toggleDelete(idx)}
                        className={`px-2 py-1 text-[10px] font-black uppercase border-2 border-black inline-flex items-center ${pg.deleted ? "bg-[#2A9D8F] text-white" : "bg-[#E63946] text-white"}`}
                        title={pg.deleted ? "Restore Page" : "Delete Page"}
                        aria-label={pg.deleted ? `Restore page ${idx + 1}` : `Delete page ${idx + 1}`}
                      >
                        {pg.deleted ? "Undo" : <ToolIcon name="X" size={11} />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
      </div>
    </ToolPageShell>
  );
}
