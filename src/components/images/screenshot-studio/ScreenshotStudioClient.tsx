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

type FrameStyle = "macos" | "browser" | "windows" | "phone" | "none";
type AspectPreset = "auto" | "16:9" | "1:1" | "4:5" | "9:16" | "og";
type BgPresetId =
  | "acid-ink"
  | "sunset"
  | "ocean"
  | "forest"
  | "slate"
  | "paper"
  | "ink"
  | "aurora";

interface BgPreset {
  id: BgPresetId;
  label: string;
  stops: string[];
  angle?: number;
  swatch: string;
}

const BG_PRESETS: BgPreset[] = [
  {
    id: "acid-ink",
    label: "Acid",
    stops: ["#f2ef13", "#d9f99d", "#111827"],
    angle: 135,
    swatch: "linear-gradient(135deg, #f2ef13 0%, #d9f99d 45%, #111827 100%)",
  },
  {
    id: "sunset",
    label: "Sunset",
    stops: ["#ff7e5f", "#feb47b"],
    angle: 135,
    swatch: "linear-gradient(135deg, #ff7e5f 0%, #feb47b 100%)",
  },
  {
    id: "ocean",
    label: "Ocean",
    stops: ["#0f172a", "#0284c7", "#38bdf8"],
    angle: 135,
    swatch: "linear-gradient(135deg, #0f172a 0%, #0284c7 55%, #38bdf8 100%)",
  },
  {
    id: "forest",
    label: "Mint",
    stops: ["#064e3b", "#10b981", "#a7f3d0"],
    angle: 135,
    swatch: "linear-gradient(135deg, #064e3b 0%, #10b981 55%, #a7f3d0 100%)",
  },
  {
    id: "aurora",
    label: "Berry",
    stops: ["#312e81", "#9333ea", "#f472b6"],
    angle: 135,
    swatch: "linear-gradient(135deg, #312e81 0%, #9333ea 55%, #f472b6 100%)",
  },
  {
    id: "slate",
    label: "Slate",
    stops: ["#1e293b", "#475569"],
    angle: 160,
    swatch: "linear-gradient(160deg, #1e293b 0%, #475569 100%)",
  },
  {
    id: "paper",
    label: "Paper",
    stops: ["#f5f3ed"],
    swatch: "#f5f3ed",
  },
  {
    id: "ink",
    label: "Ink",
    stops: ["#111111"],
    swatch: "#111111",
  },
];

const ASPECT_OPTIONS: Array<{ id: AspectPreset; label: string; w?: number; h?: number }> = [
  { id: "auto", label: "Auto" },
  { id: "16:9", label: "16:9", w: 16, h: 9 },
  { id: "1:1", label: "1:1", w: 1, h: 1 },
  { id: "4:5", label: "4:5", w: 4, h: 5 },
  { id: "9:16", label: "9:16", w: 9, h: 16 },
  { id: "og", label: "OG 1200×630", w: 1200, h: 630 },
];

const FRAME_OPTIONS: Array<{ id: FrameStyle; label: string }> = [
  { id: "macos", label: "macOS" },
  { id: "browser", label: "Browser" },
  { id: "windows", label: "Windows" },
  { id: "phone", label: "Phone" },
  { id: "none", label: "Frameless" },
];

const HOW_IT_WORKS = [
  "Paste a screenshot directly with Cmd/Ctrl+V, drop an image file, or click Try sample to load a mock dashboard.",
  "Choose a device or window frame (macOS, Browser with URL bar, Windows, Phone, or Frameless) and an aspect ratio preset including OG 1200×630.",
  "Customize background gradient or solid paper/ink fill, procedural film grain, padding, corner radius, and drop shadow depth.",
  "Export a crisp 2× PNG or WebP directly from Canvas 2D, or copy the framed image straight to your clipboard.",
];

const FAQS = [
  {
    question: "Can I paste screenshots straight from my clipboard?",
    answer:
      "Yes. Press Cmd+V (macOS) or Ctrl+V (Windows/Linux) anywhere on the page after copying a screenshot to frame it instantaneously.",
  },
  {
    question: "What dimensions does the OG preset export?",
    answer:
      "The OG preset targets the standard 1200×630 social preview aspect ratio. Exporting at 2× produces a razor-sharp 2400×1260 graphic, or toggle 1× for exact 1200×630 pixels.",
  },
  {
    question: "Does the procedural grain texture use any external images?",
    answer:
      "No. Film grain is synthesized deterministically onto an offscreen canvas using local pixel noise so the tool stays 100% offline-ready under strict COEP headers.",
  },
];

function parseFrame(raw: string | null): FrameStyle {
  if (raw === "macos" || raw === "browser" || raw === "windows" || raw === "phone" || raw === "none") {
    return raw;
  }
  return "macos";
}

function parseRatio(raw: string | null): AspectPreset {
  if (raw === "auto" || raw === "16:9" || raw === "1:1" || raw === "4:5" || raw === "9:16" || raw === "og") {
    return raw;
  }
  return "16:9";
}

function drawFramedScene(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  opts: {
    frame: FrameStyle;
    ratio: AspectPreset;
    bg: BgPreset;
    grain: boolean;
    padding: number;
    radius: number;
    shadow: number;
    windowTitle: string;
    browserUrl: string;
    darkChrome: boolean;
    scaleMultiplier: number;
  }
) {
  const natW = img.naturalWidth || 1200;
  const natH = img.naturalHeight || 750;

  // Logical base dimensions
  const baseShotW = Math.min(1100, Math.max(480, natW));
  const baseShotH = Math.round((natH / Math.max(1, natW)) * baseShotW);

  const chromeH =
    opts.frame === "macos"
      ? 40
      : opts.frame === "browser"
        ? 46
        : opts.frame === "windows"
          ? 36
          : opts.frame === "phone"
            ? 38
            : 0;
  const phoneBezel = opts.frame === "phone" ? 16 : 0;
  const phoneBottom = opts.frame === "phone" ? 26 : 0;

  const pad = opts.padding;
  const naturalCanvasW = baseShotW + phoneBezel * 2 + pad * 2;
  const naturalCanvasH = baseShotH + chromeH + phoneBottom + pad * 2;

  let canvasW = naturalCanvasW;
  let canvasH = naturalCanvasH;

  if (opts.ratio === "og") {
    canvasW = 1200;
    canvasH = 630;
  } else if (opts.ratio !== "auto") {
    const preset = ASPECT_OPTIONS.find((a) => a.id === opts.ratio);
    if (preset?.w && preset?.h) {
      const targetAspect = preset.w / preset.h;
      const curAspect = naturalCanvasW / Math.max(1, naturalCanvasH);
      if (curAspect > targetAspect) {
        canvasH = Math.round(naturalCanvasW / targetAspect);
      } else {
        canvasW = Math.round(naturalCanvasH * targetAspect);
      }
    }
  }

  const mult = opts.scaleMultiplier;
  canvas.width = Math.round(canvasW * mult);
  canvas.height = Math.round(canvasH * mult);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.scale(mult, mult);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 1. Background fill
  if (opts.bg.stops.length === 1) {
    ctx.fillStyle = opts.bg.stops[0];
    ctx.fillRect(0, 0, canvasW, canvasH);
  } else {
    const angleRad = ((opts.bg.angle ?? 135) * Math.PI) / 180;
    const dx = Math.cos(angleRad) * canvasW;
    const dy = Math.sin(angleRad) * canvasH;
    const grad = ctx.createLinearGradient(
      canvasW / 2 - dx / 2,
      canvasH / 2 - dy / 2,
      canvasW / 2 + dx / 2,
      canvasH / 2 + dy / 2
    );
    opts.bg.stops.forEach((color, idx) => {
      grad.addColorStop(idx / Math.max(1, opts.bg.stops.length - 1), color);
    });
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // 2. Procedural film grain
  if (opts.grain) {
    const tile = document.createElement("canvas");
    tile.width = 128;
    tile.height = 128;
    const tctx = tile.getContext("2d");
    if (tctx) {
      const idata = tctx.createImageData(128, 128);
      const d = idata.data;
      let seed = 4219;
      for (let i = 0; i < d.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const v = (seed & 0xff) > 127 ? 255 : 0;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 16;
      }
      tctx.putImageData(idata, 0, 0);
      const pattern = ctx.createPattern(tile, "repeat");
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, canvasW, canvasH);
      }
    }
  }

  // 3. Fit framed mockup inside available padded region
  const availW = Math.max(120, canvasW - pad * 2);
  const availH = Math.max(120, canvasH - pad * 2);

  const imgAspect = natW / Math.max(1, natH);
  let drawShotW = availW - phoneBezel * 2;
  let drawShotH = drawShotW / imgAspect;
  if (drawShotH + chromeH + phoneBottom > availH) {
    drawShotH = Math.max(80, availH - chromeH - phoneBottom);
    drawShotW = drawShotH * imgAspect;
  }

  const boxW = drawShotW + phoneBezel * 2;
  const boxH = drawShotH + chromeH + phoneBottom;
  const boxX = (canvasW - boxW) / 2;
  const boxY = (canvasH - boxH) / 2;
  const r = opts.frame === "phone" ? Math.max(24, opts.radius + 14) : opts.radius;

  // 4. Drop shadow
  ctx.save();
  if (opts.shadow > 0) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = opts.shadow * 0.9;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = opts.shadow * 0.35;
  }
  ctx.fillStyle =
    opts.frame === "phone"
      ? "#0f172a"
      : opts.darkChrome
        ? "#18181b"
        : "#f8fafc";
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, r);
  ctx.fill();
  ctx.restore();

  // 5. Clip contents inside frame
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, r);
  ctx.clip();

  const chromeBg = opts.darkChrome ? "#1f242d" : "#ece8df";
  const chromeFg = opts.darkChrome ? "#e2e8f0" : "#1f2937";
  const dividerColor = opts.darkChrome ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)";

  if (opts.frame === "macos") {
    ctx.fillStyle = chromeBg;
    ctx.fillRect(boxX, boxY, boxW, chromeH);
    const cy = boxY + chromeH / 2;
    const lights = ["#ff5f57", "#febc2e", "#28c840"];
    lights.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(boxX + 20 + i * 20, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    });
    if (opts.windowTitle.trim()) {
      ctx.fillStyle = chromeFg;
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(opts.windowTitle.trim(), boxX + boxW / 2, cy);
    }
    ctx.fillStyle = dividerColor;
    ctx.fillRect(boxX, boxY + chromeH - 1, boxW, 1);
  } else if (opts.frame === "browser") {
    ctx.fillStyle = chromeBg;
    ctx.fillRect(boxX, boxY, boxW, chromeH);
    const cy = boxY + chromeH / 2;
    const lights = ["#ff5f57", "#febc2e", "#28c840"];
    lights.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(boxX + 18 + i * 18, cy, 5.5, 0, Math.PI * 2);
      ctx.fill();
    });
    const pillX = boxX + 86;
    const pillW = Math.max(120, boxW - 110);
    ctx.fillStyle = opts.darkChrome ? "#0f172a" : "#ffffff";
    ctx.beginPath();
    ctx.roundRect(pillX, boxY + 9, pillW, chromeH - 18, 6);
    ctx.fill();
    ctx.strokeStyle = dividerColor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = chromeFg;
    ctx.font = "500 13px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const urlLabel = opts.browserUrl.trim() || "https://nocaputils.com";
    ctx.fillText(urlLabel.slice(0, 64), pillX + pillW / 2, cy);
    ctx.fillStyle = dividerColor;
    ctx.fillRect(boxX, boxY + chromeH - 1, boxW, 1);
  } else if (opts.frame === "windows") {
    ctx.fillStyle = chromeBg;
    ctx.fillRect(boxX, boxY, boxW, chromeH);
    const cy = boxY + chromeH / 2;
    ctx.fillStyle = chromeFg;
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.windowTitle.trim() || "Window", boxX + 14, cy);

    // Minimize, Maximize, Close glyphs
    ctx.strokeStyle = chromeFg;
    ctx.lineWidth = 1.4;
    const base = boxX + boxW;
    // Min
    ctx.beginPath();
    ctx.moveTo(base - 88, cy);
    ctx.lineTo(base - 76, cy);
    ctx.stroke();
    // Max
    ctx.strokeRect(base - 58, cy - 5, 10, 10);
    // Close
    ctx.beginPath();
    ctx.moveTo(base - 28, cy - 5);
    ctx.lineTo(base - 18, cy + 5);
    ctx.moveTo(base - 18, cy - 5);
    ctx.lineTo(base - 28, cy + 5);
    ctx.stroke();

    ctx.fillStyle = dividerColor;
    ctx.fillRect(boxX, boxY + chromeH - 1, boxW, 1);
  } else if (opts.frame === "phone") {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    // Dynamic island notch
    const notchW = Math.min(120, boxW * 0.28);
    ctx.fillStyle = "#020617";
    ctx.beginPath();
    ctx.roundRect(boxX + (boxW - notchW) / 2, boxY + 10, notchW, 18, 9);
    ctx.fill();
    // Home bar
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    const barW = Math.min(110, boxW * 0.32);
    ctx.beginPath();
    ctx.roundRect(boxX + (boxW - barW) / 2, boxY + boxH - 14, barW, 4, 2);
    ctx.fill();
  }

  // Draw the screenshot itself
  const shotX = boxX + phoneBezel;
  const shotY = boxY + chromeH;
  if (opts.frame === "phone") {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(shotX, shotY, drawShotW, drawShotH, Math.max(8, r - 12));
    ctx.clip();
    ctx.drawImage(img, shotX, shotY, drawShotW, drawShotH);
    ctx.restore();
  } else {
    ctx.drawImage(img, shotX, shotY, drawShotW, drawShotH);
  }

  ctx.restore();

  // Crisp subtle outer stroke
  ctx.strokeStyle = opts.frame === "phone" ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.22)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, r);
  ctx.stroke();

  ctx.restore();
}

function ScreenshotStudioWorkspace({
  onStatus,
}: {
  onStatus: (state: "idle" | "processing" | "ready" | "error", text: string) => void;
}) {
  const searchParams = useSearchParams();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [frame, setFrame] = useState<FrameStyle>(() => parseFrame(searchParams.get("frame")));
  const [ratio, setRatio] = useState<AspectPreset>(() => parseRatio(searchParams.get("ratio")));
  const [bgId, setBgId] = useState<BgPresetId>("acid-ink");
  const [grain, setGrain] = useState<boolean>(true);
  const [padding, setPadding] = useState<number>(56);
  const [radius, setRadius] = useState<number>(12);
  const [shadow, setShadow] = useState<number>(36);
  const [windowTitle, setWindowTitle] = useState<string>("nocaputils — local studio");
  const [browserUrl, setBrowserUrl] = useState<string>("https://nocaputils.com/image-tools");
  const [darkChrome, setDarkChrome] = useState<boolean>(true);
  const [exportScale, setExportScale] = useState<1 | 2>(2);

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState<string>("screenshot");
  const [outputDims, setOutputDims] = useState<{ w: number; h: number } | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string>("");

  const bgPreset = BG_PRESETS.find((b) => b.id === bgId) ?? BG_PRESETS[0];

  const loadFiles = useCallback(
    async (files: File[]) => {
      const file = files.find((f) => f.type.startsWith("image/")) ?? files[0];
      if (!file) return;
      onStatus("processing", "Loading screenshot...");
      try {
        const { image, width, height, url } = await loadImageFromFile(file);
        setSourceUrl(url);
        setLoadedImage(image);
        setSourceName(sanitizeFilenameBase(file.name));
        onStatus("ready", `Loaded ${file.name} (${width}×${height}) · Framed locally`);
      } catch (err) {
        onStatus("error", err instanceof Error ? err.message : "Could not load image.");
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

  // Render preview canvas whenever settings change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImage) return;
    drawFramedScene(canvas, loadedImage, {
      frame,
      ratio,
      bg: bgPreset,
      grain,
      padding,
      radius,
      shadow,
      windowTitle,
      browserUrl,
      darkChrome,
      scaleMultiplier: 1,
    });
    const nextW = canvas.width * exportScale;
    const nextH = canvas.height * exportScale;
    queueMicrotask(() => setOutputDims({ w: nextW, h: nextH }));
  }, [bgPreset, browserUrl, darkChrome, exportScale, frame, grain, loadedImage, padding, radius, ratio, shadow, windowTitle]);

  const handleTrySample = useCallback(async () => {
    const file = await generateSampleImageFile("screenshot");
    await loadFiles([file]);
  }, [loadFiles]);

  const renderExportCanvas = useCallback((): HTMLCanvasElement | null => {
    if (!loadedImage) return null;
    const out = document.createElement("canvas");
    drawFramedScene(out, loadedImage, {
      frame,
      ratio,
      bg: bgPreset,
      grain,
      padding,
      radius,
      shadow,
      windowTitle,
      browserUrl,
      darkChrome,
      scaleMultiplier: exportScale,
    });
    return out;
  }, [bgPreset, browserUrl, darkChrome, exportScale, frame, grain, loadedImage, padding, radius, ratio, shadow, windowTitle]);

  const handleExport = useCallback(
    async (format: "png" | "webp") => {
      const out = renderExportCanvas();
      if (!out) return;
      const mime = format === "webp" && supportsCanvasMimeType("image/webp") ? "image/webp" : "image/png";
      const ext = mime === "image/webp" ? "webp" : "png";
      const blob = await canvasToBlob(out, mime, mime === "image/webp" ? 0.92 : undefined);
      triggerBlobDownload(blob, `${sourceName}-${frame}-${exportScale}x.${ext}`);
      onStatus("ready", `Exported ${out.width}×${out.height} ${ext.toUpperCase()} (${formatFileSize(blob.size)})`);
    },
    [exportScale, frame, onStatus, renderExportCanvas, sourceName]
  );

  const handleCopyClipboard = useCallback(async () => {
    const out = renderExportCanvas();
    if (!out) return;
    try {
      const blob = await canvasToBlob(out, "image/png");
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        onStatus("error", "Clipboard image copy is not supported in this browser — use Download PNG.");
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopiedMsg("Copied!");
      onStatus("ready", `Copied ${out.width}×${out.height} PNG to clipboard.`);
      setTimeout(() => setCopiedMsg(""), 1800);
    } catch {
      onStatus("error", "Clipboard permission blocked — download PNG instead.");
    }
  }, [onStatus, renderExportCanvas]);

  useWebMCP(
    useMemo(
      () => [
        createAgentFileLoadTool(loadFiles, {
          name: "load_screenshot_image",
          description: "Inject a screenshot image via base64 or data_url into Screenshot & Mockup Studio.",
        }),
        {
          name: "set_mockup_frame",
          description: "Change the window frame style and social aspect preset.",
          inputSchema: {
            type: "object",
            properties: {
              frame: { type: "string", enum: ["macos", "browser", "windows", "phone", "none"] },
              ratio: { type: "string", enum: ["auto", "16:9", "1:1", "4:5", "9:16", "og"] },
            },
          },
          execute: (args) => {
            if (typeof args.frame === "string") setFrame(parseFrame(args.frame));
            if (typeof args.ratio === "string") setRatio(parseRatio(args.ratio));
            return `Updated mockup frame and ratio preset.`;
          },
        },
        {
          name: "export_mockup_png",
          description: "Render and download the framed screenshot as PNG.",
          execute: async () => {
            await handleExport("png");
            return "Exported framed mockup PNG.";
          },
        },
      ],
      [handleExport, loadFiles]
    )
  );

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Controls Sidebar */}
      <aside className="neo-panel flex flex-col gap-5 p-4 sm:p-5 lg:col-span-4">
        <div>
          <p className="mb-2 text-xs font-bold text-[var(--text-soft)]">Frame style</p>
          <div className="grid grid-cols-3 gap-1.5">
            {FRAME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={frame === opt.id}
                onClick={() => setFrame(opt.id)}
                className={`border-2 border-[var(--border-main)] px-2 py-1.5 text-xs font-bold ${
                  frame === opt.id
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {(frame === "macos" || frame === "windows") && (
          <div>
            <label htmlFor="ss-title" className="mb-1.5 block text-xs font-bold text-[var(--text-soft)]">
              Window title
            </label>
            <input
              id="ss-title"
              type="text"
              value={windowTitle}
              onChange={(e) => setWindowTitle(e.target.value)}
              placeholder="Optional title"
              className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-semibold"
            />
          </div>
        )}

        {frame === "browser" && (
          <div>
            <label htmlFor="ss-url" className="mb-1.5 block text-xs font-bold text-[var(--text-soft)]">
              Address bar URL
            </label>
            <input
              id="ss-url"
              type="text"
              value={browserUrl}
              onChange={(e) => setBrowserUrl(e.target.value)}
              className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-semibold"
            />
          </div>
        )}

        {frame !== "none" && frame !== "phone" && (
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--text-soft)]">Chrome theme</span>
            <div className="flex border-2 border-[var(--border-main)]">
              <button
                type="button"
                aria-pressed={!darkChrome}
                onClick={() => setDarkChrome(false)}
                className={`px-3 py-1 text-xs font-bold ${
                  !darkChrome ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]" : "bg-[var(--bg-panel)]"
                }`}
              >
                Light
              </button>
              <button
                type="button"
                aria-pressed={darkChrome}
                onClick={() => setDarkChrome(true)}
                className={`px-3 py-1 text-xs font-bold ${
                  darkChrome ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]" : "bg-[var(--bg-panel)]"
                }`}
              >
                Dark
              </button>
            </div>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-bold text-[var(--text-soft)]">Aspect preset</p>
          <div className="grid grid-cols-3 gap-1.5">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={ratio === opt.id}
                onClick={() => setRatio(opt.id)}
                className={`border-2 border-[var(--border-main)] px-2 py-1.5 text-[11px] font-bold tabular-nums ${
                  ratio === opt.id
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-bold text-[var(--text-soft)]">Background</p>
          <div className="grid grid-cols-4 gap-2">
            {BG_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={bgId === preset.id}
                aria-label={`${preset.label} background`}
                onClick={() => setBgId(preset.id)}
                className={`flex flex-col items-center gap-1 border-2 p-1 text-[10px] font-bold ${
                  bgId === preset.id ? "border-[var(--color-focus)] bg-[var(--bg-panel-muted)]" : "border-[var(--border-main)]"
                }`}
              >
                <span className="block h-6 w-full border border-black/20" style={{ background: preset.swatch }} />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs font-bold text-[var(--text-main)]">
            <input
              type="checkbox"
              checked={grain}
              onChange={(e) => setGrain(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-ink)]"
            />
            <span>Procedural film grain</span>
          </label>
        </div>

        <div className="space-y-3 border-t border-black/15 pt-4">
          <div>
            <div className="flex justify-between text-xs font-bold">
              <label htmlFor="ss-pad" className="text-[var(--text-soft)]">Padding</label>
              <span className="tabular-nums">{padding} px</span>
            </div>
            <input
              id="ss-pad"
              type="range"
              min={0}
              max={140}
              value={padding}
              onChange={(e) => setPadding(Number(e.target.value))}
              className="w-full accent-[var(--color-ink)]"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs font-bold">
              <label htmlFor="ss-rad" className="text-[var(--text-soft)]">Corner radius</label>
              <span className="tabular-nums">{radius} px</span>
            </div>
            <input
              id="ss-rad"
              type="range"
              min={0}
              max={36}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="w-full accent-[var(--color-ink)]"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs font-bold">
              <label htmlFor="ss-shd" className="text-[var(--text-soft)]">Shadow depth</label>
              <span className="tabular-nums">{shadow}</span>
            </div>
            <input
              id="ss-shd"
              type="range"
              min={0}
              max={80}
              value={shadow}
              onChange={(e) => setShadow(Number(e.target.value))}
              className="w-full accent-[var(--color-ink)]"
            />
          </div>
        </div>
      </aside>

      {/* Right Preview Canvas & Export */}
      <div className="flex flex-col gap-4 lg:col-span-8">
        {!loadedImage ? (
          <ImageDropzone
            onFiles={loadFiles}
            onTrySample={handleTrySample}
            label="Paste a screenshot (Cmd/Ctrl+V) or drop an image"
            hint="Frame inside macOS, browser, Windows, or phone mockups · 100% local"
            sampleLabel="Try sample screenshot"
          />
        ) : (
          <>
            <div className="neo-panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2.5">
                <span className="text-xs font-bold tabular-nums text-[var(--text-main)]">
                  Export size: {outputDims ? `${outputDims.w}×${outputDims.h} px` : "..."}
                </span>
                <div className="flex items-center gap-2">
                  <div className="flex border-2 border-[var(--border-main)]">
                    {([1, 2] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={exportScale === s}
                        onClick={() => setExportScale(s)}
                        className={`px-2.5 py-1 text-xs font-bold tabular-nums ${
                          exportScale === s
                            ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                            : "bg-[var(--bg-panel)]"
                        }`}
                      >
                        {s}×
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyClipboard()}
                    className="inline-flex h-8 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                  >
                    <ToolIcon name={copiedMsg ? "Check" : "Copy"} size={13} />
                    <span>{copiedMsg || "Copy"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport("webp")}
                    className="inline-flex h-8 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                  >
                    <ToolIcon name="Download" size={13} />
                    <span>WebP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport("png")}
                    className="neo-button inline-flex h-8 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
                  >
                    <ToolIcon name="Download" size={13} />
                    <span>PNG {exportScale}×</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-center bg-[var(--bg-panel-muted)] p-3 sm:p-5">
                <canvas
                  ref={canvasRef}
                  className="max-h-[520px] max-w-full border border-black/15"
                />
              </div>
            </div>

            <ImageDropzone
              compact
              onFiles={loadFiles}
              onTrySample={handleTrySample}
              label="Replace screenshot (drop or paste Cmd/Ctrl+V)"
              sampleLabel="Load sample"
            />
          </>
        )}
      </div>
    </div>
  );
}

export default function ScreenshotStudioClient() {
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
      toolId="screenshot-studio"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <ScreenshotStudioWorkspace onStatus={handleStatus} />
    </ToolPageShell>
  );
}
