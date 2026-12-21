// ─── Pure Offline Color Math, WCAG 2.1, APCA, OKLCH & CVD Matrices ───────────

export interface Rgb {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface Hsl {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export interface Oklch {
  l: number; // 0..1
  c: number; // 0..~0.4
  h: number; // 0..360
}

export type CvdMode =
  | "normal"
  | "protanopia"
  | "deuteranopia"
  | "tritanopia"
  | "achromatopsia";

export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

// ── HEX parsing & formatting ──────────────────────────────────────────────────

export function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return (
      "#" +
      cleaned
        .split("")
        .map((ch) => ch + ch)
        .join("")
        .toUpperCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return "#" + cleaned.toUpperCase();
  }
  return null;
}

export function hexToRgb(hex: string): Rgb | null {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  const n = parseInt(norm.slice(1), 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (v: number) =>
    clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// ── sRGB <-> Linear sRGB ──────────────────────────────────────────────────────

export function srgbToLinear(channel01: number): number {
  const c = clamp(channel01, 0, 1);
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(channel: number): number {
  const c = clamp(channel, 0, 1);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

// ── RGB <-> HSL ───────────────────────────────────────────────────────────────

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = clamp(r / 255, 0, 1);
  const gn = clamp(g / 255, 0, 1);
  const bn = clamp(b / 255, 0, 1);
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return {
    h: Math.round(h * 10) / 10,
    s: Math.round(s * 1000) / 10,
    l: Math.round(l * 1000) / 10,
  };
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s / 100, 0, 1);
  const ln = clamp(l / 100, 0, 1);
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

// ── sRGB <-> Linear <-> Oklab <-> OKLCH (Björn Ottosson) ──────────────────────

function linearRgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ];
}

function oklabToLinearRgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function rgbToOklch({ r, g, b }: Rgb): Oklch {
  const lr = srgbToLinear(r / 255);
  const lg = srgbToLinear(g / 255);
  const lb = srgbToLinear(b / 255);
  const [L, a, ob] = linearRgbToOklab(lr, lg, lb);
  const c = Math.sqrt(a * a + ob * ob);
  let h = (Math.atan2(ob, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  if (c < 0.0001) h = 0;

  return {
    l: Math.round(L * 10000) / 10000,
    c: Math.round(c * 10000) / 10000,
    h: Math.round(h * 10) / 10,
  };
}

function isInLinearSrgbGamut(r: number, g: number, b: number): boolean {
  const eps = -0.0005;
  const max = 1.0005;
  return r >= eps && r <= max && g >= eps && g <= max && b >= eps && b <= max;
}

export function oklchToRgb({ l, c, h }: Oklch, gamutMap = true): Rgb {
  const L = clamp(l, 0, 1);
  let C = Math.max(0, c);
  const hr = (h * Math.PI) / 180;

  let [lr, lg, lb] = oklabToLinearRgb(L, C * Math.cos(hr), C * Math.sin(hr));

  if (gamutMap && !isInLinearSrgbGamut(lr, lg, lb)) {
    let low = 0;
    let high = C;
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2;
      const [tr, tg, tb] = oklabToLinearRgb(L, mid * Math.cos(hr), mid * Math.sin(hr));
      if (isInLinearSrgbGamut(tr, tg, tb)) {
        low = mid;
        lr = tr;
        lg = tg;
        lb = tb;
      } else {
        high = mid;
      }
    }
    C = low;
    void C;
  }

  return {
    r: Math.round(linearToSrgb(lr) * 255),
    g: Math.round(linearToSrgb(lg) * 255),
    b: Math.round(linearToSrgb(lb) * 255),
  };
}

export function formatOklch(o: Oklch): string {
  return `oklch(${(o.l * 100).toFixed(2)}% ${o.c.toFixed(4)} ${o.h.toFixed(1)})`;
}

export function isOklchInSrgbGamut({ l, c, h }: Oklch): boolean {
  const hr = (h * Math.PI) / 180;
  const [lr, lg, lb] = oklabToLinearRgb(l, c * Math.cos(hr), c * Math.sin(hr));
  return isInLinearSrgbGamut(lr, lg, lb);
}

// ── WCAG 2.1 Relative Luminance & Contrast Ratio ──────────────────────────────

export function relativeLuminance({ r, g, b }: Rgb): number {
  const R = srgbToLinear(r / 255);
  const G = srgbToLinear(g / 255);
  const B = srgbToLinear(b / 255);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

export function wcagContrast(fg: Rgb, bg: Rgb): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// ── APCA (SAPC-4G / APCA-W3 0.0.98G-4g estimate) ──────────────────────────────

export function apcaContrast(fg: Rgb, bg: Rgb): number {
  const exp = 2.4;
  const rC = 0.2126729;
  const gC = 0.7151522;
  const bC = 0.072175;

  const yFgRaw =
    Math.pow(clamp(fg.r / 255, 0, 1), exp) * rC +
    Math.pow(clamp(fg.g / 255, 0, 1), exp) * gC +
    Math.pow(clamp(fg.b / 255, 0, 1), exp) * bC;
  const yBgRaw =
    Math.pow(clamp(bg.r / 255, 0, 1), exp) * rC +
    Math.pow(clamp(bg.g / 255, 0, 1), exp) * gC +
    Math.pow(clamp(bg.b / 255, 0, 1), exp) * bC;

  const blkThrs = 0.022;
  const blkClmp = 1.414;
  const yTxt = yFgRaw > blkThrs ? yFgRaw : yFgRaw + Math.pow(blkThrs - yFgRaw, blkClmp);
  const yBg = yBgRaw > blkThrs ? yBgRaw : yBgRaw + Math.pow(blkThrs - yBgRaw, blkClmp);

  if (Math.abs(yBg - yTxt) < 0.0005) return 0;

  let sapc = 0;
  let output = 0;
  if (yBg > yTxt) {
    sapc = (Math.pow(yBg, 0.56) - Math.pow(yTxt, 0.57)) * 1.14;
    output = sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  } else {
    sapc = (Math.pow(yBg, 0.65) - Math.pow(yTxt, 0.62)) * 1.14;
    output = sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
  }
  return Math.round(output * 10) / 10;
}

export function apcaRating(lc: number): string {
  const abs = Math.abs(lc);
  if (abs >= 90) return "Preferred body (Lc 90+)";
  if (abs >= 75) return "Fluent body (Lc 75+)";
  if (abs >= 60) return "Large / UI copy (Lc 60+)";
  if (abs >= 45) return "Headlines / bold (Lc 45+)";
  if (abs >= 30) return "Spot text / non-text (Lc 30+)";
  return "Fails readability (< Lc 30)";
}

// ── Accessible Shade Auto-Fixer ───────────────────────────────────────────────

export function suggestAccessibleForeground(
  fgHex: string,
  bgHex: string,
  targetRatio = 4.5
): string {
  const fgRgb = hexToRgb(fgHex);
  const bgRgb = hexToRgb(bgHex);
  if (!fgRgb || !bgRgb) return fgHex;
  if (wcagContrast(fgRgb, bgRgb) >= targetRatio) return normalizeHex(fgHex) ?? fgHex;

  const fgOklch = rgbToOklch(fgRgb);
  const bgLum = relativeLuminance(bgRgb);

  const searchDir = (step: number): string | null => {
    for (let i = 1; i <= 100; i++) {
      const nextL = clamp(fgOklch.l + step * (i / 100), 0, 1);
      const candidate = oklchToRgb({ l: nextL, c: fgOklch.c, h: fgOklch.h }, true);
      if (wcagContrast(candidate, bgRgb) >= targetRatio) {
        return rgbToHex(candidate);
      }
    }
    return null;
  };

  // Prefer darkening on light backgrounds, lightening on dark backgrounds
  const primary = bgLum > 0.35 ? searchDir(-1) : searchDir(1);
  if (primary) return primary;
  const fallback = bgLum > 0.35 ? searchDir(1) : searchDir(-1);
  return fallback ?? (bgLum > 0.5 ? "#000000" : "#FFFFFF");
}

// ── 50-950 Shade Ramp & Color Harmonies ───────────────────────────────────────

export const SHADE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

const SHADE_LIGHTNESS: Record<(typeof SHADE_STEPS)[number], number> = {
  50: 0.97,
  100: 0.93,
  200: 0.87,
  300: 0.78,
  400: 0.68,
  500: 0.58,
  600: 0.49,
  700: 0.41,
  800: 0.34,
  900: 0.27,
  950: 0.19,
};

export interface RampStop {
  step: number;
  hex: string;
  oklch: Oklch;
}

export function generateShadeRamp(baseHex: string): RampStop[] {
  const rgb = hexToRgb(baseHex) ?? { r: 37, g: 99, b: 235 };
  const base = rgbToOklch(rgb);
  return SHADE_STEPS.map((step) => {
    const targetL = SHADE_LIGHTNESS[step];
    // Gently reduce chroma near extreme light/dark endpoints for natural ramps
    const dist = Math.abs(targetL - base.l);
    const cFactor = step <= 100 ? 0.35 : step >= 900 ? 0.65 : Math.max(0.55, 1 - dist * 0.45);
    const nextRgb = oklchToRgb({ l: targetL, c: base.c * cFactor, h: base.h }, true);
    return {
      step,
      hex: rgbToHex(nextRgb),
      oklch: rgbToOklch(nextRgb),
    };
  });
}

export interface HarmonyGroup {
  name: string;
  colors: string[];
}

export function generateHarmonies(baseHex: string): HarmonyGroup[] {
  const rgb = hexToRgb(baseHex) ?? { r: 37, g: 99, b: 235 };
  const base = rgbToOklch(rgb);
  const shift = (deg: number) =>
    rgbToHex(oklchToRgb({ l: base.l, c: base.c, h: (base.h + deg + 360) % 360 }, true));

  return [
    { name: "Complementary", colors: [rgbToHex(rgb), shift(180)] },
    { name: "Analogous", colors: [shift(-30), rgbToHex(rgb), shift(30)] },
    { name: "Triadic", colors: [rgbToHex(rgb), shift(120), shift(240)] },
    { name: "Split-complementary", colors: [rgbToHex(rgb), shift(150), shift(210)] },
  ];
}

// ── Median-Cut Palette Quantizer from Canvas ImageData ────────────────────────

interface Pixel {
  r: number;
  g: number;
  b: number;
}

function splitBox(pixels: Pixel[]): [Pixel[], Pixel[]] {
  let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
  for (const p of pixels) {
    if (p.r < minR) minR = p.r;
    if (p.r > maxR) maxR = p.r;
    if (p.g < minG) minG = p.g;
    if (p.g > maxG) maxG = p.g;
    if (p.b < minB) minB = p.b;
    if (p.b > maxB) maxB = p.b;
  }
  const rRange = maxR - minR;
  const gRange = maxG - minG;
  const bRange = maxB - minB;
  const key: keyof Pixel =
    rRange >= gRange && rRange >= bRange ? "r" : gRange >= bRange ? "g" : "b";

  const sorted = [...pixels].sort((a, b) => a[key] - b[key]);
  const mid = Math.floor(sorted.length / 2);
  return [sorted.slice(0, mid), sorted.slice(mid)];
}

export function extractPaletteMedianCut(
  imageData: ImageData,
  colorCount = 6
): string[] {
  const { data } = imageData;
  const pixels: Pixel[] = [];
  const stride = Math.max(1, Math.floor(data.length / 4 / 8000));

  for (let i = 0; i < data.length; i += 4 * stride) {
    const a = data[i + 3];
    if (a < 128) continue;
    pixels.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
  }
  if (pixels.length === 0) return ["#111827", "#F5F3ED"];

  const boxes: Pixel[][] = [pixels];
  while (boxes.length < colorCount) {
    let largestIdx = 0;
    let largestLen = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length > largestLen && boxes[i].length >= 2) {
        largestLen = boxes[i].length;
        largestIdx = i;
      }
    }
    if (largestLen < 2) break;
    const [a, b] = splitBox(boxes[largestIdx]);
    if (a.length === 0 || b.length === 0) break;
    boxes.splice(largestIdx, 1, a, b);
  }

  return boxes
    .filter((b) => b.length > 0)
    .sort((a, b) => b.length - a.length)
    .map((box) => {
      let rSum = 0, gSum = 0, bSum = 0;
      for (const p of box) {
        rSum += p.r;
        gSum += p.g;
        bSum += p.b;
      }
      return rgbToHex({
        r: rSum / box.length,
        g: gSum / box.length,
        b: bSum / box.length,
      });
    });
}

// ── Color-Vision Deficiency (CVD) Simulation Matrices ─────────────────────────
// Applied in sRGB space (Brettel/Machado linear approximation matrix values)

export const CVD_LABELS: Record<CvdMode, { name: string; note: string }> = {
  normal: { name: "Normal vision", note: "Unfiltered trichromatic output." },
  protanopia: {
    name: "Protanopia",
    note: "Red-blind (L-cone absent, ~1% of males).",
  },
  deuteranopia: {
    name: "Deuteranopia",
    note: "Green-blind (M-cone absent, ~1% of males).",
  },
  tritanopia: {
    name: "Tritanopia",
    note: "Blue-blind (S-cone absent, rare).",
  },
  achromatopsia: {
    name: "Achromatopsia",
    note: "Complete rod monochromacy (luminance only).",
  },
};

const CVD_MATRICES: Record<CvdMode, number[]> = {
  normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protanopia: [0.56667, 0.43333, 0, 0.55833, 0.44167, 0, 0, 0.24167, 0.75833],
  deuteranopia: [0.625, 0.375, 0, 0.7, 0.3, 0, 0, 0.3, 0.7],
  tritanopia: [0.95, 0.05, 0, 0, 0.43333, 0.56667, 0, 0.475, 0.525],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
};

export function simulateCvdRgb(rgb: Rgb, mode: CvdMode): Rgb {
  const m = CVD_MATRICES[mode];
  const r = srgbToLinear(rgb.r / 255);
  const g = srgbToLinear(rgb.g / 255);
  const b = srgbToLinear(rgb.b / 255);

  const rr = m[0] * r + m[1] * g + m[2] * b;
  const gg = m[3] * r + m[4] * g + m[5] * b;
  const bb = m[6] * r + m[7] * g + m[8] * b;

  return {
    r: Math.round(linearToSrgb(rr) * 255),
    g: Math.round(linearToSrgb(gg) * 255),
    b: Math.round(linearToSrgb(bb) * 255),
  };
}

export function applyCvdToImageData(src: ImageData, mode: CvdMode): ImageData {
  const m = CVD_MATRICES[mode];
  const out = new Uint8ClampedArray(src.data.length);
  const d = src.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = srgbToLinear(d[i] / 255);
    const g = srgbToLinear(d[i + 1] / 255);
    const b = srgbToLinear(d[i + 2] / 255);
    out[i] = Math.round(linearToSrgb(m[0] * r + m[1] * g + m[2] * b) * 255);
    out[i + 1] = Math.round(linearToSrgb(m[3] * r + m[4] * g + m[5] * b) * 255);
    out[i + 2] = Math.round(linearToSrgb(m[6] * r + m[7] * g + m[8] * b) * 255);
    out[i + 3] = d[i + 3];
  }
  return new ImageData(out, src.width, src.height);
}
