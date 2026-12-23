"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from "pdf-lib";
import JSZip from "jszip";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import { canvasToBytes, withPdfDocument } from "@/lib/pdfWorker";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";

type PdfTab = "images-to-pdf" | "pdf-to-images" | "stamp" | "metadata";
type PageSizePreset = "a4" | "letter" | "fit";
type ImageExportFormat = "png" | "jpeg" | "webp";
type StampPosition = "diagonal" | "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center";
type NumberingStyle = "none" | "page-of" | "bates";
type SignatureMode = "none" | "draw" | "type";

interface LoadedImageItem {
  id: string;
  file: File;
  url: string;
}

interface RenderedPage {
  pageNumber: number;
  bytes: Uint8Array;
  url: string;
  width: number;
  height: number;
  ext: ImageExportFormat;
}

interface PdfMetadataInfo {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modificationDate: string;
  hasXmp: boolean;
  pages: { page: number; widthPt: number; heightPt: number }[];
}

function hexToRgb01(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 0.1, g: 0.1, b: 0.1 };
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

async function imageFileToPngOrJpgBytes(
  file: File
): Promise<{ bytes: Uint8Array; isPng: boolean; width: number; height: number }> {
  const raw = new Uint8Array(await file.arrayBuffer());
  const lower = file.name.toLowerCase();
  const isJpeg = file.type === "image/jpeg" || lower.endsWith(".jpg") || lower.endsWith(".jpeg");
  const isPng = file.type === "image/png" || lower.endsWith(".png");

  if (isJpeg || isPng) {
    const bmp = await createImageBitmap(file);
    const width = bmp.width;
    const height = bmp.height;
    bmp.close();
    return { bytes: raw, isPng, width, height };
  }

  // Convert WebP/BMP/GIF to PNG via Canvas 2D so pdf-lib can embed it natively
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bmp.close();
    throw new Error("Canvas 2D unavailable for image conversion.");
  }
  ctx.drawImage(bmp, 0, 0);
  const width = bmp.width;
  const height = bmp.height;
  bmp.close();
  const pngBytes = await canvasToBytes(canvas, "image/png", 1);
  return { bytes: pngBytes, isPng: true, width, height };
}

function renderTypedSignatureToPng(text: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 180;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reject(new Error("Canvas unavailable."));
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#111827";
    ctx.font = "italic 64px Georgia, serif";
    ctx.textBaseline = "middle";
    ctx.fillText(text.trim() || "Signature", 28, 92);
    canvas.toBlob((blob) => {
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) reject(new Error("Failed to render signature."));
      else blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)));
    }, "image/png");
  });
}

function parsePageSelection(input: string, totalPages: number): Set<number> {
  const cleaned = input.trim().toLowerCase();
  const result = new Set<number>();
  if (!cleaned || cleaned === "all") {
    for (let i = 1; i <= totalPages; i++) result.add(i);
    return result;
  }
  if (cleaned === "last") {
    result.add(totalPages);
    return result;
  }
  for (const part of cleaned.split(",")) {
    const seg = part.trim();
    const range = seg.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const a = Math.max(1, Number(range[1]));
      const b = Math.min(totalPages, Number(range[2]));
      for (let p = Math.min(a, b); p <= Math.max(a, b); p++) result.add(p);
    } else if (/^\d+$/.test(seg)) {
      const p = Number(seg);
      if (p >= 1 && p <= totalPages) result.add(p);
    }
  }
  if (result.size === 0) {
    for (let i = 1; i <= totalPages; i++) result.add(i);
  }
  return result;
}

function QueryParamSync({ onTab }: { onTab: (tab: PdfTab) => void }) {
  const searchParams = useSearchParams();
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const t = searchParams.get("tab");
    if (t === "images-to-pdf" || t === "pdf-to-images" || t === "stamp" || t === "metadata") {
      onTab(t);
    }
  }, [searchParams, onTab]);
  return null;
}

const HOW_IT_WORKS = [
  "Images to PDF packs multiple PNG, JPG, or WebP files into a single A4, Letter, or Fit-to-Image PDF in any order.",
  "PDF to Images rasterizes every page locally via pdfjs-dist at 72, 150, or 300 DPI and downloads individual files or a ZIP archive.",
  "Stamp & Sign overlays diagonal/corner watermarks, Page X of Y counters, legal Bates numbering (e.g. DOC-000001), and drawn or typed signatures.",
  "Metadata & XMP Inspector exposes hidden document fields and page dimensions, then cleanly edits or scrubs info dictionaries and XMP streams.",
];

const FAQS = [
  {
    question: "Does stamping or scrubbing metadata upload my PDF?",
    answer:
      "Never. All PDF manipulation uses pdf-lib and pdfjs-dist strictly in browser memory with zero network requests.",
  },
  {
    question: "Does Scrub metadata also remove XMP XML streams?",
    answer:
      "Yes. Clearing metadata wipes Title, Author, Subject, Keywords, Creator, and Producer from the Info dictionary and deletes the catalog /Metadata XMP stream.",
  },
  {
    question: "What DPI should I pick when exporting PDF pages to images?",
    answer:
      "Use 72 DPI for lightweight previews, 150 DPI for crisp slides and web sharing, or 300 DPI for print-quality raster exports.",
  },
];

export default function PdfStudioClient() {
  const [tab, setTab] = useState<PdfTab>("images-to-pdf");
  const [statusText, setStatusText] = useState("Ready · 4-in-1 local PDF studio (pdf-lib + pdfjs-dist)");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Images to PDF state
  const [images, setImages] = useState<LoadedImageItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizePreset>("a4");
  const [pageMargin, setPageMargin] = useState(24);
  const imgInputRef = useRef<HTMLInputElement>(null);

  // Shared PDF file for tabs 2, 3, 4
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // PDF to Images state
  const [exportFormat, setExportFormat] = useState<ImageExportFormat>("png");
  const [exportDpi, setExportDpi] = useState<72 | 150 | 300>(150);
  const [renderedPages, setRenderedPages] = useState<RenderedPage[]>([]);

  // Stamp & Sign state
  const [wmText, setWmText] = useState("CONFIDENTIAL");
  const [wmPosition, setWmPosition] = useState<StampPosition>("diagonal");
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmSize, setWmSize] = useState(44);
  const [wmColor, setWmColor] = useState("#CC0000");
  const [numStyle, setNumStyle] = useState<NumberingStyle>("page-of");
  const [batesPrefix, setBatesPrefix] = useState("DOC-");
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(6);
  const [sigMode, setSigMode] = useState<SignatureMode>("none");
  const [typedSig, setTypedSig] = useState("Alex Mercer");
  const [sigPages, setSigPages] = useState("last");
  const [sigWidth, setSigWidth] = useState(160);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const [hasDrawnSig, setHasDrawnSig] = useState(false);

  // Metadata state
  const [metaInfo, setMetaInfo] = useState<PdfMetadataInfo | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editKeywords, setEditKeywords] = useState("");
  const [editCreator, setEditCreator] = useState("");
  const [editProducer, setEditProducer] = useState("");

  // Cleanup URLs on unmount
  useEffect(() => {
    return () => {
      images.forEach((img) => URL.revokeObjectURL(img.url));
      renderedPages.forEach((p) => URL.revokeObjectURL(p.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inspectMetadata = useCallback(async (bytes: Uint8Array) => {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const hasXmp = doc.catalog.has(PDFName.of("Metadata"));
    const pages = doc.getPages().map((page, i) => {
      const sz = page.getSize();
      return { page: i + 1, widthPt: Math.round(sz.width), heightPt: Math.round(sz.height) };
    });
    const info: PdfMetadataInfo = {
      title: doc.getTitle() ?? "",
      author: doc.getAuthor() ?? "",
      subject: doc.getSubject() ?? "",
      keywords: doc.getKeywords() ?? "",
      creator: doc.getCreator() ?? "",
      producer: doc.getProducer() ?? "",
      creationDate: doc.getCreationDate()?.toISOString() ?? "Not set",
      modificationDate: doc.getModificationDate()?.toISOString() ?? "Not set",
      hasXmp,
      pages,
    };
    setMetaInfo(info);
    setEditTitle(info.title);
    setEditAuthor(info.author);
    setEditSubject(info.subject);
    setEditKeywords(info.keywords);
    setEditCreator(info.creator);
    setEditProducer(info.producer);
  }, []);

  const loadPdfFile = useCallback(
    async (file: File) => {
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        setError("Please select a valid PDF file.");
        return;
      }
      setError(null);
      setIsBusy(true);
      setStatusText(`Loading ${file.name}...`);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setPdfFile(file);
        setPdfBytes(bytes);
        setRenderedPages((prev) => {
          prev.forEach((p) => URL.revokeObjectURL(p.url));
          return [];
        });
        await inspectMetadata(bytes);
        setStatusText(`Loaded ${file.name} (${formatFileSize(file.size)})`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to parse PDF.");
        setStatusText("Failed to load PDF.");
      } finally {
        setIsBusy(false);
      }
    },
    [inspectMetadata]
  );

  const addImageFiles = useCallback((files: File[]) => {
    const valid = files.filter(
      (f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name)
    );
    if (valid.length === 0) {
      setError("Add PNG, JPG, WebP, or BMP image files.");
      return;
    }
    setError(null);
    const items = valid.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      url: URL.createObjectURL(file),
    }));
    setImages((prev) => [...prev, ...items]);
    setStatusText(`Added ${items.length} image${items.length === 1 ? "" : "s"} to PDF pack queue`);
  }, []);

  const handleUniversalFiles = useCallback(
    async (files: File[]) => {
      const pdf = files.find((f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
      if (pdf) {
        await loadPdfFile(pdf);
        if (tab === "images-to-pdf") setTab("metadata");
        return;
      }
      addImageFiles(files);
      setTab("images-to-pdf");
    },
    [addImageFiles, loadPdfFile, tab]
  );

  useHandoffFiles((handed) => {
    void handleUniversalFiles(handed);
  });

  const moveImage = useCallback((index: number, delta: -1 | 1) => {
    setImages((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }, []);

  const removeImage = useCallback((id: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  const handleTrySamplePdf = useCallback(async () => {
    setIsBusy(true);
    setError(null);
    try {
      const doc = await PDFDocument.create();
      doc.setTitle("Sample Quarterly Brief");
      doc.setAuthor("nocaputils Demo User");
      doc.setSubject("Local PDF testing document");
      doc.setKeywords(["sample", "pdf", "local"]);
      doc.setCreator("PDF Studio");
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const bodyFont = await doc.embedFont(StandardFonts.Helvetica);

      for (let i = 1; i <= 2; i++) {
        const page = doc.addPage([595.28, 841.89]);
        page.drawText(`Sample Brief — Page ${i}`, { x: 60, y: 740, size: 28, font, color: rgb(0.08, 0.08, 0.08) });
        page.drawText("Generated 100% locally in your browser via pdf-lib.", {
          x: 60,
          y: 690,
          size: 14,
          font: bodyFont,
          color: rgb(0.3, 0.3, 0.3),
        });
        page.drawText("Use PDF to Images, Stamp & Sign, or Metadata Scrub tabs to test.", {
          x: 60,
          y: 660,
          size: 13,
          font: bodyFont,
          color: rgb(0.3, 0.3, 0.3),
        });
      }
      const bytes = await doc.save();
      const sampleFile = new File([new Uint8Array(bytes)], "sample-brief.pdf", { type: "application/pdf" });
      await loadPdfFile(sampleFile);
      if (tab === "images-to-pdf") setTab("stamp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate sample PDF.");
    } finally {
      setIsBusy(false);
    }
  }, [loadPdfFile, tab]);

  const handleBuildImagesPdf = useCallback(async () => {
    if (images.length === 0) {
      setError("Add at least one image first.");
      return;
    }
    setIsBusy(true);
    setError(null);
    setStatusText(`Packing ${images.length} images into PDF...`);
    try {
      const pdfDoc = await PDFDocument.create();
      for (const item of images) {
        const { bytes, isPng, width, height } = await imageFileToPngOrJpgBytes(item.file);
        const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);

        let pageW = width;
        let pageH = height;
        let margin = 0;

        if (pageSize === "a4") {
          pageW = 595.28;
          pageH = 841.89;
          margin = pageMargin;
        } else if (pageSize === "letter") {
          pageW = 612;
          pageH = 792;
          margin = pageMargin;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        const availW = Math.max(10, pageW - margin * 2);
        const availH = Math.max(10, pageH - margin * 2);
        const scale = pageSize === "fit" ? 1 : Math.min(availW / width, availH / height);
        const drawW = width * scale;
        const drawH = height * scale;
        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      }

      const outBytes = await pdfDoc.save();
      triggerBlobDownload(new Blob([new Uint8Array(outBytes)], { type: "application/pdf" }), "images-packed.pdf");
      setStatusText(`Exported images-packed.pdf (${images.length} pages, ${formatFileSize(outBytes.length)})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate PDF from images.");
      setStatusText("PDF generation failed.");
    } finally {
      setIsBusy(false);
    }
  }, [images, pageMargin, pageSize]);

  const handleRenderPdfToImages = useCallback(async () => {
    if (!pdfBytes || !pdfFile) {
      setError("Load a PDF document first.");
      return;
    }
    setIsBusy(true);
    setError(null);
    setRenderedPages((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.url));
      return [];
    });
    const scale = exportDpi / 72;
    const mime = `image/${exportFormat}`;
    try {
      const results: RenderedPage[] = [];
      await withPdfDocument(pdfBytes.slice(), async (doc) => {
        for (let p = 1; p <= doc.numPages; p++) {
          setStatusText(`Rendering page ${p} of ${doc.numPages} at ${exportDpi} DPI...`);
          const page = await doc.getPage(p);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas context unavailable.");
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          const bytes = await canvasToBytes(canvas, mime, 0.92);
          const blob = new Blob([new Uint8Array(bytes)], { type: mime });
          results.push({
            pageNumber: p,
            bytes,
            url: URL.createObjectURL(blob),
            width: Math.round(viewport.width),
            height: Math.round(viewport.height),
            ext: exportFormat,
          });
        }
      });
      setRenderedPages(results);
      setStatusText(`Rendered ${results.length} page${results.length === 1 ? "" : "s"} at ${exportDpi} DPI (${exportFormat.toUpperCase()})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to render PDF pages.");
      setStatusText("Rendering failed.");
    } finally {
      setIsBusy(false);
    }
  }, [exportDpi, exportFormat, pdfBytes, pdfFile]);

  const handleDownloadImagesZip = useCallback(async () => {
    if (renderedPages.length === 0 || !pdfFile) return;
    const zip = new JSZip();
    const base = pdfFile.name.replace(/\.pdf$/i, "");
    for (const p of renderedPages) {
      zip.file(`${base}-page-${String(p.pageNumber).padStart(3, "0")}.${p.ext}`, p.bytes);
    }
    const blob = await zip.generateAsync({ type: "blob" });
    triggerBlobDownload(blob, `${base}-pages-${exportDpi}dpi.zip`);
  }, [exportDpi, pdfFile, renderedPages]);

  // Signature pad pointer handlers
  const handleSigDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    isDrawingRef.current = true;
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    canvas.setPointerCapture(e.pointerId);
  };

  const handleSigMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineTo(
      ((e.clientX - rect.left) / rect.width) * canvas.width,
      ((e.clientY - rect.top) / rect.height) * canvas.height
    );
    ctx.stroke();
    setHasDrawnSig(true);
  };

  const handleSigUp = () => {
    isDrawingRef.current = false;
  };

  const clearSignaturePad = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnSig(false);
  };

  const handleApplyStamp = useCallback(async () => {
    if (!pdfBytes || !pdfFile) {
      setError("Load a PDF document first.");
      return;
    }
    setIsBusy(true);
    setError(null);
    setStatusText(`Applying stamps to ${pdfFile.name}...`);
    try {
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      const total = doc.getPageCount();
      const targetPages = parsePageSelection(sigPages, total);
      const c = hexToRgb01(wmColor);
      const color = rgb(c.r, c.g, c.b);

      let sigImage = null as Awaited<ReturnType<PDFDocument["embedPng"]>> | null;
      if (sigMode === "draw" && sigCanvasRef.current && hasDrawnSig) {
        const blob = await new Promise<Blob | null>((res) => sigCanvasRef.current!.toBlob(res, "image/png"));
        if (blob) {
          sigImage = await doc.embedPng(new Uint8Array(await blob.arrayBuffer()));
        }
      } else if (sigMode === "type" && typedSig.trim()) {
        const sigPng = await renderTypedSignatureToPng(typedSig);
        sigImage = await doc.embedPng(sigPng);
      }

      const pages = doc.getPages();
      for (let i = 0; i < total; i++) {
        const page = pages[i];
        const { width, height } = page.getSize();
        const pageNum = i + 1;

        if (wmText.trim()) {
          const textW = font.widthOfTextAtSize(wmText, wmSize);
          let x = (width - textW) / 2;
          let y = height / 2;
          let rot = degrees(0);

          if (wmPosition === "diagonal") {
            x = width / 2 - textW * 0.35;
            y = height / 2 - textW * 0.25;
            rot = degrees(38);
          } else if (wmPosition === "top-left") {
            x = 28;
            y = height - wmSize - 24;
          } else if (wmPosition === "top-right") {
            x = width - textW - 28;
            y = height - wmSize - 24;
          } else if (wmPosition === "bottom-left") {
            x = 28;
            y = 28;
          } else if (wmPosition === "bottom-right") {
            x = width - textW - 28;
            y = 28;
          }

          page.drawText(wmText, { x, y, size: wmSize, font, color, opacity: wmOpacity, rotate: rot });
        }

        if (numStyle !== "none") {
          const label =
            numStyle === "page-of"
              ? `Page ${pageNum} of ${total}`
              : `${batesPrefix}${String(batesStart + i).padStart(batesDigits, "0")}`;
          const labelSize = 10;
          const labelW = font.widthOfTextAtSize(label, labelSize);
          page.drawText(label, {
            x: numStyle === "bates" ? width - labelW - 28 : (width - labelW) / 2,
            y: 18,
            size: labelSize,
            font,
            color: rgb(0.2, 0.2, 0.2),
            opacity: 0.9,
          });
        }

        if (sigImage && targetPages.has(pageNum)) {
          const dims = sigImage.scaleToFit(sigWidth, sigWidth * 0.45);
          page.drawImage(sigImage, {
            x: width - dims.width - 42,
            y: 44,
            width: dims.width,
            height: dims.height,
          });
        }
      }

      const out = await doc.save();
      const outName = `${pdfFile.name.replace(/\.pdf$/i, "")}-stamped.pdf`;
      triggerBlobDownload(new Blob([new Uint8Array(out)], { type: "application/pdf" }), outName);
      setStatusText(`Downloaded ${outName} (${formatFileSize(out.length)})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to stamp PDF.");
      setStatusText("Stamping failed.");
    } finally {
      setIsBusy(false);
    }
  }, [
    batesDigits,
    batesPrefix,
    batesStart,
    hasDrawnSig,
    numStyle,
    pdfBytes,
    pdfFile,
    sigMode,
    sigPages,
    sigWidth,
    typedSig,
    wmColor,
    wmOpacity,
    wmPosition,
    wmSize,
    wmText,
  ]);

  const handleSaveMetadata = useCallback(
    async (scrubAll: boolean) => {
      if (!pdfBytes || !pdfFile) {
        setError("Load a PDF document first.");
        return;
      }
      setIsBusy(true);
      setError(null);
      try {
        const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
        if (scrubAll) {
          doc.setTitle("");
          doc.setAuthor("");
          doc.setSubject("");
          doc.setKeywords([]);
          doc.setCreator("");
          doc.setProducer("");
          doc.catalog.delete(PDFName.of("Metadata"));
        } else {
          doc.setTitle(editTitle);
          doc.setAuthor(editAuthor);
          doc.setSubject(editSubject);
          doc.setKeywords(
            editKeywords
              .split(",")
              .map((k) => k.trim())
              .filter(Boolean)
          );
          doc.setCreator(editCreator);
          doc.setProducer(editProducer);
        }
        const out = await doc.save();
        const suffix = scrubAll ? "scrubbed" : "metadata";
        const outName = `${pdfFile.name.replace(/\.pdf$/i, "")}-${suffix}.pdf`;
        triggerBlobDownload(new Blob([new Uint8Array(out)], { type: "application/pdf" }), outName);
        await inspectMetadata(new Uint8Array(out));
        setPdfBytes(new Uint8Array(out));
        setStatusText(
          scrubAll
            ? `Scrubbed all metadata + XMP stream and downloaded ${outName}`
            : `Updated metadata and downloaded ${outName}`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update PDF metadata.");
      } finally {
        setIsBusy(false);
      }
    },
    [editAuthor, editCreator, editKeywords, editProducer, editSubject, editTitle, inspectMetadata, pdfBytes, pdfFile]
  );

  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(handleUniversalFiles, {
        description: "Load a PDF document or image files into PDF Studio.",
      }),
      {
        name: "switch_pdf_studio_tab",
        description: "Switch PDF Studio tab: images-to-pdf, pdf-to-images, stamp, or metadata.",
        inputSchema: {
          type: "object",
          properties: {
            tab: { type: "string", enum: ["images-to-pdf", "pdf-to-images", "stamp", "metadata"] },
          },
          required: ["tab"],
        },
        execute: (args: Record<string, unknown>) => {
          const t = args.tab;
          if (t === "images-to-pdf" || t === "pdf-to-images" || t === "stamp" || t === "metadata") {
            setTab(t);
            return `Switched PDF Studio to ${t}.`;
          }
          return "Invalid tab.";
        },
      },
    ],
    [handleUniversalFiles]
  );

  useWebMCP(webMcpTools);

  const toolState = isBusy ? "processing" : error ? "error" : pdfFile || images.length > 0 ? "ready" : "idle";

  return (
    <ToolPageShell
      toolId="pdf-studio"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={handleTrySamplePdf}
          disabled={isBusy}
          className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] disabled:opacity-50"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample PDF</span>
        </button>
      }
    >
      <QueryParamSync onTab={setTab} />

      {/* Tabs */}
      <div className="inline-flex w-fit flex-wrap border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]" role="tablist" aria-label="PDF Studio modes">
        {(
          [
            { id: "images-to-pdf", label: "Images to PDF", icon: "ImageIcon" },
            { id: "pdf-to-images", label: "PDF to images", icon: "FileImage" },
            { id: "stamp", label: "Stamp & sign", icon: "FileCheck" },
            { id: "metadata", label: "Metadata & scrub", icon: "ShieldCheck" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              setTab(item.id);
              setError(null);
            }}
            className={`inline-flex h-11 items-center gap-2 px-4 text-sm font-bold ${
              tab === item.id
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            <ToolIcon name={item.icon} size={15} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-3 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* Shared PDF Uploader for non-images-to-pdf tabs */}
      {tab !== "images-to-pdf" && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files[0]) void loadPdfFile(e.dataTransfer.files[0]);
          }}
          onClick={() => pdfInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              pdfInputRef.current?.click();
            }
          }}
          role="button"
          tabIndex={0}
          aria-label="Select or drop PDF file"
          className="neo-dropzone flex cursor-pointer items-center justify-between gap-4 px-5 py-4"
        >
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) void loadPdfFile(e.target.files[0]);
            }}
          />
          <div className="flex items-center gap-3 min-w-0">
            <UploadIconButton as="span" size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-[var(--text-main)]">
                {pdfFile ? pdfFile.name : "Drop or choose a PDF document"}
              </p>
              <p className="text-xs text-[var(--text-soft)] tabular-nums">
                {pdfFile && metaInfo
                  ? `${formatFileSize(pdfFile.size)} · ${metaInfo.pages.length} page${metaInfo.pages.length === 1 ? "" : "s"}`
                  : "Shared across PDF to images, Stamp & sign, and Metadata tabs"}
              </p>
            </div>
          </div>
          <span className="shrink-0 border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-3 py-1.5 text-xs font-bold">
            {pdfFile ? "Replace PDF" : "Browse"}
          </span>
        </div>
      )}

      {/* TAB 1: Images to PDF */}
      {tab === "images-to-pdf" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-8">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files.length) addImageFiles(Array.from(e.dataTransfer.files));
              }}
              onClick={() => imgInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  imgInputRef.current?.click();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label="Add images to pack into PDF"
              className="neo-dropzone flex min-h-[150px] cursor-pointer flex-col items-center justify-center p-6 text-center"
            >
              <input
                ref={imgInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/bmp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) addImageFiles(Array.from(e.target.files));
                }}
              />
              <UploadIconButton as="span" className="mb-3" />
              <p className="text-sm font-bold">Drop PNG, JPG, or WebP images (multiple allowed)</p>
              <p className="text-xs text-[var(--text-soft)]">Click to add more files in sequence</p>
            </div>

            {images.length > 0 && (
              <div className="neo-panel divide-y divide-black/15">
                {images.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-3 p-3">
                    <span className="w-6 text-xs font-black tabular-nums text-[var(--text-soft)]">
                      {idx + 1}.
                    </span>
                    <img
                      src={item.url}
                      alt={item.file.name}
                      className="h-12 w-12 shrink-0 border border-[var(--border-main)] object-cover bg-white"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{item.file.name}</p>
                      <p className="text-xs text-[var(--text-soft)] tabular-nums">{formatFileSize(item.file.size)}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveImage(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${item.file.name} up`}
                        className="h-8 w-8 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] text-xs font-bold disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveImage(idx, 1)}
                        disabled={idx === images.length - 1}
                        aria-label={`Move ${item.file.name} down`}
                        className="h-8 w-8 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] text-xs font-bold disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => removeImage(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel)] hover:bg-[var(--color-danger)]/20"
                      >
                        <ToolIcon name="Trash2" size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="neo-panel flex flex-col gap-4 p-5 lg:col-span-4">
            <h2 className="text-sm font-bold">Page layout</h2>
            <div>
              <label htmlFor="pdf-page-size" className="mb-1 block text-xs font-bold">Page size</label>
              <select
                id="pdf-page-size"
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as PageSizePreset)}
                className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2.5 text-sm"
              >
                <option value="a4">A4 (595 x 842 pt)</option>
                <option value="letter">US Letter (612 x 792 pt)</option>
                <option value="fit">Fit to image dimensions</option>
              </select>
            </div>
            {pageSize !== "fit" && (
              <div>
                <label htmlFor="pdf-margin" className="mb-1 flex justify-between text-xs font-bold">
                  <span>Margin</span>
                  <span className="tabular-nums">{pageMargin} pt</span>
                </label>
                <input
                  id="pdf-margin"
                  type="range"
                  min={0}
                  max={72}
                  value={pageMargin}
                  onChange={(e) => setPageMargin(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            )}
            <button
              type="button"
              onClick={handleBuildImagesPdf}
              disabled={images.length === 0 || isBusy}
              className="neo-button inline-flex h-11 items-center justify-center gap-2 bg-[var(--color-accent)] px-4 text-sm font-black text-[var(--color-accent-ink)]"
            >
              <ToolIcon name="Download" size={15} />
              <span>Export PDF ({images.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: PDF to Images */}
      {tab === "pdf-to-images" && (
        <div className="flex flex-col gap-4">
          <div className="neo-panel flex flex-wrap items-end gap-4 p-5">
            <div>
              <label htmlFor="export-img-fmt" className="mb-1 block text-xs font-bold">Format</label>
              <select
                id="export-img-fmt"
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as ImageExportFormat)}
                className="h-10 border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm"
              >
                <option value="png">PNG (lossless)</option>
                <option value="jpeg">JPEG (compact)</option>
                <option value="webp">WebP (modern)</option>
              </select>
            </div>
            <div>
              <label htmlFor="export-dpi" className="mb-1 block text-xs font-bold">Resolution</label>
              <select
                id="export-dpi"
                value={exportDpi}
                onChange={(e) => setExportDpi(Number(e.target.value) as 72 | 150 | 300)}
                className="h-10 border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm"
              >
                <option value={72}>72 DPI (Screen preview)</option>
                <option value={150}>150 DPI (Standard)</option>
                <option value={300}>300 DPI (Print quality)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={handleRenderPdfToImages}
              disabled={!pdfBytes || isBusy}
              className="neo-button inline-flex h-10 items-center gap-2 bg-[var(--color-accent)] px-5 text-sm font-black text-[var(--color-accent-ink)]"
            >
              <ToolIcon name="FileImage" size={15} />
              <span>Render pages</span>
            </button>
            {renderedPages.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadImagesZip}
                className="inline-flex h-10 items-center gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 text-sm font-bold hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="Archive" size={15} />
                <span>Download ZIP ({renderedPages.length})</span>
              </button>
            )}
          </div>

          {renderedPages.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {renderedPages.map((p) => (
                <div key={p.pageNumber} className="neo-panel flex flex-col gap-2 p-3">
                  <img
                    src={p.url}
                    alt={`Rendered page ${p.pageNumber}`}
                    className="aspect-[3/4] w-full border border-[var(--border-main)] bg-white object-contain"
                  />
                  <div className="flex items-center justify-between gap-2 text-xs font-bold tabular-nums">
                    <span>
                      Page {p.pageNumber} ({p.width}x{p.height})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        triggerBlobDownload(
                          new Blob([new Uint8Array(p.bytes)], { type: `image/${p.ext}` }),
                          `page-${p.pageNumber}.${p.ext}`
                        )
                      }
                      className="inline-flex h-7 items-center gap-1 border border-[var(--border-main)] px-2 hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                    >
                      <ToolIcon name="Download" size={12} />
                      <span>.{p.ext}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Stamp, Bates & Sign */}
      {tab === "stamp" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="neo-panel flex flex-col gap-4 p-5">
            <h2 className="text-sm font-bold">Watermark & numbering</h2>
            <div>
              <label htmlFor="wm-text" className="mb-1 block text-xs font-bold">Watermark text (leave empty to skip)</label>
              <input
                id="wm-text"
                type="text"
                value={wmText}
                onChange={(e) => setWmText(e.target.value)}
                className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wm-pos" className="mb-1 block text-xs font-bold">Position</label>
                <select
                  id="wm-pos"
                  value={wmPosition}
                  onChange={(e) => setWmPosition(e.target.value as StampPosition)}
                  className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-sm"
                >
                  <option value="diagonal">Diagonal center</option>
                  <option value="center">Horizontal center</option>
                  <option value="top-left">Top left</option>
                  <option value="top-right">Top right</option>
                  <option value="bottom-left">Bottom left</option>
                  <option value="bottom-right">Bottom right</option>
                </select>
              </div>
              <div>
                <label htmlFor="wm-color" className="mb-1 block text-xs font-bold">Color</label>
                <input
                  id="wm-color"
                  type="color"
                  value={wmColor}
                  onChange={(e) => setWmColor(e.target.value)}
                  className="h-10 w-full cursor-pointer border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-1"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wm-size" className="mb-1 flex justify-between text-xs font-bold">
                  <span>Font size</span>
                  <span className="tabular-nums">{wmSize} pt</span>
                </label>
                <input id="wm-size" type="range" min={12} max={96} value={wmSize} onChange={(e) => setWmSize(Number(e.target.value))} className="w-full" />
              </div>
              <div>
                <label htmlFor="wm-opacity" className="mb-1 flex justify-between text-xs font-bold">
                  <span>Opacity</span>
                  <span className="tabular-nums">{Math.round(wmOpacity * 100)}%</span>
                </label>
                <input
                  id="wm-opacity"
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={wmOpacity}
                  onChange={(e) => setWmOpacity(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            <div className="border-t border-black/15 pt-3">
              <label htmlFor="num-style" className="mb-1 block text-xs font-bold">Page / Bates numbering</label>
              <select
                id="num-style"
                value={numStyle}
                onChange={(e) => setNumStyle(e.target.value as NumberingStyle)}
                className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-sm"
              >
                <option value="none">None</option>
                <option value="page-of">Page X of Y (footer center)</option>
                <option value="bates">Legal Bates numbering (bottom right)</option>
              </select>
              {numStyle === "bates" && (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="bates-prefix" className="mb-1 block text-xs font-bold">Prefix</label>
                    <input id="bates-prefix" type="text" value={batesPrefix} onChange={(e) => setBatesPrefix(e.target.value)} className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 font-mono text-xs" />
                  </div>
                  <div>
                    <label htmlFor="bates-start" className="mb-1 block text-xs font-bold">Start #</label>
                    <input id="bates-start" type="number" min={1} value={batesStart} onChange={(e) => setBatesStart(Math.max(1, Number(e.target.value) || 1))} className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 font-mono text-xs tabular-nums" />
                  </div>
                  <div>
                    <label htmlFor="bates-digits" className="mb-1 block text-xs font-bold">Digits</label>
                    <input id="bates-digits" type="number" min={3} max={10} value={batesDigits} onChange={(e) => setBatesDigits(Math.min(10, Math.max(3, Number(e.target.value) || 6)))} className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 font-mono text-xs tabular-nums" />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="neo-panel flex flex-col justify-between gap-4 p-5">
            <div className="flex flex-col gap-3">
              <h2 className="text-sm font-bold">Signature overlay</h2>
              <div className="flex gap-2">
                {(["none", "draw", "type"] as SignatureMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={sigMode === m}
                    onClick={() => setSigMode(m)}
                    className={`h-9 flex-1 border-2 border-[var(--border-main)] text-xs font-bold ${
                      sigMode === m
                        ? "bg-[var(--text-main)] text-[var(--bg-panel)]"
                        : "bg-[var(--bg-page)] hover:bg-[var(--bg-panel-muted)]"
                    }`}
                  >
                    {m === "none" ? "No signature" : m === "draw" ? "Draw" : "Type"}
                  </button>
                ))}
              </div>

              {sigMode === "draw" && (
                <div>
                  <canvas
                    ref={sigCanvasRef}
                    width={520}
                    height={150}
                    onPointerDown={handleSigDown}
                    onPointerMove={handleSigMove}
                    onPointerUp={handleSigUp}
                    onPointerLeave={handleSigUp}
                    className="w-full touch-none border-2 border-[var(--border-main)] bg-white cursor-crosshair"
                  />
                  <button type="button" onClick={clearSignaturePad} className="mt-2 text-xs font-bold underline">
                    Clear drawing
                  </button>
                </div>
              )}

              {sigMode === "type" && (
                <input
                  type="text"
                  value={typedSig}
                  onChange={(e) => setTypedSig(e.target.value)}
                  placeholder="Type your signature"
                  className="h-12 w-full border-2 border-[var(--border-main)] bg-white px-3 font-serif text-2xl italic text-black"
                />
              )}

              {sigMode !== "none" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="sig-pages" className="mb-1 block text-xs font-bold">Pages (e.g. last, all, 1,3)</label>
                    <input id="sig-pages" type="text" value={sigPages} onChange={(e) => setSigPages(e.target.value)} className="h-9 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs" />
                  </div>
                  <div>
                    <label htmlFor="sig-width" className="mb-1 flex justify-between text-xs font-bold">
                      <span>Width</span>
                      <span className="tabular-nums">{sigWidth} pt</span>
                    </label>
                    <input id="sig-width" type="range" min={80} max={260} value={sigWidth} onChange={(e) => setSigWidth(Number(e.target.value))} className="w-full" />
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleApplyStamp}
              disabled={!pdfBytes || isBusy}
              className="neo-button inline-flex h-12 items-center justify-center gap-2 bg-[var(--color-accent)] px-6 text-sm font-black text-[var(--color-accent-ink)]"
            >
              <ToolIcon name="Download" size={16} />
              <span>Apply & download stamped PDF</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: Metadata Inspector & Scrubber */}
      {tab === "metadata" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="neo-panel flex flex-col gap-3 p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold">Edit PDF metadata dictionary</h2>
              {metaInfo && (
                <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2 py-0.5 text-xs font-bold">
                  XMP stream: {metaInfo.hasXmp ? "Present" : "None"}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                { id: "m-title", label: "Title", val: editTitle, set: setEditTitle },
                { id: "m-author", label: "Author", val: editAuthor, set: setEditAuthor },
                { id: "m-subject", label: "Subject", val: editSubject, set: setEditSubject },
                { id: "m-keywords", label: "Keywords (comma-separated)", val: editKeywords, set: setEditKeywords },
                { id: "m-creator", label: "Creator", val: editCreator, set: setEditCreator },
                { id: "m-producer", label: "Producer", val: editProducer, set: setEditProducer },
              ].map((field) => (
                <div key={field.id}>
                  <label htmlFor={field.id} className="mb-1 block text-xs font-bold">{field.label}</label>
                  <input
                    id={field.id}
                    type="text"
                    disabled={!metaInfo}
                    value={field.val}
                    onChange={(e) => field.set(e.target.value)}
                    className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2.5 text-sm disabled:opacity-50"
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSaveMetadata(false)}
                disabled={!pdfBytes || isBusy}
                className="neo-button inline-flex h-11 items-center gap-2 bg-[var(--color-accent)] px-5 text-sm font-black text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Download" size={15} />
                <span>Save edited PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveMetadata(true)}
                disabled={!pdfBytes || isBusy}
                className="inline-flex h-11 items-center gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 text-sm font-bold hover:bg-[var(--color-danger)]/20 disabled:opacity-40"
              >
                <ToolIcon name="Trash2" size={15} />
                <span>Scrub all metadata & XMP</span>
              </button>
            </div>
          </div>

          <div className="neo-panel p-5 lg:col-span-5">
            <h2 className="text-sm font-bold">Document dates & page dimensions</h2>
            {metaInfo ? (
              <div className="mt-3 space-y-3 text-xs tabular-nums">
                <div className="border border-black/15 bg-[var(--bg-page)] p-3 space-y-1">
                  <p><span className="text-[var(--text-soft)]">Created:</span> <strong>{metaInfo.creationDate}</strong></p>
                  <p><span className="text-[var(--text-soft)]">Modified:</span> <strong>{metaInfo.modificationDate}</strong></p>
                </div>
                <div className="max-h-56 overflow-y-auto border border-black/15 divide-y divide-black/10">
                  {metaInfo.pages.map((p) => (
                    <div key={p.page} className="flex justify-between px-3 py-1.5">
                      <span className="font-bold">Page {p.page}</span>
                      <span className="text-[var(--text-soft)]">{p.widthPt} x {p.heightPt} pt</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-[var(--text-soft)]">Load a PDF above or click Try sample PDF to inspect its metadata and page geometry.</p>
            )}
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
