"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import ImageDropzone, { CHECKERBOARD_STYLE } from "@/components/images/ImageDropzone";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { useWebMCP } from "@/hooks/useWebMCP";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import {
  extractImagesFromClipboard,
  generateSampleImageFile,
  loadImageFromFile,
} from "@/lib/images/canvasHelpers";
import { encodeIcoFromPngBuffers, renderSourceToPngBytes } from "@/lib/images/icoEncoder";

type SourceMode = "monogram" | "image";

interface GeneratedAsset {
  filename: string;
  sizeLabel: string;
  bytes: Uint8Array;
  url: string;
  mime: string;
}

const HOW_IT_WORKS = [
  "Choose Monogram mode to design a crisp 1–3 letter badge directly in-browser, or switch to Upload to import a square logo, PNG, or SVG.",
  "Customize corner radius, background fill, text color, and app name for the PWA web manifest.",
  "Preview how your icon renders at 16×16, 32×32, 48×48, 180×180 (Apple Touch), 192×192, and 512×512 (Android Chrome).",
  "Download the complete bundle — including multi-resolution favicon.ico, PNG icons, site.webmanifest — as a single ZIP and copy the HTML <link> snippet.",
];

const FAQS = [
  {
    question: "Is favicon.ico a real multi-resolution binary file?",
    answer:
      "Yes. Our pure TypeScript encoder writes standard ICONDIR and ICONDIRENTRY headers packing 16×16, 32×32, and 48×48 PNG frames into a single valid .ico container.",
  },
  {
    question: "Can I upload an SVG logo?",
    answer:
      "Yes. SVG files are rasterized locally via the browser canvas at full resolution for each target icon size, producing razor-sharp edges down to 16×16 pixels.",
  },
  {
    question: "Does this include a PWA site.webmanifest?",
    answer:
      "Yes. Every ZIP includes a ready-to-use site.webmanifest referencing android-chrome-192x192.png and android-chrome-512x512.png with your chosen app name and theme color.",
  },
];

function drawMonogramToCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  bgColor: string,
  inkColor: string,
  radiusPct: number
) {
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  const r = Math.max(0, Math.min(0.5, radiusPct / 100)) * size;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, r);
  ctx.fillStyle = bgColor;
  ctx.fill();

  const label = (text.trim() || "NC").slice(0, 3);
  const fontSize = label.length === 1 ? 300 : label.length === 2 ? 230 : 168;
  ctx.fillStyle = inkColor;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, size / 2, size / 2 + fontSize * 0.04);
}

export default function FaviconGeneratorClient() {
  const [toolState, setToolState] = useState<"idle" | "processing" | "ready" | "error">("ready");
  const [statusText, setStatusText] = useState<string>("Ready · live monogram preview generated");

  const [sourceMode, setSourceMode] = useState<SourceMode>("monogram");
  const [monogramText, setMonogramText] = useState<string>("NC");
  const [bgColor, setBgColor] = useState<string>("#f2ef13");
  const [inkColor, setInkColor] = useState<string>("#111111");
  const [radiusPct, setRadiusPct] = useState<number>(16);
  const [paddingPct, setPaddingPct] = useState<number>(0);
  const [appName, setAppName] = useState<string>("My Web App");
  const [themeColor, setThemeColor] = useState<string>("#111111");

  const [uploadedImg, setUploadedImg] = useState<HTMLImageElement | null>(null);
  const [uploadedName, setUploadedName] = useState<string>("");
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [assets, setAssets] = useState<GeneratedAsset[]>([]);
  const assetsRef = useRef<GeneratedAsset[]>([]);
  const [copiedHtml, setCopiedHtml] = useState<boolean>(false);

  useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);

  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  useEffect(() => {
    return () => {
      for (const a of assetsRef.current) URL.revokeObjectURL(a.url);
    };
  }, []);

  const loadFiles = useCallback(async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith("image/") || /\.svg$/i.test(f.name)) ?? files[0];
    if (!file) return;
    setToolState("processing");
    setStatusText(`Loading ${file.name}...`);
    try {
      const { image, url } = await loadImageFromFile(file);
      setUploadedUrl(url);
      setUploadedImg(image);
      setUploadedName(file.name);
      setSourceMode("image");
      setToolState("ready");
      setStatusText(`Loaded ${file.name} · Icon suite ready`);
    } catch (err) {
      setToolState("error");
      setStatusText(err instanceof Error ? err.message : "Could not load icon source.");
    }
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

  // Regenerate icon bundle whenever source/style changes
  useEffect(() => {
    let cancelled = false;
    const build = async () => {
      const baseCanvas = document.createElement("canvas");
      baseCanvas.width = 512;
      baseCanvas.height = 512;
      const bctx = baseCanvas.getContext("2d");
      if (!bctx) return;

      if (sourceMode === "image" && uploadedImg) {
        const r = Math.max(0, Math.min(0.5, radiusPct / 100)) * 512;
        if (r > 0) {
          bctx.beginPath();
          bctx.roundRect(0, 0, 512, 512, r);
          bctx.clip();
        }
        const pad = Math.max(0, Math.min(0.35, paddingPct / 100)) * 512;
        const inner = 512 - pad * 2;
        const natW = uploadedImg.naturalWidth || 512;
        const natH = uploadedImg.naturalHeight || 512;
        const scale = Math.min(inner / natW, inner / natH);
        const dw = natW * scale;
        const dh = natH * scale;
        bctx.drawImage(uploadedImg, (512 - dw) / 2, (512 - dh) / 2, dw, dh);
      } else {
        drawMonogramToCanvas(baseCanvas, monogramText, bgColor, inkColor, radiusPct);
      }

      if (previewCanvasRef.current) {
        const pctx = previewCanvasRef.current.getContext("2d");
        if (pctx) {
          previewCanvasRef.current.width = 256;
          previewCanvasRef.current.height = 256;
          pctx.clearRect(0, 0, 256, 256);
          pctx.drawImage(baseCanvas, 0, 0, 256, 256);
        }
      }

      const sizes: Array<{ size: number; name: string }> = [
        { size: 16, name: "favicon-16x16.png" },
        { size: 32, name: "favicon-32x32.png" },
        { size: 48, name: "favicon-48x48.png" },
        { size: 180, name: "apple-touch-icon.png" },
        { size: 192, name: "android-chrome-192x192.png" },
        { size: 512, name: "android-chrome-512x512.png" },
      ];

      const pngBySize = new Map<number, Uint8Array>();
      for (const s of sizes) {
        pngBySize.set(s.size, await renderSourceToPngBytes(baseCanvas, s.size));
      }

      if (cancelled) return;

      const icoBytes = encodeIcoFromPngBuffers([
        { width: 16, height: 16, data: pngBySize.get(16)! },
        { width: 32, height: 32, data: pngBySize.get(32)! },
        { width: 48, height: 48, data: pngBySize.get(48)! },
      ]);

      const nextAssets: GeneratedAsset[] = [
        {
          filename: "favicon.ico",
          sizeLabel: "16/32/48 multi-size",
          bytes: icoBytes,
          mime: "image/x-icon",
          url: URL.createObjectURL(new Blob([icoBytes.buffer as ArrayBuffer], { type: "image/x-icon" })),
        },
        ...[
          { size: 16, name: "favicon-16x16.png" },
          { size: 32, name: "favicon-32x32.png" },
          { size: 180, name: "apple-touch-icon.png" },
          { size: 192, name: "android-chrome-192x192.png" },
          { size: 512, name: "android-chrome-512x512.png" },
        ].map((item) => {
          const bytes = pngBySize.get(item.size)!;
          return {
            filename: item.name,
            sizeLabel: `${item.size}×${item.size}`,
            bytes,
            mime: "image/png",
            url: URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: "image/png" })),
          };
        }),
      ];

      setAssets((prev) => {
        for (const old of prev) URL.revokeObjectURL(old.url);
        return nextAssets;
      });
    };

    void build();
    return () => {
      cancelled = true;
    };
  }, [bgColor, inkColor, monogramText, paddingPct, radiusPct, sourceMode, uploadedImg]);

  const manifestJson = useMemo(
    () =>
      JSON.stringify(
        {
          name: appName.trim() || "My Web App",
          short_name: (appName.trim() || "App").slice(0, 12),
          icons: [
            {
              src: "/android-chrome-192x192.png",
              sizes: "192x192",
              type: "image/png",
            },
            {
              src: "/android-chrome-512x512.png",
              sizes: "512x512",
              type: "image/png",
            },
          ],
          theme_color: themeColor,
          background_color: bgColor,
          display: "standalone",
        },
        null,
        2
      ),
    [appName, bgColor, themeColor]
  );

  const htmlSnippet = useMemo(
    () => `<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="${themeColor}">`,
    [themeColor]
  );

  const handleDownloadZip = useCallback(async () => {
    if (assetsRef.current.length === 0) return;
    setToolState("processing");
    setStatusText("Packing favicon ZIP bundle...");
    const zip = new JSZip();
    for (const asset of assetsRef.current) {
      zip.file(asset.filename, asset.bytes);
    }
    zip.file("site.webmanifest", manifestJson);
    const blob = await zip.generateAsync({ type: "blob" });
    triggerBlobDownload(blob, "nocaputils-favicon-bundle.zip");
    setToolState("ready");
    setStatusText(`Downloaded favicon bundle ZIP (${formatFileSize(blob.size)})`);
  }, [manifestJson]);

  const handleCopyHtml = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(htmlSnippet);
      setCopiedHtml(true);
      setStatusText("Copied HTML <link> tags to clipboard.");
      setTimeout(() => setCopiedHtml(false), 1800);
    } catch {
      setStatusText("Clipboard access blocked — select and copy the HTML snippet manually.");
    }
  }, [htmlSnippet]);

  const handleTrySample = useCallback(async () => {
    const sample = await generateSampleImageFile("badge");
    await loadFiles([sample]);
  }, [loadFiles]);

  useWebMCP(
    useMemo(
      () => [
        createAgentFileLoadTool(loadFiles, {
          name: "load_logo_for_favicon",
          description: "Inject a PNG/SVG logo image via base64 or data_url to generate favicons.",
        }),
        {
          name: "set_monogram_favicon",
          description: "Switch to monogram mode and configure letters and colors.",
          inputSchema: {
            type: "object",
            properties: {
              text: { type: "string" },
              bgColor: { type: "string" },
              inkColor: { type: "string" },
            },
            required: ["text"],
          },
          execute: (args) => {
            setSourceMode("monogram");
            setMonogramText(String(args.text).slice(0, 3));
            if (typeof args.bgColor === "string") setBgColor(args.bgColor);
            if (typeof args.inkColor === "string") setInkColor(args.inkColor);
            return `Updated monogram favicon to "${String(args.text).slice(0, 3)}".`;
          },
        },
        {
          name: "download_favicon_zip",
          description: "Download the complete favicon.ico + PNG + manifest ZIP bundle.",
          execute: async () => {
            await handleDownloadZip();
            return "Downloaded favicon ZIP bundle.";
          },
        },
      ],
      [handleDownloadZip, loadFiles]
    )
  );

  const icon16 = assets.find((a) => a.filename === "favicon-16x16.png")?.url;

  return (
    <ToolPageShell
      toolId="favicon-generator"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Controls */}
        <aside className="neo-panel flex flex-col gap-4 p-4 sm:p-5 lg:col-span-5">
          <div className="flex border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]">
            <button
              type="button"
              aria-pressed={sourceMode === "monogram"}
              onClick={() => setSourceMode("monogram")}
              className={`flex-1 py-2 text-xs font-bold ${
                sourceMode === "monogram"
                  ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : "hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              Monogram badge
            </button>
            <button
              type="button"
              aria-pressed={sourceMode === "image"}
              onClick={() => setSourceMode("image")}
              className={`flex-1 border-l-[3px] border-[var(--border-main)] py-2 text-xs font-bold ${
                sourceMode === "image"
                  ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : "hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              Upload image / SVG
            </button>
          </div>

          {sourceMode === "monogram" ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="fav-txt" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">
                  Letters (1–3 chars)
                </label>
                <input
                  id="fav-txt"
                  type="text"
                  maxLength={3}
                  value={monogramText}
                  onChange={(e) => setMonogramText(e.target.value)}
                  className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-base font-black tracking-wide"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fav-bg" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">
                    Background
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="fav-bg"
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="h-9 w-11 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
                    />
                    <span className="font-mono text-xs uppercase">{bgColor}</span>
                  </div>
                </div>
                <div>
                  <label htmlFor="fav-ink" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">
                    Ink color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="fav-ink"
                      type="color"
                      value={inkColor}
                      onChange={(e) => setInkColor(e.target.value)}
                      className="h-9 w-11 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
                    />
                    <span className="font-mono text-xs uppercase">{inkColor}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <ImageDropzone
                compact
                accept="image/*,.svg"
                onFiles={loadFiles}
                onTrySample={() => void handleTrySample()}
                label={uploadedName ? `Loaded: ${uploadedName}` : "Drop PNG, JPG, WebP, or SVG logo"}
                sampleLabel="Try sample logo"
              />
              <div>
                <div className="flex justify-between text-xs font-bold">
                  <label htmlFor="fav-pad" className="text-[var(--text-soft)]">Inner padding</label>
                  <span className="tabular-nums">{paddingPct}%</span>
                </div>
                <input
                  id="fav-pad"
                  type="range"
                  min={0}
                  max={25}
                  value={paddingPct}
                  onChange={(e) => setPaddingPct(Number(e.target.value))}
                  className="w-full accent-[var(--color-ink)]"
                />
              </div>
            </div>
          )}

          <div>
            <div className="flex justify-between text-xs font-bold">
              <label htmlFor="fav-rad" className="text-[var(--text-soft)]">Corner radius</label>
              <span className="tabular-nums">{radiusPct}%</span>
            </div>
            <input
              id="fav-rad"
              type="range"
              min={0}
              max={50}
              value={radiusPct}
              onChange={(e) => setRadiusPct(Number(e.target.value))}
              className="w-full accent-[var(--color-ink)]"
            />
          </div>

          <div className="space-y-3 border-t border-black/15 pt-4">
            <p className="text-xs font-bold text-[var(--text-soft)]">Manifest metadata</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="fav-app" className="mb-1 block text-xs font-semibold text-[var(--text-soft)]">
                  App name
                </label>
                <input
                  id="fav-app"
                  type="text"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label htmlFor="fav-theme" className="mb-1 block text-xs font-semibold text-[var(--text-soft)]">
                  Theme color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="fav-theme"
                    type="color"
                    value={themeColor}
                    onChange={(e) => setThemeColor(e.target.value)}
                    className="h-8 w-10 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
                  />
                  <span className="font-mono text-xs uppercase">{themeColor}</span>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={assets.length === 0}
            onClick={() => void handleDownloadZip()}
            className="neo-button mt-1 inline-flex h-11 w-full items-center justify-center gap-2 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
          >
            <ToolIcon name="Archive" size={16} />
            <span>Download complete favicon ZIP</span>
          </button>
        </aside>

        {/* Right Previews & Code */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          {/* Live Browser Tab + Master Preview */}
          <div className="neo-panel p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-black uppercase tracking-[-0.02em]">
              Live preview
            </h2>
            <div className="flex flex-wrap items-center gap-5">
              <div className="border-2 border-[var(--border-main)] p-3" style={CHECKERBOARD_STYLE}>
                <canvas ref={previewCanvasRef} className="block h-28 w-28" />
              </div>
              <div className="min-w-[220px] flex-1 space-y-3">
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-2">
                  <div className="flex items-center gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold">
                    {icon16 && <img src={icon16} alt="" className="h-4 w-4 shrink-0" />}
                    <span className="truncate">{appName || "My Web App"}</span>
                    <ToolIcon name="X" size={12} className="ml-auto opacity-50" />
                  </div>
                  <p className="mt-1.5 text-[11px] font-medium text-[var(--text-soft)]">
                    Browser tab mockup (16×16)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold tabular-nums text-[var(--text-soft)]">
                  <span>{assets.length + 1} files in ZIP</span>
                  <span>·</span>
                  <span>Multi-res ICO (16/32/48)</span>
                </div>
              </div>
            </div>
          </div>

          {/* Generated Files Grid */}
          <div className="neo-panel overflow-hidden">
            <div className="border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2.5 text-xs font-bold">
              Generated assets
            </div>
            <div className="grid grid-cols-2 divide-x divide-y divide-black/15 sm:grid-cols-3">
              {assets.map((asset) => (
                <div key={asset.filename} className="flex flex-col items-center gap-2 p-4 text-center">
                  <div
                    className="flex h-16 w-16 items-center justify-center border border-black/15 p-2"
                    style={CHECKERBOARD_STYLE}
                  >
                    <img
                      src={asset.url}
                      alt={asset.filename}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-bold">{asset.filename}</p>
                    <p className="text-[11px] text-[var(--text-soft)] tabular-nums">
                      {asset.sizeLabel} · {formatFileSize(asset.bytes.byteLength)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerBlobDownload(
                        new Blob([asset.bytes.buffer as ArrayBuffer], { type: asset.mime }),
                        asset.filename
                      );
                    }}
                    className="inline-flex h-7 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-[11px] font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                  >
                    <ToolIcon name="Download" size={12} />
                    <span>Save</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Copyable HTML <link> Snippet */}
          <div className="neo-panel overflow-hidden">
            <div className="flex items-center justify-between border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2">
              <span className="text-xs font-bold">HTML &lt;head&gt; tags</span>
              <button
                type="button"
                onClick={() => void handleCopyHtml()}
                className="inline-flex h-7 items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 text-[11px] font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                <ToolIcon name={copiedHtml ? "Check" : "Copy"} size={12} />
                <span>{copiedHtml ? "Copied" : "Copy snippet"}</span>
              </button>
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-[11px] leading-5 text-[var(--text-main)]">
              {htmlSnippet}
            </pre>
          </div>
        </div>
      </div>
    </ToolPageShell>
  );
}
