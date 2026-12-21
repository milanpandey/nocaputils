// ─── Safe SVG Sanitization, Security Audit, Optimizer & Rasterizer ──────────

import DOMPurify from "dompurify";

export interface SvgSecurityFinding {
  severity: "high" | "medium" | "info";
  rule: string;
  detail: string;
}

export interface SvgInspection {
  valid: boolean;
  error?: string;
  width: number;
  height: number;
  viewBox: string;
  elementCount: number;
  pathCount: number;
  gradientCount: number;
  originalBytes: number;
  findings: SvgSecurityFinding[];
}

export interface SvgOptimizeOptions {
  stripXmlProlog: boolean;
  stripComments: boolean;
  stripMetadata: boolean;
  stripEditorNamespaces: boolean;
  collapseWhitespace: boolean;
  roundDecimals: boolean;
  decimals: number;
}

export const DEFAULT_OPTIMIZE_OPTIONS: SvgOptimizeOptions = {
  stripXmlProlog: true,
  stripComments: true,
  stripMetadata: true,
  stripEditorNamespaces: true,
  collapseWhitespace: true,
  roundDecimals: true,
  decimals: 2,
};

export const SAMPLE_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Created with Inkscape 1.3 (sample bloated vector) -->
<svg xmlns="http://www.w3.org/2000/svg"
     xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
     xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
     width="240" height="240" viewBox="0 0 240.0000 240.0000">
  <metadata>
    <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
      <rdf:Description>nocaputils badge sample</rdf:Description>
    </rdf:RDF>
  </metadata>
  <sodipodi:namedview inkscape:zoom="2.0" />
  <rect x="12.0000" y="12.0000" width="216.0000" height="216.0000" fill="#F2EF13" stroke="#111111" stroke-width="10.0000"/>
  <path d="M 60.12345 128.98765 L 102.44444 170.33333 L 182.88888 76.11111" fill="none" stroke="#111111" stroke-width="20.0000" stroke-linecap="square" stroke-linejoin="miter"/>
  <circle cx="182.0000" cy="182.0000" r="14.55555" fill="#111111"/>
</svg>`;

const encoder = new TextEncoder();

export function utf8Bytes(str: string): number {
  return encoder.encode(str).length;
}

export function sanitizeSvg(raw: string): string {
  if (typeof window === "undefined") return "";
  return DOMPurify.sanitize(raw, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "foreignObject", "iframe", "object", "embed"],
    FORBID_ATTR: [
      "onload",
      "onclick",
      "onerror",
      "onmouseover",
      "onmouseout",
      "onfocus",
      "onblur",
      "onanimationstart",
    ],
  });
}

function parseDimension(val: string | null): number {
  if (!val) return 0;
  const num = parseFloat(val);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function inspectSvg(raw: string): SvgInspection {
  const originalBytes = utf8Bytes(raw);
  if (!raw.trim()) {
    return {
      valid: false,
      error: "Paste or drop an SVG file to inspect.",
      width: 0,
      height: 0,
      viewBox: "",
      elementCount: 0,
      pathCount: 0,
      gradientCount: 0,
      originalBytes,
      findings: [],
    };
  }

  const findings: SvgSecurityFinding[] = [];
  if (/<script\b/i.test(raw)) {
    findings.push({
      severity: "high",
      rule: "<script> tag",
      detail: "Executable script element detected. Stripped automatically in safe preview.",
    });
  }
  if (/\son[a-z]+\s*=/i.test(raw)) {
    findings.push({
      severity: "high",
      rule: "Inline event handler",
      detail: "Inline on* attribute (e.g. onload/onclick) detected. Stripped by DOMPurify.",
    });
  }
  if (/<foreignObject\b/i.test(raw)) {
    findings.push({
      severity: "medium",
      rule: "<foreignObject>",
      detail: "Embedded HTML foreignObject can bypass SVG-only constraints and breaks Canvas export.",
    });
  }
  const externalUrls = raw.match(/https?:\/\/(?!(?:www\.)?(?:w3\.org|inkscape\.org|sodipodi\.sourceforge\.net|purl\.org|creativecommons\.org|ns\.adobe\.com))[^\s"'<>)]+/gi);
  if (externalUrls && externalUrls.length > 0) {
    findings.push({
      severity: "medium",
      rule: "External http(s) URL",
      detail: `Found ${externalUrls.length} external URL reference(s) that may leak IP or fail under offline/COEP policies.`,
    });
  }
  if (/javascript:/i.test(raw)) {
    findings.push({
      severity: "high",
      rule: "javascript: URI",
      detail: "Dangerous javascript: URI scheme detected.",
    });
  }

  if (typeof window === "undefined") {
    return {
      valid: true,
      width: 240,
      height: 240,
      viewBox: "0 0 240 240",
      elementCount: 0,
      pathCount: 0,
      gradientCount: 0,
      originalBytes,
      findings,
    };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, "image/svg+xml");
  const parseError = doc.querySelector("parsererror");
  const root = doc.documentElement;
  if (parseError || !root || root.tagName.toLowerCase() !== "svg") {
    return {
      valid: false,
      error: "Invalid XML or missing root <svg> element.",
      width: 0,
      height: 0,
      viewBox: "",
      elementCount: 0,
      pathCount: 0,
      gradientCount: 0,
      originalBytes,
      findings,
    };
  }

  const viewBox = root.getAttribute("viewBox") ?? "";
  let width = parseDimension(root.getAttribute("width"));
  let height = parseDimension(root.getAttribute("height"));

  if ((!width || !height) && viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      if (!width) width = Math.max(1, parts[2]);
      if (!height) height = Math.max(1, parts[3]);
    }
  }

  const elementCount = root.querySelectorAll("*").length + 1;
  const pathCount = root.querySelectorAll("path").length;
  const gradientCount = root.querySelectorAll("linearGradient, radialGradient").length;

  return {
    valid: true,
    width: Math.round(width || 256),
    height: Math.round(height || 256),
    viewBox: viewBox || "none",
    elementCount,
    pathCount,
    gradientCount,
    originalBytes,
    findings,
  };
}

function roundNumericTokens(input: string, decimals: number): string {
  const factor = Math.pow(10, decimals);
  return input.replace(/-?\d+\.\d+/g, (match) => {
    const n = parseFloat(match);
    if (!Number.isFinite(n)) return match;
    const rounded = Math.round(n * factor) / factor;
    return Number(rounded.toFixed(decimals)).toString();
  });
}

export function optimizeSvg(raw: string, opts: SvgOptimizeOptions): string {
  let out = raw;

  if (opts.stripXmlProlog) {
    out = out.replace(/^\s*<\?xml[\s\S]*?\?>\s*/i, "");
    out = out.replace(/<!DOCTYPE[\s\S]*?>\s*/i, "");
  }
  if (opts.stripComments) {
    out = out.replace(/<!--[\s\S]*?-->/g, "");
  }
  if (opts.stripMetadata) {
    out = out.replace(/<metadata\b[\s\S]*?<\/metadata>/gi, "");
    out = out.replace(/<title\b[\s\S]*?<\/title>/gi, "");
    out = out.replace(/<desc\b[\s\S]*?<\/desc>/gi, "");
  }
  if (opts.stripEditorNamespaces) {
    // Remove editor-specific elements like <sodipodi:namedview .../>
    out = out.replace(/<(?:sodipodi|inkscape|sketch|adobe|i|dc|cc|rdf):[a-zA-Z0-9_-]+(?:\b[^>]*?\/>|\b[\s\S]*?<\/(?:sodipodi|inkscape|sketch|adobe|i|dc|cc|rdf):[a-zA-Z0-9_-]+>)/gi, "");
    // Remove xmlns:editor declarations & prefixed attributes
    out = out.replace(/\s+xmlns:(?:inkscape|sodipodi|sketch|adobe|i|dc|cc|rdf)="[^"]*"/gi, "");
    out = out.replace(/\s+(?:inkscape|sodipodi|sketch|adobe|i):[a-zA-Z0-9_-]+="[^"]*"/gi, "");
  }
  if (opts.roundDecimals) {
    out = out.replace(/\b(d|points|viewBox|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|width|height|stroke-width)="([^"]+)"/gi, (_, attr: string, val: string) => {
      return `${attr}="${roundNumericTokens(val, opts.decimals)}"`;
    });
  }
  if (opts.collapseWhitespace) {
    out = out
      .replace(/\s{2,}/g, " ")
      .replace(/>\s+</g, "><")
      .replace(/\s+\/>/g, "/>")
      .trim();
  }

  return out;
}

export function buildCssSvgDataUri(svg: string): string {
  const compact = svg.replace(/\r?\n|\r/g, " ").replace(/\s{2,}/g, " ").trim();
  const encoded = encodeURIComponent(compact)
    .replace(/'/g, "%27")
    .replace(/"/g, "%22");
  return `url("data:image/svg+xml,${encoded}")`;
}

export async function rasterizeSvg(
  sanitizedSvg: string,
  targetWidth: number,
  targetHeight: number,
  format: "image/png" | "image/webp"
): Promise<Blob> {
  const svgWithDims = sanitizedSvg.includes("xmlns=")
    ? sanitizedSvg
    : sanitizedSvg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');

  const blob = new Blob([svgWithDims], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not rasterize SVG in browser Canvas"));
      img.src = url;
    });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(targetWidth));
    canvas.height = Math.max(1, Math.round(targetHeight));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (outBlob) => {
          if (outBlob) resolve(outBlob);
          else reject(new Error(`Failed to encode ${format}`));
        },
        format,
        format === "image/webp" ? 0.92 : undefined
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
