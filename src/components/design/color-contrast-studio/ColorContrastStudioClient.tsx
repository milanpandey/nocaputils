"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
const noopSubscribe = () => () => {};
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { triggerBlobDownload } from "@/lib/download";
import {
  apcaContrast,
  apcaRating,
  applyCvdToImageData,
  clamp,
  CVD_LABELS,
  extractPaletteMedianCut,
  formatOklch,
  generateHarmonies,
  generateShadeRamp,
  hexToRgb,
  hslToRgb,
  isOklchInSrgbGamut,
  normalizeHex,
  oklchToRgb,
  rgbToHex,
  rgbToHsl,
  rgbToOklch,
  simulateCvdRgb,
  suggestAccessibleForeground,
  wcagContrast,
  type CvdMode,
  type Rgb,
} from "./colorMath";

type TabId = "picker" | "contrast" | "palette" | "simulator";

const TABS: { id: TabId; label: string }[] = [
  { id: "picker", label: "Color converter" },
  { id: "contrast", label: "WCAG & APCA contrast" },
  { id: "palette", label: "Palette & extractor" },
  { id: "simulator", label: "Vision simulator" },
];

const HOW_IT_WORKS = [
  "Pick any color or enter HEX, RGB, HSL, or OKLCH values for instant bidirectional conversion using accurate sRGB, linear, and Oklab matrices.",
  "Test foreground and background pairs against WCAG 2.1 AA/AAA thresholds and APCA Lc readability scores, then click Suggest accessible shade to auto-adjust lightness while preserving hue.",
  "Generate 50–950 tint/shade ramps and color harmonies, or drop any image to extract dominant swatches via client-side median-cut quantization and copy CSS or Tailwind @theme tokens.",
  "Simulate Protanopia, Deuteranopia, Tritanopia, and Achromatopsia on palettes or uploaded screenshots directly on HTML5 Canvas with zero network uploads.",
];

const FAQS = [
  {
    question: "Why use OKLCH instead of HSL for design palettes?",
    answer:
      "HSL treats all hues as equally bright, so blue and yellow at 50% lightness have vastly different perceived contrast. OKLCH is perceptually uniform, so stepping lightness from 50 to 950 produces balanced ramps across every hue.",
  },
  {
    question: "How is APCA different from WCAG 2.1 contrast ratio?",
    answer:
      "WCAG 2.1 computes a symmetric luminance ratio from 1:1 to 21:1. APCA (Advanced Perceptual Contrast Algorithm) is polarity-aware (dark text on light vs. light text on dark) and outputs an Lc value from roughly -108 to +106.",
  },
  {
    question: "Are uploaded screenshots sent to a server?",
    answer:
      "Never. Both median-cut palette extraction and color-blindness simulation run completely inside your browser via Canvas 2D ImageData pixels with zero bytes uploaded.",
  },
];

function isValidTab(value: string | null): value is TabId {
  return (
    value === "picker" ||
    value === "contrast" ||
    value === "palette" ||
    value === "simulator"
  );
}

function drawSampleArtwork(canvas: HTMLCanvasElement) {
  const w = 640;
  const h = 380;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#F5F3ED";
  ctx.fillRect(0, 0, w, h);

  const bands = [
    { color: "#D9381E", label: "Error / Alert" },
    { color: "#1F9D55", label: "Success / Pass" },
    { color: "#E6A100", label: "Warning" },
    { color: "#2563EB", label: "Primary Action" },
    { color: "#7C3AED", label: "Accent" },
    { color: "#111827", label: "Ink" },
  ];

  const colW = (w - 64) / 3;
  const rowH = 120;
  bands.forEach((b, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 24 + col * (colW + 8);
    const y = 76 + row * (rowH + 16);
    ctx.fillStyle = b.color;
    ctx.fillRect(x, y, colW, rowH);
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, colW, rowH);
    ctx.fillStyle = b.color === "#E6A100" ? "#111111" : "#FFFFFF";
    ctx.font = "700 16px sans-serif";
    ctx.fillText(b.label, x + 14, y + 66);
  });

  ctx.fillStyle = "#111827";
  ctx.font = "900 22px sans-serif";
  ctx.fillText("Sample UI Status Palette", 24, 46);
  ctx.font = "600 13px sans-serif";
  ctx.fillStyle = "#4B5563";
  ctx.fillText("Compare red/green alerts and blue/yellow accents under CVD filters", 24, 356);
}

function getReadableText(hex: string): string {
  const rgb = hexToRgb(hex) ?? { r: 255, g: 255, b: 255 };
  const onBlack = wcagContrast({ r: 17, g: 24, b: 39 }, rgb);
  const onWhite = wcagContrast({ r: 255, g: 255, b: 255 }, rgb);
  return onBlack >= onWhite ? "#111827" : "#FFFFFF";
}

export default function ColorContrastStudioClient() {
  const paramTab = useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get("tab"),
    () => null
  );
  const [selectedTab, setSelectedTab] = useState<TabId | null>(null);
  const activeTab: TabId =
    selectedTab ?? (isValidTab(paramTab) ? paramTab : "picker");

  // Core color state (source of truth: Rgb)
  const [rgb, setRgb] = useState<Rgb>({ r: 37, g: 99, b: 235 });
  const [hexDraft, setHexDraft] = useState("#2563EB");

  // Contrast state
  const [fgHex, setFgHex] = useState("#1E40AF");
  const [bgHex, setBgHex] = useState("#F5F3ED");

  // Palette extractor state
  const [extracted, setExtracted] = useState<string[]>([
    "#2563EB",
    "#F2EF13",
    "#111827",
    "#E11D48",
    "#0D9488",
    "#F5F3ED",
  ]);
  const [paletteCount, setPaletteCount] = useState(6);
  const [sourceImageName, setSourceImageName] = useState<string | null>(null);
  const [sourceImgUrl, setSourceImgUrl] = useState<string | null>(null);
  const [sourceCanvas, setSourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const paletteInputRef = useRef<HTMLInputElement | null>(null);
  const [cvdMode, setCvdMode] = useState<CvdMode>("deuteranopia");
  const [simHasImage, setSimHasImage] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("Ready — adjust any color model or drop an image");

  const hex = useMemo(() => rgbToHex(rgb), [rgb]);
  const hsl = useMemo(() => rgbToHsl(rgb), [rgb]);
  const oklch = useMemo(() => rgbToOklch(rgb), [rgb]);
  const inGamut = useMemo(() => isOklchInSrgbGamut(oklch), [oklch]);

  const fgRgb = useMemo(() => hexToRgb(fgHex) ?? { r: 17, g: 24, b: 39 }, [fgHex]);
  const bgRgb = useMemo(() => hexToRgb(bgHex) ?? { r: 245, g: 243, b: 237 }, [bgHex]);
  const ratio = useMemo(() => wcagContrast(fgRgb, bgRgb), [fgRgb, bgRgb]);
  const lc = useMemo(() => apcaContrast(fgRgb, bgRgb), [fgRgb, bgRgb]);
  const suggestedFg = useMemo(
    () => suggestAccessibleForeground(fgHex, bgHex, 4.5),
    [fgHex, bgHex]
  );

  const ramp = useMemo(() => generateShadeRamp(hex), [hex]);
  const harmonies = useMemo(() => generateHarmonies(hex), [hex]);

  const copyText = useCallback((value: string, key: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setStatusMessage(`Copied ${label}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    }
  }, []);

  const applyHex = useCallback((nextHex: string) => {
    setHexDraft(nextHex);
    const parsed = hexToRgb(nextHex);
    if (parsed) {
      setRgb(parsed);
      setStatusMessage(`Updated color to ${rgbToHex(parsed)}`);
    }
  }, []);

  const applyRgb = useCallback((next: Rgb) => {
    const safe = {
      r: clamp(Math.round(next.r), 0, 255),
      g: clamp(Math.round(next.g), 0, 255),
      b: clamp(Math.round(next.b), 0, 255),
    };
    setRgb(safe);
    setHexDraft(rgbToHex(safe));
  }, []);

  const applyHsl = useCallback((h: number, s: number, l: number) => {
    const next = hslToRgb({ h, s, l });
    setRgb(next);
    setHexDraft(rgbToHex(next));
  }, []);

  const applyOklch = useCallback((l: number, c: number, h: number) => {
    const next = oklchToRgb({ l, c, h }, true);
    setRgb(next);
    setHexDraft(rgbToHex(next));
  }, []);

  const renderSimulation = useCallback(
    (src: HTMLCanvasElement | null, mode: CvdMode) => {
      const dst = simCanvasRef.current;
      if (!src || !dst || src.width === 0 || src.height === 0) return;
      dst.width = src.width;
      dst.height = src.height;
      const sCtx = src.getContext("2d");
      const dCtx = dst.getContext("2d");
      if (!sCtx || !dCtx) return;
      const srcData = sCtx.getImageData(0, 0, src.width, src.height);
      const out = mode === "normal" ? srcData : applyCvdToImageData(srcData, mode);
      dCtx.putImageData(out, 0, 0);
    },
    []
  );

  const loadImageFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|avif|gif|bmp|svg)$/i.test(file.name)) {
        setStatusMessage(`Unsupported file type: ${file.name}`);
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.decoding = "async";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Failed to decode image"));
        img.src = url;
      });

      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const nextCanvas = document.createElement("canvas");
      nextCanvas.width = w;
      nextCanvas.height = h;
      const ctx = nextCanvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const palette = extractPaletteMedianCut(imageData, paletteCount);
        setExtracted(palette);
      }

      setSourceCanvas(nextCanvas);
      setSourceImgUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setSourceImageName(file.name);
      setSimHasImage(true);
      setStatusMessage(`Extracted ${paletteCount} dominant colors from ${file.name}`);
    },
    [paletteCount]
  );

  const handleLoadSampleImage = useCallback(() => {
    const canvas = document.createElement("canvas");
    drawSampleArtwork(canvas);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const palette = extractPaletteMedianCut(
        ctx.getImageData(0, 0, canvas.width, canvas.height),
        paletteCount
      );
      setExtracted(palette);
    }
    setSourceCanvas(canvas);
    setSourceImgUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return canvas.toDataURL("image/png");
    });
    setSourceImageName("sample-ui-palette.png");
    setSimHasImage(true);
    setStatusMessage("Loaded built-in sample palette graphic");
  }, [paletteCount]);

  // Re-extract when swatch count changes on an already-loaded canvas
  const handlePaletteCountChange = useCallback(
    (count: number) => {
      setPaletteCount(count);
      if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
        const ctx = sourceCanvas.getContext("2d");
        if (ctx) {
          setExtracted(
            extractPaletteMedianCut(ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height), count)
          );
          setStatusMessage(`Re-extracted ${count} colors via median-cut quantization`);
        }
      }
    },
    [sourceCanvas]
  );

  // Re-render simulator when switching to simulator tab, changing CVD mode, or loading an image
  useEffect(() => {
    if (activeTab !== "simulator") return;
    let src = sourceCanvas;
    if (!src || src.width === 0) {
      src = document.createElement("canvas");
      drawSampleArtwork(src);
    }
    renderSimulation(src, cvdMode);
  }, [activeTab, cvdMode, simHasImage, sourceCanvas, renderSimulation]);

  // Consume staged handoff files from homepage dropzone
  useHandoffFiles((staged) => {
    void (async () => {
      try {
        await loadImageFile(staged[0]);
      } catch {
        setStatusMessage("Could not load handed-off image");
      }
    })();
  });

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (sourceImgUrl && sourceImgUrl.startsWith("blob:")) {
        URL.revokeObjectURL(sourceImgUrl);
      }
    };
  }, [sourceImgUrl]);

  const cssVarsExport = useMemo(() => {
    const lines = [":root {"];
    for (const stop of ramp) {
      lines.push(`  --color-brand-${stop.step}: ${stop.hex};`);
    }
    lines.push("}");
    return lines.join("\n");
  }, [ramp]);

  const tailwindThemeExport = useMemo(() => {
    const lines = ["@theme {"];
    for (const stop of ramp) {
      lines.push(`  --color-brand-${stop.step}: ${formatOklch(stop.oklch)};`);
    }
    lines.push("}");
    return lines.join("\n");
  }, [ramp]);

  const handleExportSimPng = useCallback(() => {
    const dst = simCanvasRef.current;
    if (!dst) return;
    dst.toBlob((blob) => {
      if (blob) {
        triggerBlobDownload(blob, `cvd-${cvdMode}.png`);
        setStatusMessage(`Exported cvd-${cvdMode}.png`);
      }
    }, "image/png");
  }, [cvdMode]);

  // Register WebMCP tools
  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(
        async (files) => {
          if (files[0]) {
            setSelectedTab("palette");
            await loadImageFile(files[0]);
          }
        },
        {
          description:
            "Load an image file (base64 or data_url) to extract a dominant color palette and simulate color blindness.",
        }
      ),
      {
        name: "convert_color",
        description: "Convert a HEX color into RGB, HSL, and OKLCH and update the studio.",
        inputSchema: {
          type: "object",
          properties: {
            hex: { type: "string", description: "HEX color such as #2563EB or #F2EF13" },
          },
          required: ["hex"],
        },
        execute: (args: Record<string, unknown>) => {
          const norm = normalizeHex(String(args.hex ?? ""));
          if (!norm) return "Invalid HEX color.";
          applyHex(norm);
          const r = hexToRgb(norm)!;
          return JSON.stringify({
            hex: norm,
            rgb: r,
            hsl: rgbToHsl(r),
            oklch: formatOklch(rgbToOklch(r)),
          });
        },
      },
      {
        name: "check_contrast",
        description: "Compute WCAG 2.1 contrast ratio and APCA Lc score for two HEX colors.",
        inputSchema: {
          type: "object",
          properties: {
            foreground: { type: "string" },
            background: { type: "string" },
          },
          required: ["foreground", "background"],
        },
        execute: (args: Record<string, unknown>) => {
          const fg = normalizeHex(String(args.foreground ?? ""));
          const bg = normalizeHex(String(args.background ?? ""));
          if (!fg || !bg) return "Provide valid HEX colors.";
          setFgHex(fg);
          setBgHex(bg);
          setSelectedTab("contrast");
          const ratioVal = wcagContrast(hexToRgb(fg)!, hexToRgb(bg)!);
          const lcVal = apcaContrast(hexToRgb(fg)!, hexToRgb(bg)!);
          return JSON.stringify({
            wcagRatio: Number(ratioVal.toFixed(2)),
            aaNormal: ratioVal >= 4.5,
            aaaNormal: ratioVal >= 7,
            aaLarge: ratioVal >= 3,
            apcaLc: lcVal,
            suggestedForeground: suggestAccessibleForeground(fg, bg, 4.5),
          });
        },
      },
    ],
    [applyHex, loadImageFile, setSelectedTab]
  );

  useWebMCP(webMcpTools);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) {
        void loadImageFile(file);
      }
    },
    [loadImageFile]
  );

  return (
    <ToolPageShell
      toolId="color-contrast-studio"
      statusText={statusMessage}
      toolState="ready"
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            applyHex("#F2EF13");
            setFgHex("#111827");
            setBgHex("#F2EF13");
            handleLoadSampleImage();
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Color studio modes"
        className="flex flex-wrap gap-2 border-b-[3px] border-[var(--border-main)] pb-3"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedTab(tab.id)}
              className={`border-2 border-[var(--border-main)] px-4 py-2 text-xs font-bold sm:text-sm ${
                active
                  ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PICKER & CONVERTER */}
      {activeTab === "picker" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="neo-panel p-5 lg:col-span-5">
            <div
              className="flex h-44 w-full flex-col justify-between border-[3px] border-[var(--border-main)] p-4"
              style={{ backgroundColor: hex, color: getReadableText(hex) }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Live swatch</span>
                <span className="border border-current px-2 py-0.5 text-[11px] font-bold">
                  {inGamut ? "sRGB safe" : "Clipped to sRGB"}
                </span>
              </div>
              <div>
                <p className="text-3xl font-black tabular-nums tracking-[-0.03em]">{hex}</p>
                <p className="mt-1 text-xs font-semibold tabular-nums">{formatOklch(oklch)}</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label
                htmlFor="native-color-input"
                className="text-xs font-bold text-[var(--text-main)]"
              >
                Native picker
              </label>
              <input
                id="native-color-input"
                type="color"
                value={hex}
                onChange={(e) => applyHex(e.target.value)}
                className="h-10 w-16 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0.5"
              />
              <button
                type="button"
                onClick={() => {
                  const r = Math.floor(Math.random() * 256);
                  const g = Math.floor(Math.random() * 256);
                  const b = Math.floor(Math.random() * 256);
                  applyRgb({ r, g, b });
                  setStatusMessage("Generated random color");
                }}
                className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="RefreshCw" size={14} />
                <span>Random color</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFgHex(hex);
                  setSelectedTab("contrast");
                }}
                className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="Eye" size={14} />
                <span>Test contrast</span>
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              {[
                { label: "HEX", val: hex, key: "hex" },
                { label: "RGB", val: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`, key: "rgb" },
                {
                  label: "HSL",
                  val: `hsl(${hsl.h} ${hsl.s}% ${hsl.l}%)`,
                  key: "hsl",
                },
                { label: "OKLCH", val: formatOklch(oklch), key: "oklch" },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => copyText(item.val, item.key, item.label)}
                  className="flex flex-col items-start border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-3 py-2 text-left hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  <span className="flex w-full items-center justify-between text-[11px] font-bold">
                    <span>{item.label}</span>
                    <ToolIcon name={copiedKey === item.key ? "Check" : "Copy"} size={12} />
                  </span>
                  <span className="mt-0.5 break-all font-mono text-xs font-semibold tabular-nums">
                    {item.val}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="neo-panel space-y-5 p-5 lg:col-span-7">
            {/* HEX Input */}
            <div>
              <label htmlFor="hex-input" className="text-xs font-bold text-[var(--text-main)]">
                HEX
              </label>
              <input
                id="hex-input"
                type="text"
                value={hexDraft}
                onChange={(e) => applyHex(e.target.value)}
                placeholder="#2563EB"
                className="mt-1.5 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 font-mono text-sm font-bold text-[var(--text-main)] tabular-nums"
              />
            </div>

            {/* RGB Controls */}
            <fieldset className="border-t border-black/15 pt-4">
              <legend className="text-xs font-bold text-[var(--text-main)]">RGB (0–255)</legend>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(["r", "g", "b"] as const).map((ch) => (
                  <div key={ch}>
                    <label
                      htmlFor={`rgb-${ch}`}
                      className="flex justify-between text-xs font-semibold text-[var(--text-soft)]"
                    >
                      <span>{ch.toUpperCase()}</span>
                      <span className="tabular-nums text-[var(--text-main)]">{rgb[ch]}</span>
                    </label>
                    <input
                      id={`rgb-${ch}`}
                      type="range"
                      min={0}
                      max={255}
                      value={rgb[ch]}
                      onChange={(e) => applyRgb({ ...rgb, [ch]: Number(e.target.value) })}
                      className="mt-1 w-full accent-[var(--color-ink)]"
                    />
                  </div>
                ))}
              </div>
            </fieldset>

            {/* HSL Controls */}
            <fieldset className="border-t border-black/15 pt-4">
              <legend className="text-xs font-bold text-[var(--text-main)]">HSL</legend>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="hsl-h"
                    className="flex justify-between text-xs font-semibold text-[var(--text-soft)]"
                  >
                    <span>Hue (°)</span>
                    <span className="tabular-nums text-[var(--text-main)]">{hsl.h}</span>
                  </label>
                  <input
                    id="hsl-h"
                    type="range"
                    min={0}
                    max={360}
                    step={0.5}
                    value={hsl.h}
                    onChange={(e) => applyHsl(Number(e.target.value), hsl.s, hsl.l)}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="hsl-s"
                    className="flex justify-between text-xs font-semibold text-[var(--text-soft)]"
                  >
                    <span>Saturation (%)</span>
                    <span className="tabular-nums text-[var(--text-main)]">{hsl.s}</span>
                  </label>
                  <input
                    id="hsl-s"
                    type="range"
                    min={0}
                    max={100}
                    step={0.5}
                    value={hsl.s}
                    onChange={(e) => applyHsl(hsl.h, Number(e.target.value), hsl.l)}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="hsl-l"
                    className="flex justify-between text-xs font-semibold text-[var(--text-soft)]"
                  >
                    <span>Lightness (%)</span>
                    <span className="tabular-nums text-[var(--text-main)]">{hsl.l}</span>
                  </label>
                  <input
                    id="hsl-l"
                    type="range"
                    min={0}
                    max={100}
                    step={0.5}
                    value={hsl.l}
                    onChange={(e) => applyHsl(hsl.h, hsl.s, Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </div>
              </div>
            </fieldset>

            {/* OKLCH Controls */}
            <fieldset className="border-t border-black/15 pt-4">
              <legend className="text-xs font-bold text-[var(--text-main)]">
                OKLCH (perceptually uniform)
              </legend>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="oklch-l"
                    className="flex justify-between text-xs font-semibold text-[var(--text-soft)]"
                  >
                    <span>Lightness (0–1)</span>
                    <span className="tabular-nums text-[var(--text-main)]">{oklch.l.toFixed(3)}</span>
                  </label>
                  <input
                    id="oklch-l"
                    type="range"
                    min={0}
                    max={1}
                    step={0.005}
                    value={oklch.l}
                    onChange={(e) => applyOklch(Number(e.target.value), oklch.c, oklch.h)}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="oklch-c"
                    className="flex justify-between text-xs font-semibold text-[var(--text-soft)]"
                  >
                    <span>Chroma (0–0.4)</span>
                    <span className="tabular-nums text-[var(--text-main)]">{oklch.c.toFixed(3)}</span>
                  </label>
                  <input
                    id="oklch-c"
                    type="range"
                    min={0}
                    max={0.4}
                    step={0.002}
                    value={oklch.c}
                    onChange={(e) => applyOklch(oklch.l, Number(e.target.value), oklch.h)}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="oklch-h"
                    className="flex justify-between text-xs font-semibold text-[var(--text-soft)]"
                  >
                    <span>Hue (0–360°)</span>
                    <span className="tabular-nums text-[var(--text-main)]">{oklch.h.toFixed(1)}</span>
                  </label>
                  <input
                    id="oklch-h"
                    type="range"
                    min={0}
                    max={360}
                    step={0.5}
                    value={oklch.h}
                    onChange={(e) => applyOklch(oklch.l, oklch.c, Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </div>
              </div>
            </fieldset>
          </div>
        </div>
      )}

      {/* TAB 2: CONTRAST CHECKER */}
      {activeTab === "contrast" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="neo-panel space-y-4 p-5 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="fg-hex" className="text-xs font-bold text-[var(--text-main)]">
                  Foreground (text)
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pick foreground color"
                    value={normalizeHex(fgHex) ?? "#111827"}
                    onChange={(e) => setFgHex(e.target.value.toUpperCase())}
                    className="h-10 w-10 shrink-0 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0.5"
                  />
                  <input
                    id="fg-hex"
                    type="text"
                    value={fgHex}
                    onChange={(e) => setFgHex(e.target.value)}
                    className="h-10 min-w-0 flex-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold text-[var(--text-main)]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="bg-hex" className="text-xs font-bold text-[var(--text-main)]">
                  Background
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Pick background color"
                    value={normalizeHex(bgHex) ?? "#F5F3ED"}
                    onChange={(e) => setBgHex(e.target.value.toUpperCase())}
                    className="h-10 w-10 shrink-0 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0.5"
                  />
                  <input
                    id="bg-hex"
                    type="text"
                    value={bgHex}
                    onChange={(e) => setBgHex(e.target.value)}
                    className="h-10 min-w-0 flex-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 font-mono text-xs font-bold text-[var(--text-main)]"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setFgHex(bgHex);
                  setBgHex(fgHex);
                  setStatusMessage("Swapped foreground and background colors");
                }}
                className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="RefreshCw" size={13} />
                <span>Swap colors</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFgHex(suggestedFg);
                  setStatusMessage(`Auto-fixed foreground to ${suggestedFg} for WCAG AA 4.5:1`);
                }}
                disabled={ratio >= 4.5}
                className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Wand2" size={13} />
                <span>Suggest accessible shade</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-black/15 pt-4">
              <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                <p className="text-[11px] font-bold text-[var(--text-soft)]">WCAG 2.1 ratio</p>
                <p className="mt-1 text-3xl font-black tabular-nums text-[var(--text-main)]">
                  {ratio.toFixed(2)}:1
                </p>
              </div>
              <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
                <p className="text-[11px] font-bold text-[var(--text-soft)]">APCA estimate</p>
                <p className="mt-1 text-3xl font-black tabular-nums text-[var(--text-main)]">
                  Lc {lc.toFixed(1)}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-soft)]">
                  {apcaRating(lc)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              {[
                { label: "AA normal text (4.5:1)", pass: ratio >= 4.5 },
                { label: "AAA normal text (7.0:1)", pass: ratio >= 7 },
                { label: "AA large text (3.0:1)", pass: ratio >= 3 },
                { label: "AAA large / UI (4.5:1)", pass: ratio >= 4.5 },
              ].map((check) => (
                <div
                  key={check.label}
                  className={`flex items-center justify-between border-2 border-[var(--border-main)] px-3 py-2 ${
                    check.pass
                      ? "bg-[#dcfce7] text-[#14532d]"
                      : "bg-[#fee2e2] text-[#7f1d1d]"
                  }`}
                >
                  <span>{check.label}</span>
                  <span>{check.pass ? "Pass" : "Fail"}</span>
                </div>
              ))}
            </div>

            {ratio < 4.5 && (
              <p className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-semibold text-[var(--text-main)]">
                Nearest AA-compliant foreground preserving hue:{" "}
                <button
                  type="button"
                  onClick={() => setFgHex(suggestedFg)}
                  className="font-mono font-black underline"
                >
                  {suggestedFg}
                </button>
              </p>
            )}
          </div>

          <div className="neo-panel p-5 lg:col-span-7">
            <div
              className="flex min-h-[310px] flex-col justify-between border-[3px] border-[var(--border-main)] p-6"
              style={{
                backgroundColor: normalizeHex(bgHex) ?? "#F5F3ED",
                color: normalizeHex(fgHex) ?? "#111827",
              }}
            >
              <div>
                <p className="text-xs font-bold opacity-85">Live typography preview</p>
                <h2 className="mt-2 text-3xl font-black tracking-[-0.03em] sm:text-4xl">
                  Readable interfaces respect every eye.
                </h2>
                <p className="mt-4 max-w-xl text-base leading-7">
                  Body copy (16px regular): Good contrast keeps forms, tables, and dense
                  documentation comfortable across bright daylight screens and dim rooms.
                </p>
                <p className="mt-3 max-w-xl text-sm font-medium leading-6">
                  Small UI text (14px): 0123456789 · Status labels, timestamps, captions, and
                  inline hints must clear WCAG AA 4.5:1 or APCA Lc 75 for fluent reading.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <span
                  className="inline-flex items-center gap-1.5 border-2 border-current px-3 py-1.5 text-xs font-bold"
                >
                  <ToolIcon name="Check" size={14} />
                  <span>Outlined button sample</span>
                </span>
                <span className="text-xs font-mono font-bold tabular-nums">
                  {normalizeHex(fgHex) ?? fgHex} on {normalizeHex(bgHex) ?? bgHex}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PALETTE & EXTRACTOR */}
      {activeTab === "palette" && (
        <div className="space-y-5">
          {/* 50-950 Shade Ramp */}
          <div className="neo-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-[var(--text-main)]">
                  OKLCH 50–950 shade ramp ({hex})
                </h2>
                <p className="text-xs text-[var(--text-soft)]">
                  Click any swatch to copy its HEX code or use it as the active color.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyText(cssVarsExport, "css-vars", "CSS :root variables")}
                  className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name={copiedKey === "css-vars" ? "Check" : "Copy"} size={13} />
                  <span>Copy CSS :root</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText(tailwindThemeExport, "tw-theme", "Tailwind @theme")}
                  className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name={copiedKey === "tw-theme" ? "Check" : "Copy"} size={13} />
                  <span>Copy Tailwind @theme</span>
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-11">
              {ramp.map((stop) => (
                <button
                  key={stop.step}
                  type="button"
                  onClick={() => copyText(stop.hex, `ramp-${stop.step}`, `${stop.step} (${stop.hex})`)}
                  className="flex h-24 flex-col justify-between border-2 border-[var(--border-main)] p-2 text-left"
                  style={{
                    backgroundColor: stop.hex,
                    color: getReadableText(stop.hex),
                  }}
                >
                  <span className="text-[11px] font-black tabular-nums">{stop.step}</span>
                  <span className="font-mono text-[10px] font-bold tabular-nums">
                    {copiedKey === `ramp-${stop.step}` ? "Copied" : stop.hex}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Harmonies */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {harmonies.map((h) => (
              <div key={h.name} className="neo-panel p-4">
                <h3 className="text-xs font-bold text-[var(--text-main)]">{h.name}</h3>
                <div className="mt-2.5 flex gap-1.5">
                  {h.colors.map((c, idx) => (
                    <button
                      key={`${h.name}-${idx}`}
                      type="button"
                      onClick={() => {
                        applyHex(c);
                        copyText(c, `${h.name}-${idx}`, c);
                      }}
                      className="flex h-16 flex-1 items-end border-2 border-[var(--border-main)] p-1.5 font-mono text-[10px] font-bold tabular-nums"
                      style={{ backgroundColor: c, color: getReadableText(c) }}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Image Palette Extractor */}
          <div className="neo-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-[var(--text-main)]">
                  Extract palette from image (median-cut quantization)
                </h2>
                <p className="text-xs text-[var(--text-soft)]">
                  {sourceImageName ? `Loaded: ${sourceImageName}` : "Drop an image or click Try sample above."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="palette-count" className="text-xs font-bold text-[var(--text-main)]">
                  Swatches: <span className="tabular-nums">{paletteCount}</span>
                </label>
                <input
                  id="palette-count"
                  type="range"
                  min={3}
                  max={10}
                  value={paletteCount}
                  onChange={(e) => handlePaletteCountChange(Number(e.target.value))}
                  className="w-24 accent-[var(--color-ink)]"
                />
                <button
                  type="button"
                  onClick={handleLoadSampleImage}
                  className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                >
                  <ToolIcon name="ImageIcon" size={13} />
                  <span>Load sample</span>
                </button>
              </div>
            </div>

            <div
              data-drag-active={isDragging ? "true" : "false"}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              className="neo-dropzone mt-4 flex flex-col items-center justify-center gap-3 p-6 text-center"
            >
              <UploadIconButton
                onClick={() => paletteInputRef.current?.click()}
                ariaLabel="Choose image for palette extraction"
              />
              <p className="text-sm font-bold">Drop any PNG, JPEG, WebP, or GIF here</p>
              <label className="neo-button cursor-pointer bg-[var(--color-accent)] px-3.5 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]">
                Choose image
                <input
                  ref={paletteInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void loadImageFile(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {extracted.map((sw, idx) => (
                <button
                  key={`${sw}-${idx}`}
                  type="button"
                  onClick={() => {
                    applyHex(sw);
                    copyText(sw, `ext-${idx}`, sw);
                  }}
                  className="flex h-20 flex-col justify-between border-2 border-[var(--border-main)] p-2.5 text-left"
                  style={{ backgroundColor: sw, color: getReadableText(sw) }}
                >
                  <span className="text-[10px] font-bold">Swatch {idx + 1}</span>
                  <span className="font-mono text-xs font-black tabular-nums">
                    {copiedKey === `ext-${idx}` ? "Copied" : sw}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CVD SIMULATOR */}
      {activeTab === "simulator" && (
        <div className="space-y-5">
          <div className="neo-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(CVD_LABELS) as CvdMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={cvdMode === mode}
                    onClick={() => setCvdMode(mode)}
                    className={`border-2 border-[var(--border-main)] px-3 py-2 text-xs font-bold ${
                      cvdMode === mode
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                    }`}
                  >
                    {CVD_LABELS[mode].name}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]">
                  <ToolIcon name="Upload" size={13} />
                  <span>Upload screenshot</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void loadImageFile(f);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleExportSimPng}
                  className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="Download" size={13} />
                  <span>Export PNG</span>
                </button>
              </div>
            </div>

            <p className="mt-3 text-xs font-semibold text-[var(--text-soft)]">
              <span className="text-[var(--text-main)]">{CVD_LABELS[cvdMode].name}:</span>{" "}
              {CVD_LABELS[cvdMode].note}
            </p>

            {/* Palette Comparison Strip */}
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-bold text-[var(--text-main)]">Original palette</p>
                <div className="flex h-12 border-2 border-[var(--border-main)]">
                  {extracted.map((sw, i) => (
                    <div key={`orig-${i}`} className="flex-1" style={{ backgroundColor: sw }} title={sw} />
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-xs font-bold text-[var(--text-main)]">
                  Simulated ({CVD_LABELS[cvdMode].name})
                </p>
                <div className="flex h-12 border-2 border-[var(--border-main)]">
                  {extracted.map((sw, i) => {
                    const simHex = rgbToHex(simulateCvdRgb(hexToRgb(sw) ?? { r: 0, g: 0, b: 0 }, cvdMode));
                    return (
                      <div key={`sim-${i}`} className="flex-1" style={{ backgroundColor: simHex }} title={simHex} />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Canvas Preview */}
            <div className="mt-5 overflow-auto border-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3">
              <canvas
                ref={simCanvasRef}
                aria-label={`Color vision simulation canvas showing ${CVD_LABELS[cvdMode].name}`}
                className="mx-auto block max-h-[420px] w-auto max-w-full border-2 border-[var(--border-main)] bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
