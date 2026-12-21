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
  extractImagesFromClipboard,
  generateSampleImageFile,
  loadImageFromFile,
  sanitizeFilenameBase,
} from "@/lib/images/canvasHelpers";
import { encodeAnimatedGif } from "@/lib/images/gifEncoder";

type StitchTab = "stitch" | "split" | "gif";
type StitchLayout = "vertical" | "horizontal" | "grid";

interface LoadedFrame {
  id: string;
  file: File;
  name: string;
  image: HTMLImageElement;
  width: number;
  height: number;
  url: string;
}

const HOW_IT_WORKS = [
  "Pick a mode: Stitch (join screenshots vertically, horizontally, or in an N-column contact sheet), Split (slice one image into rows × columns for carousels or grids), or GIF Maker.",
  "Drop multiple images (or a single image for Split), paste with Cmd/Ctrl+V, or click Try sample frames.",
  "Reorder frames, adjust spacing, grid columns, or animation FPS/width directly in the local studio controls.",
  "Export a stitched PNG, a ZIP of numbered grid tiles, or a looping animated GIF89a built by our pure TypeScript LZW encoder.",
];

const FAQS = [
  {
    question: "How is the animated GIF encoded without FFmpeg or a server?",
    answer:
      "We run a compact pure TypeScript GIF89a encoder directly in browser RAM featuring median-cut 256-color palette quantization, LZW compression, and NETSCAPE2.0 looping headers.",
  },
  {
    question: "Can I create an Instagram 1×3 carousel split or 3×3 grid?",
    answer:
      "Yes. Switch to the Split tab, choose 1×3 or 3×3 (or any custom rows × cols up to 8×8), and download all numbered PNG tiles in a single ZIP archive.",
  },
  {
    question: "What happens if my images have different sizes in Stitch or GIF mode?",
    answer:
      "In Stitch mode, vertical layouts match the widest image and horizontal layouts match the tallest. In GIF mode, every frame is letterboxed cleanly onto a unified canvas at your chosen max width.",
  },
];

function parseTab(raw: string | null): StitchTab {
  if (raw === "split" || raw === "gif" || raw === "stitch") return raw;
  return "stitch";
}

function renderStitchCanvas(
  canvas: HTMLCanvasElement,
  frames: LoadedFrame[],
  layout: StitchLayout,
  cols: number,
  gap: number,
  bgColor: string
) {
  if (frames.length === 0) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (layout === "vertical") {
    const targetW = Math.max(...frames.map((f) => f.width));
    const drawHeights = frames.map((f) => Math.round((f.height / Math.max(1, f.width)) * targetW));
    const totalH =
      drawHeights.reduce((s, h) => s + h, 0) + gap * (frames.length + 1);
    canvas.width = targetW + gap * 2;
    canvas.height = totalH;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let y = gap;
    frames.forEach((f, i) => {
      ctx.drawImage(f.image, gap, y, targetW, drawHeights[i]);
      y += drawHeights[i] + gap;
    });
  } else if (layout === "horizontal") {
    const targetH = Math.max(...frames.map((f) => f.height));
    const drawWidths = frames.map((f) => Math.round((f.width / Math.max(1, f.height)) * targetH));
    const totalW =
      drawWidths.reduce((s, w) => s + w, 0) + gap * (frames.length + 1);
    canvas.width = totalW;
    canvas.height = targetH + gap * 2;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let x = gap;
    frames.forEach((f, i) => {
      ctx.drawImage(f.image, x, gap, drawWidths[i], targetH);
      x += drawWidths[i] + gap;
    });
  } else {
    const safeCols = Math.max(1, Math.min(8, cols));
    const rows = Math.ceil(frames.length / safeCols);
    const cellW = Math.min(640, Math.max(...frames.map((f) => f.width)));
    const avgAspect =
      frames.reduce((s, f) => s + f.height / Math.max(1, f.width), 0) / frames.length;
    const cellH = Math.max(120, Math.round(cellW * avgAspect));

    canvas.width = safeCols * cellW + gap * (safeCols + 1);
    canvas.height = rows * cellH + gap * (rows + 1);
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    frames.forEach((f, i) => {
      const col = i % safeCols;
      const row = Math.floor(i / safeCols);
      const cx = gap + col * (cellW + gap);
      const cy = gap + row * (cellH + gap);

      // Cover-fit inside cell
      const scale = Math.min(cellW / f.width, cellH / f.height);
      const dw = f.width * scale;
      const dh = f.height * scale;
      ctx.drawImage(f.image, cx + (cellW - dw) / 2, cy + (cellH - dh) / 2, dw, dh);
    });
  }
}

function ImageStitcherWorkspace({
  onStatus,
}: {
  onStatus: (state: "idle" | "processing" | "ready" | "error", text: string) => void;
}) {
  const searchParams = useSearchParams();
  const stitchCanvasRef = useRef<HTMLCanvasElement>(null);
  const splitCanvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<LoadedFrame[]>([]);

  const [tab, setTab] = useState<StitchTab>(() => parseTab(searchParams.get("tab")));
  const [frames, setFrames] = useState<LoadedFrame[]>([]);

  // Stitch state
  const [layout, setLayout] = useState<StitchLayout>("vertical");
  const [gridCols, setGridCols] = useState<number>(2);
  const [gap, setGap] = useState<number>(16);
  const [bgColor, setBgColor] = useState<string>("#111111");

  // Split state
  const [splitRows, setSplitRows] = useState<number>(1);
  const [splitCols, setSplitCols] = useState<number>(3);

  // GIF state
  const [fps, setFps] = useState<number>(2);
  const [gifMaxWidth, setGifMaxWidth] = useState<number>(640);
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  const [gifBlob, setGifBlob] = useState<Blob | null>(null);
  const [gifBusy, setGifBusy] = useState<boolean>(false);
  const gifUrlRef = useRef<string | null>(null);

  useEffect(() => {
    framesRef.current = frames;
  }, [frames]);

  useEffect(() => {
    return () => {
      for (const f of framesRef.current) URL.revokeObjectURL(f.url);
      if (gifUrlRef.current) URL.revokeObjectURL(gifUrlRef.current);
    };
  }, []);

  const addFiles = useCallback(
    async (files: File[]) => {
      const imgFiles = files.filter((f) => f.type.startsWith("image/"));
      if (imgFiles.length === 0) return;
      onStatus("processing", `Loading ${imgFiles.length} image(s)...`);
      const loaded: LoadedFrame[] = [];
      for (const file of imgFiles) {
        try {
          const { image, width, height, url } = await loadImageFromFile(file);
          loaded.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            file,
            name: file.name,
            image,
            width,
            height,
            url,
          });
        } catch {
          // Skip invalid
        }
      }
      if (loaded.length === 0) {
        onStatus("error", "Could not decode selected images.");
        return;
      }
      setFrames((prev) => {
        const next = [...prev, ...loaded];
        onStatus("ready", `${next.length} image(s) loaded in local workspace`);
        return next;
      });
    },
    [onStatus]
  );

  useHandoffFiles((handed) => {
    void addFiles(handed);
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = extractImagesFromClipboard(e);
      if (imgs.length > 0) {
        e.preventDefault();
        void addFiles(imgs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  // Draw Stitch Preview
  useEffect(() => {
    if (tab !== "stitch" || !stitchCanvasRef.current || frames.length === 0) return;
    renderStitchCanvas(stitchCanvasRef.current, frames, layout, gridCols, gap, bgColor);
  }, [bgColor, frames, gap, gridCols, layout, tab]);

  // Draw Split Grid Preview (uses first loaded image)
  useEffect(() => {
    if (tab !== "split" || !splitCanvasRef.current || frames.length === 0) return;
    const f = frames[0];
    const canvas = splitCanvasRef.current;
    canvas.width = f.width;
    canvas.height = f.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(f.image, 0, 0, f.width, f.height);
    const tileW = f.width / splitCols;
    const tileH = f.height / splitRows;
    ctx.strokeStyle = "#f2ef13";
    ctx.lineWidth = Math.max(3, Math.round(f.width / 260));

    for (let r = 1; r < splitRows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * tileH);
      ctx.lineTo(f.width, r * tileH);
      ctx.stroke();
    }
    for (let c = 1; c < splitCols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * tileW, 0);
      ctx.lineTo(c * tileW, f.height);
      ctx.stroke();
    }
    // Number tiles
    let idx = 1;
    for (let r = 0; r < splitRows; r++) {
      for (let c = 0; c < splitCols; c++) {
        const cx = c * tileW + 18;
        const cy = r * tileH + 18;
        ctx.fillStyle = "#111111";
        ctx.fillRect(cx, cy, 42, 34);
        ctx.fillStyle = "#f2ef13";
        ctx.font = "900 18px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(idx++), cx + 21, cy + 17);
      }
    }
  }, [frames, splitCols, splitRows, tab]);

  const moveFrame = (index: number, delta: number) => {
    setFrames((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeFrame = (id: string) => {
    setFrames((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((f) => f.id !== id);
    });
  };

  const clearFrames = () => {
    for (const f of framesRef.current) URL.revokeObjectURL(f.url);
    if (gifUrlRef.current) {
      URL.revokeObjectURL(gifUrlRef.current);
      gifUrlRef.current = null;
    }
    setFrames([]);
    setGifUrl(null);
    setGifBlob(null);
    onStatus("idle", "Ready for input");
  };

  const handleTrySample = useCallback(async () => {
    const sampleSlides = await Promise.all([
      generateSampleImageFile("slide", 0),
      generateSampleImageFile("slide", 1),
      generateSampleImageFile("slide", 2),
    ]);
    await addFiles(sampleSlides);
  }, [addFiles]);

  const handleExportStitch = useCallback(async () => {
    if (framesRef.current.length === 0) return;
    const out = document.createElement("canvas");
    renderStitchCanvas(out, framesRef.current, layout, gridCols, gap, bgColor);
    const blob = await canvasToBlob(out, "image/png");
    triggerBlobDownload(blob, `nocaputils-stitched-${layout}.png`);
    onStatus("ready", `Exported stitched PNG ${out.width}×${out.height} (${formatFileSize(blob.size)})`);
  }, [bgColor, gap, gridCols, layout, onStatus]);

  const handleExportSplitZip = useCallback(async () => {
    const source = framesRef.current[0];
    if (!source) return;
    onStatus("processing", `Slicing into ${splitRows}×${splitCols} tiles...`);
    const tileW = Math.floor(source.width / splitCols);
    const tileH = Math.floor(source.height / splitRows);
    const zip = new JSZip();
    const base = sanitizeFilenameBase(source.name);
    let idx = 1;

    for (let r = 0; r < splitRows; r++) {
      for (let c = 0; c < splitCols; c++) {
        const tile = document.createElement("canvas");
        tile.width = tileW;
        tile.height = tileH;
        const tctx = tile.getContext("2d");
        if (!tctx) continue;
        tctx.drawImage(source.image, c * tileW, r * tileH, tileW, tileH, 0, 0, tileW, tileH);
        const blob = await canvasToBlob(tile, "image/png");
        zip.file(`${base}-r${r + 1}c${c + 1}-${String(idx++).padStart(2, "0")}.png`, blob);
      }
    }

    const zipBlob = await zip.generateAsync({ type: "blob" });
    triggerBlobDownload(zipBlob, `${base}-split-${splitRows}x${splitCols}.zip`);
    onStatus("ready", `Downloaded ${splitRows * splitCols} tiles as ZIP (${formatFileSize(zipBlob.size)})`);
  }, [onStatus, splitCols, splitRows]);

  const handleBuildGif = useCallback(async () => {
    const list = framesRef.current;
    if (list.length === 0) return;
    setGifBusy(true);
    onStatus("processing", `Encoding ${list.length} frame(s) into looping GIF89a...`);

    // Allow React to paint busy state before synchronous LZW compression
    await new Promise((r) => setTimeout(r, 20));

    try {
      const refW = Math.min(gifMaxWidth, Math.max(...list.map((f) => f.width)));
      const firstAspect = list[0].height / Math.max(1, list[0].width);
      const canvasW = Math.max(32, Math.round(refW));
      const canvasH = Math.max(32, Math.round(canvasW * firstAspect));
      const delayMs = Math.max(40, Math.round(1000 / Math.max(0.5, fps)));

      const scratch = document.createElement("canvas");
      scratch.width = canvasW;
      scratch.height = canvasH;
      const ctx = scratch.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas unavailable.");

      const gifFrames = list.map((f) => {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, canvasW, canvasH);
        const scale = Math.min(canvasW / f.width, canvasH / f.height);
        const dw = f.width * scale;
        const dh = f.height * scale;
        ctx.drawImage(f.image, (canvasW - dw) / 2, (canvasH - dh) / 2, dw, dh);
        const imgData = ctx.getImageData(0, 0, canvasW, canvasH);
        return {
          data: imgData.data,
          width: canvasW,
          height: canvasH,
          delayMs,
        };
      });

      const blob = encodeAnimatedGif(gifFrames, { loop: 0, maxColors: 256 });
      if (gifUrlRef.current) URL.revokeObjectURL(gifUrlRef.current);
      const url = URL.createObjectURL(blob);
      gifUrlRef.current = url;
      setGifBlob(blob);
      setGifUrl(url);
      onStatus("ready", `Encoded animated GIF ${canvasW}×${canvasH} (${formatFileSize(blob.size)})`);
    } catch (err) {
      onStatus("error", err instanceof Error ? err.message : "GIF encoding failed.");
    } finally {
      setGifBusy(false);
    }
  }, [bgColor, fps, gifMaxWidth, onStatus]);

  useWebMCP(
    useMemo(
      () => [
        createAgentFileLoadTool(addFiles, {
          name: "load_frames_for_stitch_or_gif",
          description: "Inject an image frame (base64/data_url) into Image Stitcher, Splitter & GIF Maker.",
        }),
        {
          name: "set_stitch_tab",
          description: "Switch between stitch, split, and gif modes.",
          inputSchema: {
            type: "object",
            properties: {
              tab: { type: "string", enum: ["stitch", "split", "gif"] },
            },
            required: ["tab"],
          },
          execute: (args) => {
            const next = parseTab(String(args.tab ?? "stitch"));
            setTab(next);
            return `Switched to ${next} mode.`;
          },
        },
        {
          name: "encode_animated_gif",
          description: "Encode the currently loaded frames into a looping animated GIF.",
          execute: async () => {
            setTab("gif");
            await handleBuildGif();
            return "Encoded animated GIF89a.";
          },
        },
      ],
      [addFiles, handleBuildGif]
    )
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]">
          {(
            [
              ["stitch", "Stitch", "Layers"],
              ["split", "Split Grid", "Grid2x2"],
              ["gif", "GIF Maker", "Film"],
            ] as const
          ).map(([id, label, icon], idx) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex h-10 items-center gap-1.5 px-5 text-xs font-bold ${
                idx > 0 ? "border-l-[3px] border-[var(--border-main)]" : ""
              } ${
                tab === id
                  ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              <ToolIcon name={icon} size={14} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {frames.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === "stitch" && (
              <button
                type="button"
                onClick={() => void handleExportStitch()}
                className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Download" size={14} />
                <span>Export stitched PNG</span>
              </button>
            )}
            {tab === "split" && (
              <button
                type="button"
                onClick={() => void handleExportSplitZip()}
                className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Archive" size={14} />
                <span>Download {splitRows * splitCols} tiles ZIP</span>
              </button>
            )}
            {tab === "gif" && (
              <>
                <button
                  type="button"
                  disabled={gifBusy}
                  onClick={() => void handleBuildGif()}
                  className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="Film" size={14} />
                  <span>{gifBusy ? "Encoding GIF..." : "Generate looping GIF"}</span>
                </button>
                {gifBlob && (
                  <button
                    type="button"
                    onClick={() => triggerBlobDownload(gifBlob, "nocaputils-animation.gif")}
                    className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                  >
                    <ToolIcon name="Download" size={14} />
                    <span>Save GIF ({formatFileSize(gifBlob.size)})</span>
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={clearFrames}
              className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
            >
              <ToolIcon name="Trash2" size={14} />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      {/* Mode Controls */}
      <div className="neo-panel p-4 sm:p-5">
        {tab === "stitch" && (
          <div className="flex flex-wrap items-end gap-5">
            <div>
              <p className="mb-1.5 text-xs font-bold text-[var(--text-soft)]">Layout</p>
              <div className="flex border-2 border-[var(--border-main)]">
                {(["vertical", "horizontal", "grid"] as StitchLayout[]).map((l, idx) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={layout === l}
                    onClick={() => setLayout(l)}
                    className={`px-3.5 py-1.5 text-xs font-bold capitalize ${
                      idx > 0 ? "border-l-2 border-[var(--border-main)]" : ""
                    } ${
                      layout === l
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)]"
                    }`}
                  >
                    {l === "grid" ? "Contact sheet" : l}
                  </button>
                ))}
              </div>
            </div>

            {layout === "grid" && (
              <div>
                <label htmlFor="st-cols" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">
                  Columns
                </label>
                <input
                  id="st-cols"
                  type="number"
                  min={1}
                  max={8}
                  value={gridCols}
                  onChange={(e) => setGridCols(Math.max(1, Math.min(8, Number(e.target.value) || 2)))}
                  className="w-20 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
            )}

            <div className="min-w-[140px]">
              <div className="mb-1 flex justify-between text-xs font-bold">
                <label htmlFor="st-gap" className="text-[var(--text-soft)]">Gap</label>
                <span className="tabular-nums">{gap}px</span>
              </div>
              <input
                id="st-gap"
                type="range"
                min={0}
                max={64}
                value={gap}
                onChange={(e) => setGap(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="st-bg" className="text-xs font-bold text-[var(--text-soft)]">Background</label>
              <input
                id="st-bg"
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="h-8 w-10 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
              />
            </div>
          </div>
        )}

        {tab === "split" && (
          <div className="flex flex-wrap items-end gap-5">
            <div>
              <p className="mb-1.5 text-xs font-bold text-[var(--text-soft)]">Quick presets</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  [1, 3, "1×3 Carousel"],
                  [1, 4, "1×4 Strip"],
                  [2, 2, "2×2 Grid"],
                  [3, 3, "3×3 IG Grid"],
                ].map(([r, c, label]) => (
                  <button
                    key={String(label)}
                    type="button"
                    onClick={() => {
                      setSplitRows(Number(r));
                      setSplitCols(Number(c));
                    }}
                    className={`border-2 border-[var(--border-main)] px-3 py-1.5 text-xs font-bold ${
                      splitRows === r && splitCols === c
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="sp-r" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">Rows</label>
              <input
                id="sp-r"
                type="number"
                min={1}
                max={8}
                value={splitRows}
                onChange={(e) => setSplitRows(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
                className="w-20 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sp-c" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">Cols</label>
              <input
                id="sp-c"
                type="number"
                min={1}
                max={8}
                value={splitCols}
                onChange={(e) => setSplitCols(Math.max(1, Math.min(8, Number(e.target.value) || 1)))}
                className="w-20 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-xs font-bold tabular-nums"
              />
            </div>
          </div>
        )}

        {tab === "gif" && (
          <div className="flex flex-wrap items-end gap-5">
            <div className="min-w-[160px]">
              <div className="mb-1 flex justify-between text-xs font-bold">
                <label htmlFor="gif-fps" className="text-[var(--text-soft)]">Speed (FPS)</label>
                <span className="tabular-nums">
                  {fps} fps ({Math.round(1000 / Math.max(0.5, fps))} ms/frame)
                </span>
              </div>
              <input
                id="gif-fps"
                type="range"
                min={0.5}
                max={12}
                step={0.5}
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full accent-[var(--color-ink)]"
              />
            </div>
            <div>
              <label htmlFor="gif-w" className="mb-1 block text-xs font-bold text-[var(--text-soft)]">
                Max width (px)
              </label>
              <select
                id="gif-w"
                value={gifMaxWidth}
                onChange={(e) => setGifMaxWidth(Number(e.target.value))}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold tabular-nums"
              >
                <option value={320}>320 px</option>
                <option value={480}>480 px</option>
                <option value={640}>640 px</option>
                <option value={800}>800 px</option>
                <option value={960}>960 px</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="gif-bg" className="text-xs font-bold text-[var(--text-soft)]">Matte bg</label>
              <input
                id="gif-bg"
                type="color"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="h-8 w-10 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0"
              />
            </div>
          </div>
        )}
      </div>

      {/* Dropzone */}
      <ImageDropzone
        multiple={tab !== "split"}
        compact={frames.length > 0}
        onFiles={addFiles}
        onTrySample={() => void handleTrySample()}
        label={
          tab === "split"
            ? "Drop an image to slice into carousel or grid tiles"
            : frames.length > 0
              ? "Add more frames"
              : "Drop multiple images to stitch or animate into a GIF"
        }
        sampleLabel="Try 3 sample slides"
      />

      {/* Ordered Frame Strip */}
      {frames.length > 0 && (
        <div className="neo-panel p-4">
          <p className="mb-2.5 text-xs font-bold text-[var(--text-soft)]">
            Loaded frames ({frames.length}) {tab === "split" ? "· Split uses frame #1" : "· Use arrows to reorder"}
          </p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {frames.map((frame, i) => (
              <div
                key={frame.id}
                className={`flex w-36 shrink-0 flex-col border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] ${
                  tab === "split" && i === 0 ? "ring-2 ring-[var(--color-focus)]" : ""
                }`}
              >
                <img src={frame.url} alt={frame.name} className="h-20 w-full object-cover" />
                <div className="px-2 py-1">
                  <p className="truncate text-[10px] font-bold">{i + 1}. {frame.name}</p>
                  <p className="text-[10px] text-[var(--text-soft)] tabular-nums">
                    {frame.width}×{frame.height}
                  </p>
                </div>
                <div className="flex border-t border-black/15">
                  <button
                    type="button"
                    aria-label="Move left"
                    disabled={i === 0}
                    onClick={() => moveFrame(i, -1)}
                    className="flex-1 py-1 text-[10px] font-bold hover:bg-[var(--color-accent)] disabled:opacity-30"
                  >
                    <ToolIcon name="ArrowLeft" size={12} className="mx-auto" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move right"
                    disabled={i === frames.length - 1}
                    onClick={() => moveFrame(i, 1)}
                    className="flex-1 border-l border-black/15 py-1 text-[10px] font-bold hover:bg-[var(--color-accent)] disabled:opacity-30"
                  >
                    <ToolIcon name="ArrowRight" size={12} className="mx-auto" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove frame"
                    onClick={() => removeFrame(frame.id)}
                    className="flex-1 border-l border-black/15 py-1 text-[10px] font-bold hover:bg-red-500 hover:text-white"
                  >
                    <ToolIcon name="X" size={12} className="mx-auto" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Output Preview */}
      {frames.length > 0 && (
        <div className="neo-panel overflow-hidden">
          <div className="border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2 text-xs font-bold">
            {tab === "stitch"
              ? "Stitched preview"
              : tab === "split"
                ? `Split overlay (${splitRows}×${splitCols} = ${splitRows * splitCols} tiles)`
                : "Animated GIF preview"}
          </div>
          <div className="flex justify-center bg-[var(--bg-panel-muted)] p-4">
            {tab === "stitch" && (
              <canvas ref={stitchCanvasRef} className="max-h-[540px] max-w-full border-2 border-[var(--border-main)]" />
            )}
            {tab === "split" && (
              <canvas ref={splitCanvasRef} className="max-h-[540px] max-w-full border-2 border-[var(--border-main)]" />
            )}
            {tab === "gif" && (
              gifUrl ? (
                <img src={gifUrl} alt="Generated animated GIF preview" className="max-h-[480px] max-w-full border-2 border-[var(--border-main)]" />
              ) : (
                <div className="py-12 text-center text-xs font-bold text-[var(--text-soft)]">
                  Click &ldquo;Generate looping GIF&rdquo; above to encode your {frames.length} frame(s) into GIF89a.
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ImageStitcherClient() {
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
      toolId="image-stitcher"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <ImageStitcherWorkspace onStatus={handleStatus} />
    </ToolPageShell>
  );
}
