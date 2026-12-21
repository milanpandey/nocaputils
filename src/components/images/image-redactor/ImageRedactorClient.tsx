"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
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
  extractImagesFromClipboard,
  generateSampleImageFile,
  loadImageFromFile,
  sanitizeFilenameBase,
  supportsCanvasMimeType,
} from "@/lib/images/canvasHelpers";

type ActiveTab = "redact" | "watermark";
type RedactStyle = "pixelate" | "blur" | "solid";
type WatermarkPos = "tile" | "center" | "top-left" | "top-right" | "bottom-left" | "bottom-right";

interface RedactRegion {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: RedactStyle;
  strength: number;
}

const HOW_IT_WORKS = [
  "Drop a screenshot or photo, paste with Cmd/Ctrl+V, or click Try sample.",
  "In Redact mode, drag directly across sensitive areas to place Pixelate, Blur, or Solid blackout boxes. Undo or clear boxes anytime before export.",
  "Switch to Watermark mode to stamp a corner/center label or tiled diagonal text across the entire image with custom opacity, size, angle, and color.",
  "Export permanently flattens all redactions and watermarks onto a new PNG, JPEG, or WebP file with zero recoverable underlying pixels.",
];

const FAQS = [
  {
    question: "Are redacted areas truly unrecoverable?",
    answer:
      "Yes. On export, every pixelate, blur, and solid blackout box is permanently flattened into the output bitmap pixels. There are no reversible layers or hidden overlays inside exported files.",
  },
  {
    question: "Which redaction style is strongest for text or API keys?",
    answer:
      "Solid blackout is the strongest because it completely replaces the pixel data with a flat color. Blur and light pixelation can sometimes leak broad character silhouettes.",
  },
  {
    question: "Can I apply both redactions and a watermark before exporting?",
    answer:
      "Yes. Redaction boxes remain applied when you switch to the Watermark tab, so you can censor secrets and stamp ownership in a single flattened export.",
  },
];

function applyRedactionToCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  region: RedactRegion,
  canvasW: number,
  canvasH: number
) {
  const x = Math.max(0, Math.round(region.x));
  const y = Math.max(0, Math.round(region.y));
  const w = Math.max(1, Math.min(canvasW - x, Math.round(region.w)));
  const h = Math.max(1, Math.min(canvasH - y, Math.round(region.h)));
  if (w <= 1 || h <= 1) return;

  if (region.style === "solid") {
    ctx.fillStyle = "#111111";
    ctx.fillRect(x, y, w, h);
    return;
  }

  if (region.style === "pixelate") {
    const block = Math.max(4, Math.min(64, Math.round(region.strength)));
    const sw = Math.max(1, Math.ceil(w / block));
    const sh = Math.max(1, Math.ceil(h / block));
    const tmp = document.createElement("canvas");
    tmp.width = sw;
    tmp.height = sh;
    const tctx = tmp.getContext("2d");
    if (!tctx) return;
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(img, x, y, w, h, 0, 0, sw, sh);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, sw, sh, x, y, w, h);
    ctx.restore();
    return;
  }

  // blur
  const blurPx = Math.max(4, Math.min(48, region.strength));
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const tctx = tmp.getContext("2d");
  if (!tctx) return;
  tctx.filter = `blur(${blurPx}px)`;
  tctx.drawImage(img, x - blurPx, y - blurPx, w + blurPx * 2, h + blurPx * 2, -blurPx, -blurPx, w + blurPx * 2, h + blurPx * 2);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(tmp, x, y);
  ctx.restore();
}

function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: {
    enabled: boolean;
    text: string;
    opacity: number;
    fontSize: number;
    angle: number;
    color: string;
    position: WatermarkPos;
  }
) {
  const label = opts.text.trim();
  if (!opts.enabled || !label) return;

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, opts.opacity));
  ctx.fillStyle = opts.color;
  ctx.font = `800 ${opts.fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textBaseline = "middle";

  const metrics = ctx.measureText(label);
  const textW = metrics.width;
  const pad = Math.max(24, opts.fontSize * 0.8);

  if (opts.position === "tile") {
    ctx.textAlign = "center";
    const stepX = Math.max(textW + opts.fontSize * 2.2, 220);
    const stepY = Math.max(opts.fontSize * 3.8, 160);
    const diag = Math.hypot(w, h);
    ctx.translate(w / 2, h / 2);
    ctx.rotate((opts.angle * Math.PI) / 180);
    for (let y = -diag; y <= diag; y += stepY) {
      const rowShift = Math.abs(Math.round(y / stepY)) % 2 === 0 ? 0 : stepX / 2;
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.fillText(label, x + rowShift, y);
      }
    }
  } else if (opts.position === "center") {
    ctx.textAlign = "center";
    ctx.translate(w / 2, h / 2);
    ctx.rotate((opts.angle * Math.PI) / 180);
    ctx.fillText(label, 0, 0);
  } else {
    let tx = pad;
    let ty = pad + opts.fontSize / 2;
    if (opts.position.includes("right")) {
      ctx.textAlign = "right";
      tx = w - pad;
    } else {
      ctx.textAlign = "left";
    }
    if (opts.position.includes("bottom")) {
      ty = h - pad - opts.fontSize / 2;
    }
    ctx.translate(tx, ty);
    ctx.rotate((opts.angle * Math.PI) / 180);
    ctx.fillText(label, 0, 0);
  }

  ctx.restore();
}

function ImageRedactorWorkspace({
  onStatus,
}: {
  onStatus: (state: "idle" | "processing" | "ready" | "error", text: string) => void;
}) {
  const searchParams = useSearchParams();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [tab, setTab] = useState<ActiveTab>(() =>
    searchParams.get("tab") === "watermark" ? "watermark" : "redact"
  );
  const [redactStyle, setRedactStyle] = useState<RedactStyle>("pixelate");
  const [strength, setStrength] = useState<number>(18);
  const [regions, setRegions] = useState<RedactRegion[]>([]);
  const [draftRect, setDraftRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const [wmEnabled, setWmEnabled] = useState<boolean>(
    () => searchParams.get("tab") === "watermark"
  );
  const [wmText, setWmText] = useState<string>("CONFIDENTIAL · LOCAL COPY");
  const [wmOpacity, setWmOpacity] = useState<number>(0.28);
  const [wmFontSize, setWmFontSize] = useState<number>(36);
  const [wmAngle, setWmAngle] = useState<number>(-28);
  const [wmColor, setWmColor] = useState<string>("#111111");
  const [wmPos, setWmPos] = useState<WatermarkPos>("tile");

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState<string>("redacted");
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  const loadFiles = useCallback(
    async (files: File[]) => {
      const file = files.find((f) => f.type.startsWith("image/")) ?? files[0];
      if (!file) return;
      onStatus("processing", "Loading image...");
      try {
        const { image, width, height, url } = await loadImageFromFile(file);
        setSourceUrl(url);
        setLoadedImage(image);
        setDims({ w: width, h: height });
        setSourceName(sanitizeFilenameBase(file.name));
        setRegions([]);
        onStatus("ready", `Loaded ${file.name} (${width}×${height}) · Drag on canvas to redact`);
      } catch (err) {
        onStatus("error", err instanceof Error ? err.message : "Failed to load image.");
      }
    },
    [onStatus]
  );

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    };
  }, [sourceUrl]);

  useHandoffFiles((handed) => {
    void loadFiles(handed);
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = extractImagesFromClipboard(e);
      if (imgs.length > 0) {
        e.preventDefault();
        void loadFiles(imgs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [loadFiles]);

  const paintScene = useCallback(
    (canvas: HTMLCanvasElement, includeDraftOutline: boolean) => {
      if (!loadedImage || !dims) return;
      canvas.width = dims.w;
      canvas.height = dims.h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(loadedImage, 0, 0, dims.w, dims.h);
      for (const region of regions) {
        applyRedactionToCanvas(ctx, loadedImage, region, dims.w, dims.h);
      }
      drawWatermarkOnCanvas(ctx, dims.w, dims.h, {
        enabled: wmEnabled,
        text: wmText,
        opacity: wmOpacity,
        fontSize: wmFontSize,
        angle: wmAngle,
        color: wmColor,
        position: wmPos,
      });

      if (includeDraftOutline && draftRect) {
        ctx.save();
        ctx.strokeStyle = "#f2ef13";
        ctx.lineWidth = Math.max(2, Math.round(dims.w / 350));
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(draftRect.x, draftRect.y, draftRect.w, draftRect.h);
        ctx.fillStyle = "rgba(242, 239, 19, 0.22)";
        ctx.fillRect(draftRect.x, draftRect.y, draftRect.w, draftRect.h);
        ctx.restore();
      }
    },
    [dims, draftRect, loadedImage, regions, wmAngle, wmColor, wmEnabled, wmFontSize, wmOpacity, wmPos, wmText]
  );

  useEffect(() => {
    if (canvasRef.current) {
      paintScene(canvasRef.current, true);
    }
  }, [paintScene]);

  const clientToCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(canvas.width, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(canvas.height, (e.clientY - rect.top) * scaleY)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (tab !== "redact" || !loadedImage) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = clientToCanvasPoint(e);
    dragStartRef.current = pt;
    setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current) return;
    const pt = clientToCanvasPoint(e);
    const sx = dragStartRef.current.x;
    const sy = dragStartRef.current.y;
    setDraftRect({
      x: Math.min(sx, pt.x),
      y: Math.min(sy, pt.y),
      w: Math.abs(pt.x - sx),
      h: Math.abs(pt.y - sy),
    });
  };

  const handlePointerUp = () => {
    if (!dragStartRef.current || !draftRect) {
      dragStartRef.current = null;
      setDraftRect(null);
      return;
    }
    if (draftRect.w >= 6 && draftRect.h >= 6) {
      const next: RedactRegion = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        x: draftRect.x,
        y: draftRect.y,
        w: draftRect.w,
        h: draftRect.h,
        style: redactStyle,
        strength,
      };
      setRegions((prev) => {
        const updated = [...prev, next];
        onStatus("ready", `${updated.length} redaction box(es) active · Export to flatten permanently`);
        return updated;
      });
    }
    dragStartRef.current = null;
    setDraftRect(null);
  };

  const handleExport = useCallback(
    async (format: "png" | "jpeg" | "webp") => {
      if (!loadedImage || !dims) return;
      const out = document.createElement("canvas");
      paintScene(out, false);
      const mime =
        format === "jpeg"
          ? "image/jpeg"
          : format === "webp" && supportsCanvasMimeType("image/webp")
            ? "image/webp"
            : "image/png";
      const ext = mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png";
      const blob = await canvasToBlob(out, mime, mime === "image/png" ? undefined : 0.92);
      triggerBlobDownload(blob, `${sourceName}-redacted.${ext}`);
      onStatus(
        "ready",
        `Exported flattened ${ext.toUpperCase()} (${formatFileSize(blob.size)}) · ${regions.length} redaction(s)`
      );
    },
    [dims, loadedImage, onStatus, paintScene, regions.length, sourceName]
  );

  const handleTrySample = useCallback(async () => {
    const sample = await generateSampleImageFile("screenshot");
    await loadFiles([sample]);
  }, [loadFiles]);

  useWebMCP(
    useMemo(
      () => [
        createAgentFileLoadTool(loadFiles, {
          name: "load_image_for_redaction",
          description: "Inject an image file via base64 or data_url into Image Redactor & Watermark.",
        }),
        {
          name: "add_redaction_box",
          description: "Add a permanent redaction rectangle in pixel coordinates.",
          inputSchema: {
            type: "object",
            properties: {
              x: { type: "number" },
              y: { type: "number" },
              w: { type: "number" },
              h: { type: "number" },
              style: { type: "string", enum: ["pixelate", "blur", "solid"] },
            },
            required: ["x", "y", "w", "h"],
          },
          execute: (args) => {
            const style: RedactStyle =
              args.style === "blur" || args.style === "solid" ? args.style : "pixelate";
            setRegions((prev) => [
              ...prev,
              {
                id: `${Date.now()}`,
                x: Number(args.x),
                y: Number(args.y),
                w: Number(args.w),
                h: Number(args.h),
                style,
                strength,
              },
            ]);
            return `Added ${style} redaction region.`;
          },
        },
        {
          name: "set_watermark",
          description: "Enable and configure a text watermark overlay.",
          inputSchema: {
            type: "object",
            properties: {
              text: { type: "string" },
              opacity: { type: "number", minimum: 0.05, maximum: 1 },
              position: { type: "string", enum: ["tile", "center", "top-left", "top-right", "bottom-left", "bottom-right"] },
            },
            required: ["text"],
          },
          execute: (args) => {
            setTab("watermark");
            setWmEnabled(true);
            setWmText(String(args.text));
            if (typeof args.opacity === "number") setWmOpacity(Math.max(0.05, Math.min(1, args.opacity)));
            if (
              args.position === "tile" ||
              args.position === "center" ||
              args.position === "top-left" ||
              args.position === "top-right" ||
              args.position === "bottom-left" ||
              args.position === "bottom-right"
            ) {
              setWmPos(args.position);
            }
            return `Applied watermark "${String(args.text)}".`;
          },
        },
      ],
      [loadFiles, strength]
    )
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Mode Switch Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]">
          <button
            type="button"
            aria-pressed={tab === "redact"}
            onClick={() => setTab("redact")}
            className={`inline-flex h-10 items-center gap-2 px-5 text-xs font-bold ${
              tab === "redact"
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            <ToolIcon name="Shield" size={15} />
            <span>Redact / Blur</span>
          </button>
          <button
            type="button"
            aria-pressed={tab === "watermark"}
            onClick={() => {
              setTab("watermark");
              setWmEnabled(true);
            }}
            className={`inline-flex h-10 items-center gap-2 border-l-[3px] border-[var(--border-main)] px-5 text-xs font-bold ${
              tab === "watermark"
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            <ToolIcon name="Type" size={15} />
            <span>Watermark</span>
          </button>
        </div>

        {loadedImage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExport("jpeg")}
              className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
            >
              <ToolIcon name="Download" size={13} />
              <span>JPG</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport("webp")}
              className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
            >
              <ToolIcon name="Download" size={13} />
              <span>WebP</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport("png")}
              className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
            >
              <ToolIcon name="Download" size={13} />
              <span>Export flattened PNG</span>
            </button>
          </div>
        )}
      </div>

      {/* Mode Controls */}
      <div className="neo-panel p-4 sm:p-5">
        {tab === "redact" ? (
          <div className="flex flex-wrap items-end gap-5">
            <div>
              <p className="mb-1.5 text-xs font-bold text-[var(--text-soft)]">Brush style</p>
              <div className="flex border-2 border-[var(--border-main)]">
                {(["pixelate", "blur", "solid"] as RedactStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    aria-pressed={redactStyle === style}
                    onClick={() => setRedactStyle(style)}
                    className={`px-3.5 py-1.5 text-xs font-bold capitalize ${
                      redactStyle === style
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)]"
                    }`}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            {redactStyle !== "solid" && (
              <div className="min-w-[180px] flex-1">
                <div className="mb-1 flex justify-between text-xs font-bold">
                  <label htmlFor="red-str" className="text-[var(--text-soft)]">
                    {redactStyle === "pixelate" ? "Block size" : "Blur radius"}
                  </label>
                  <span className="tabular-nums">{strength} px</span>
                </div>
                <input
                  id="red-str"
                  type="range"
                  min={6}
                  max={44}
                  value={strength}
                  onChange={(e) => setStrength(Number(e.target.value))}
                  className="w-full accent-[var(--color-ink)]"
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={regions.length === 0}
                onClick={() => setRegions((prev) => prev.slice(0, -1))}
                className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)] disabled:opacity-40"
              >
                <ToolIcon name="ArrowLeft" size={14} />
                <span>Undo ({regions.length})</span>
              </button>
              <button
                type="button"
                disabled={regions.length === 0}
                onClick={() => setRegions([])}
                className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)] disabled:opacity-40"
              >
                <ToolIcon name="Trash2" size={14} />
                <span>Clear boxes</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-4">
              <label htmlFor="wm-text" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">
                Watermark text
              </label>
              <input
                id="wm-text"
                type="text"
                value={wmText}
                onChange={(e) => setWmText(e.target.value)}
                className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold"
              />
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={wmEnabled}
                  onChange={(e) => setWmEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-ink)]"
                />
                <span>Show watermark overlay</span>
              </label>
            </div>

            <div className="md:col-span-4">
              <p className="mb-1 block text-xs font-bold text-[var(--text-soft)]">Placement</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["tile", "Tiled"],
                    ["center", "Center"],
                    ["top-left", "Top-L"],
                    ["top-right", "Top-R"],
                    ["bottom-left", "Bot-L"],
                    ["bottom-right", "Bot-R"],
                  ] as Array<[WatermarkPos, string]>
                ).map(([pos, label]) => (
                  <button
                    key={pos}
                    type="button"
                    aria-pressed={wmPos === pos}
                    onClick={() => setWmPos(pos)}
                    className={`border-2 border-[var(--border-main)] px-2 py-1 text-[11px] font-bold ${
                      wmPos === pos
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 md:col-span-4">
              <div>
                <div className="flex justify-between text-[11px] font-bold">
                  <label htmlFor="wm-op" className="text-[var(--text-soft)]">Opacity</label>
                  <span className="tabular-nums">{Math.round(wmOpacity * 100)}%</span>
                </div>
                <input
                  id="wm-op"
                  type="range"
                  min={5}
                  max={100}
                  value={Math.round(wmOpacity * 100)}
                  onChange={(e) => setWmOpacity(Number(e.target.value) / 100)}
                  className="w-full accent-[var(--color-ink)]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-bold">
                  <label htmlFor="wm-size" className="text-[var(--text-soft)]">Size</label>
                  <span className="tabular-nums">{wmFontSize}px</span>
                </div>
                <input
                  id="wm-size"
                  type="range"
                  min={14}
                  max={120}
                  value={wmFontSize}
                  onChange={(e) => setWmFontSize(Number(e.target.value))}
                  className="w-full accent-[var(--color-ink)]"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-bold">
                  <label htmlFor="wm-ang" className="text-[var(--text-soft)]">Rotation</label>
                  <span className="tabular-nums">{wmAngle}°</span>
                </div>
                <input
                  id="wm-ang"
                  type="range"
                  min={-90}
                  max={90}
                  value={wmAngle}
                  onChange={(e) => setWmAngle(Number(e.target.value))}
                  className="w-full accent-[var(--color-ink)]"
                />
              </div>
              <div className="flex items-end gap-2">
                <label htmlFor="wm-col" className="text-[11px] font-bold text-[var(--text-soft)]">Color</label>
                <input
                  id="wm-col"
                  type="color"
                  value={wmColor}
                  onChange={(e) => setWmColor(e.target.value)}
                  className="h-7 w-10 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Canvas or Dropzone */}
      {!loadedImage ? (
        <ImageDropzone
          onFiles={loadFiles}
          onTrySample={() => void handleTrySample()}
          label="Drop an image or paste screenshot (Cmd/Ctrl+V)"
          hint="Drag rectangles to redact faces, emails, or API keys permanently"
          sampleLabel="Try sample screenshot"
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="neo-panel overflow-hidden">
            <div className="flex items-center justify-between border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2 text-xs font-bold">
              <span>
                {tab === "redact"
                  ? "Click and drag on the image below to place a redaction box"
                  : "Live watermark preview (redactions remain applied)"}
              </span>
              <span className="tabular-nums text-[var(--text-soft)]">
                {dims ? `${dims.w}×${dims.h} px` : ""}
              </span>
            </div>
            <div className="flex justify-center bg-[var(--bg-panel-muted)] p-3 sm:p-5">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`max-h-[560px] max-w-full border-2 border-[var(--border-main)] touch-none ${
                  tab === "redact" ? "cursor-crosshair" : "cursor-default"
                }`}
              />
            </div>
          </div>
          <ImageDropzone
            compact
            onFiles={loadFiles}
            onTrySample={() => void handleTrySample()}
            label="Load a different image"
            sampleLabel="Reset to sample"
          />
        </div>
      )}
    </div>
  );
}

export default function ImageRedactorClient() {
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
      toolId="image-redactor"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <ImageRedactorWorkspace onStatus={handleStatus} />
    </ToolPageShell>
  );
}
