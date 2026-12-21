"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import JSZip from "jszip";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import ImageDropzone from "@/components/images/ImageDropzone";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { useWebMCP } from "@/hooks/useWebMCP";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import {
  canvasToBlob,
  encodeBmpFromCanvas,
  extractImagesFromClipboard,
  generateSampleImageFile,
  loadImageFromFile,
  sanitizeFilenameBase,
  supportsCanvasMimeType,
} from "@/lib/images/canvasHelpers";
import { encodeIcoFromSource } from "@/lib/images/icoEncoder";

type OutputFormat = "webp" | "png" | "jpeg" | "avif" | "bmp" | "ico";
type ResizeMode = "none" | "px" | "percent";

interface LoadedImageItem {
  id: string;
  file: File;
  name: string;
  originalBytes: number;
  width: number;
  height: number;
  previewUrl: string;
  convertedBlob: Blob | null;
  convertedUrl: string | null;
  convertedBytes: number | null;
  outWidth: number | null;
  outHeight: number | null;
  outputFilename: string;
  error?: string;
}

const FORMAT_OPTIONS: Array<{
  id: OutputFormat;
  label: string;
  mime: string;
  ext: string;
  lossy: boolean;
}> = [
  { id: "webp", label: "WebP", mime: "image/webp", ext: "webp", lossy: true },
  { id: "png", label: "PNG", mime: "image/png", ext: "png", lossy: false },
  { id: "jpeg", label: "JPEG", mime: "image/jpeg", ext: "jpg", lossy: true },
  { id: "avif", label: "AVIF", mime: "image/avif", ext: "avif", lossy: true },
  { id: "bmp", label: "BMP", mime: "image/bmp", ext: "bmp", lossy: false },
  { id: "ico", label: "ICO (16/32/48)", mime: "image/x-icon", ext: "ico", lossy: false },
];

const HOW_IT_WORKS = [
  "Drop one or multiple images, paste from your clipboard (Cmd/Ctrl+V), or click Try sample.",
  "Choose an output format (WebP, PNG, JPEG, AVIF, BMP, or multi-size ICO), optional resize dimensions, and lossy quality.",
  "Inspect the interactive before/after split preview and exact tabular byte savings calculated directly in browser RAM.",
  "Download each converted image individually or bundle the entire batch into a single ZIP archive using JSZip.",
];

const FAQS = [
  {
    question: "Are my images uploaded to a server for compression?",
    answer:
      "No. Every conversion, resize, and ZIP archive runs 100% locally in your browser using Canvas 2D and binary encoders. Zero bytes leave your device.",
  },
  {
    question: "Why is AVIF disabled or unavailable in my browser?",
    answer:
      "Canvas AVIF encoding depends on browser encoder support. This tool feature-detects native image/avif encoding and disables it automatically when unsupported.",
  },
  {
    question: "What resolutions are inside an exported ICO file?",
    answer:
      "Multi-resolution ICO files pack crisp 16×16, 32×32, and 48×48 PNG frames into a single standard .ico container compatible with browsers and Windows.",
  },
];

function parseInitialFormat(raw: string | null): OutputFormat {
  const v = (raw ?? "").toLowerCase();
  if (v === "webp" || v === "png" || v === "jpeg" || v === "avif" || v === "bmp" || v === "ico") {
    return v;
  }
  if (v === "jpg") return "jpeg";
  return "webp";
}

function parseInitialQuality(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 10 || n > 100) return 82;
  return Math.round(n);
}

function ImageConverterWorkspace({
  onStatus,
}: {
  onStatus: (state: "idle" | "processing" | "ready" | "error", text: string) => void;
}) {
  const searchParams = useSearchParams();

  const [format, setFormat] = useState<OutputFormat>(() =>
    parseInitialFormat(searchParams.get("format"))
  );
  const [quality, setQuality] = useState<number>(() =>
    parseInitialQuality(searchParams.get("quality"))
  );
  const [resizeMode, setResizeMode] = useState<ResizeMode>("none");
  const [targetWidth, setTargetWidth] = useState<string>("1200");
  const [targetHeight, setTargetHeight] = useState<string>("");
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [percentScale, setPercentScale] = useState<number>(75);
  const [jpegBg, setJpegBg] = useState<string>("#ffffff");

  const [items, setItems] = useState<LoadedImageItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [splitPos, setSplitPos] = useState<number>(50);
  const [busy, setBusy] = useState<boolean>(false);

  const [mimeSupport] = useState<Record<OutputFormat, boolean>>(() => ({
    webp: supportsCanvasMimeType("image/webp"),
    png: true,
    jpeg: true,
    avif: supportsCanvasMimeType("image/avif"),
    bmp: true,
    ico: true,
  }));

  const itemsRef = useRef<LoadedImageItem[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
        if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
      }
    };
  }, []);

  const convertOne = useCallback(
    async (
      item: LoadedImageItem,
      opts: {
        format: OutputFormat;
        quality: number;
        resizeMode: ResizeMode;
        targetWidth: string;
        targetHeight: string;
        lockAspect: boolean;
        percentScale: number;
        jpegBg: string;
      }
    ): Promise<LoadedImageItem> => {
      try {
        const img = new Image();
        img.decoding = "async";
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error("Decode failed."));
          img.src = item.previewUrl;
        });

        let outW = item.width;
        let outH = item.height;

        if (opts.resizeMode === "percent") {
          const factor = Math.max(0.05, Math.min(4, opts.percentScale / 100));
          outW = Math.max(1, Math.round(item.width * factor));
          outH = Math.max(1, Math.round(item.height * factor));
        } else if (opts.resizeMode === "px") {
          const reqW = parseInt(opts.targetWidth, 10);
          const reqH = parseInt(opts.targetHeight, 10);
          const ratio = item.width / Math.max(1, item.height);
          if (opts.lockAspect) {
            if (Number.isFinite(reqW) && reqW > 0) {
              outW = reqW;
              outH = Math.max(1, Math.round(reqW / ratio));
            } else if (Number.isFinite(reqH) && reqH > 0) {
              outH = reqH;
              outW = Math.max(1, Math.round(reqH * ratio));
            }
          } else {
            if (Number.isFinite(reqW) && reqW > 0) outW = reqW;
            if (Number.isFinite(reqH) && reqH > 0) outH = reqH;
          }
        }

        const safeFormat =
          opts.format === "avif" && !supportsCanvasMimeType("image/avif")
            ? "webp"
            : opts.format;
        const fmtMeta = FORMAT_OPTIONS.find((f) => f.id === safeFormat) ?? FORMAT_OPTIONS[0];
        const base = sanitizeFilenameBase(item.name);
        const outputFilename = `${base}.${fmtMeta.ext}`;

        let blob: Blob;
        if (safeFormat === "ico") {
          blob = await encodeIcoFromSource(img, [16, 32, 48]);
          outW = 48;
          outH = 48;
        } else {
          const canvas = document.createElement("canvas");
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas unavailable.");
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          if (safeFormat === "jpeg" || safeFormat === "bmp") {
            ctx.fillStyle = opts.jpegBg;
            ctx.fillRect(0, 0, outW, outH);
          }
          ctx.drawImage(img, 0, 0, outW, outH);

          if (safeFormat === "bmp") {
            blob = encodeBmpFromCanvas(canvas);
          } else {
            blob = await canvasToBlob(
              canvas,
              fmtMeta.mime,
              fmtMeta.lossy ? opts.quality / 100 : undefined
            );
          }
        }

        if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
        const convertedUrl = URL.createObjectURL(blob);

        return {
          ...item,
          convertedBlob: blob,
          convertedUrl,
          convertedBytes: blob.size,
          outWidth: outW,
          outHeight: outH,
          outputFilename,
          error: undefined,
        };
      } catch (err) {
        return {
          ...item,
          error: err instanceof Error ? err.message : "Conversion failed.",
        };
      }
    },
    []
  );

  const runBatchConvert = useCallback(
    async (
      sourceItems: LoadedImageItem[],
      overrides?: Partial<{
        format: OutputFormat;
        quality: number;
        resizeMode: ResizeMode;
        targetWidth: string;
        targetHeight: string;
        lockAspect: boolean;
        percentScale: number;
        jpegBg: string;
      }>
    ) => {
      if (sourceItems.length === 0) return;
      const opts = {
        format: overrides?.format ?? format,
        quality: overrides?.quality ?? quality,
        resizeMode: overrides?.resizeMode ?? resizeMode,
        targetWidth: overrides?.targetWidth ?? targetWidth,
        targetHeight: overrides?.targetHeight ?? targetHeight,
        lockAspect: overrides?.lockAspect ?? lockAspect,
        percentScale: overrides?.percentScale ?? percentScale,
        jpegBg: overrides?.jpegBg ?? jpegBg,
      };
      setBusy(true);
      onStatus("processing", `Converting ${sourceItems.length} image(s) to ${opts.format.toUpperCase()}...`);
      const updated: LoadedImageItem[] = [];
      for (const item of sourceItems) {
        updated.push(await convertOne(item, opts));
      }
      setItems(updated);
      setBusy(false);

      const totalOrig = updated.reduce((s, i) => s + i.originalBytes, 0);
      const totalNew = updated.reduce((s, i) => s + (i.convertedBytes ?? i.originalBytes), 0);
      const pct = totalOrig > 0 ? Math.round(((totalOrig - totalNew) / totalOrig) * 100) : 0;
      const deltaText = pct >= 0 ? `${pct}% smaller` : `${Math.abs(pct)}% larger`;
      onStatus(
        "ready",
        `Ready · ${updated.length} file(s) · ${formatFileSize(totalOrig)} → ${formatFileSize(totalNew)} (${deltaText})`
      );
    },
    [convertOne, format, jpegBg, lockAspect, onStatus, percentScale, quality, resizeMode, targetHeight, targetWidth]
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      const imageFiles = files.filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|avif|gif|bmp|svg)$/i.test(f.name));
      if (imageFiles.length === 0) {
        onStatus("error", "Please select valid image files (PNG, JPEG, WebP, AVIF, GIF, BMP, SVG).");
        return;
      }
      setBusy(true);
      onStatus("processing", `Loading ${imageFiles.length} image(s)...`);

      const loaded: LoadedImageItem[] = [];
      for (const file of imageFiles) {
        try {
          const { width, height, url } = await loadImageFromFile(file);
          loaded.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            name: file.name,
            originalBytes: file.size,
            width,
            height,
            previewUrl: url,
            convertedBlob: null,
            convertedUrl: null,
            convertedBytes: null,
            outWidth: null,
            outHeight: null,
            outputFilename: file.name,
          });
        } catch {
          // Skip unreadable image
        }
      }

      if (loaded.length === 0) {
        setBusy(false);
        onStatus("error", "Could not decode any of the selected images.");
        return;
      }

      const merged = [...itemsRef.current, ...loaded];
      setItems(merged);
      setSelectedId((prev) => prev ?? loaded[0].id);
      await runBatchConvert(merged);
    },
    [onStatus, runBatchConvert]
  );

  // Consume handoff files from homepage universal dropzone
  useHandoffFiles((handedOff) => {
    void addFiles(handedOff);
  });

  // Clipboard paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = extractImagesFromClipboard(e);
      if (files.length > 0) {
        e.preventDefault();
        void addFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const handleTrySample = useCallback(async () => {
    const sample = await generateSampleImageFile("photo");
    await addFiles([sample]);
  }, [addFiles]);

  const handleDownloadZip = useCallback(async () => {
    const readyItems = itemsRef.current.filter((i) => i.convertedBlob);
    if (readyItems.length === 0) return;
    onStatus("processing", "Packing ZIP archive locally...");
    const zip = new JSZip();
    const usedNames = new Map<string, number>();
    for (const item of readyItems) {
      const base = item.outputFilename;
      const count = usedNames.get(base) ?? 0;
      usedNames.set(base, count + 1);
      const finalName =
        count === 0
          ? base
          : base.replace(/(\.[^.]+)$/, `-${count + 1}$1`);
      zip.file(finalName, item.convertedBlob!);
    }
    const zipBlob = await zip.generateAsync({ type: "blob" });
    triggerBlobDownload(zipBlob, `nocaputils-converted-${format}.zip`);
    onStatus("ready", `Downloaded ${readyItems.length} file(s) as ZIP (${formatFileSize(zipBlob.size)})`);
  }, [format, onStatus]);

  const handleRemove = useCallback(
    (id: string) => {
      const target = itemsRef.current.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        if (target.convertedUrl) URL.revokeObjectURL(target.convertedUrl);
      }
      const next = itemsRef.current.filter((i) => i.id !== id);
      setItems(next);
      setSelectedId((prev) => (prev === id ? next[0]?.id ?? null : prev));
      if (next.length === 0) onStatus("idle", "Ready for input");
    },
    [onStatus]
  );

  const handleClearAll = useCallback(() => {
    for (const item of itemsRef.current) {
      URL.revokeObjectURL(item.previewUrl);
      if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
    }
    setItems([]);
    setSelectedId(null);
    onStatus("idle", "Ready for input");
  }, [onStatus]);

  // Register WebMCP tools
  useWebMCP(
    useMemo(
      () => [
        createAgentFileLoadTool(addFiles, {
          name: "load_image_for_conversion",
          description: "Inject an image file via base64 or data_url into the Image Converter & Compressor.",
        }),
        {
          name: "configure_and_convert",
          description: "Set target format and quality and re-convert all loaded images.",
          inputSchema: {
            type: "object",
            properties: {
              format: { type: "string", enum: ["webp", "png", "jpeg", "avif", "bmp", "ico"] },
              quality: { type: "number", minimum: 10, maximum: 100 },
            },
          },
          execute: async (args) => {
            const nextFmt = parseInitialFormat(typeof args.format === "string" ? args.format : format);
            const nextQ = typeof args.quality === "number" ? Math.max(10, Math.min(100, Math.round(args.quality))) : quality;
            setFormat(nextFmt);
            setQuality(nextQ);
            if (itemsRef.current.length > 0) {
              await runBatchConvert(itemsRef.current, { format: nextFmt, quality: nextQ });
              return `Converted ${itemsRef.current.length} image(s) to ${nextFmt.toUpperCase()} at quality ${nextQ}.`;
            }
            return `Updated target settings to ${nextFmt.toUpperCase()} (quality ${nextQ}). Load an image to convert.`;
          },
        },
        {
          name: "download_converted_zip",
          description: "Bundle all converted images into a ZIP download.",
          execute: async () => {
            await handleDownloadZip();
            return "Triggered ZIP download.";
          },
        },
      ],
      [addFiles, format, handleDownloadZip, quality, runBatchConvert]
    )
  );

  const activeItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const activeFmtMeta = FORMAT_OPTIONS.find((f) => f.id === format) ?? FORMAT_OPTIONS[0];
  const totalOrig = items.reduce((s, i) => s + i.originalBytes, 0);
  const totalNew = items.reduce((s, i) => s + (i.convertedBytes ?? 0), 0);
  const totalDeltaPct =
    totalOrig > 0 && totalNew > 0
      ? Math.round(((totalOrig - totalNew) / totalOrig) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Controls Bar */}
      <div className="neo-panel p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Format Selection */}
          <div className="lg:col-span-5">
            <p className="mb-2 text-xs font-bold text-[var(--text-soft)]">Output format</p>
            <div className="grid grid-cols-3 gap-2">
              {FORMAT_OPTIONS.map((opt) => {
                const supported = mimeSupport[opt.id];
                const selected = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!supported}
                    aria-pressed={selected}
                    onClick={() => {
                      setFormat(opt.id);
                      if (items.length > 0) void runBatchConvert(items, { format: opt.id });
                    }}
                    className={`border-2 border-[var(--border-main)] px-2.5 py-2 text-xs font-bold transition-colors ${
                      !supported
                        ? "cursor-not-allowed bg-[var(--bg-panel-muted)] opacity-45"
                        : selected
                          ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                          : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                    }`}
                    title={!supported ? `${opt.label} encoding is not supported by this browser` : opt.label}
                  >
                    {opt.label}
                    {!supported && <span className="block text-[10px] font-medium">Unsupported</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality & Background */}
          <div className="lg:col-span-3">
            <div className="mb-2 flex items-center justify-between">
              <label htmlFor="conv-quality" className="text-xs font-bold text-[var(--text-soft)]">
                Quality
              </label>
              <span className="text-xs font-bold text-[var(--text-main)] tabular-nums">
                {activeFmtMeta.lossy ? `${quality}%` : "Lossless"}
              </span>
            </div>
            <input
              id="conv-quality"
              type="range"
              min={10}
              max={100}
              value={quality}
              disabled={!activeFmtMeta.lossy}
              onChange={(e) => setQuality(Number(e.target.value))}
              onMouseUp={() => {
                if (items.length > 0 && activeFmtMeta.lossy) void runBatchConvert(items, { quality });
              }}
              onTouchEnd={() => {
                if (items.length > 0 && activeFmtMeta.lossy) void runBatchConvert(items, { quality });
              }}
              onKeyUp={() => {
                if (items.length > 0 && activeFmtMeta.lossy) void runBatchConvert(items, { quality });
              }}
              className="w-full accent-[var(--color-ink)]"
            />
            {(format === "jpeg" || format === "bmp") && (
              <div className="mt-3 flex items-center gap-2">
                <label htmlFor="conv-bg" className="text-xs font-semibold text-[var(--text-soft)]">
                  Matte bg
                </label>
                <input
                  id="conv-bg"
                  type="color"
                  value={jpegBg}
                  onChange={(e) => {
                    setJpegBg(e.target.value);
                    if (items.length > 0) void runBatchConvert(items, { jpegBg: e.target.value });
                  }}
                  className="h-7 w-9 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
                />
              </div>
            )}
          </div>

          {/* Resize Options */}
          <div className="lg:col-span-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-soft)]">Resize</span>
              <div className="flex border-2 border-[var(--border-main)]">
                {(["none", "px", "percent"] as ResizeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={resizeMode === mode}
                    onClick={() => {
                      setResizeMode(mode);
                      if (items.length > 0) void runBatchConvert(items, { resizeMode: mode });
                    }}
                    className={`px-2 py-0.5 text-[11px] font-bold ${
                      resizeMode === mode
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                    }`}
                  >
                    {mode === "none" ? "Original" : mode === "px" ? "px" : "%"}
                  </button>
                ))}
              </div>
            </div>

            {resizeMode === "px" && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="conv-w" className="sr-only">Width in pixels</label>
                <input
                  id="conv-w"
                  type="number"
                  min={1}
                  max={8192}
                  placeholder="Width"
                  value={targetWidth}
                  onChange={(e) => setTargetWidth(e.target.value)}
                  className="w-24 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold tabular-nums"
                />
                <span className="text-xs font-bold text-[var(--text-soft)]">×</span>
                <label htmlFor="conv-h" className="sr-only">Height in pixels</label>
                <input
                  id="conv-h"
                  type="number"
                  min={1}
                  max={8192}
                  placeholder={lockAspect ? "Auto" : "Height"}
                  value={targetHeight}
                  onChange={(e) => setTargetHeight(e.target.value)}
                  className="w-24 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold tabular-nums"
                />
                <button
                  type="button"
                  aria-pressed={lockAspect}
                  onClick={() => setLockAspect((v) => !v)}
                  className={`border-2 border-[var(--border-main)] px-2 py-1 text-[11px] font-bold ${
                    lockAspect
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                  }`}
                >
                  {lockAspect ? "Locked" : "Free"}
                </button>
              </div>
            )}

            {resizeMode === "percent" && (
              <div className="flex items-center gap-3">
                <label htmlFor="conv-pct" className="sr-only">Scale percentage</label>
                <input
                  id="conv-pct"
                  type="range"
                  min={10}
                  max={200}
                  step={5}
                  value={percentScale}
                  onChange={(e) => setPercentScale(Number(e.target.value))}
                  className="flex-1 accent-[var(--color-ink)]"
                />
                <span className="w-11 text-right text-xs font-bold tabular-nums">{percentScale}%</span>
              </div>
            )}

            {resizeMode !== "none" && items.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runBatchConvert(items)}
                className="mt-2.5 inline-flex items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-3 py-1 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="RefreshCw" size={13} />
                <span>Apply resize</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Dropzone */}
      <ImageDropzone
        multiple
        compact={items.length > 0}
        onFiles={addFiles}
        onTrySample={handleTrySample}
        label={items.length > 0 ? "Drop more images to batch convert" : "Drop one or more images to convert & compress"}
        sampleLabel="Try sample photo"
      />

      {/* Interactive Split Comparison Preview */}
      {activeItem && (
        <div className="neo-panel p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black uppercase tracking-[-0.02em] text-[var(--text-main)]">
                Before / after split preview
              </h2>
              <p className="text-xs font-semibold text-[var(--text-soft)] tabular-nums">
                {activeItem.name} · {activeItem.width}×{activeItem.height} →{" "}
                {activeItem.outWidth ?? activeItem.width}×{activeItem.outHeight ?? activeItem.height}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
              <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1">
                {formatFileSize(activeItem.originalBytes)}
              </span>
              <ToolIcon name="ArrowRight" size={14} />
              <span className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-1 text-[var(--color-accent-ink)]">
                {activeItem.convertedBytes !== null ? formatFileSize(activeItem.convertedBytes) : "..."}
              </span>
            </div>
          </div>

          <div className="relative mx-auto max-h-[440px] w-full overflow-hidden border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] select-none">
            <img
              src={activeItem.convertedUrl ?? activeItem.previewUrl}
              alt="Converted output preview"
              className="block max-h-[440px] w-full object-contain"
            />
            <div
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
            >
              <img
                src={activeItem.previewUrl}
                alt="Original input preview"
                className="block h-full max-h-[440px] w-full object-contain"
              />
            </div>
            {/* Split Divider Line */}
            <div
              className="pointer-events-none absolute bottom-0 top-0 w-[3px] bg-[var(--color-accent)]"
              style={{ left: `${splitPos}%`, transform: "translateX(-50%)", boxShadow: "0 0 0 1px #111" }}
            />
            <span className="pointer-events-none absolute left-2.5 top-2.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] font-bold">
              Original
            </span>
            <span className="pointer-events-none absolute right-2.5 top-2.5 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-accent-ink)]">
              {format.toUpperCase()}
            </span>
          </div>

          <div className="mt-3 flex items-center gap-3">
            <label htmlFor="conv-split" className="text-xs font-bold text-[var(--text-soft)]">
              Split divider
            </label>
            <input
              id="conv-split"
              type="range"
              min={0}
              max={100}
              value={splitPos}
              onChange={(e) => setSplitPos(Number(e.target.value))}
              className="flex-1 accent-[var(--color-ink)]"
            />
            <span className="w-10 text-right text-xs font-bold tabular-nums">{splitPos}%</span>
          </div>
        </div>
      )}

      {/* Batch Queue & Summary Table */}
      {items.length > 0 && (
        <div className="neo-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-3">
            <div className="text-xs font-bold text-[var(--text-main)] tabular-nums">
              {items.length} file(s) · {formatFileSize(totalOrig)} → {formatFileSize(totalNew)}{" "}
              {totalNew > 0 && (
                <span className="ml-1 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2 py-0.5 text-[var(--color-accent-ink)]">
                  {totalDeltaPct >= 0 ? `-${totalDeltaPct}%` : `+${Math.abs(totalDeltaPct)}%`}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDownloadZip()}
                className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Archive" size={14} />
                <span>Download ZIP</span>
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="Trash2" size={14} />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-black/15 text-[var(--text-soft)]">
                  <th className="px-4 py-2.5 font-bold">File</th>
                  <th className="px-3 py-2.5 font-bold">Dimensions</th>
                  <th className="px-3 py-2.5 font-bold text-right">Original</th>
                  <th className="px-3 py-2.5 font-bold text-right">Output</th>
                  <th className="px-3 py-2.5 font-bold text-right">Delta</th>
                  <th className="px-4 py-2.5 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10">
                {items.map((item) => {
                  const delta =
                    item.convertedBytes !== null && item.originalBytes > 0
                      ? Math.round(((item.originalBytes - item.convertedBytes) / item.originalBytes) * 100)
                      : null;
                  const isActive = item.id === activeItem?.id;
                  return (
                    <tr
                      key={item.id}
                      className={isActive ? "bg-[var(--bg-panel-muted)]" : "bg-[var(--bg-panel)]"}
                    >
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className="flex items-center gap-2.5 text-left font-bold text-[var(--text-main)] hover:underline"
                        >
                          <img
                            src={item.previewUrl}
                            alt=""
                            className="h-9 w-9 shrink-0 border border-[var(--border-main)] object-cover"
                          />
                          <span className="max-w-[200px] truncate">{item.outputFilename}</span>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-[var(--text-soft)]">
                        {item.outWidth ?? item.width}×{item.outHeight ?? item.height}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-soft)]">
                        {formatFileSize(item.originalBytes)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[var(--text-main)]">
                        {item.error
                          ? item.error
                          : item.convertedBytes !== null
                            ? formatFileSize(item.convertedBytes)
                            : "..."}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                        {delta !== null ? (
                          <span
                            className={
                              delta >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"
                            }
                          >
                            {delta >= 0 ? `-${delta}%` : `+${Math.abs(delta)}%`}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={!item.convertedBlob}
                            onClick={() => {
                              if (item.convertedBlob) {
                                triggerBlobDownload(item.convertedBlob, item.outputFilename);
                              }
                            }}
                            className="inline-flex h-8 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-[11px] font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)] disabled:opacity-40"
                          >
                            <ToolIcon name="Download" size={13} />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${item.name}`}
                            onClick={() => handleRemove(item.id)}
                            className="inline-flex h-8 w-8 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)]"
                          >
                            <ToolIcon name="X" size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ImageConverterClient() {
  const [toolState, setToolState] = useState<"idle" | "processing" | "ready" | "error">("idle");
  const [statusText, setStatusText] = useState<string>("Ready for input");

  const handleStatus = useCallback(
    (state: "idle" | "processing" | "ready" | "error", text: string) => {
      setToolState(state);
      setStatusText(text);
    },
    []
  );

  return (
    <ToolPageShell
      toolId="image-converter"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <ImageConverterWorkspace onStatus={handleStatus} />
    </ToolPageShell>
  );
}
