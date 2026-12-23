"use client";

import { useState, useCallback, useMemo, useRef } from "react";
import {
  Document,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  ImageRun,
  Packer,
  AlignmentType,
  WidthType,
  HeadingLevel,
  LevelFormat,
} from "docx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { withPdfDocument, canvasToBytes } from "@/lib/pdfWorker";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";

const HOW_IT_WORKS = [
  "Drop or select any unencrypted PDF document, or click Try sample to generate a quick local test PDF.",
  "Choose whether to include full-page rasterized visual snapshots alongside the extracted editable text.",
  "pdfjs-dist reads page geometry, font sizes, bullets, numbered lists, and table-like lines inside browser memory.",
  "The docx library packages the extracted structure into a standards-compliant Microsoft Word (.docx) download.",
];

const FAQS = [
  {
    question: "Is my PDF uploaded to a conversion server?",
    answer:
      "No. Both PDF parsing (pdfjs-dist) and Word document generation (docx) happen 100% locally in your browser memory.",
  },
  {
    question: "Should I enable Include page images?",
    answer:
      "Enable it when visual fidelity matters (such as decks, receipts, or complex layouts). Disable it for compact, text-only editable .docx output.",
  },
  {
    question: "What if my PDF is a scanned image with no selectable text?",
    answer:
      "For image-only scans, use the Offline OCR Scanner tool first to recognize the text via local Tesseract WASM.",
  },
];

export default function PdfToWordClient() {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState("Ready · Select or drop a PDF to convert to .docx");
  const [isConverted, setIsConverted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [includeImages, setIncludeImages] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetAll = useCallback(() => {
    setFile(null);
    setIsProcessing(false);
    setProgress(0);
    setStatusMsg("Ready · Select or drop a PDF to convert to .docx");
    setIsConverted(false);
    setError(null);
    setPageCount(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, []);

  const handleFileSelect = useCallback((selectedFile: File) => {
    if (
      selectedFile.type !== "application/pdf" &&
      !selectedFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Invalid file format. Please upload a PDF document (.pdf).");
      return;
    }
    setFile(selectedFile);
    setError(null);
    setIsConverted(false);
    setProgress(0);
    setStatusMsg(`Loaded ${selectedFile.name} (${formatFileSize(selectedFile.size)})`);
    setPageCount(null);
  }, []);

  const loadFiles = useCallback(
    (files: File[]) => {
      if (files[0]) handleFileSelect(files[0]);
    },
    [handleFileSelect]
  );

  useHandoffFiles((handed) => {
    loadFiles(handed);
  });

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleTrySample = useCallback(async () => {
    setError(null);
    try {
      const pdf = await PDFDocument.create();
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const regular = await pdf.embedFont(StandardFonts.Helvetica);
      const page = pdf.addPage([595.28, 841.89]);
      page.drawText("Project Status Update", { x: 56, y: 760, size: 22, font: bold, color: rgb(0.1, 0.1, 0.1) });
      page.drawText("Executive Summary", { x: 56, y: 715, size: 15, font: bold, color: rgb(0.2, 0.2, 0.2) });
      page.drawText("All wave milestones completed locally with zero server uploads.", {
        x: 56,
        y: 688,
        size: 11,
        font: regular,
        color: rgb(0.2, 0.2, 0.2),
      });
      page.drawText("1. Security Vault encryption verified with AES-256-GCM", {
        x: 56,
        y: 652,
        size: 11,
        font: regular,
        color: rgb(0.2, 0.2, 0.2),
      });
      page.drawText("2. Offline OCR and PDF Studio packaged for static export", {
        x: 56,
        y: 632,
        size: 11,
        font: regular,
        color: rgb(0.2, 0.2, 0.2),
      });
      const bytes = await pdf.save();
      const sample = new File([new Uint8Array(bytes)], "sample-report.pdf", {
        type: "application/pdf",
      });
      handleFileSelect(sample);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create sample PDF.");
    }
  }, [handleFileSelect]);

  const convertPdfToWord = useCallback(async () => {
    if (!file) return;

    setIsProcessing(true);
    setError(null);
    setProgress(10);
    setStatusMsg("Initializing PDF parsing engine...");

    try {
      const arrayBuffer = await file.arrayBuffer();
      const docxChildren: (Paragraph | Table)[] = [];

      await withPdfDocument(arrayBuffer, async (pdfDoc) => {
        const totalPages = pdfDoc.numPages;
        setPageCount(totalPages);
        setStatusMsg(`Extracting structure, tables, and text from ${totalPages} page(s)...`);

        for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
          setProgress(Math.round(10 + (pageNum / totalPages) * 70));
          setStatusMsg(`Converting page ${pageNum} of ${totalPages}...`);

          const page = await pdfDoc.getPage(pageNum);
          const textContent = await page.getTextContent();
          const viewport = page.getViewport({ scale: 1.5 });

          if (includeImages) {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            canvas.width = viewport.width;
            canvas.height = viewport.height;

            if (ctx) {
              await page.render({ canvasContext: ctx, viewport, canvas }).promise;
              const imageBytes = await canvasToBytes(canvas, "image/png");

              if (totalPages > 1) {
                docxChildren.push(
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: `--- Document Page ${pageNum} ---`,
                        bold: true,
                        color: "4A5568",
                        size: 20,
                      }),
                    ],
                    alignment: AlignmentType.CENTER,
                    spacing: { after: 200 },
                  })
                );
              }

              docxChildren.push(
                new Paragraph({
                  children: [
                    new ImageRun({
                      data: imageBytes,
                      type: "png",
                      transformation: {
                        width: 580,
                        height: Math.round((580 * viewport.height) / viewport.width),
                      },
                    }),
                  ],
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 300 },
                })
              );
            }
          } else if (totalPages > 1) {
            docxChildren.push(
              new Paragraph({
                children: [
                  new TextRun({
                    text: `— Page ${pageNum} —`,
                    bold: true,
                    color: "4A5568",
                    size: 20,
                  }),
                ],
                alignment: AlignmentType.CENTER,
                spacing: { before: 400, after: 200 },
              })
            );
          }

          interface LineItem {
            text: string;
            fontSize: number;
          }
          const linesMap = new Map<number, LineItem[]>();
          for (const item of textContent.items) {
            const str = (item as { str: string }).str;
            const transform = (item as { transform: number[] }).transform;
            if (!str || !str.trim()) continue;

            const fontSize = transform ? Math.abs(transform[0]) : 12;
            const yPos = Math.round((transform ? transform[5] : 0) / 10) * 10;
            if (!linesMap.has(yPos)) {
              linesMap.set(yPos, []);
            }
            linesMap.get(yPos)!.push({ text: str, fontSize });
          }

          const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);

          for (const y of sortedYs) {
            const lineItems = linesMap.get(y)!;
            const lineText = lineItems.map((i) => i.text).join(" ").trim();
            if (!lineText) continue;

            const avgFontSize =
              lineItems.reduce((sum, i) => sum + i.fontSize, 0) / lineItems.length;
            const isTableLine =
              lineText.includes("\t") || (lineItems.length > 3 && y % 20 === 0);
            const bulletMatch = lineText.match(/^[•\-*]\s+(.*)/);
            const numberedMatch = lineText.match(/^(\d+)\.\s+(.*)/);

            if (isTableLine) {
              const cells = lineItems.map((i) => i.text);
              docxChildren.push(
                new Table({
                  rows: [
                    new TableRow({
                      children: cells.map(
                        (cellText) =>
                          new TableCell({
                            children: [
                              new Paragraph({
                                children: [new TextRun({ text: cellText, size: 22 })],
                              }),
                            ],
                            width: { size: 100 / cells.length, type: WidthType.PERCENTAGE },
                          })
                      ),
                    }),
                  ],
                  width: { size: 100, type: WidthType.PERCENTAGE },
                })
              );
            } else if (bulletMatch) {
              docxChildren.push(
                new Paragraph({
                  children: [
                    new TextRun({ text: bulletMatch[1], size: 24, color: "1A202C" }),
                  ],
                  numbering: { reference: "bullet-list", level: 0 },
                  spacing: { after: 80 },
                })
              );
            } else if (numberedMatch) {
              docxChildren.push(
                new Paragraph({
                  children: [
                    new TextRun({ text: numberedMatch[2], size: 24, color: "1A202C" }),
                  ],
                  numbering: { reference: "numbered-list", level: 0 },
                  spacing: { after: 80 },
                })
              );
            } else if (avgFontSize >= 18) {
              docxChildren.push(
                new Paragraph({
                  children: [
                    new TextRun({
                      text: lineText,
                      bold: true,
                      size: 36,
                      color: "1A202C",
                    }),
                  ],
                  heading: HeadingLevel.HEADING_1,
                  spacing: { before: 240, after: 120 },
                })
              );
            } else if (avgFontSize >= 14) {
              docxChildren.push(
                new Paragraph({
                  children: [
                    new TextRun({
                      text: lineText,
                      bold: true,
                      size: 30,
                      color: "2D3748",
                    }),
                  ],
                  heading: HeadingLevel.HEADING_2,
                  spacing: { before: 200, after: 100 },
                })
              );
            } else {
              docxChildren.push(
                new Paragraph({
                  children: [new TextRun({ text: lineText, size: 24, color: "1A202C" })],
                  spacing: { after: 120 },
                })
              );
            }
          }
        }
      });

      setProgress(85);
      setStatusMsg("Packaging Microsoft Word (.docx) binary stream...");

      const doc = new Document({
        numbering: {
          config: [
            {
              reference: "bullet-list",
              levels: [
                {
                  level: 0,
                  format: LevelFormat.BULLET,
                  text: "\u2022",
                  alignment: AlignmentType.LEFT,
                },
              ],
            },
            {
              reference: "numbered-list",
              levels: [
                {
                  level: 0,
                  format: LevelFormat.DECIMAL,
                  text: "%1.",
                  alignment: AlignmentType.LEFT,
                },
              ],
            },
          ],
        },
        sections: [{ properties: {}, children: docxChildren }],
      });

      const buffer = await Packer.toBuffer(doc);
      const blob = new Blob([new Uint8Array(buffer)], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });

      const originalName = file.name.replace(/\.pdf$/i, "");
      triggerBlobDownload(blob, `${originalName}_converted.docx`);

      setProgress(100);
      setStatusMsg(`Converted ${file.name} to ${originalName}_converted.docx`);
      setIsConverted(true);
    } catch (err: unknown) {
      console.error("PDF to Word Error:", err);
      setError("Failed to convert PDF document. Please verify the file is unencrypted.");
      setStatusMsg("Conversion failed.");
    } finally {
      setIsProcessing(false);
    }
  }, [file, includeImages]);

  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(loadFiles, {
        description: "Load a PDF document into the PDF to Word (.docx) Converter.",
      }),
      {
        name: "convert_pdf_to_docx",
        description: "Convert the loaded PDF document to an editable Word (.docx) download.",
        inputSchema: {
          type: "object",
          properties: {
            includeImages: {
              type: "boolean",
              description: "Whether to embed full-page rasterized PNG snapshots alongside text.",
            },
          },
        },
        execute: async (args: Record<string, unknown>) => {
          if (typeof args.includeImages === "boolean") setIncludeImages(args.includeImages);
          if (!file) return "No PDF loaded. Call load_file_content first.";
          await convertPdfToWord();
          return `Converted ${file.name} to .docx and triggered download.`;
        },
      },
    ],
    [convertPdfToWord, file, loadFiles]
  );

  useWebMCP(webMcpTools);

  const toolState = isProcessing
    ? "processing"
    : error
      ? "error"
      : isConverted || file
        ? "ready"
        : "idle";

  return (
    <ToolPageShell
      toolId="pdf-to-word"
      statusText={statusMsg}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={handleTrySample}
          disabled={isProcessing}
          className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] disabled:opacity-50"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      <div className="neo-panel p-6 sm:p-8">
        <div
          data-drag-active={isDragging}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          tabIndex={0}
          role="button"
          aria-label="Upload PDF document to convert to Word"
          className="neo-dropzone flex cursor-pointer flex-col items-center p-10 text-center"
        >
          <input
            type="file"
            ref={fileInputRef}
            accept="application/pdf,.pdf"
            onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
            className="hidden"
            id="pdf-word-file-input"
            aria-label="Select PDF file"
          />
          <UploadIconButton as="span" className="mb-4" />
          <h2 className="text-xl font-bold text-[var(--text-main)]">
            {file ? file.name : "Select or drop PDF file"}
          </h2>
          <p className="mt-1.5 mb-5 text-sm text-[var(--text-soft)] tabular-nums">
            {file
              ? `${formatFileSize(file.size)}${pageCount ? ` · ${pageCount} pages` : ""}`
              : "Supports standard unencrypted PDF documents"}
          </p>
          <span className="neo-button inline-flex h-10 items-center gap-2 bg-[var(--color-accent)] px-6 text-sm font-bold text-[var(--color-accent-ink)]">
            <ToolIcon name="Upload" size={15} />
            <span>{file ? "Change selected PDF" : "Choose PDF document"}</span>
          </span>
        </div>

        {isProcessing && (
          <div className="mt-6 border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-4">
            <div className="mb-2 flex items-center justify-between text-xs font-bold tabular-nums">
              <span>{statusMsg}</span>
              <span>{progress}%</span>
            </div>
            <div className="h-3 w-full overflow-hidden border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
              <div
                className="h-full origin-left bg-[var(--color-accent)] transition-transform duration-300"
                style={{ transform: `scaleX(${Math.max(0.02, Math.min(1, progress / 100))})` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            className="mt-6 border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-4 text-sm font-semibold text-[var(--text-main)]"
            role="alert"
          >
            {error}
          </div>
        )}

        {file && !isProcessing && !isConverted && (
          <div className="mt-6 space-y-4">
            <div className="border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-4">
              <label htmlFor="include-images-toggle" className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  id="include-images-toggle"
                  checked={includeImages}
                  onChange={(e) => setIncludeImages(e.target.checked)}
                  className="h-4 w-4"
                />
                <span className="text-sm font-bold text-[var(--text-main)]">
                  Include page images (rasterized visual fallback)
                </span>
              </label>
              <p className="mt-1.5 ml-7 text-xs text-[var(--text-soft)]">
                {includeImages
                  ? "Each page embeds a visual snapshot alongside extracted text. Larger .docx size."
                  : "Text-only mode: headings, lists, and table rows are extracted without page images."}
              </p>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={convertPdfToWord}
                className="neo-button inline-flex h-12 items-center gap-2 bg-[var(--color-accent)] px-8 text-sm font-black text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Download" size={16} />
                <span>Convert to Word (.docx)</span>
              </button>
            </div>
          </div>
        )}

        {isConverted && (
          <div
            className="mt-6 border-2 border-[var(--border-main)] bg-[var(--color-success)]/20 p-6 text-center"
            role="status"
          >
            <h3 className="text-lg font-bold text-[var(--text-main)]">
              Document converted successfully
            </h3>
            <p className="mt-1 mb-4 text-sm text-[var(--text-soft)]">
              Your editable Microsoft Word (.docx) file has been downloaded.
            </p>
            <button
              type="button"
              onClick={resetAll}
              className="neo-button inline-flex h-10 items-center gap-2 bg-[var(--bg-panel)] px-6 text-sm font-bold text-[var(--text-main)]"
            >
              <ToolIcon name="RefreshCw" size={14} />
              <span>Convert another PDF</span>
            </button>
          </div>
        )}
      </div>
    </ToolPageShell>
  );
}
