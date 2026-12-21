export type CodeLang =
  | "typescript"
  | "python"
  | "go"
  | "rust"
  | "sql"
  | "json"
  | "html"
  | "bash";

export type ThemeId =
  | "dark-brutal"
  | "paper-light"
  | "night-owl"
  | "dracula"
  | "solarized"
  | "monokai";

export type WindowChrome = "macos" | "minimal" | "none";

export interface CodeTheme {
  id: ThemeId;
  name: string;
  backdrop: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  highlightBg: string;
  highlightBar: string;
  keyword: string;
  string: string;
  number: string;
  comment: string;
  fn: string;
  type: string;
  operator: string;
}

export const CODE_THEMES: Record<ThemeId, CodeTheme> = {
  "dark-brutal": {
    id: "dark-brutal",
    name: "Dark Brutal",
    backdrop: "#f2ef13",
    surface: "#121417",
    border: "#0a0a0a",
    text: "#f8fafc",
    muted: "#71717a",
    highlightBg: "rgba(242, 239, 19, 0.14)",
    highlightBar: "#f2ef13",
    keyword: "#f2ef13",
    string: "#86efac",
    number: "#93c5fd",
    comment: "#71717a",
    fn: "#fde047",
    type: "#67e8f9",
    operator: "#f9a8d4",
  },
  "paper-light": {
    id: "paper-light",
    name: "Paper Light",
    backdrop: "#161c2b",
    surface: "#fcfbf7",
    border: "#111111",
    text: "#111827",
    muted: "#6b7280",
    highlightBg: "rgba(242, 239, 19, 0.35)",
    highlightBar: "#111111",
    keyword: "#1d4ed8",
    string: "#047857",
    number: "#b45309",
    comment: "#6b7280",
    fn: "#6d28d9",
    type: "#0f766e",
    operator: "#be123c",
  },
  "night-owl": {
    id: "night-owl",
    name: "Night Owl",
    backdrop: "#1e293b",
    surface: "#011627",
    border: "#0b2942",
    text: "#d6deeb",
    muted: "#637777",
    highlightBg: "rgba(126, 87, 194, 0.18)",
    highlightBar: "#7fdbca",
    keyword: "#c792ea",
    string: "#ecc48d",
    number: "#f78c6c",
    comment: "#637777",
    fn: "#82aaff",
    type: "#7fdbca",
    operator: "#c792ea",
  },
  dracula: {
    id: "dracula",
    name: "Dracula",
    backdrop: "#44475a",
    surface: "#282a36",
    border: "#1b1c24",
    text: "#f8f8f2",
    muted: "#6272a4",
    highlightBg: "rgba(189, 147, 249, 0.18)",
    highlightBar: "#ff79c6",
    keyword: "#ff79c6",
    string: "#f1fa8c",
    number: "#bd93f9",
    comment: "#6272a4",
    fn: "#50fa7b",
    type: "#8be9fd",
    operator: "#ff79c6",
  },
  solarized: {
    id: "solarized",
    name: "Solarized",
    backdrop: "#eee8d5",
    surface: "#002b36",
    border: "#073642",
    text: "#93a1a1",
    muted: "#586e75",
    highlightBg: "rgba(181, 137, 0, 0.18)",
    highlightBar: "#b58900",
    keyword: "#859900",
    string: "#2aa198",
    number: "#d33682",
    comment: "#586e75",
    fn: "#268bd2",
    type: "#b58900",
    operator: "#cb4b16",
  },
  monokai: {
    id: "monokai",
    name: "Monokai",
    backdrop: "#3e3d32",
    surface: "#272822",
    border: "#181915",
    text: "#f8f8f2",
    muted: "#75715e",
    highlightBg: "rgba(166, 226, 46, 0.14)",
    highlightBar: "#a6e22e",
    keyword: "#f92672",
    string: "#e6db74",
    number: "#ae81ff",
    comment: "#75715e",
    fn: "#a6e22e",
    type: "#66d9ef",
    operator: "#f92672",
  },
};

export type TokenKind = "plain" | "keyword" | "string" | "number" | "comment" | "fn" | "type" | "operator";

export interface Token {
  kind: TokenKind;
  text: string;
}

const KEYWORDS: Record<CodeLang, string[]> = {
  typescript: [
    "import", "export", "from", "default", "const", "let", "var", "function", "return",
    "async", "await", "if", "else", "for", "of", "in", "while", "switch", "case", "break",
    "try", "catch", "finally", "throw", "new", "class", "extends", "interface", "type",
    "implements", "public", "private", "readonly", "true", "false", "null", "undefined", "void",
  ],
  python: [
    "import", "from", "as", "def", "class", "return", "async", "await", "if", "elif", "else",
    "for", "in", "while", "try", "except", "finally", "with", "yield", "lambda", "pass",
    "True", "False", "None", "and", "or", "not", "is", "raise",
  ],
  go: [
    "package", "import", "func", "return", "type", "struct", "interface", "map", "chan",
    "go", "defer", "select", "case", "default", "if", "else", "for", "range", "var", "const",
    "true", "false", "nil", "make", "len", "error",
  ],
  rust: [
    "use", "pub", "fn", "let", "mut", "const", "struct", "enum", "impl", "trait", "for",
    "in", "while", "loop", "match", "if", "else", "return", "async", "await", "move",
    "where", "mod", "crate", "self", "Self", "true", "false", "Some", "None", "Ok", "Err",
  ],
  sql: [
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE",
    "CREATE", "TABLE", "ALTER", "DROP", "JOIN", "LEFT", "RIGHT", "INNER", "ON", "AND",
    "OR", "NOT", "NULL", "AS", "GROUP", "BY", "ORDER", "ASC", "DESC", "LIMIT", "HAVING",
    "DISTINCT", "COUNT", "SUM", "AVG", "MAX", "MIN", "CASE", "WHEN", "THEN", "ELSE", "END",
  ],
  json: ["true", "false", "null"],
  html: ["const", "let", "return", "important", "var", "media", "keyframes", "from", "to"],
  bash: [
    "if", "then", "else", "elif", "fi", "for", "do", "done", "while", "case", "esac",
    "export", "local", "echo", "exit", "set", "cd", "curl", "grep", "awk", "sed", "jq",
  ],
};

function buildLineRegex(lang: CodeLang): RegExp {
  if (lang === "json") {
    return /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")|(\b(?:true|false|null)\b)|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  }
  const commentPart =
    lang === "python" || lang === "bash"
      ? "(#.*$)"
      : lang === "sql"
        ? "(--.*$|/\\*[\\s\\S]*?\\*/)"
        : "(//.*$|/\\*[\\s\\S]*?\\*/)";
  const strPart = "(`(?:\\\\.|[^`\\\\])*`|\"(?:\\\\.|[^\"\\\\])*\"|'(?:\\\\.|[^'\\\\])*')";
  const kwList = KEYWORDS[lang].join("|");
  const kwFlags = lang === "sql" ? "gi" : "g";
  const tagPart = lang === "html" ? "(</?[a-zA-Z][a-zA-Z0-9-]*|\\/?>)" : "(\\b[A-Z][A-Za-z0-9_]*\\b)";
  return new RegExp(
    `${commentPart}|${strPart}|\\b(${kwList})\\b|(\\b\\d+(?:\\.\\d+)?\\b)|${tagPart}|(\\b[a-z_][a-zA-Z0-9_]*(?=\\s*\\())`,
    kwFlags
  );
}

export function tokenizeLine(line: string, lang: CodeLang): Token[] {
  const tokens: Token[] = [];
  const regex = buildLineRegex(lang);
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: "plain", text: line.slice(lastIndex, match.index) });
    }
    const text = match[0];
    let kind: TokenKind = "plain";
    if (lang === "json") {
      if (match[1]) kind = "type";
      else if (match[2]) kind = "string";
      else if (match[3]) kind = "keyword";
      else if (match[4]) kind = "number";
    } else {
      if (match[1]) kind = "comment";
      else if (match[2]) kind = "string";
      else if (match[3]) kind = "keyword";
      else if (match[4]) kind = "number";
      else if (match[5]) kind = "type";
      else if (match[6]) kind = "fn";
    }
    tokens.push({ kind, text });
    lastIndex = match.index + text.length;
    if (text.length === 0) regex.lastIndex++;
  }
  if (lastIndex < line.length) {
    tokens.push({ kind: "plain", text: line.slice(lastIndex) });
  }
  return tokens;
}

export function tokenColor(kind: TokenKind, theme: CodeTheme): string {
  if (kind === "plain") return theme.text;
  return theme[kind];
}

export function parseHighlightedLines(spec: string): Set<number> {
  const set = new Set<number>();
  for (const part of spec.split(",")) {
    const t = part.trim();
    if (!t) continue;
    if (t.includes("-")) {
      const [aStr, bStr] = t.split("-");
      const a = parseInt(aStr.trim(), 10);
      const b = parseInt(bStr.trim(), 10);
      if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b >= a) {
        for (let i = a; i <= Math.min(b, a + 200); i++) set.add(i);
      }
    } else {
      const n = parseInt(t, 10);
      if (Number.isFinite(n) && n > 0) set.add(n);
    }
  }
  return set;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export interface RenderOptions {
  code: string;
  lang: CodeLang;
  theme: CodeTheme;
  chrome: WindowChrome;
  filename: string;
  lineNumbers: boolean;
  highlightSpec: string;
  padding: number;
  fontSize: number;
}

function computeLayout(opts: RenderOptions) {
  const lines = opts.code.replace(/\t/g, "  ").split("\n");
  const maxChars = Math.max(24, ...lines.map((l) => l.length));
  const charW = opts.fontSize * 0.605;
  const lineH = Math.round(opts.fontSize * 1.62);
  const gutterW = opts.lineNumbers ? Math.max(36, String(lines.length).length * charW + 20) : 0;
  const headerH = opts.chrome === "none" ? 0 : 40;
  const innerPadX = 22;
  const innerPadY = 18;
  const cardW = Math.max(360, Math.ceil(gutterW + maxChars * charW + innerPadX * 2));
  const cardH = headerH + innerPadY * 2 + lines.length * lineH;
  const width = cardW + opts.padding * 2;
  const height = cardH + opts.padding * 2;
  return { lines, charW, lineH, gutterW, headerH, innerPadX, innerPadY, cardW, cardH, width, height };
}

export function renderCodeToSvg(opts: RenderOptions): string {
  const layout = computeLayout(opts);
  const hl = parseHighlightedLines(opts.highlightSpec);
  const { theme, padding, fontSize, chrome, filename, lineNumbers, lang } = opts;
  const { lines, lineH, gutterW, headerH, innerPadX, innerPadY, cardW, cardH, width, height } = layout;

  const fontStack = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${theme.backdrop}" />`,
    `<rect x="${padding + 6}" y="${padding + 6}" width="${cardW}" height="${cardH}" fill="rgba(0,0,0,0.45)" />`,
    `<rect x="${padding}" y="${padding}" width="${cardW}" height="${cardH}" fill="${theme.surface}" stroke="${theme.border}" stroke-width="3" />`,
  ];

  if (chrome !== "none") {
    parts.push(
      `<line x1="${padding}" y1="${padding + headerH}" x2="${padding + cardW}" y2="${padding + headerH}" stroke="${theme.muted}" stroke-opacity="0.35" stroke-width="1" />`
    );
    if (chrome === "macos") {
      parts.push(`<circle cx="${padding + 22}" cy="${padding + 20}" r="6" fill="#ff5f56" />`);
      parts.push(`<circle cx="${padding + 42}" cy="${padding + 20}" r="6" fill="#ffbd2e" />`);
      parts.push(`<circle cx="${padding + 62}" cy="${padding + 20}" r="6" fill="#27c93f" />`);
    }
    if (filename.trim()) {
      parts.push(
        `<text x="${padding + cardW / 2}" y="${padding + 25}" text-anchor="middle" font-family="${fontStack}" font-size="12" font-weight="600" fill="${theme.muted}">${escapeXml(filename)}</text>`
      );
    }
  }

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const yTop = padding + headerH + innerPadY + idx * lineH;
    const yText = yTop + Math.round(lineH * 0.72);
    if (hl.has(lineNum)) {
      parts.push(
        `<rect x="${padding + 1.5}" y="${yTop}" width="${cardW - 3}" height="${lineH}" fill="${theme.highlightBg}" />`,
        `<rect x="${padding + 1.5}" y="${yTop}" width="4" height="${lineH}" fill="${theme.highlightBar}" />`
      );
    }
    if (lineNumbers) {
      parts.push(
        `<text x="${padding + innerPadX + gutterW - 14}" y="${yText}" text-anchor="end" font-family="${fontStack}" font-size="${fontSize - 1}" fill="${theme.muted}">${lineNum}</text>`
      );
    }
    const tokens = tokenizeLine(line, lang);
    const tspans = tokens
      .map(
        (t) =>
          `<tspan fill="${tokenColor(t.kind, theme)}">${escapeXml(t.text)}</tspan>`
      )
      .join("");
    parts.push(
      `<text x="${padding + innerPadX + gutterW}" y="${yText}" xml:space="preserve" font-family="${fontStack}" font-size="${fontSize}">${tspans}</text>`
    );
  });

  parts.push("</svg>");
  return parts.join("\n");
}

export async function renderCodeToPngBlob(opts: RenderOptions, scale = 2): Promise<Blob> {
  const layout = computeLayout(opts);
  const hl = parseHighlightedLines(opts.highlightSpec);
  const { theme, padding, fontSize, chrome, filename, lineNumbers, lang } = opts;
  const { lines, lineH, gutterW, headerH, innerPadX, innerPadY, cardW, cardH, width, height } = layout;

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.scale(scale, scale);

  const fontStack = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

  // Backdrop
  ctx.fillStyle = theme.backdrop;
  ctx.fillRect(0, 0, width, height);

  // Brutal offset shadow + card
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(padding + 6, padding + 6, cardW, cardH);
  ctx.fillStyle = theme.surface;
  ctx.fillRect(padding, padding, cardW, cardH);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 3;
  ctx.strokeRect(padding, padding, cardW, cardH);

  if (chrome !== "none") {
    ctx.strokeStyle = "rgba(148,163,184,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, padding + headerH);
    ctx.lineTo(padding + cardW, padding + headerH);
    ctx.stroke();

    if (chrome === "macos") {
      const dots = [
        { x: 22, c: "#ff5f56" },
        { x: 42, c: "#ffbd2e" },
        { x: 62, c: "#27c93f" },
      ];
      for (const dot of dots) {
        ctx.fillStyle = dot.c;
        ctx.beginPath();
        ctx.arc(padding + dot.x, padding + 20, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (filename.trim()) {
      ctx.font = `600 12px ${fontStack}`;
      ctx.fillStyle = theme.muted;
      ctx.textAlign = "center";
      ctx.fillText(filename, padding + cardW / 2, padding + 25);
      ctx.textAlign = "left";
    }
  }

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const yTop = padding + headerH + innerPadY + idx * lineH;
    const yText = yTop + Math.round(lineH * 0.72);
    if (hl.has(lineNum)) {
      ctx.fillStyle = theme.highlightBg;
      ctx.fillRect(padding + 1.5, yTop, cardW - 3, lineH);
      ctx.fillStyle = theme.highlightBar;
      ctx.fillRect(padding + 1.5, yTop, 4, lineH);
    }
    if (lineNumbers) {
      ctx.font = `400 ${fontSize - 1}px ${fontStack}`;
      ctx.fillStyle = theme.muted;
      ctx.textAlign = "right";
      ctx.fillText(String(lineNum), padding + innerPadX + gutterW - 14, yText);
      ctx.textAlign = "left";
    }
    ctx.font = `400 ${fontSize}px ${fontStack}`;
    let x = padding + innerPadX + gutterW;
    for (const token of tokenizeLine(line, lang)) {
      ctx.fillStyle = tokenColor(token.kind, theme);
      ctx.fillText(token.text, x, yText);
      x += ctx.measureText(token.text).width;
    }
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("PNG export failed."));
    }, "image/png");
  });
}

export const SAMPLE_SNIPPETS: Record<CodeLang, { filename: string; code: string }> = {
  typescript: {
    filename: "hash.ts",
    code: `// 100% local SHA-256 via Web Crypto API
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}`,
  },
  python: {
    filename: "summarize.py",
    code: `from collections import Counter

def top_words(text: str, limit: int = 5) -> list[tuple[str, int]]:
    # Keep alphanumeric words only
    tokens = [w.lower().strip(".,!?") for w in text.split()]
    return Counter(t for t in tokens if t).most_common(limit)`,
  },
  go: {
    filename: "main.go",
    code: `package main

import "fmt"

func filterEven(nums []int) []int {
  out := make([]int, 0, len(nums))
  for _, n := range nums {
    if n%2 == 0 {
      out = append(out, n)
    }
  }
  return out
}`,
  },
  rust: {
    filename: "lib.rs",
    code: `pub fn normalize_slug(raw: &str) -> String {
    raw.trim()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join("-")
}`,
  },
  sql: {
    filename: "revenue.sql",
    code: `SELECT
  region,
  COUNT(*) AS order_count,
  SUM(amount_usd) AS total_revenue
FROM invoices
WHERE issued_at >= '2026-01-01'
GROUP BY region
ORDER BY total_revenue DESC
LIMIT 10;`,
  },
  json: {
    filename: "manifest.json",
    code: `{
  "name": "nocaputils",
  "localOnly": true,
  "uploadsBytes": 0,
  "engines": ["WebCrypto", "Canvas", "SheetJS"]
}`,
  },
  html: {
    filename: "card.html",
    code: `<article class="neo-panel">
  <h2>Zero-Upload Studio</h2>
  <p>Everything runs locally inside your browser tab.</p>
</article>`,
  },
  bash: {
    filename: "verify.sh",
    code: `#!/usr/bin/env bash
set -euo pipefail
# Verify SHA-256 checksum locally
echo "e3b0c44298fc1c149afbf4c8996fb924 *empty.bin" | sha256sum -c -`,
  },
};
