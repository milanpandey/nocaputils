"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
const noopSubscribe = () => () => {};
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import { triggerBlobDownload } from "@/lib/download";
import { useWebMCP } from "@/hooks/useWebMCP";
import {
  buildGradientBackgroundValue,
  buildGradientCss,
  buildGrainDataUri,
  computeClamp,
  GRADIENT_PRESETS,
  renderWallpaperBlob,
  type ColorStop,
  type GradientConfig,
  type GradientType,
} from "./cssVisualHelpers";

type TabId = "gradient" | "surface" | "clamp";
type SurfaceMode = "shadow" | "glass" | "brutal";

const TABS: { id: TabId; label: string }[] = [
  { id: "gradient", label: "Gradients & 4K wallpaper" },
  { id: "surface", label: "Shadows, glass & brutal" },
  { id: "clamp", label: "Fluid clamp() & scale" },
];

const HOW_IT_WORKS = [
  "Compose linear, radial, conic, or multi-point mesh gradients with custom stops, angle, and optional procedural SVG grain overlay.",
  "Export high-resolution 1920×1080 Full HD or 3840×2160 4K PNG wallpapers rendered directly on an offscreen HTML5 Canvas.",
  "Design layered CSS box-shadows, frosted glassmorphism (backdrop-filter), or brutalist press-shadow cards with live interactive preview.",
  "Calculate exact fluid clamp(minRem, vw + rem, maxRem) typography and spacing formulas plus a modular px⇄rem scale table.",
];

const FAQS = [
  {
    question: "How does the 4K PNG wallpaper export work without a server?",
    answer:
      "The studio draws the exact gradient geometry and procedural film grain onto a 3840×2160 offscreen HTML5 Canvas and downloads the PNG directly via Blob URL.",
  },
  {
    question: "Why use rem units inside CSS clamp()?",
    answer:
      "Using rem for the minimum, maximum, and intercept honors the user's browser root font-size preference (WCAG 1.4.4 resize text), while vw scales smoothly between breakpoints.",
  },
  {
    question: "Does the procedural grain add network requests?",
    answer:
      "No. The grain uses an inline SVG feTurbulence data URI encoded in memory with zero external image requests.",
  },
];

function isValidTab(v: string | null): v is TabId {
  return v === "gradient" || v === "surface" || v === "clamp";
}

export default function CssVisualStudioClient() {
  const paramTab = useSyncExternalStore(
    noopSubscribe,
    () => new URLSearchParams(window.location.search).get("tab"),
    () => null
  );
  const [selectedTab, setSelectedTab] = useState<TabId | null>(null);
  const activeTab: TabId = selectedTab ?? (isValidTab(paramTab) ? paramTab : "gradient");

  // Gradient state
  const [gradCfg, setGradCfg] = useState<GradientConfig>(GRADIENT_PRESETS[1].config);
  const [exporting, setExporting] = useState(false);

  // Surface state
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>("shadow");
  const [shadowLayers, setShadowLayers] = useState(4);
  const [shadowBlur, setShadowBlur] = useState(28);
  const [shadowSpreadY, setShadowSpreadY] = useState(24);
  const [shadowAlpha, setShadowAlpha] = useState(0.16);
  const [glassBlur, setGlassBlur] = useState(14);
  const [glassOpacity, setGlassOpacity] = useState(0.24);
  const [brutalOffset, setBrutalOffset] = useState(6);
  const [brutalBorder, setBrutalBorder] = useState(3);
  const [brutalFill, setBrutalFill] = useState("#F2EF13");

  // Clamp state
  const [minPx, setMinPx] = useState(20);
  const [maxPx, setMaxPx] = useState(56);
  const [minVw, setMinVw] = useState(360);
  const [maxVw, setMaxVw] = useState(1280);
  const [rootPx, setRootPx] = useState(16);
  const [testVw, setTestVw] = useState(768);
  const [scaleRatio, setScaleRatio] = useState(1.25);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState("Ready — customize gradients, surfaces, or clamp()");

  const copyText = useCallback((text: string, key: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setStatusMessage(`Copied ${label}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    }
  }, []);

  const gradBgValue = useMemo(() => buildGradientBackgroundValue(gradCfg), [gradCfg]);
  const gradCss = useMemo(() => buildGradientCss(gradCfg), [gradCfg]);
  const grainUri = useMemo(() => buildGrainDataUri(), []);

  const updateStop = (id: string, patch: Partial<ColorStop>) => {
    setGradCfg((prev) => ({
      ...prev,
      stops: prev.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const addStop = () => {
    setGradCfg((prev) => ({
      ...prev,
      stops: [
        ...prev.stops,
        { id: `s-${Date.now()}`, color: "#F2EF13", position: 50 },
      ],
    }));
  };

  const removeStop = (id: string) => {
    setGradCfg((prev) => ({
      ...prev,
      stops: prev.stops.length > 2 ? prev.stops.filter((s) => s.id !== id) : prev.stops,
    }));
  };

  const handleExportWallpaper = useCallback(
    async (width: number, height: number, label: string) => {
      setExporting(true);
      setStatusMessage(`Rendering ${label} (${width}×${height}) PNG locally...`);
      try {
        const blob = await renderWallpaperBlob(gradCfg, width, height);
        triggerBlobDownload(blob, `nocap-${gradCfg.type}-${width}x${height}.png`);
        setStatusMessage(`Exported ${label} wallpaper (${width}×${height} PNG)`);
      } catch (err) {
        setStatusMessage(
          `Export failed: ${err instanceof Error ? err.message : "Canvas error"}`
        );
      } finally {
        setExporting(false);
      }
    },
    [gradCfg]
  );

  // Surface CSS generation
  const layeredShadowValue = useMemo(() => {
    const parts: string[] = [];
    for (let i = 1; i <= shadowLayers; i++) {
      const t = i / shadowLayers;
      const y = Math.round(t * t * shadowSpreadY);
      const blur = Math.round(t * t * shadowBlur);
      const alpha = ((shadowAlpha / shadowLayers) * (0.65 + t * 0.7)).toFixed(3);
      parts.push(`0 ${y}px ${blur}px rgba(17, 24, 39, ${alpha})`);
    }
    return parts.join(",\n  ");
  }, [shadowLayers, shadowBlur, shadowSpreadY, shadowAlpha]);

  const surfaceCss = useMemo(() => {
    if (surfaceMode === "shadow") {
      return `background: #FFFFFF;\nborder: 1px solid rgba(17, 24, 39, 0.08);\nbox-shadow:\n  ${layeredShadowValue};`;
    }
    if (surfaceMode === "glass") {
      return `background: rgba(255, 255, 255, ${glassOpacity.toFixed(2)});\nbackdrop-filter: blur(${glassBlur}px) saturate(140%);\n-webkit-backdrop-filter: blur(${glassBlur}px) saturate(140%);\nborder: 1px solid rgba(255, 255, 255, 0.35);`;
    }
    return `background: ${brutalFill};\nborder: ${brutalBorder}px solid #111111;\nbox-shadow: ${brutalOffset}px ${brutalOffset}px 0 0 #111111;\n/* Hover / active press collapse:\ntransform: translate(${Math.ceil(brutalOffset / 2)}px, ${Math.ceil(brutalOffset / 2)}px);\nbox-shadow: ${Math.floor(brutalOffset / 2)}px ${Math.floor(brutalOffset / 2)}px 0 0 #111111; */`;
  }, [surfaceMode, layeredShadowValue, glassOpacity, glassBlur, brutalFill, brutalBorder, brutalOffset]);

  // Clamp result & modular scale table
  const clampRes = useMemo(
    () => computeClamp(minPx, maxPx, minVw, maxVw, rootPx),
    [minPx, maxPx, minVw, maxVw, rootPx]
  );

  const scaleTable = useMemo(() => {
    const steps = [-1, 0, 1, 2, 3, 4, 5, 6];
    return steps.map((step) => {
      const px = rootPx * Math.pow(scaleRatio, step);
      return {
        label: step === -1 ? "sm" : step === 0 ? "base" : `h${7 - step}`,
        step,
        px,
        rem: px / rootPx,
      };
    });
  }, [rootPx, scaleRatio]);

  // WebMCP registration
  const webMcpTools = useMemo(
    () => [
      {
        name: "calculate_css_clamp",
        description: "Compute a fluid CSS clamp() value between two viewport widths.",
        inputSchema: {
          type: "object",
          properties: {
            minPx: { type: "number" },
            maxPx: { type: "number" },
            minVw: { type: "number" },
            maxVw: { type: "number" },
            rootPx: { type: "number" },
          },
          required: ["minPx", "maxPx"],
        },
        execute: (args: Record<string, unknown>) => {
          const mn = Number(args.minPx ?? 16);
          const mx = Number(args.maxPx ?? 48);
          const mv = Number(args.minVw ?? 360);
          const xv = Number(args.maxVw ?? 1280);
          const rp = Number(args.rootPx ?? 16);
          setMinPx(mn);
          setMaxPx(mx);
          setMinVw(mv);
          setMaxVw(xv);
          setRootPx(rp);
          setSelectedTab("clamp");
          return computeClamp(mn, mx, mv, xv, rp).expression;
        },
      },
    ],
    []
  );

  useWebMCP(webMcpTools);

  return (
    <ToolPageShell
      toolId="css-visual-studio"
      statusText={statusMessage}
      toolState={exporting ? "processing" : "ready"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <button
          type="button"
          onClick={() => {
            setGradCfg(GRADIENT_PRESETS[0].config);
            setStatusMessage("Loaded Acid editorial preset");
          }}
          className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="Sparkles" size={14} />
          <span>Try sample</span>
        </button>
      }
    >
      {/* Tabs */}
      <div
        role="tablist"
        aria-label="CSS visual studio modes"
        className="flex flex-wrap gap-2 border-b-[3px] border-[var(--border-main)] pb-3"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setSelectedTab(t.id)}
            className={`border-2 border-[var(--border-main)] px-4 py-2 text-xs font-bold sm:text-sm ${
              activeTab === t.id
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: GRADIENT BUILDER */}
      {activeTab === "gradient" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="neo-panel p-4">
              <div
                className="relative h-72 w-full overflow-hidden border-[3px] border-[var(--border-main)] sm:h-80"
                style={{ background: gradBgValue }}
              >
                {gradCfg.grainAmount > 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      opacity: gradCfg.grainAmount,
                      mixBlendMode: "overlay",
                      backgroundImage: `url("${grainUri}")`,
                    }}
                  />
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleExportWallpaper(1920, 1080, "1080p")}
                  className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3.5 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="Download" size={14} />
                  <span>Export 1920×1080 PNG</span>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleExportWallpaper(3840, 2160, "4K")}
                  className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3.5 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                >
                  <ToolIcon name="Download" size={14} />
                  <span>Export 3840×2160 4K PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText(gradCss, "grad-css", "gradient CSS")}
                  className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3.5 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                >
                  <ToolIcon name={copiedKey === "grad-css" ? "Check" : "Copy"} size={14} />
                  <span>Copy CSS</span>
                </button>
              </div>
            </div>

            <div className="neo-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-[var(--text-main)]">Generated CSS</h2>
                <span className="text-[11px] font-semibold text-[var(--text-soft)]">
                  Zero external assets
                </span>
              </div>
              <pre className="mt-2 max-h-40 overflow-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3 font-mono text-[11px] leading-5 text-[var(--text-main)]">
                {gradCss}
              </pre>
            </div>
          </div>

          <div className="neo-panel space-y-5 p-5 lg:col-span-5">
            <div>
              <p className="text-xs font-bold text-[var(--text-main)]">Gradient type</p>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {(["linear", "radial", "conic", "mesh"] as GradientType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={gradCfg.type === type}
                    onClick={() => setGradCfg((prev) => ({ ...prev, type }))}
                    className={`border-2 border-[var(--border-main)] py-2 text-xs font-bold capitalize ${
                      gradCfg.type === type
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-[var(--text-main)]">Presets</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {GRADIENT_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setGradCfg(p.config);
                      setStatusMessage(`Applied ${p.name} preset`);
                    }}
                    className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>

            {(gradCfg.type === "linear" || gradCfg.type === "conic") && (
              <div>
                <label
                  htmlFor="grad-angle"
                  className="flex justify-between text-xs font-bold text-[var(--text-main)]"
                >
                  <span>Angle</span>
                  <span className="tabular-nums">{gradCfg.angle}°</span>
                </label>
                <input
                  id="grad-angle"
                  type="range"
                  min={0}
                  max={360}
                  value={gradCfg.angle}
                  onChange={(e) =>
                    setGradCfg((prev) => ({ ...prev, angle: Number(e.target.value) }))
                  }
                  className="mt-1 w-full accent-[var(--color-ink)]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="grain-slider"
                className="flex justify-between text-xs font-bold text-[var(--text-main)]"
              >
                <span>Procedural grain overlay</span>
                <span className="tabular-nums">{Math.round(gradCfg.grainAmount * 100)}%</span>
              </label>
              <input
                id="grain-slider"
                type="range"
                min={0}
                max={0.4}
                step={0.01}
                value={gradCfg.grainAmount}
                onChange={(e) =>
                  setGradCfg((prev) => ({ ...prev, grainAmount: Number(e.target.value) }))
                }
                className="mt-1 w-full accent-[var(--color-ink)]"
              />
            </div>

            {gradCfg.type !== "mesh" ? (
              <div className="space-y-2.5 border-t border-black/15 pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[var(--text-main)]">Color stops</p>
                  <button
                    type="button"
                    onClick={addStop}
                    className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                  >
                    Add stop
                  </button>
                </div>
                {gradCfg.stops.map((stop, idx) => (
                  <div key={stop.id} className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`Stop ${idx + 1} color`}
                      value={stop.color}
                      onChange={(e) => updateStop(stop.id, { color: e.target.value })}
                      className="h-9 w-10 shrink-0 cursor-pointer border-2 border-[var(--border-main)] bg-transparent p-0.5"
                    />
                    <input
                      type="range"
                      aria-label={`Stop ${idx + 1} position`}
                      min={0}
                      max={100}
                      value={stop.position}
                      onChange={(e) =>
                        updateStop(stop.id, { position: Number(e.target.value) })
                      }
                      className="min-w-0 flex-1 accent-[var(--color-ink)]"
                    />
                    <span className="w-10 text-right font-mono text-xs font-bold tabular-nums">
                      {stop.position}%
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove stop ${idx + 1}`}
                      disabled={gradCfg.stops.length <= 2}
                      onClick={() => removeStop(stop.id)}
                      className="border border-[var(--border-main)] p-1.5 disabled:opacity-40"
                    >
                      <ToolIcon name="X" size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3 border-t border-black/15 pt-4">
                <div className="flex items-center justify-between">
                  <label htmlFor="mesh-base" className="text-xs font-bold text-[var(--text-main)]">
                    Base color
                  </label>
                  <input
                    id="mesh-base"
                    type="color"
                    value={gradCfg.meshBase}
                    onChange={(e) =>
                      setGradCfg((prev) => ({ ...prev, meshBase: e.target.value }))
                    }
                    className="h-8 w-12 cursor-pointer border-2 border-[var(--border-main)] p-0.5"
                  />
                </div>
                {gradCfg.meshPoints.map((pt, idx) => (
                  <div key={pt.id} className="border-2 border-[var(--border-main)] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">Point {idx + 1}</span>
                      <input
                        type="color"
                        aria-label={`Mesh point ${idx + 1} color`}
                        value={pt.color}
                        onChange={(e) =>
                          setGradCfg((prev) => ({
                            ...prev,
                            meshPoints: prev.meshPoints.map((m) =>
                              m.id === pt.id ? { ...m, color: e.target.value } : m
                            ),
                          }))
                        }
                        className="h-7 w-10 cursor-pointer border border-[var(--border-main)]"
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] font-semibold">
                      <label>
                        X <span className="tabular-nums">{pt.x}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={pt.x}
                          onChange={(e) =>
                            setGradCfg((prev) => ({
                              ...prev,
                              meshPoints: prev.meshPoints.map((m) =>
                                m.id === pt.id ? { ...m, x: Number(e.target.value) } : m
                              ),
                            }))
                          }
                          className="w-full accent-[var(--color-ink)]"
                        />
                      </label>
                      <label>
                        Y <span className="tabular-nums">{pt.y}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={pt.y}
                          onChange={(e) =>
                            setGradCfg((prev) => ({
                              ...prev,
                              meshPoints: prev.meshPoints.map((m) =>
                                m.id === pt.id ? { ...m, y: Number(e.target.value) } : m
                              ),
                            }))
                          }
                          className="w-full accent-[var(--color-ink)]"
                        />
                      </label>
                      <label>
                        Size <span className="tabular-nums">{pt.radius}%</span>
                        <input
                          type="range"
                          min={20}
                          max={90}
                          value={pt.radius}
                          onChange={(e) =>
                            setGradCfg((prev) => ({
                              ...prev,
                              meshPoints: prev.meshPoints.map((m) =>
                                m.id === pt.id ? { ...m, radius: Number(e.target.value) } : m
                              ),
                            }))
                          }
                          className="w-full accent-[var(--color-ink)]"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SHADOWS, GLASS & BRUTAL */}
      {activeTab === "surface" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div
              className="flex min-h-[320px] items-center justify-center border-[3px] border-[var(--border-main)] p-10"
              style={
                surfaceMode === "glass"
                  ? {
                      background:
                        "radial-gradient(circle at 20% 25%, #F2EF13 0%, transparent 45%), radial-gradient(circle at 80% 70%, #2563EB 0%, transparent 50%), #0F172A",
                    }
                  : { background: "var(--bg-panel-muted)" }
              }
            >
              <div
                className="w-full max-w-sm p-6"
                style={
                  surfaceMode === "shadow"
                    ? {
                        background: "#FFFFFF",
                        color: "#111827",
                        border: "1px solid rgba(17,24,39,0.08)",
                        boxShadow: layeredShadowValue.replace(/\n/g, " "),
                      }
                    : surfaceMode === "glass"
                      ? {
                          background: `rgba(255, 255, 255, ${glassOpacity})`,
                          backdropFilter: `blur(${glassBlur}px) saturate(140%)`,
                          WebkitBackdropFilter: `blur(${glassBlur}px) saturate(140%)`,
                          border: "1px solid rgba(255, 255, 255, 0.35)",
                          color: "#FFFFFF",
                        }
                      : {
                          background: brutalFill,
                          color: "#111111",
                          border: `${brutalBorder}px solid #111111`,
                          boxShadow: `${brutalOffset}px ${brutalOffset}px 0 0 #111111`,
                        }
                }
              >
                <p className="text-xs font-bold opacity-80">Surface preview</p>
                <h2 className="mt-2 text-2xl font-black tracking-[-0.03em]">
                  {surfaceMode === "shadow"
                    ? "Layered elevation"
                    : surfaceMode === "glass"
                      ? "Frosted glass card"
                      : "Brutalist press card"}
                </h2>
                <p className="mt-2 text-sm leading-6 opacity-85">
                  Tweak controls on the right, inspect light response, and copy clean CSS directly.
                </p>
              </div>
            </div>

            <div className="neo-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-[var(--text-main)]">Copyable CSS</h2>
                <button
                  type="button"
                  onClick={() => copyText(surfaceCss, "surface-css", "surface CSS")}
                  className="inline-flex h-8 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name={copiedKey === "surface-css" ? "Check" : "Copy"} size={12} />
                  <span>Copy CSS</span>
                </button>
              </div>
              <pre className="mt-2 overflow-auto border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-3 font-mono text-xs leading-5 text-[var(--text-main)]">
                {surfaceCss}
              </pre>
            </div>
          </div>

          <div className="neo-panel space-y-4 p-5 lg:col-span-5">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "shadow", label: "Shadow" },
                  { id: "glass", label: "Glass" },
                  { id: "brutal", label: "Brutalist" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={surfaceMode === m.id}
                  onClick={() => setSurfaceMode(m.id)}
                  className={`border-2 border-[var(--border-main)] py-2 text-xs font-bold ${
                    surfaceMode === m.id
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {surfaceMode === "shadow" && (
              <div className="space-y-4 pt-2">
                <label className="block text-xs font-bold">
                  Layers: <span className="tabular-nums">{shadowLayers}</span>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    value={shadowLayers}
                    onChange={(e) => setShadowLayers(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
                <label className="block text-xs font-bold">
                  Max blur: <span className="tabular-nums">{shadowBlur}px</span>
                  <input
                    type="range"
                    min={4}
                    max={80}
                    value={shadowBlur}
                    onChange={(e) => setShadowBlur(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
                <label className="block text-xs font-bold">
                  Max Y offset: <span className="tabular-nums">{shadowSpreadY}px</span>
                  <input
                    type="range"
                    min={2}
                    max={64}
                    value={shadowSpreadY}
                    onChange={(e) => setShadowSpreadY(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
                <label className="block text-xs font-bold">
                  Total alpha: <span className="tabular-nums">{shadowAlpha.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0.04}
                    max={0.45}
                    step={0.01}
                    value={shadowAlpha}
                    onChange={(e) => setShadowAlpha(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
              </div>
            )}

            {surfaceMode === "glass" && (
              <div className="space-y-4 pt-2">
                <label className="block text-xs font-bold">
                  Backdrop blur: <span className="tabular-nums">{glassBlur}px</span>
                  <input
                    type="range"
                    min={0}
                    max={36}
                    value={glassBlur}
                    onChange={(e) => setGlassBlur(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
                <label className="block text-xs font-bold">
                  Surface opacity: <span className="tabular-nums">{glassOpacity.toFixed(2)}</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.65}
                    step={0.01}
                    value={glassOpacity}
                    onChange={(e) => setGlassOpacity(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
              </div>
            )}

            {surfaceMode === "brutal" && (
              <div className="space-y-4 pt-2">
                <label className="block text-xs font-bold">
                  Border width: <span className="tabular-nums">{brutalBorder}px</span>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    value={brutalBorder}
                    onChange={(e) => setBrutalBorder(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
                <label className="block text-xs font-bold">
                  Press shadow offset: <span className="tabular-nums">{brutalOffset}px</span>
                  <input
                    type="range"
                    min={2}
                    max={14}
                    value={brutalOffset}
                    onChange={(e) => setBrutalOffset(Number(e.target.value))}
                    className="mt-1 w-full accent-[var(--color-ink)]"
                  />
                </label>
                <div className="flex items-center justify-between">
                  <label htmlFor="brutal-fill" className="text-xs font-bold">
                    Fill color
                  </label>
                  <input
                    id="brutal-fill"
                    type="color"
                    value={brutalFill}
                    onChange={(e) => setBrutalFill(e.target.value)}
                    className="h-9 w-14 cursor-pointer border-2 border-[var(--border-main)]"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CLAMP & MODULAR SCALE */}
      {activeTab === "clamp" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="neo-panel space-y-4 p-5 lg:col-span-5">
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-bold">
                  Min size (px)
                  <input
                    type="number"
                    value={minPx}
                    onChange={(e) => setMinPx(Number(e.target.value))}
                    className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                  />
                </label>
                <label className="text-xs font-bold">
                  Max size (px)
                  <input
                    type="number"
                    value={maxPx}
                    onChange={(e) => setMaxPx(Number(e.target.value))}
                    className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                  />
                </label>
                <label className="text-xs font-bold">
                  Min viewport (px)
                  <input
                    type="number"
                    value={minVw}
                    onChange={(e) => setMinVw(Number(e.target.value))}
                    className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                  />
                </label>
                <label className="text-xs font-bold">
                  Max viewport (px)
                  <input
                    type="number"
                    value={maxVw}
                    onChange={(e) => setMaxVw(Number(e.target.value))}
                    className="mt-1 h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 font-mono text-sm font-bold tabular-nums"
                  />
                </label>
              </div>
              <label className="block text-xs font-bold">
                Root font size (px): <span className="tabular-nums">{rootPx}</span>
                <input
                  type="range"
                  min={12}
                  max={24}
                  value={rootPx}
                  onChange={(e) => setRootPx(Number(e.target.value))}
                  className="mt-1 w-full accent-[var(--color-ink)]"
                />
              </label>
            </div>

            <div className="neo-panel space-y-4 p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-main)]">Fluid CSS clamp() output</p>
                <button
                  type="button"
                  onClick={() =>
                    copyText(`font-size: ${clampRes.expression};`, "clamp-css", "clamp() rule")
                  }
                  className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name={copiedKey === "clamp-css" ? "Check" : "Copy"} size={13} />
                  <span>Copy rule</span>
                </button>
              </div>
              <div className="border-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-4 font-mono text-sm font-black break-all text-[var(--text-main)]">
                font-size: {clampRes.expression};
              </div>

              <label className="block text-xs font-bold">
                Simulate viewport width:{" "}
                <span className="tabular-nums">
                  {testVw}px → computed {clampRes.valueAtViewport(testVw).toFixed(2)}px (
                  {(clampRes.valueAtViewport(testVw) / rootPx).toFixed(3)}rem)
                </span>
                <input
                  type="range"
                  min={320}
                  max={1920}
                  value={testVw}
                  onChange={(e) => setTestVw(Number(e.target.value))}
                  className="mt-1 w-full accent-[var(--color-ink)]"
                />
              </label>

              <div className="overflow-hidden border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-4">
                <p
                  className="font-black leading-tight tracking-[-0.03em] text-[var(--text-main)]"
                  style={{ fontSize: `${Math.min(72, clampRes.valueAtViewport(testVw))}px` }}
                >
                  Fluid typography
                </p>
              </div>
            </div>
          </div>

          {/* Modular px ⇄ rem Scale Table */}
          <div className="neo-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-black text-[var(--text-main)]">
                Modular px ⇄ rem type scale
              </h2>
              <label className="flex items-center gap-2 text-xs font-bold">
                <span>Ratio:</span>
                <select
                  value={scaleRatio}
                  onChange={(e) => setScaleRatio(Number(e.target.value))}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold"
                >
                  <option value={1.125}>1.125 Major Second</option>
                  <option value={1.2}>1.200 Minor Third</option>
                  <option value={1.25}>1.250 Major Third</option>
                  <option value={1.333}>1.333 Perfect Fourth</option>
                  <option value={1.414}>1.414 Augmented Fourth</option>
                  <option value={1.5}>1.500 Perfect Fifth</option>
                </select>
              </label>
            </div>
            <div className="brutal-index mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] font-bold">
                  <tr>
                    <th className="px-3 py-2">Token</th>
                    <th className="px-3 py-2">px</th>
                    <th className="px-3 py-2">rem</th>
                    <th className="px-3 py-2">Preview</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/15">
                  {scaleTable.map((row) => (
                    <tr key={row.label}>
                      <td className="px-3 py-2 font-mono font-bold">{row.label}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{row.px.toFixed(1)}px</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{row.rem.toFixed(3)}rem</td>
                      <td className="px-3 py-2 font-bold">
                        <span style={{ fontSize: `${Math.min(40, row.px)}px`, lineHeight: 1.1 }}>
                          Aa
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
