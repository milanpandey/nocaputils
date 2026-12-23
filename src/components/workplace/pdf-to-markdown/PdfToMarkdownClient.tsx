"use client";

import { useState, useCallback, useRef, useMemo } from "react";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { withPdfDocument } from "@/lib/pdfWorker";
import { triggerBlobDownload } from "@/lib/download";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";

const HOW_IT_WORKS = [
  "Drop or select any PDF file to extract embedded text, font sizes, bold/italic styles, lists, and table-like column spacing via PDF.js.",
  "If the PDF is scanned or image-based with no embedded text stream, run the built-in local Tesseract.js OCR scan directly in your browser.",
  "Switch between Split, Preview, and Markdown views to inspect the generated headings, tables, and sanitized HTML preview.",
  "Copy the raw Markdown to your clipboard or download it as a .md file.",
];

const FAQS = [
  {
    question: "Can this convert scanned PDFs without embedded text?",
    answer:
      "Yes. When no native text layer is detected (or when you click Run OCR Scan Instead), the tool renders pages at 2× scale and runs Tesseract.js WASM OCR locally.",
  },
  {
    question: "Are my PDFs uploaded to a server?",
    answer:
      "No. Both PDF.js text extraction and Tesseract.js OCR execute 100% locally inside your browser memory.",
  },
  {
    question: "How are headings and tables detected?",
    answer:
      "The converter computes the median body font size per page to assign heading levels (#, ##, ###) and detects wide horizontal gaps between text items to emit Markdown pipe tables.",
  },
];

type ViewMode = "preview" | "source" | "split";
type ExtractionMethod = "native" | "ocr" | null;

/* ------------------------------------------------------------------ */
/*  Text extraction + Markdown conversion using pdfjs-dist             */
/* ------------------------------------------------------------------ */

interface TextItem {
  str: string;
  transform: number[]; // [scaleX, skewX, skewY, scaleY, translateX, translateY]
  width: number;
  height: number;
  fontName: string;
}

interface PageBlock {
  text: string;
  fontSize: number;
  fontName: string;
  x: number;
  y: number;
  width: number;
  isBold: boolean;
  isItalic: boolean;
}

/**
 * Group text items into logical lines by Y-coordinate proximity,
 * then convert to Markdown based on font-size heuristics, line-start
 * patterns, and table-like spacing.
 */
function convertToMarkdown(
  pageItems: { items: TextItem[]; pageWidth: number; pageHeight: number }[],
): string {
  const allLines: string[] = [];

  for (let pi = 0; pi < pageItems.length; pi++) {
    const { items } = pageItems[pi];
    if (items.length === 0) continue;

    // Build block list with position + style info
    const blocks: PageBlock[] = items
      .filter((it) => it.str.trim().length > 0)
      .map((it) => ({
        text: it.str,
        fontSize: Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 12,
        fontName: it.fontName || "",
        x: it.transform[4],
        y: it.transform[5],
        width: it.width,
        isBold:
          /bold/i.test(it.fontName) ||
          /Black/i.test(it.fontName) ||
          /Heavy/i.test(it.fontName),
        isItalic: /italic|oblique/i.test(it.fontName),
      }));

    if (blocks.length === 0) continue;

    // Sort by Y descending (PDF origin is bottom-left), then X ascending
    blocks.sort((a, b) => {
      const yDiff = b.y - a.y;
      if (Math.abs(yDiff) > 3) return yDiff;
      return a.x - b.x;
    });

    // Calculate median font size for "body text" detection
    const fontSizes = blocks.map((b) => b.fontSize).sort((a, b) => a - b);
    const medianFontSize = fontSizes[Math.floor(fontSizes.length / 2)] || 12;

    // Group blocks into lines (items with similar Y coordinate)
    type Line = { blocks: PageBlock[]; y: number; maxFontSize: number; avgFontSize: number };
    const lines: Line[] = [];
    let currentLine: PageBlock[] = [blocks[0]];
    let currentY = blocks[0].y;

    for (let i = 1; i < blocks.length; i++) {
      const b = blocks[i];
      // If Y difference is small (within ~60% of font height), same line
      const threshold = Math.max(b.fontSize, currentLine[0].fontSize) * 0.6;
      if (Math.abs(b.y - currentY) <= threshold) {
        currentLine.push(b);
      } else {
        // Finalize current line
        const sizes = currentLine.map((bl) => bl.fontSize);
        lines.push({
          blocks: currentLine,
          y: currentY,
          maxFontSize: Math.max(...sizes),
          avgFontSize: sizes.reduce((s, v) => s + v, 0) / sizes.length,
        });
        currentLine = [b];
        currentY = b.y;
      }
    }
    // Push last line
    if (currentLine.length > 0) {
      const sizes = currentLine.map((bl) => bl.fontSize);
      lines.push({
        blocks: currentLine,
        y: currentY,
        maxFontSize: Math.max(...sizes),
        avgFontSize: sizes.reduce((s, v) => s + v, 0) / sizes.length,
      });
    }

    // Convert each line to markdown
    for (const line of lines) {
      // Sort blocks in line by X position (left to right)
      line.blocks.sort((a, b) => a.x - b.x);

      // Join blocks into text, inserting spaces where there are gaps
      let lineText = "";
      for (let i = 0; i < line.blocks.length; i++) {
        const b = line.blocks[i];
        if (i > 0) {
          const prevBlock = line.blocks[i - 1];
          const gap = b.x - (prevBlock.x + prevBlock.width);
          // If gap is large enough, insert a table column separator or space
          if (gap > b.fontSize * 2) {
            lineText += " | ";
          } else if (gap > 1) {
            lineText += " ";
          }
        }
        let text = b.text;
        // Apply inline formatting
        if (b.isBold && b.isItalic) {
          text = `***${text}***`;
        } else if (b.isBold) {
          text = `**${text}**`;
        } else if (b.isItalic) {
          text = `*${text}*`;
        }
        lineText += text;
      }

      lineText = lineText.trim();
      if (!lineText) continue;

      // Determine heading level based on font size relative to body text
      const ratio = line.avgFontSize / medianFontSize;
      const allBold = line.blocks.every((b) => b.isBold);

      if (ratio >= 1.8) {
        allLines.push(`# ${cleanBoldMarkers(lineText)}`);
      } else if (ratio >= 1.4) {
        allLines.push(`## ${cleanBoldMarkers(lineText)}`);
      } else if (ratio >= 1.15 && allBold) {
        allLines.push(`### ${cleanBoldMarkers(lineText)}`);
      } else if (allBold && lineText.length < 120) {
        // Short bold lines are likely sub-headings
        allLines.push(`#### ${cleanBoldMarkers(lineText)}`);
      } else {
        // Detect list-like patterns
        const listMatch = lineText.match(/^(\s*)[•●○▪▸►◦–—-]\s+(.*)$/);
        const numberedMatch = lineText.match(/^(\s*)\d+[.)]\s+(.*)$/);
        if (listMatch) {
          allLines.push(`- ${listMatch[2]}`);
        } else if (numberedMatch) {
          allLines.push(lineText);
        } else {
          allLines.push(lineText);
        }
      }
    }

    // Page separator (except after last page)
    if (pi < pageItems.length - 1) {
      allLines.push("");
      allLines.push("---");
      allLines.push("");
    }
  }

  return postProcessMarkdown(allLines);
}

/** Remove redundant bold markers from text that will be a heading */
function cleanBoldMarkers(text: string): string {
  return text.replace(/\*\*\*/g, "").replace(/\*\*/g, "").replace(/\*/g, "").trim();
}

/** Post-process: add blank lines between different block types */
function postProcessMarkdown(lines: string[]): string {
  const result: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prev = i > 0 ? lines[i - 1] : "";

    // Add blank line before headings (if not already blank)
    if (/^#{1,6}\s/.test(line) && prev !== "" && prev !== "---") {
      result.push("");
    }

    result.push(line);

    // Add blank line after headings
    if (/^#{1,6}\s/.test(line)) {
      result.push("");
    }
  }

  return result
    .join("\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

/* ------------------------------------------------------------------ */
/*  Detect pipe-separated table patterns and format them               */
/* ------------------------------------------------------------------ */
function detectAndFormatTables(md: string): string {
  const lines = md.split("\n");
  const result: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const pipeCount = (line.match(/ \| /g) || []).length;

    if (pipeCount >= 1) {
      const tableLines: string[] = [];
      while (i < lines.length) {
        const tl = lines[i];
        const tPipes = (tl.match(/ \| /g) || []).length;
        if (tPipes >= 1) {
          tableLines.push(tl);
          i++;
        } else {
          break;
        }
      }

      if (tableLines.length >= 2) {
        const maxCols = Math.max(...tableLines.map((l) => l.split(" | ").length));

        for (let j = 0; j < tableLines.length; j++) {
          const cells = tableLines[j].split(" | ").map((c) => c.trim());
          while (cells.length < maxCols) cells.push("");
          result.push("| " + cells.join(" | ") + " |");

          if (j === 0) {
            result.push("| " + cells.map(() => "---").join(" | ") + " |");
          }
        }
      } else {
        result.push(...tableLines);
      }
    } else {
      result.push(line);
      i++;
    }
  }

  return result.join("\n");
}

/* ================================================================== */
/*  Component                                                          */
/* ================================================================== */

export default function PdfToMarkdownClient() {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [markdown, setMarkdown] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [extractionMethod, setExtractionMethod] = useState<ExtractionMethod>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("split");
  const [copied, setCopied] = useState(false);
  const [renderedHtml, setRenderedHtml] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Optical Character Recognition (OCR) fallback using Tesseract.js
  const runOcrExtraction = useCallback(async (targetFile?: File) => {
    const activeFile = targetFile || file;
    if (!activeFile) return;

    setIsProcessing(true);
    setError(null);
    setStatusMsg("Initializing local OCR engine (Tesseract)…");

    try {
      const { createWorker } = await import("tesseract.js");
      const arrayBuffer = await activeFile.arrayBuffer();

      const ocrPages = await withPdfDocument(arrayBuffer, async (pdf) => {
        const numPages = pdf.numPages;
        setPageCount(numPages);

        const worker = await createWorker("eng");
        const collected: string[] = [];
        try {
          for (let p = 1; p <= numPages; p++) {
            setStatusMsg(`Scanning page ${p} of ${numPages} with OCR…`);
            const page = await pdf.getPage(p);
            const viewport = page.getViewport({ scale: 2 }); // High-DPI for crisp character recognition

            const canvas = document.createElement("canvas");
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            try {
              const ctx = canvas.getContext("2d");
              if (ctx) {
                await page.render({ canvas, canvasContext: ctx, viewport }).promise;
                const ret = await worker.recognize(canvas);
                collected.push((ret.data.text || "").trim());
              }
            } finally {
              canvas.width = 0;
              canvas.height = 0;
            }
          }
        } finally {
          await worker.terminate();
        }
        return collected;
      });

      setStatusMsg("Formatting Markdown…");
      let md = ocrPages.join("\n\n---\n\n");
      md = detectAndFormatTables(md);

      setMarkdown(md);
      setExtractionMethod("ocr");

      if (md) {
        setStatusMsg("Rendering preview…");
        const { marked } = await import("marked");
        const html = sanitizeHtml(await marked(md));
        setRenderedHtml(html);
      }

      setStatusMsg("");
    } catch (err: unknown) {
      console.error("OCR Extraction failed:", err);
      setError("OCR scanning failed. Please make sure the PDF is not corrupted.");
    } finally {
      setIsProcessing(false);
    }
  }, [file]);

  const processFile = useCallback(async (selectedFile: File) => {
    if (
      !selectedFile.name.toLowerCase().endsWith(".pdf") &&
      selectedFile.type !== "application/pdf"
    ) {
      setError("Please upload a PDF file.");
      return;
    }

    setFile(selectedFile);
    setError(null);
    setMarkdown(null);
    setExtractionMethod(null);
    setPageCount(0);
    setRenderedHtml("");
    setIsProcessing(true);
    setStatusMsg("Loading PDF engine…");

    try {
      setStatusMsg("Reading PDF bytes…");
      const arrayBuffer = await selectedFile.arrayBuffer();

      setStatusMsg("Opening PDF document…");
      const pageItems = await withPdfDocument(arrayBuffer, async (pdf) => {
        const numPages = pdf.numPages;
        setPageCount(numPages);
        setStatusMsg(`Extracting text from ${numPages} page${numPages !== 1 ? "s" : ""}…`);

        const collected: {
          items: TextItem[];
          pageWidth: number;
          pageHeight: number;
        }[] = [];

        for (let p = 1; p <= numPages; p++) {
          setStatusMsg(`Extracting page ${p} of ${numPages}…`);
          const page = await pdf.getPage(p);
          const viewport = page.getViewport({ scale: 1 });
          const textContent = await page.getTextContent();

          const items: TextItem[] = (textContent.items as TextItem[]).filter(
            (it) => "str" in it && typeof it.str === "string",
          );

          collected.push({
            items,
            pageWidth: viewport.width,
            pageHeight: viewport.height,
          });
        }
        return collected;
      });

      // Check if we got any text at all
      const totalChars = pageItems.reduce(
        (sum, p) => sum + p.items.reduce((s, it) => s + it.str.trim().length, 0),
        0,
      );

      // If no native text found (scanned or image-based PDF), mark as empty so user can run OCR
      if (totalChars === 0) {
        setMarkdown("");
        setExtractionMethod(null);
        setStatusMsg("");
        return;
      }

      setStatusMsg("Converting to Markdown…");
      let md = convertToMarkdown(pageItems);
      md = detectAndFormatTables(md);

      setMarkdown(md);
      setExtractionMethod("native");

      if (md) {
        setStatusMsg("Rendering preview…");
        const { marked } = await import("marked");
        const html = sanitizeHtml(await marked(md));
        setRenderedHtml(html);
      }

      setStatusMsg("");
    } catch (err: unknown) {
      console.error(err);
      setError(
        "Failed to process PDF. The file may be encrypted, corrupted, or use an unsupported format.",
      );
    } finally {
      setIsProcessing(false);
    }
  }, []);

  useHandoffFiles((files) => {
    if (files[0]) void processFile(files[0]);
  });

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) processFile(f);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) processFile(f);
  };

  const handleCopy = async () => {
    if (!markdown) return;
    await navigator.clipboard.writeText(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!markdown) return;
    const baseName = file?.name.replace(/\.pdf$/i, "") ?? "document";
    const blob = new Blob([markdown], { type: "text/markdown" });
    triggerBlobDownload(blob, `${baseName}.md`);
  };

  const words =
    markdown && markdown.trim()
      ? markdown.trim().split(/\s+/).length
      : 0;

  // ── WebMCP Tool Registration ──────────────────────────────────────────────
  useWebMCP(useMemo(() => [
    {
      name: "extract_markdown",
      description: "Trigger text/OCR extraction on the currently loaded PDF file.",
      inputSchema: {
        type: "object" as const,
        properties: {
          method: {
            type: "string",
            enum: ["native", "ocr"],
            description: "Extraction method: 'native' (fast vector/text parsing) or 'ocr' (Tesseract optical character recognition for scanned pages). Default is 'native'.",
          },
        },
      },
      execute: async (args: Record<string, unknown>) => {
        if (!file) return "Error: No PDF file loaded. The user must upload a PDF first.";
        if (isProcessing) return "Error: Extraction already in progress.";
        if (args.method === "ocr") {
          await runOcrExtraction();
          return `Completed OCR extraction on ${pageCount || "document"} pages.`;
        } else {
          await processFile(file);
          return `Completed native extraction on ${pageCount || "document"} pages.`;
        }
      },
    },
    {
      name: "get_extracted_markdown",
      description: "Retrieve the extracted Markdown text content from the loaded PDF.",
      inputSchema: { type: "object" as const },
      execute: () => {
        if (!markdown) {
          return "No Markdown has been extracted yet. Upload a PDF and trigger extract_markdown first.";
        }
        return markdown;
      },
    },
  ], [file, isProcessing, pageCount, markdown, runOcrExtraction, processFile]));

  const toolState = error
    ? "error"
    : isProcessing
    ? "processing"
    : markdown !== null
    ? "ready"
    : "idle";

  const statusText = error
    ? error
    : isProcessing
    ? statusMsg || "Extracting Markdown..."
    : markdown !== null
    ? `${file?.name ?? "PDF"} · ${pageCount} page${pageCount !== 1 ? "s" : ""} · ${extractionMethod === "ocr" ? "OCR" : markdown === "" ? "No embedded text" : "Native text"} · ${words.toLocaleString()} words`
    : "Ready for input — drop a text-based or scanned PDF";

  return (
    <ToolPageShell
      toolId="pdf-to-markdown"
      title="PDF to Markdown"
      subtitle="Extract clean Markdown from text-based and scanned PDFs — headings, paragraphs, tables, bold and italic — powered by PDF.js and local Tesseract OCR."
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="flex w-full flex-col items-center">
          {/* Upload Zone */}
          <section className="mb-6 w-full max-w-3xl">
            <div
              className={`w-full border-4 border-dashed border-[var(--border-main)] flex flex-col items-center justify-center p-12 bg-[var(--bg-panel)] transition-[transform,box-shadow,background-color] cursor-pointer shadow-[8px_8px_0_0_var(--border-main)] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[6px_6px_0_0_var(--border-main)] ${
                isDragging ? "bg-[var(--accent)]/10" : ""
              }`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={handleFileInput}
                id="pdf-upload"
              />
              {isProcessing ? (
                <div className="mb-4 text-[var(--text-main)]" aria-hidden="true">
                  <ToolIcon name="Clock" size={44} />
                </div>
              ) : (
                <UploadIconButton as="span" className="mb-4" />
              )}
              {isProcessing ? (
                <>
                  <span className="text-2xl font-black uppercase tracking-tighter text-[var(--text-main)] text-center">{statusMsg}</span>
                  <div className="mt-4 h-2 w-64 bg-[var(--bg-panel-muted)] border-2 border-[var(--border-main)]">
                    <div className="h-full bg-[var(--accent)] animate-pulse" style={{ width: "60%" }} />
                  </div>
                </>
              ) : file && !error ? (
                <>
                  <span className="text-2xl font-black uppercase tracking-tighter text-[var(--text-main)]">{file.name}</span>
                  <span className="text-sm font-bold mt-2 uppercase tracking-widest text-[var(--text-soft)]">Click or drop another PDF to replace</span>
                </>
              ) : (
                <>
                  <span className="text-3xl font-black uppercase tracking-tighter text-[var(--text-main)]">Drop a PDF here</span>
                  <span className="text-sm font-bold mt-2 uppercase tracking-widest text-[var(--text-soft)]">or click to browse</span>
                  <span className="text-xs font-bold mt-1 uppercase tracking-widest text-[var(--text-soft)]">Supports both digital text and scanned/image PDFs</span>
                </>
              )}
            </div>

            {error && (
              <div className="mt-4 border-l-8 border-red-500 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-red-700 dark:text-red-400 text-sm font-black uppercase flex items-center gap-2">
                <ToolIcon name="X" size={16} />
                <span>{error}</span>
              </div>
            )}
          </section>

          {/* Results */}
          {markdown !== null && (
            <section className="w-full max-w-7xl">
              {/* Stats bar */}
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <span
                  className="inline-flex items-center gap-1.5 border-4 border-[var(--border-main)] px-4 py-1.5 text-sm font-black uppercase tracking-widest text-black shadow-[4px_4px_0_0_var(--border-main)]"
                  style={{ background: extractionMethod === "ocr" ? "#F4A261" : "#54d88d" }}
                >
                  <ToolIcon name={extractionMethod === "ocr" ? "ScanText" : "Check"} size={15} />
                  <span>
                    {extractionMethod === "ocr" ? "Scanned PDF (Extracted with OCR)" : `Text PDF (${pageCount} page${pageCount !== 1 ? "s" : ""})`}
                  </span>
                </span>
                {markdown && (
                  <>
                    <span className="neo-panel bg-[var(--bg-panel)] px-4 py-2 text-xs font-black uppercase tracking-widest inline-flex items-center gap-1.5 tabular-nums">
                      <ToolIcon name="FileText" size={13} />
                      <span>{words.toLocaleString()} words</span>
                    </span>
                    <span className="neo-panel bg-[var(--bg-panel)] px-4 py-2 text-xs font-black uppercase tracking-widest tabular-nums">
                      {markdown.length.toLocaleString()} chars
                    </span>
                    {extractionMethod === "native" && (
                      <button
                        onClick={() => runOcrExtraction()}
                        disabled={isProcessing}
                        className="ml-auto neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest inline-flex items-center gap-1.5"
                        title="Force OCR scanning across pages"
                      >
                        <ToolIcon name="ScanText" size={14} />
                        <span>Run OCR Scan Instead</span>
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Toolbar */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex border-4 border-[var(--border-main)] overflow-hidden shadow-[4px_4px_0_0_var(--border-main)]">
                  {(["split", "preview", "source"] as ViewMode[]).map((m) => (
                    <button
                      key={m}
                      onClick={() => setViewMode(m)}
                      className={`px-5 py-2 text-sm font-black uppercase tracking-widest transition-colors border-r-4 border-[var(--border-main)] last:border-r-0 ${
                        viewMode === m
                          ? "bg-[var(--accent)] text-black"
                          : "bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)]"
                      }`}
                    >
                      {m === "split" ? "Split" : m === "preview" ? "Preview" : "Markdown"}
                    </button>
                  ))}
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={handleCopy}
                    className="neo-button neo-button-theme px-5 py-2 text-sm font-black uppercase tracking-widest inline-flex items-center gap-1.5"
                    disabled={!markdown}
                    id="copy-markdown-btn"
                  >
                    {copied ? (
                      <>
                        <ToolIcon name="Check" size={14} />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <ToolIcon name="Copy" size={14} />
                        <span>Copy Markdown</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={handleDownload}
                    className="neo-button bg-[var(--accent)] text-black px-5 py-2 text-sm font-black uppercase tracking-widest inline-flex items-center gap-1.5"
                    disabled={!markdown}
                    id="download-markdown-btn"
                  >
                    <ToolIcon name="Download" size={14} />
                    <span>Download .md</span>
                  </button>
                </div>
              </div>

              {markdown === "" ? (
                <div className="neo-panel bg-[var(--bg-panel)] p-8 text-center flex flex-col items-center gap-4">
                  <span className="text-[var(--text-main)]" aria-hidden="true">
                    <ToolIcon name="ImageIcon" size={42} />
                  </span>
                  <div>
                    <p className="font-black text-xl uppercase tracking-widest">Image-Based / Scanned PDF</p>
                    <p className="text-sm font-bold mt-2 uppercase tracking-widest text-[var(--text-soft)] max-w-lg mx-auto leading-relaxed">
                      No embedded text stream was found. This PDF consists of raster images or scans. Run local in-browser OCR to extract text from the images.
                    </p>
                  </div>
                  <button
                    onClick={() => runOcrExtraction()}
                    disabled={isProcessing}
                    className="neo-button bg-[var(--accent)] text-black px-6 py-3 text-sm font-black uppercase tracking-widest shadow-[4px_4px_0_0_var(--border-main)] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_var(--border-main)] transition-[transform,box-shadow] inline-flex items-center gap-2"
                  >
                    <ToolIcon name="ScanText" size={16} />
                    <span>Run Local OCR Extraction</span>
                  </button>
                </div>
              ) : (
                <div
                  className={`grid gap-4 ${viewMode === "split" ? "md:grid-cols-2" : "grid-cols-1"}`}
                  style={{ minHeight: "500px" }}
                >
                  {/* Source pane */}
                  {(viewMode === "source" || viewMode === "split") && (
                    <div className="flex flex-col neo-panel overflow-hidden">
                      <div className="flex items-center gap-2 px-4 py-2 text-xs font-black uppercase tracking-widest text-[var(--text-soft)] border-b-4 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                        <span>Markdown Source</span>
                        <span className="ml-auto">{markdown.length.toLocaleString()} chars</span>
                      </div>
                      <textarea
                        className="flex-1 resize-none p-4 font-mono text-sm bg-transparent text-[var(--text-main)] outline-none"
                        value={markdown}
                        readOnly
                        style={{ minHeight: "480px" }}
                      />
                    </div>
                  )}

                  {/* Preview pane */}
                  {(viewMode === "preview" || viewMode === "split") && (
                    <div className="flex flex-col neo-panel overflow-hidden">
                      <div className="px-4 py-2 text-xs font-black uppercase tracking-widest text-[var(--text-soft)] border-b-4 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                        Rendered Preview
                      </div>
                      <div
                        className="flex-1 overflow-auto p-5 md-preview"
                        style={{ minHeight: "480px" }}
                        dangerouslySetInnerHTML={{ __html: renderedHtml }}
                      />
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
      </div>
    </ToolPageShell>
  );
}
