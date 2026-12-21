// ─── Text Stats, 12-Way Case Converter, Cleaners, Extractors & Unicode ───────

import DOMPurify from "dompurify";
import { marked } from "marked";

export interface TextStats {
  words: number;
  chars: number;
  graphemes: number;
  utf8Bytes: number;
  lines: number;
  sentences: number;
  readingMinutes: number;
  speakingMinutes: number;
}

const textEncoder = new TextEncoder();

export function computeTextStats(text: string): TextStats {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = text.length;

  let graphemes = 0;
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    for (const _ of seg.segment(text)) {
      void _;
      graphemes++;
    }
  } else {
    graphemes = Array.from(text).length;
  }

  const utf8Bytes = textEncoder.encode(text).length;
  const lines = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length;
  const sentences = trimmed
    ? trimmed.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 0).length
    : 0;

  return {
    words,
    chars,
    graphemes,
    utf8Bytes,
    lines,
    sentences,
    readingMinutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / 225)),
    speakingMinutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / 135)),
  };
}

// ── 12-Way Case Converter ─────────────────────────────────────────────────────

const MINOR_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "if", "in",
  "nor", "of", "on", "or", "so", "the", "to", "up", "yet", "via",
]);

function splitIntoWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[_\-./\\]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

const capitalize = (w: string) =>
  w.length === 0 ? "" : w[0].toUpperCase() + w.slice(1).toLowerCase();

export interface CaseOutput {
  id: string;
  label: string;
  value: string;
}

export function convertAllCases(input: string): CaseOutput[] {
  const words = splitIntoWords(input);
  const lowerWords = words.map((w) => w.toLowerCase());
  const sentenceCase = input
    .toLowerCase()
    .replace(/(^\s*[\p{L}]|[.!?]\s+[\p{L}])/gu, (m) => m.toUpperCase());

  const titleCase = lowerWords
    .map((w, idx) =>
      idx === 0 || idx === lowerWords.length - 1 || !MINOR_WORDS.has(w)
        ? capitalize(w)
        : w
    )
    .join(" ");

  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return [
    { id: "lower", label: "lowercase", value: input.toLowerCase() },
    { id: "upper", label: "UPPERCASE", value: input.toUpperCase() },
    { id: "sentence", label: "Sentence case", value: sentenceCase },
    { id: "title", label: "Title Case", value: titleCase },
    {
      id: "camel",
      label: "camelCase",
      value: lowerWords.map((w, i) => (i === 0 ? w : capitalize(w))).join(""),
    },
    {
      id: "pascal",
      label: "PascalCase",
      value: lowerWords.map(capitalize).join(""),
    },
    { id: "snake", label: "snake_case", value: lowerWords.join("_") },
    { id: "kebab", label: "kebab-case", value: lowerWords.join("-") },
    {
      id: "constant",
      label: "CONSTANT_CASE",
      value: lowerWords.map((w) => w.toUpperCase()).join("_"),
    },
    { id: "dot", label: "dot.case", value: lowerWords.join(".") },
    { id: "path", label: "path/case", value: lowerWords.join("/") },
    { id: "slug", label: "URL slug", value: slug },
  ];
}

// ── Line Cleaning & Sorting ───────────────────────────────────────────────────

export type SortMode = "az" | "za" | "natural" | "length" | "reverse" | "shuffle";

export function trimLines(text: string): string {
  return text.split(/\r?\n/).map((l) => l.trim()).join("\n");
}

export function collapseSpaces(text: string): string {
  return text.split(/\r?\n/).map((l) => l.replace(/[ \t]{2,}/g, " ")).join("\n");
}

export function removeEmptyLines(text: string): string {
  return text.split(/\r?\n/).filter((l) => l.trim().length > 0).join("\n");
}

export function dedupeLines(text: string, caseSensitive: boolean): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const key = caseSensitive ? line : line.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(line);
    }
  }
  return out.join("\n");
}

export function sortLines(text: string, mode: SortMode): string {
  const lines = text.split(/\r?\n/);
  if (mode === "az") lines.sort((a, b) => a.localeCompare(b));
  else if (mode === "za") lines.sort((a, b) => b.localeCompare(a));
  else if (mode === "natural")
    lines.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  else if (mode === "length") lines.sort((a, b) => a.length - b.length || a.localeCompare(b));
  else if (mode === "reverse") lines.reverse();
  else if (mode === "shuffle") {
    for (let i = lines.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lines[i], lines[j]] = [lines[j], lines[i]];
    }
  }
  return lines.join("\n");
}

export function smartToStraightQuotes(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u2013\u2014]/g, "-");
}

export function stripHtmlTags(text: string): string {
  if (typeof window !== "undefined") {
    const clean = DOMPurify.sanitize(text, { ALLOWED_TAGS: [], KEEP_CONTENT: true });
    return clean;
  }
  return text.replace(/<[^>]+>/g, "");
}

export function addLineNumbers(text: string): string {
  const lines = text.split(/\r?\n/);
  const pad = String(lines.length).length;
  return lines.map((l, i) => `${String(i + 1).padStart(pad, " ")}. ${l}`).join("\n");
}

export function removeLineNumbers(text: string): string {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*\d+[.):\-]\s+/, ""))
    .join("\n");
}

// ── Entity Extraction ─────────────────────────────────────────────────────────

export type EntityKind = "emails" | "urls" | "ipv4" | "hashtags" | "mentions" | "numbers";

const ENTITY_PATTERNS: Record<EntityKind, RegExp> = {
  emails: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
  urls: /https?:\/\/[^\s"'<>)]+/gi,
  ipv4: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  hashtags: /(?:^|\s)(#[a-zA-Z0-9_]+)/g,
  mentions: /(?:^|\s)(@[a-zA-Z0-9_.-]+)/g,
  numbers: /-?\d+(?:,\d{3})*(?:\.\d+)?/g,
};

export function extractEntities(text: string, kind: EntityKind): string[] {
  const regex = new RegExp(ENTITY_PATTERNS[kind].source, ENTITY_PATTERNS[kind].flags);
  const found = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const value = (m[1] ?? m[0]).trim();
    if (value) found.add(value);
  }
  return Array.from(found);
}

// ── Invisible Unicode Inspector ───────────────────────────────────────────────

export interface CharInspection {
  index: number;
  char: string;
  label: string;
  codePoint: string;
  utf8Hex: string;
  invisible: boolean;
}

const SPECIAL_NAMES: Record<number, string> = {
  0x0009: "TAB (\\t)",
  0x000a: "LF (\\n)",
  0x000d: "CR (\\r)",
  0x0020: "SPACE",
  0x00a0: "NBSP",
  0x00ad: "SOFT HYPHEN",
  0x200b: "ZWSP",
  0x200c: "ZWNJ",
  0x200d: "ZWJ",
  0x200e: "LRM",
  0x200f: "RLM",
  0x2028: "LINE SEP",
  0x2029: "PARA SEP",
  0x202f: "NNBSP",
  0x2060: "WORD JOINER",
  0xfeff: "BOM / ZWNBSP",
};

export function inspectUnicode(text: string, maxChars = 400): {
  items: CharInspection[];
  invisibleCount: number;
  truncated: boolean;
} {
  const cps = Array.from(text);
  const slice = cps.slice(0, maxChars);
  let invisibleCount = 0;
  const items = slice.map((ch, index) => {
    const cp = ch.codePointAt(0) ?? 0;
    const hex = cp.toString(16).toUpperCase().padStart(4, "0");
    const utf8Hex = Array.from(textEncoder.encode(ch))
      .map((b) => b.toString(16).toUpperCase().padStart(2, "0"))
      .join(" ");
    const special = SPECIAL_NAMES[cp];
    const isCtrl = (cp >= 0 && cp <= 0x1f) || (cp >= 0x7f && cp <= 0x9f);
    const invisible = Boolean(special && cp !== 0x0020) || isCtrl;
    if (invisible) invisibleCount++;

    return {
      index,
      char: ch,
      label: special ?? (isCtrl ? "CTRL" : ch),
      codePoint: `U+${hex}`,
      utf8Hex,
      invisible,
    };
  });

  return {
    items,
    invisibleCount,
    truncated: cps.length > maxChars,
  };
}

// ── Sanitized HTML ⇄ Markdown ─────────────────────────────────────────────────

export function markdownToSafeHtml(md: string): string {
  const rendered = marked.parse(md, { async: false });
  if (typeof window === "undefined") return rendered;
  return DOMPurify.sanitize(rendered, { USE_PROFILES: { html: true } });
}

function nodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  const inner = Array.from(el.childNodes).map(nodeToMarkdown).join("");

  switch (tag) {
    case "h1":
      return `# ${inner.trim()}\n\n`;
    case "h2":
      return `## ${inner.trim()}\n\n`;
    case "h3":
      return `### ${inner.trim()}\n\n`;
    case "h4":
      return `#### ${inner.trim()}\n\n`;
    case "h5":
      return `##### ${inner.trim()}\n\n`;
    case "h6":
      return `###### ${inner.trim()}\n\n`;
    case "p":
      return `${inner.trim()}\n\n`;
    case "br":
      return "  \n";
    case "hr":
      return "\n---\n\n";
    case "strong":
    case "b":
      return `**${inner}**`;
    case "em":
    case "i":
      return `*${inner}*`;
    case "del":
    case "s":
      return `~~${inner}~~`;
    case "code":
      return el.parentElement?.tagName.toLowerCase() === "pre"
        ? inner
        : `\`${inner}\``;
    case "pre":
      return `\`\`\`\n${inner.replace(/\n$/, "")}\n\`\`\`\n\n`;
    case "a": {
      const href = el.getAttribute("href") ?? "";
      return href ? `[${inner}](${href})` : inner;
    }
    case "img": {
      const alt = el.getAttribute("alt") ?? "";
      const src = el.getAttribute("src") ?? "";
      return src ? `![${alt}](${src})` : "";
    }
    case "blockquote":
      return (
        inner
          .trim()
          .split("\n")
          .map((l) => `> ${l}`)
          .join("\n") + "\n\n"
      );
    case "ul":
      return (
        Array.from(el.children)
          .map((li) => `- ${nodeToMarkdown(li).trim()}`)
          .join("\n") + "\n\n"
      );
    case "ol":
      return (
        Array.from(el.children)
          .map((li, i) => `${i + 1}. ${nodeToMarkdown(li).trim()}`)
          .join("\n") + "\n\n"
      );
    case "li":
      return inner;
    default:
      return inner;
  }
}

export function htmlToMarkdown(dirtyHtml: string): string {
  if (typeof window === "undefined") return stripHtmlTags(dirtyHtml);
  const safe = DOMPurify.sanitize(dirtyHtml, { USE_PROFILES: { html: true } });
  const parser = new DOMParser();
  const doc = parser.parseFromString(safe, "text/html");
  return nodeToMarkdown(doc.body).replace(/\n{3,}/g, "\n\n").trim();
}
