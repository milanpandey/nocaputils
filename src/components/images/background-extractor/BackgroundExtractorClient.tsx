"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import ImageDropzone, { CHECKERBOARD_STYLE } from "@/components/images/ImageDropzone";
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
} from "@/lib/images/canvasHelpers";

type ExtractMode = "solid" | "chroma" | "signature";
type ChromaKey = "green" | "blue";
type InkColor = "original" | "black" | "navy";

const HOW_IT_WORKS = [
  "Pick a mode: Solid background removal (click the canvas eyedropper to sample any color), Chroma-key (green/blue screen with spill suppression), or Signature extractor.",
  "Drop a logo, green-screen frame, or photo of a handwritten signature on paper — or click Try sample for the active mode.",
  "Fine-tune tolerance, edge feathering, spill suppression, or adaptive luminance threshold while previewing over the transparency checkerboard.",
  "Export a crisp transparent PNG with zero server uploads and zero watermarks.",
];

const FAQS = [
  {
    question: "How does Signature extraction handle uneven paper lighting?",
    answer:
      "Signature mode converts pixels to perceptual luminance and applies an adjustable threshold and contrast ramp so slightly shaded off-white paper becomes fully transparent while dark ink strokes stay crisp.",
  },
  {
    question: "What does spill suppression do in Chroma-key mode?",
    answer:
      "Spill suppression clamps the green or blue channel on semi-transparent edge pixels down to the maximum of the other two channels, eliminating neon halos around hair or sharp borders.",
  },
  {
    question: "Can I sample a non-white background color in Solid mode?",
    answer:
      "Yes. Click anywhere directly on the preview image to pick that exact pixel RGB color as the transparency target, or pick a hex color manually.",
  },
];

function parseMode(raw: string | null): ExtractMode {
  if (raw === "chroma" || raw === "signature" || raw === "solid") return raw;
  return "solid";
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [255, 255, 255];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

function BackgroundExtractorWorkspace({
  onStatus,
}: {
  onStatus: (state: "idle" | "processing" | "ready" | "error", text: string) => void;
}) {
  const searchParams = useSearchParams();
  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outCanvasRef = useRef<HTMLCanvasElement>(null);
  const urlRef = useRef<string | null>(null);

  const [mode, setMode] = useState<ExtractMode>(() => parseMode(searchParams.get("mode")));
  const [targetHex, setTargetHex] = useState<string>("#ffffff");
  const [tolerance, setTolerance] = useState<number>(42);
  const [feather, setFeather] = useState<number>(18);
  const [chromaKey, setChromaKey] = useState<ChromaKey>("green");
  const [spillSuppression, setSpillSuppression] = useState<number>(70);
  const [sigThreshold, setSigThreshold] = useState<number>(175);
  const [sigSoftness, setSigSoftness] = useState<number>(36);
  const [inkColor, setInkColor] = useState<InkColor>("navy");
  const [showOriginal, setShowOriginal] = useState<boolean>(false);

  const [hasImage, setHasImage] = useState<boolean>(false);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [sourceName, setSourceName] = useState<string>("cutout");
  const [transparentPct, setTransparentPct] = useState<number>(0);

  const loadFiles = useCallback(
    async (files: File[]) => {
      const file = files.find((f) => f.type.startsWith("image/")) ?? files[0];
      if (!file) return;
      onStatus("processing", "Decoding image pixels...");
      try {
        const { image, width, height, url } = await loadImageFromFile(file);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;

        const srcCanvas = document.createElement("canvas");
        srcCanvas.width = width;
        srcCanvas.height = height;
        const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
        if (!sctx) throw new Error("Canvas 2D unavailable.");
        sctx.drawImage(image, 0, 0, width, height);
        srcCanvasRef.current = srcCanvas;

        setHasImage(true);
        setDims({ w: width, h: height });
        setSourceName(sanitizeFilenameBase(file.name));
        onStatus("ready", `Loaded ${file.name} (${width}×${height}) · ${mode} extraction active`);
      } catch (err) {
        onStatus("error", err instanceof Error ? err.message : "Could not load image.");
      }
    },
    [mode, onStatus]
  );

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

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

  // Pixel processor effect
  useEffect(() => {
    const src = srcCanvasRef.current;
    const out = outCanvasRef.current;
    if (!hasImage || !src || !out) return;

    const w = src.width;
    const h = src.height;
    out.width = w;
    out.height = h;
    const sctx = src.getContext("2d", { willReadFrequently: true });
    const octx = out.getContext("2d");
    if (!sctx || !octx) return;

    const imgData = sctx.getImageData(0, 0, w, h);
    if (showOriginal) {
      octx.putImageData(imgData, 0, 0);
      return;
    }

    const d = imgData.data;
    const totalPixels = w * h;
    let cleared = 0;

    if (mode === "solid") {
      const [tr, tg, tb] = hexToRgb(targetHex);
      const tol = tolerance * 1.6;
      const fe = Math.max(1, feather * 1.5);
      for (let i = 0; i < d.length; i += 4) {
        const dr = d[i] - tr;
        const dg = d[i + 1] - tg;
        const db = d[i + 2] - tb;
        const dist = Math.sqrt(dr * dr + dg * dg + db * db);
        if (dist <= tol) {
          d[i + 3] = 0;
          cleared++;
        } else if (dist < tol + fe) {
          const factor = (dist - tol) / fe;
          d[i + 3] = Math.round(d[i + 3] * factor);
        }
      }
    } else if (mode === "chroma") {
      const isGreen = chromaKey === "green";
      const tol = tolerance / 100;
      const fe = Math.max(0.02, feather / 100);
      const spill = spillSuppression / 100;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const keyVal = isGreen ? g : b;
        const otherMax = isGreen ? Math.max(r, b) : Math.max(r, g);
        const dominance = (keyVal - otherMax) / 255;

        if (dominance > tol * 0.45) {
          const alpha = 1 - Math.min(1, (dominance - tol * 0.45) / fe);
          d[i + 3] = Math.round(d[i + 3] * Math.max(0, alpha));
          if (d[i + 3] < 12) cleared++;
        }

        if (spill > 0 && keyVal > otherMax) {
          const suppressed = keyVal - (keyVal - otherMax) * spill;
          if (isGreen) d[i + 1] = Math.round(suppressed);
          else d[i + 2] = Math.round(suppressed);
        }
      }
    } else {
      // signature extraction
      const soft = Math.max(4, sigSoftness);
      const inkRgb: [number, number, number] | null =
        inkColor === "black" ? [15, 23, 42] : inkColor === "navy" ? [24, 40, 108] : null;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum >= sigThreshold) {
          d[i + 3] = 0;
          cleared++;
        } else if (lum > sigThreshold - soft) {
          const factor = (sigThreshold - lum) / soft;
          d[i + 3] = Math.round(d[i + 3] * Math.min(1, factor * factor * 1.35));
          if (inkRgb) {
            d[i] = inkRgb[0];
            d[i + 1] = inkRgb[1];
            d[i + 2] = inkRgb[2];
          }
        } else if (inkRgb) {
          d[i] = inkRgb[0];
          d[i + 1] = inkRgb[1];
          d[i + 2] = inkRgb[2];
        }
      }
    }

    octx.putImageData(imgData, 0, 0);
    const pct = totalPixels > 0 ? Math.round((cleared / totalPixels) * 100) : 0;
    queueMicrotask(() => setTransparentPct(pct));
  }, [
    chromaKey,
    feather,
    hasImage,
    inkColor,
    mode,
    showOriginal,
    sigSoftness,
    sigThreshold,
    spillSuppression,
    targetHex,
    tolerance,
  ]);

  const handleCanvasPick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode !== "solid" || !srcCanvasRef.current || !outCanvasRef.current) return;
    const rect = outCanvasRef.current.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / Math.max(1, rect.width)) * srcCanvasRef.current.width);
    const y = Math.floor(((e.clientY - rect.top) / Math.max(1, rect.height)) * srcCanvasRef.current.height);
    const sctx = srcCanvasRef.current.getContext("2d");
    if (!sctx) return;
    const px = sctx.getImageData(
      Math.max(0, Math.min(srcCanvasRef.current.width - 1, x)),
      Math.max(0, Math.min(srcCanvasRef.current.height - 1, y)),
      1,
      1
    ).data;
    const picked = rgbToHex(px[0], px[1], px[2]);
    setTargetHex(picked);
    onStatus("ready", `Eyedropper picked ${picked.toUpperCase()} as background target`);
  };

  const handleExportPng = useCallback(async () => {
    const out = outCanvasRef.current;
    if (!out || !hasImage) return;
    if (showOriginal) {
      onStatus("error", "Turn off 'Hold original' before exporting the transparent cutout.");
      return;
    }
    const blob = await canvasToBlob(out, "image/png");
    triggerBlobDownload(blob, `${sourceName}-${mode}-transparent.png`);
    onStatus("ready", `Exported transparent PNG (${formatFileSize(blob.size)}) · ${transparentPct}% cleared`);
  }, [hasImage, mode, onStatus, showOriginal, sourceName, transparentPct]);

  const handleTrySample = useCallback(async () => {
    const kind = mode === "signature" ? "signature" : mode === "chroma" ? "chroma" : "photo";
    const sample = await generateSampleImageFile(kind === "photo" ? "signature" : kind);
    await loadFiles([sample]);
  }, [loadFiles, mode]);

  useWebMCP(
    useMemo(
      () => [
        createAgentFileLoadTool(loadFiles, {
          name: "load_image_for_cutout",
          description: "Inject an image via base64 or data_url to remove background or extract signature.",
        }),
        {
          name: "set_extraction_mode",
          description: "Switch between solid, chroma, and signature background extraction modes.",
          inputSchema: {
            type: "object",
            properties: {
              mode: { type: "string", enum: ["solid", "chroma", "signature"] },
            },
            required: ["mode"],
          },
          execute: (args) => {
            const next = parseMode(String(args.mode ?? "solid"));
            setMode(next);
            return `Switched extractor mode to ${next}.`;
          },
        },
        {
          name: "export_transparent_png",
          description: "Export the current transparent cutout as a PNG file.",
          execute: async () => {
            await handleExportPng();
            return "Exported transparent PNG.";
          },
        },
      ],
      [handleExportPng, loadFiles]
    )
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Mode Tabs + Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]">
          {(
            [
              ["solid", "Solid / Eyedropper", "Pipette"],
              ["chroma", "Chroma-Key", "Video"],
              ["signature", "Signature Lift", "ScanText"],
            ] as const
          ).map(([id, label, icon], idx) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className={`inline-flex h-10 items-center gap-1.5 px-4 text-xs font-bold ${
                idx > 0 ? "border-l-[3px] border-[var(--border-main)]" : ""
              } ${
                mode === id
                  ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              <ToolIcon name={icon} size={14} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {hasImage && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={showOriginal}
              onClick={() => setShowOriginal((v) => !v)}
              className={`inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] px-3 text-xs font-bold ${
                showOriginal
                  ? "bg-[var(--bg-dark)] text-[var(--bg-page)]"
                  : "bg-[var(--bg-panel)] text-[var(--text-main)]"
              }`}
            >
              <ToolIcon name="Eye" size={14} />
              <span>{showOriginal ? "Showing original" : "Compare original"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportPng()}
              className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
            >
              <ToolIcon name="Download" size={14} />
              <span>Export PNG</span>
            </button>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="neo-panel p-4 sm:p-5">
        {mode === "solid" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="flex items-center gap-3">
              <div>
                <label htmlFor="bg-col" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">
                  Target color (or click image)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="bg-col"
                    type="color"
                    value={targetHex}
                    onChange={(e) => setTargetHex(e.target.value)}
                    className="h-9 w-12 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
                  />
                  <span className="font-mono text-xs font-bold uppercase tabular-nums">{targetHex}</span>
                </div>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold">
                <label htmlFor="bg-tol" className="text-[var(--text-soft)]">Tolerance</label>
                <span className="tabular-nums">{tolerance}</span>
              </div>
              <input
                id="bg-tol"
                type="range"
                min={2}
                max={120}
                value={tolerance}
                onChange={(e) => setTolerance(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold">
                <label htmlFor="bg-fea" className="text-[var(--text-soft)]">Edge feathering</label>
                <span className="tabular-nums">{feather}</span>
              </div>
              <input
                id="bg-fea"
                type="range"
                min={0}
                max={60}
                value={feather}
                onChange={(e) => setFeather(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
          </div>
        )}

        {mode === "chroma" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <p className="mb-1.5 text-xs font-bold text-[var(--text-soft)]">Screen color</p>
              <div className="flex border-2 border-[var(--border-main)]">
                <button
                  type="button"
                  aria-pressed={chromaKey === "green"}
                  onClick={() => setChromaKey("green")}
                  className={`flex-1 px-3 py-1.5 text-xs font-bold ${
                    chromaKey === "green"
                      ? "bg-emerald-500 text-black"
                      : "bg-[var(--bg-panel)]"
                  }`}
                >
                  Green
                </button>
                <button
                  type="button"
                  aria-pressed={chromaKey === "blue"}
                  onClick={() => setChromaKey("blue")}
                  className={`flex-1 border-l-2 border-[var(--border-main)] px-3 py-1.5 text-xs font-bold ${
                    chromaKey === "blue"
                      ? "bg-blue-500 text-white"
                      : "bg-[var(--bg-panel)]"
                  }`}
                >
                  Blue
                </button>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold">
                <label htmlFor="ch-tol" className="text-[var(--text-soft)]">Threshold</label>
                <span className="tabular-nums">{tolerance}%</span>
              </div>
              <input
                id="ch-tol"
                type="range"
                min={1}
                max={100}
                value={tolerance}
                onChange={(e) => setTolerance(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold">
                <label htmlFor="ch-fea" className="text-[var(--text-soft)]">Feather</label>
                <span className="tabular-nums">{feather}%</span>
              </div>
              <input
                id="ch-fea"
                type="range"
                min={2}
                max={60}
                value={feather}
                onChange={(e) => setFeather(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold">
                <label htmlFor="ch-spill" className="text-[var(--text-soft)]">Spill suppression</label>
                <span className="tabular-nums">{spillSuppression}%</span>
              </div>
              <input
                id="ch-spill"
                type="range"
                min={0}
                max={100}
                value={spillSuppression}
                onChange={(e) => setSpillSuppression(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
          </div>
        )}

        {mode === "signature" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <p className="mb-1.5 text-xs font-bold text-[var(--text-soft)]">Ink output color</p>
              <div className="flex border-2 border-[var(--border-main)]">
                {(["black", "navy", "original"] as InkColor[]).map((c, idx) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={inkColor === c}
                    onClick={() => setInkColor(c)}
                    className={`flex-1 px-3 py-1.5 text-xs font-bold capitalize ${
                      idx > 0 ? "border-l-2 border-[var(--border-main)]" : ""
                    } ${
                      inkColor === c
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)]"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold">
                <label htmlFor="sig-th" className="text-[var(--text-soft)]">Paper luminance cutoff</label>
                <span className="tabular-nums">{sigThreshold}</span>
              </div>
              <input
                id="sig-th"
                type="range"
                min={80}
                max={245}
                value={sigThreshold}
                onChange={(e) => setSigThreshold(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold">
                <label htmlFor="sig-sf" className="text-[var(--text-soft)]">Stroke smoothness</label>
                <span className="tabular-nums">{sigSoftness}</span>
              </div>
              <input
                id="sig-sf"
                type="range"
                min={4}
                max={80}
                value={sigSoftness}
                onChange={(e) => setSigSoftness(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Dropzone or Preview */}
      {!hasImage ? (
        <ImageDropzone
          onFiles={loadFiles}
          onTrySample={() => void handleTrySample()}
          label={
            mode === "signature"
              ? "Drop a photo of a handwritten signature on paper"
              : mode === "chroma"
                ? "Drop a green-screen or blue-screen image"
                : "Drop a logo, product shot, or solid-background image"
          }
          sampleLabel={
            mode === "chroma" ? "Try green-screen sample" : "Try sample signature"
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="neo-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2 text-xs font-bold">
              <span>
                {mode === "solid"
                  ? "Click anywhere on the preview to sample a background color"
                  : "Transparency checkerboard preview"}
              </span>
              <span className="tabular-nums text-[var(--text-soft)]">
                {dims ? `${dims.w}×${dims.h} px` : ""} · {transparentPct}% transparent
              </span>
            </div>
            <div className="flex items-center justify-center p-4" style={CHECKERBOARD_STYLE}>
              <canvas
                ref={outCanvasRef}
                onClick={handleCanvasPick}
                className={`max-h-[520px] max-w-full border border-black/20 ${
                  mode === "solid" ? "cursor-crosshair" : "cursor-default"
                }`}
              />
            </div>
          </div>
          <ImageDropzone
            compact
            onFiles={loadFiles}
            onTrySample={() => void handleTrySample()}
            label="Replace image"
            sampleLabel="Load sample"
          />
        </div>
      )}
    </div>
  );
}

export default function BackgroundExtractorClient() {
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
      toolId="background-extractor"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <BackgroundExtractorWorkspace onStatus={handleStatus} />
    </ToolPageShell>
  );
}
