// ─── CSS Gradient, Grain, Surface & Fluid clamp() Helpers ────────────────────

export type GradientType = "linear" | "radial" | "conic" | "mesh";

export interface ColorStop {
  id: string;
  color: string;
  position: number; // 0..100
}

export interface MeshPoint {
  id: string;
  color: string;
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
  radius: number; // 20..90 (%)
}

export interface GradientConfig {
  type: GradientType;
  angle: number;
  stops: ColorStop[];
  meshPoints: MeshPoint[];
  meshBase: string;
  grainAmount: number; // 0..0.4
}

export const GRADIENT_PRESETS: { name: string; config: GradientConfig }[] = [
  {
    name: "Acid editorial",
    config: {
      type: "linear",
      angle: 135,
      stops: [
        { id: "s1", color: "#F2EF13", position: 0 },
        { id: "s2", color: "#F97316", position: 52 },
        { id: "s3", color: "#111827", position: 100 },
      ],
      meshPoints: [
        { id: "m1", color: "#F2EF13", x: 18, y: 22, radius: 55 },
        { id: "m2", color: "#FB7185", x: 82, y: 26, radius: 58 },
        { id: "m3", color: "#38BDF8", x: 52, y: 84, radius: 62 },
        { id: "m4", color: "#A3E635", x: 15, y: 80, radius: 48 },
      ],
      meshBase: "#0F172A",
      grainAmount: 0.12,
    },
  },
  {
    name: "Nordic twilight",
    config: {
      type: "mesh",
      angle: 140,
      stops: [
        { id: "s1", color: "#0F172A", position: 0 },
        { id: "s2", color: "#2563EB", position: 50 },
        { id: "s3", color: "#14B8A6", position: 100 },
      ],
      meshPoints: [
        { id: "m1", color: "#38BDF8", x: 16, y: 20, radius: 55 },
        { id: "m2", color: "#6366F1", x: 80, y: 24, radius: 58 },
        { id: "m3", color: "#14B8A6", x: 74, y: 82, radius: 55 },
        { id: "m4", color: "#EC4899", x: 22, y: 78, radius: 48 },
      ],
      meshBase: "#0B1120",
      grainAmount: 0.08,
    },
  },
  {
    name: "Solar conic",
    config: {
      type: "conic",
      angle: 45,
      stops: [
        { id: "s1", color: "#F59E0B", position: 0 },
        { id: "s2", color: "#EF4444", position: 33 },
        { id: "s3", color: "#7C3AED", position: 66 },
        { id: "s4", color: "#F59E0B", position: 100 },
      ],
      meshPoints: [
        { id: "m1", color: "#F59E0B", x: 25, y: 25, radius: 60 },
        { id: "m2", color: "#EF4444", x: 75, y: 35, radius: 60 },
        { id: "m3", color: "#7C3AED", x: 50, y: 80, radius: 60 },
      ],
      meshBase: "#1E1B4B",
      grainAmount: 0.06,
    },
  },
  {
    name: "Paper radial",
    config: {
      type: "radial",
      angle: 0,
      stops: [
        { id: "s1", color: "#FEF08A", position: 0 },
        { id: "s2", color: "#FDE68A", position: 40 },
        { id: "s3", color: "#E7E5E4", position: 100 },
      ],
      meshPoints: [
        { id: "m1", color: "#FEF08A", x: 30, y: 30, radius: 65 },
        { id: "m2", color: "#FDA4AF", x: 75, y: 70, radius: 60 },
      ],
      meshBase: "#F5F3ED",
      grainAmount: 0.14,
    },
  },
];

export function buildGrainDataUri(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/></filter><rect width="160" height="160" filter="url(#n)" opacity="1"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function buildGradientBackgroundValue(cfg: GradientConfig): string {
  const sorted = [...cfg.stops].sort((a, b) => a.position - b.position);
  const stopStr = sorted.map((s) => `${s.color} ${s.position}%`).join(", ");

  if (cfg.type === "linear") return `linear-gradient(${cfg.angle}deg, ${stopStr})`;
  if (cfg.type === "radial") return `radial-gradient(circle at 50% 50%, ${stopStr})`;
  if (cfg.type === "conic") return `conic-gradient(from ${cfg.angle}deg at 50% 50%, ${stopStr})`;

  const layers = cfg.meshPoints.map(
    (p) =>
      `radial-gradient(circle at ${p.x}% ${p.y}%, ${p.color} 0%, transparent ${p.radius}%)`
  );
  return `${layers.join(", ")}, ${cfg.meshBase}`;
}

export function buildGradientCss(cfg: GradientConfig): string {
  const bg = buildGradientBackgroundValue(cfg);
  if (cfg.grainAmount <= 0) {
    return `background: ${bg};`;
  }
  const grainUri = buildGrainDataUri();
  return [
    `background: ${bg};`,
    `/* Optional procedural grain overlay */`,
    `position: relative;`,
    `/* Pseudo-element: */`,
    `/* &::after { content: ""; position: absolute; inset: 0; pointer-events: none; opacity: ${cfg.grainAmount.toFixed(2)}; mix-blend-mode: overlay; background-image: url("${grainUri}"); } */`,
  ].join("\n");
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const n = parseInt(full, 16);
  const r = Number.isFinite(n) ? (n >> 16) & 255 : 0;
  const g = Number.isFinite(n) ? (n >> 8) & 255 : 0;
  const b = Number.isFinite(n) ? n & 255 : 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export async function renderWallpaperBlob(
  cfg: GradientConfig,
  width: number,
  height: number
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");

  const sorted = [...cfg.stops].sort((a, b) => a.position - b.position);

  if (cfg.type === "linear") {
    const rad = ((cfg.angle - 90) * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const halfLen =
      (Math.abs(width * Math.cos(rad)) + Math.abs(height * Math.sin(rad))) / 2;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * halfLen,
      cy - Math.sin(rad) * halfLen,
      cx + Math.cos(rad) * halfLen,
      cy + Math.sin(rad) * halfLen
    );
    for (const s of sorted) grad.addColorStop(s.position / 100, s.color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (cfg.type === "radial") {
    const r = Math.hypot(width, height) * 0.55;
    const grad = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, r);
    for (const s of sorted) grad.addColorStop(s.position / 100, s.color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (cfg.type === "conic" && typeof ctx.createConicGradient === "function") {
    const grad = ctx.createConicGradient(
      ((cfg.angle - 90) * Math.PI) / 180,
      width / 2,
      height / 2
    );
    for (const s of sorted) grad.addColorStop(s.position / 100, s.color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = cfg.meshBase;
    ctx.fillRect(0, 0, width, height);
    const baseDim = Math.max(width, height);
    for (const pt of cfg.meshPoints) {
      const px = (pt.x / 100) * width;
      const py = (pt.y / 100) * height;
      const pr = (pt.radius / 100) * baseDim;
      const grad = ctx.createRadialGradient(px, py, 0, px, py, pr);
      grad.addColorStop(0, hexToRgba(pt.color, 1));
      grad.addColorStop(1, hexToRgba(pt.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Procedural noise grain overlay
  if (cfg.grainAmount > 0) {
    const tile = document.createElement("canvas");
    tile.width = 256;
    tile.height = 256;
    const tCtx = tile.getContext("2d");
    if (tCtx) {
      const img = tCtx.createImageData(256, 256);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 256);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = Math.round(cfg.grainAmount * 255);
      }
      tCtx.putImageData(img, 0, 0);
      const pattern = ctx.createPattern(tile, "repeat");
      if (pattern) {
        ctx.save();
        ctx.globalCompositeOperation = "overlay";
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("PNG export failed"));
    }, "image/png");
  });
}

// ── Fluid clamp() Math ────────────────────────────────────────────────────────

export interface ClampResult {
  expression: string;
  slopeVw: number;
  interceptRem: number;
  valueAtViewport: (vw: number) => number;
}

export function computeClamp(
  minPx: number,
  maxPx: number,
  minVw: number,
  maxVw: number,
  rootPx = 16
): ClampResult {
  const safeMinVw = Math.min(minVw, maxVw - 1);
  const safeMaxVw = Math.max(maxVw, safeMinVw + 1);
  const minRem = minPx / rootPx;
  const maxRem = maxPx / rootPx;
  const slope = (maxPx - minPx) / (safeMaxVw - safeMinVw);
  const interceptPx = minPx - slope * safeMinVw;
  const interceptRem = interceptPx / rootPx;
  const slopeVw = slope * 100;

  const lowRem = Math.min(minRem, maxRem);
  const highRem = Math.max(minRem, maxRem);

  const fmt = (n: number) => Number(n.toFixed(4)).toString();
  const sign = interceptRem >= 0 ? "+" : "-";
  const preferred = `${fmt(slopeVw)}vw ${sign} ${fmt(Math.abs(interceptRem))}rem`;

  return {
    expression: `clamp(${fmt(lowRem)}rem, ${preferred}, ${fmt(highRem)}rem)`,
    slopeVw,
    interceptRem,
    valueAtViewport: (vw: number) => {
      const linear = slope * vw + interceptPx;
      return Math.min(Math.max(minPx, maxPx), Math.max(Math.min(minPx, maxPx), linear));
    },
  };
}
