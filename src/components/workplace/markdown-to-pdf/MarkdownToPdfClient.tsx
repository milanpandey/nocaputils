"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon, { type IconName } from "@/components/ui/ToolIcon";

const HOW_IT_WORKS = [
  "Write or paste Markdown into the editor, or import an existing .md / .markdown file from disk.",
  "Choose A4 or US Letter paper size and select one of five built-in themes (Minimal, Academic, Report, Nature, or Dark).",
  "Click Preview PDF to verify pagination, headings, code blocks, and tables in an isolated preview frame.",
  "Use Print PDF (Recommended) for crisp vector text via your browser's Save as PDF, or Download PDF for a direct one-click export with an invisible searchable text layer.",
];

const FAQS = [
  {
    question: "What is the difference between Print PDF and Download PDF?",
    answer:
      "Print PDF uses your browser's native vector print engine for the sharpest fonts, selectable text, and smallest file sizes. Download PDF builds a file in one click using html2canvas and jsPDF with an embedded searchable text layer.",
  },
  {
    question: "Are my Markdown files or notes uploaded anywhere?",
    answer:
      "No. Markdown parsing, HTML sanitization, preview rendering, and PDF generation run 100% locally inside your browser.",
  },
  {
    question: "Does it prevent headings from being orphaned at the bottom of a page?",
    answer:
      "Yes. Both the print CSS (break-after: avoid) and the direct PDF page slicer detect trailing headings and move them to the top of the next page.",
  },
];

type PaperSize = "a4" | "letter";
type Theme = "minimal" | "academic" | "report" | "nature" | "dark";

/* ------------------------------------------------------------------ */
/*  THEME STYLES — embedded into preview iframe, print, & direct PDF   */
/* ------------------------------------------------------------------ */

const SHARED_PRINT_RESET = `
  *, *::before, *::after { box-sizing: border-box; }
  img { max-width: 100%; height: auto; }
  pre { white-space: pre-wrap; word-wrap: break-word; }
  /* avoid cutting text mid-element */
  h1, h2, h3, h4, h5, h6 { break-after: avoid; }
  p, li, blockquote, pre, table, tr, figure { break-inside: avoid; }
  table { page-break-inside: auto; }
  tr { page-break-inside: avoid; page-break-after: auto; }
`;

const THEME_STYLES: Record<Theme, string> = {
  minimal: `
    body { font-family: 'Georgia', serif; font-size: 13px; line-height: 1.7; color: #222; margin: 0; padding: 48px 52px; }
    h1,h2,h3,h4 { font-family: 'Helvetica Neue', sans-serif; font-weight: 700; margin-top: 1.5em; }
    h1 { font-size: 2em; border-bottom: 2px solid #222; padding-bottom: 0.3em; }
    h2 { font-size: 1.4em; border-bottom: 1px solid #ddd; padding-bottom: 0.2em; }
    code { background: #f5f5f5; padding: 1px 5px; border-radius: 3px; font-family: monospace; font-size: 0.92em; }
    pre { background: #f5f5f5; padding: 14px; border-radius: 5px; overflow-x: auto; }
    pre code { background: none; padding: 0; }
    blockquote { border-left: 4px solid #ccc; margin: 1em 0; padding: 0.5em 1em; color: #666; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
    th { background: #f0f0f0; font-weight: 700; }
  `,
  academic: `
    body { font-family: 'Times New Roman', Times, serif; font-size: 12px; line-height: 1.8; color: #111; margin: 0; padding: 52px 60px; }
    h1 { font-size: 1.8em; text-align: center; margin-bottom: 0.2em; }
    h2 { font-size: 1.3em; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #333; padding-bottom: 0.2em; margin-top: 2em; }
    h3 { font-size: 1.1em; font-style: italic; }
    code { font-family: 'Courier New', monospace; background: #f8f8f8; padding: 1px 4px; font-size: 0.92em; }
    pre { background: #f8f8f8; padding: 12px; border: 1px solid #ddd; }
    pre code { background: none; }
    blockquote { margin: 1em 2em; font-style: italic; color: #444; }
    table { border-collapse: collapse; width: 100%; margin: 1.5em 0; font-size: 11px; }
    th, td { border: 1px solid #999; padding: 6px 10px; }
    th { background: #eee; text-transform: uppercase; font-size: 10px; letter-spacing: 0.05em; }
  `,
  report: `
    body { font-family: 'Calibri', 'Segoe UI', sans-serif; font-size: 13px; line-height: 1.6; color: #1a1a2e; margin: 0; padding: 40px 50px; }
    h1 { font-size: 2.2em; color: #16213e; border-left: 5px solid #0f3460; padding-left: 15px; margin-bottom: 0.5em; }
    h2 { font-size: 1.5em; color: #0f3460; margin-top: 1.8em; }
    h3 { font-size: 1.15em; color: #16213e; }
    code { background: #e8f4fd; color: #0f3460; padding: 2px 6px; border-radius: 3px; font-family: monospace; font-size: 0.92em; }
    pre { background: #1a1a2e; color: #e8f4fd; padding: 14px; border-radius: 6px; overflow-x: auto; }
    pre code { background: none; color: inherit; }
    blockquote { border-left: 4px solid #0f3460; background: #f0f7ff; margin: 1em 0; padding: 0.8em 1.2em; border-radius: 0 6px 6px 0; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th { background: #0f3460; color: white; padding: 10px 14px; }
    td { border: 1px solid #d0dde8; padding: 8px 14px; }
    tr:nth-child(even) td { background: #f0f7ff; }
  `,
  nature: `
    body { font-family: 'Palatino Linotype', 'Book Antiqua', Palatino, serif; font-size: 13px; line-height: 1.7; color: #2d3319; margin: 0; padding: 44px 52px; background: #fefdf8; }
    h1 { font-size: 2em; color: #4a6741; border-bottom: 3px solid #8fbc8f; padding-bottom: 0.3em; }
    h2 { font-size: 1.45em; color: #4a6741; margin-top: 1.8em; }
    h3 { font-size: 1.15em; color: #5c7a52; }
    code { background: #edf5e1; color: #3b5e2b; padding: 2px 6px; border-radius: 3px; font-family: 'Courier New', monospace; font-size: 0.92em; }
    pre { background: #2d3319; color: #d4e7c5; padding: 14px; border-radius: 6px; overflow-x: auto; }
    pre code { background: none; color: inherit; }
    blockquote { border-left: 4px solid #8fbc8f; background: #f0f7e9; margin: 1em 0; padding: 0.8em 1.2em; border-radius: 0 6px 6px 0; color: #4a6741; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th { background: #4a6741; color: #fff; padding: 10px 14px; font-weight: 700; }
    td { border: 1px solid #c5d8b8; padding: 8px 14px; }
    tr:nth-child(even) td { background: #f0f7e9; }
    a { color: #4a6741; }
    strong { color: #3b5e2b; }
  `,
  dark: `
    body { font-family: 'Helvetica Neue', Arial, sans-serif; font-size: 13px; line-height: 1.65; color: #e0e0e0; margin: 0; padding: 44px 52px; background: #1e1e2e; }
    h1 { font-size: 2em; color: #cba6f7; border-bottom: 2px solid #45475a; padding-bottom: 0.3em; }
    h2 { font-size: 1.45em; color: #89b4fa; margin-top: 1.8em; }
    h3 { font-size: 1.15em; color: #a6e3a1; }
    code { background: #313244; color: #f38ba8; padding: 2px 6px; border-radius: 3px; font-family: monospace; font-size: 0.92em; }
    pre { background: #11111b; color: #cdd6f4; padding: 14px; border-radius: 6px; overflow-x: auto; border: 1px solid #313244; }
    pre code { background: none; color: inherit; }
    blockquote { border-left: 4px solid #89b4fa; background: #1e1e2e; margin: 1em 0; padding: 0.8em 1.2em; border-radius: 0 6px 6px 0; color: #bac2de; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th { background: #45475a; color: #cba6f7; padding: 10px 14px; font-weight: 700; }
    td { border: 1px solid #45475a; padding: 8px 14px; }
    tr:nth-child(even) td { background: #181825; }
    a { color: #89b4fa; }
    strong { color: #f9e2af; }
    hr { border: none; border-top: 1px solid #45475a; }
  `,
};

const PAPER_SIZES: Record<PaperSize, { width: string; height: string; label: string }> = {
  a4:     { width: "210mm", height: "297mm", label: "A4 (210 × 297 mm)" },
  letter: { width: "8.5in", height: "11in",  label: "Letter (8.5 × 11 in)" },
};

const THEME_META: Record<Theme, { icon: IconName; desc: string }> = {
  minimal:  { icon: "FileText", desc: "Clean · Georgia serif" },
  academic: { icon: "BookOpen", desc: "Academic · Times New Roman" },
  report:   { icon: "Table2",   desc: "Report · Calibri + Color" },
  nature:   { icon: "Sparkles", desc: "Nature · Warm greens" },
  dark:     { icon: "Moon",     desc: "Dark · Catppuccin-style" },
};

const SAMPLE_MD = `# Project Report

## Executive Summary
This report provides an overview of Q3 results.

## Key Metrics

| Metric      | Q2     | Q3     | Change |
|-------------|--------|--------|--------|
| Revenue     | $120k  | $145k  | +20.8% |
| Users       | 8,400  | 10,200 | +21.4% |
| Churn Rate  | 4.2%   | 3.1%   | -26.2% |

## Highlights
- Launched **3 new features** in September
- Reduced infrastructure costs by **18%**
- Onboarded 2 enterprise clients

## Code Snippet

\`\`\`js
const total = items.reduce((sum, i) => sum + i.price, 0);
console.log(\`Total: $\${total}\`);
\`\`\`

> **Note:** All figures have been independently verified.

## Conclusion
Q3 exceeded projections across all key metrics. The team is well-positioned for Q4.
`;

export default function MarkdownToPdfClient() {
  const [source, setSource] = useState(SAMPLE_MD);
  const [paperSize, setPaperSize] = useState<PaperSize>("a4");
  const [theme, setTheme] = useState<Theme>("minimal");
  const [isGenerating, setIsGenerating] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewIframeRef = useRef<HTMLIFrameElement>(null);

  useHandoffFiles((files) => {
    const f = files[0];
    if (!f) return;
    void f.text().then((text) => setSource(text));
  });

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setSource(reader.result as string);
    reader.readAsText(f);
    e.target.value = "";
  };

  const buildHtmlDocument = useCallback(async (md: string, forPrint = false) => {
    const { marked } = await import("marked");
    const body = sanitizeHtml(await marked(md));
    const css = THEME_STYLES[theme];
    const pageSize = PAPER_SIZES[paperSize];
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    ${SHARED_PRINT_RESET}
    ${css}
    @page {
      size: ${pageSize.width} ${pageSize.height};
      margin: 20mm 18mm;
    }
    @media print {
      body { padding: 0 !important; margin: 0 !important; }
    }
    ${forPrint ? "" : `
      /* Preview: simulate page appearance */
      html { background: #e5e5e5; }
      body {
        max-width: ${pageSize.width};
        margin: 20px auto;
        background: ${theme === "dark" ? "#1e1e2e" : "#fff"};
        box-shadow: 0 2px 12px rgba(0,0,0,0.18);
        min-height: ${pageSize.height};
      }
    `}
  </style>
</head>
<body>${body}</body>
</html>`;
  }, [theme, paperSize]);

  /* ---- Preview PDF ---- */
  const handlePreview = useCallback(async () => {
    if (!source.trim()) {
      setError("Please enter some Markdown content.");
      return;
    }
    setError(null);
    const htmlDoc = await buildHtmlDocument(source, false);
    setPreviewHtml(htmlDoc);
    setShowPreview(true);
  }, [source, buildHtmlDocument]);

  // refresh preview when theme / paperSize changes while preview is open
  useEffect(() => {
    if (!showPreview || !source.trim()) return;
    let cancelled = false;
    buildHtmlDocument(source, false).then((html) => {
      if (!cancelled) setPreviewHtml(html);
    });
    return () => { cancelled = true; };
  }, [theme, paperSize, showPreview, source, buildHtmlDocument]);

  /* ---- Native Vector PDF Export (Browser Print Engine) ---- */
  const handleNativePrint = async () => {
    if (!source.trim()) {
      setError("Please enter some Markdown content.");
      return;
    }
    setIsGenerating(true);
    setError(null);
    setStatusMsg("Preparing vector print document…");

    try {
      const { marked } = await import("marked");
      const body = sanitizeHtml(await marked(source));
      const css = THEME_STYLES[theme];
      const pageSize = PAPER_SIZES[paperSize];

      const printHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Document</title>
  <style>
    ${SHARED_PRINT_RESET}
    ${css}
    @page {
      size: ${pageSize.width} ${pageSize.height};
      margin: 18mm 16mm;
    }
    @media print {
      html, body {
        background: ${theme === "dark" ? "#1e1e2e" : "#ffffff"} !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body {
        padding: 0 !important;
        margin: 0 !important;
      }
      h1, h2, h3, h4, h5, h6 { break-after: avoid; }
      p, li, blockquote, pre, table, tr, figure { break-inside: avoid; }
      table { page-break-inside: auto; }
      tr { page-break-inside: avoid; page-break-after: auto; }
    }
  </style>
</head>
<body>${body}</body>
</html>`;

      const iframe = document.createElement("iframe");
      iframe.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:0;height:0;border:0;";
      document.body.appendChild(iframe);
      iframe.srcdoc = printHtml;

      await new Promise<void>((resolve) => {
        iframe.onload = () => resolve();
      });
      await new Promise((r) => setTimeout(r, 350));

      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();

      setTimeout(() => {
        try {
          document.body.removeChild(iframe);
        } catch {}
      }, 2000);

      setStatusMsg("");
    } catch (err) {
      console.error(err);
      setError("Failed to open print dialog. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  /* ---- Direct Download PDF (Canvas + Searchable Text Layer) ---- */
  const handleGeneratePdf = useCallback(async () => {
    if (!source.trim()) {
      setError("Please enter some Markdown content.");
      return;
    }
    setIsGenerating(true);
    setError(null);
    setStatusMsg("Rendering Markdown to HTML…");

    let createdIframe: HTMLIFrameElement | null = null;
    try {
      const { marked } = await import("marked");
      const { default: html2canvas } = await import("html2canvas");
      const { jsPDF } = await import("jspdf");

      const htmlBody = sanitizeHtml(await marked(source));
      const css = THEME_STYLES[theme];

      // ---- Page & margin dimensions (pixels at 96 dpi) ----
      const pageW  = paperSize === "a4" ? 794 : 816;
      const pageH  = paperSize === "a4" ? 1123 : 1056;
      const margin = 72; // ~0.75 in / ~19 mm on each side
      const contentW = pageW - 2 * margin;
      const usableH  = pageH - 2 * margin;

      // Build special "print" HTML with NO body padding —
      // all margins are applied at the PDF level instead.
      const printHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    ${SHARED_PRINT_RESET}
    ${css}
    /* Override body padding — PDF margins handle spacing */
    body {
      padding: 0 !important;
      margin: 0 !important;
      width: ${contentW}px !important;
      max-width: ${contentW}px !important;
    }
  </style>
</head>
<body>${htmlBody}</body>
</html>`;

      // ---- Render in off-screen iframe ----
      const iframe = document.createElement("iframe");
      createdIframe = iframe;
      iframe.style.cssText = `position:fixed;left:-9999px;top:-9999px;width:${contentW}px;border:0;`;
      document.body.appendChild(iframe);

      await new Promise<void>((resolve) => {
        iframe.onload = () => resolve();
        iframe.srcdoc = printHtml;
      });
      await new Promise((r) => setTimeout(r, 400));

      const iframeDoc  = iframe.contentDocument!;
      const iframeBody = iframeDoc.body;
      const fullHeight = iframeBody.scrollHeight;
      iframe.style.height = `${fullHeight + 200}px`;
      await new Promise((r) => setTimeout(r, 200));

      /* -------------------------------------------------------- */
      /*  COLLECT FINE-GRAINED BREAK POINTS                        */
      /* -------------------------------------------------------- */
      const HEADING_TAGS = new Set(["H1","H2","H3","H4","H5","H6"]);

      interface BreakPoint { el: HTMLElement; top: number; bottom: number; isHeading: boolean }

      function collectBreakPoints(parent: HTMLElement): BreakPoint[] {
        const points: BreakPoint[] = [];
        const win = iframeDoc.defaultView!;

        for (const child of Array.from(parent.children) as HTMLElement[]) {
          const tag = child.tagName.toUpperCase();

          if (tag === "TABLE") {
            const rows = child.querySelectorAll("tr");
            if (rows.length > 0) {
              rows.forEach((r) => {
                const rect = (r as HTMLElement).getBoundingClientRect();
                points.push({
                  el: r as HTMLElement,
                  top: rect.top + win.scrollY,
                  bottom: rect.top + win.scrollY + rect.height,
                  isHeading: false,
                });
              });
            } else {
              const rect = child.getBoundingClientRect();
              points.push({
                el: child,
                top: rect.top + win.scrollY,
                bottom: rect.top + win.scrollY + rect.height,
                isHeading: false,
              });
            }
          } else if (tag === "UL" || tag === "OL") {
            const items = child.querySelectorAll(":scope > li");
            if (items.length > 0) {
              items.forEach((li) => {
                const rect = (li as HTMLElement).getBoundingClientRect();
                points.push({
                  el: li as HTMLElement,
                  top: rect.top + win.scrollY,
                  bottom: rect.top + win.scrollY + rect.height,
                  isHeading: false,
                });
              });
            } else {
              const rect = child.getBoundingClientRect();
              points.push({ el: child, top: rect.top + win.scrollY, bottom: rect.top + win.scrollY + rect.height, isHeading: false });
            }
          } else {
            const rect = child.getBoundingClientRect();
            points.push({
              el: child,
              top: rect.top + win.scrollY,
              bottom: rect.top + win.scrollY + rect.height,
              isHeading: HEADING_TAGS.has(tag),
            });
          }
        }

        return points;
      }

      const breakPoints = collectBreakPoints(iframeBody);

      /* -------------------------------------------------------- */
      /*  GROUP BREAK POINTS INTO PAGES                            */
      /* -------------------------------------------------------- */
      type PageSlice = { startY: number; endY: number };
      const pages: PageSlice[] = [];

      if (breakPoints.length === 0) {
        pages.push({ startY: 0, endY: fullHeight });
      } else {
        let pageStartY = 0;
        let pageEndY   = 0;

        for (let i = 0; i < breakPoints.length; i++) {
          const bp = breakPoints[i];

          if (i === 0) {
            pageStartY = 0;
            pageEndY   = bp.bottom;
            continue;
          }

          const span = bp.bottom - pageStartY;

          if (span > usableH) {
            if (pageEndY > pageStartY) {
              pages.push({ startY: pageStartY, endY: pageEndY });
            }
            pageStartY = bp.top;
            pageEndY   = bp.bottom;
          } else {
            pageEndY = bp.bottom;
          }
        }

        if (pageEndY > pageStartY) {
          pages.push({ startY: pageStartY, endY: pageEndY });
        }

        /* ---- Anti-orphan headings ---- */
        for (let p = 0; p < pages.length - 1; p++) {
          const pageSlice = pages[p];
          const onPage = breakPoints.filter(
            (bp) => bp.top >= pageSlice.startY && bp.bottom <= pageSlice.endY + 1
          );
          let trailingHeadingCount = 0;
          for (let j = onPage.length - 1; j >= 0; j--) {
            if (onPage[j].isHeading) trailingHeadingCount++;
            else break;
          }
          if (trailingHeadingCount > 0 && trailingHeadingCount < onPage.length) {
            const firstOrphan = onPage[onPage.length - trailingHeadingCount];
            pageSlice.endY = firstOrphan.top;
            pages[p + 1].startY = firstOrphan.top;
          }
        }
      }

      /* -------------------------------------------------------- */
      /*  RENDER EACH PAGE TO CANVAS → PDF                         */
      /* -------------------------------------------------------- */
      const scale = 2;
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "px",
        format: [pageW, pageH],
        hotfixes: ["px_scaling"],
      });

      const bgColor = theme === "dark" ? "#1e1e2e" : "#ffffff";

      for (let i = 0; i < pages.length; i++) {
        if (i > 0) pdf.addPage();

        const slice = pages[i];
        const captureH = Math.ceil(slice.endY - slice.startY);

        setStatusMsg(`Rendering page ${i + 1} of ${pages.length}…`);

        const canvas = await html2canvas(iframeBody, {
          scale,
          useCORS: false,
          allowTaint: true,
          backgroundColor: bgColor,
          x: 0,
          y: Math.floor(slice.startY),
          width: contentW,
          height: captureH,
          windowWidth: contentW,
          windowHeight: captureH,
        });

        const imgData = canvas.toDataURL("image/jpeg", 0.95);
        const imgDisplayH = (canvas.height / canvas.width) * contentW;
        canvas.width = 0;
        canvas.height = 0;

        pdf.addImage(
          imgData, "JPEG",
          margin,
          margin,
          contentW,
          Math.min(imgDisplayH, usableH),
        );

        // Embed invisible text layer for searchability, text selection & PDF extraction
        try {
          const win = iframeDoc.defaultView!;
          const walker = iframeDoc.createTreeWalker(iframeBody, NodeFilter.SHOW_TEXT);
          let textNode = walker.nextNode();
          while (textNode) {
            const rawVal = textNode.nodeValue || "";
            if (rawVal.trim().length > 0 && textNode.parentElement) {
              const parent = textNode.parentElement;
              const range = iframeDoc.createRange();
              range.selectNodeContents(textNode);
              const rect = range.getBoundingClientRect();
              if (rect.width > 0 && rect.height > 0) {
                const top = rect.top + win.scrollY;
                const left = rect.left + win.scrollX;
                if (top >= slice.startY - 2 && top < slice.endY + 2) {
                  const computed = win.getComputedStyle(parent);
                  const fontSize = parseFloat(computed.fontSize) || 12;
                  const fontWeight = computed.fontWeight;
                  const fontStyle = computed.fontStyle;
                  const isBold = parseInt(fontWeight, 10) >= 600 || /bold/i.test(fontWeight);
                  const isItalic = /italic|oblique/i.test(fontStyle);

                  pdf.setFontSize(fontSize);
                  pdf.setFont(
                    "helvetica",
                    isBold && isItalic ? "bolditalic" : isBold ? "bold" : isItalic ? "italic" : "normal"
                  );

                  const pdfX = left + margin;
                  const pdfY = (top - slice.startY) + margin + (fontSize * 0.82);

                  pdf.text(rawVal, pdfX, pdfY, {
                    renderingMode: "invisible",
                  });
                }
              }
            }
            textNode = walker.nextNode();
          }
        } catch (textErr) {
          console.warn("Text layer embedding fallback:", textErr);
        }
      }

      iframe.remove();
      createdIframe = null;
      pdf.save("document.pdf");
      setStatusMsg("");
    } catch (err) {
      console.error(err);
      setError("Failed to generate PDF. Please try again.");
    } finally {
      createdIframe?.remove();
      setIsGenerating(false);
    }
  }, [source, theme, paperSize]);

  const words = source.trim() === "" ? 0 : source.trim().split(/\s+/).length;

  // ── WebMCP Tool Registration ──────────────────────────────────────────────
  useWebMCP(useMemo(() => [
    {
      name: "set_markdown_content",
      description: "Set or replace the Markdown source text in the editor.",
      inputSchema: {
        type: "object" as const,
        properties: {
          markdown: {
            type: "string",
            description: "The complete Markdown text content to load into the converter.",
          },
        },
        required: ["markdown"],
      },
      execute: (args: Record<string, unknown>) => {
        if (typeof args.markdown === "string") {
          setSource(args.markdown);
          const w = args.markdown.trim().split(/\s+/).length;
          return `Loaded Markdown content (${w} words).`;
        }
        return "Error: markdown parameter must be a string.";
      },
    },
    {
      name: "configure_pdf_export",
      description: "Configure paper size and document styling theme for the generated PDF.",
      inputSchema: {
        type: "object" as const,
        properties: {
          paper_size: {
            type: "string",
            enum: ["a4", "letter"],
            description: "Paper standard: 'a4' (210x297mm) or 'letter' (8.5x11in). Default is 'a4'.",
          },
          theme: {
            type: "string",
            enum: ["minimal", "academic", "report", "nature", "dark"],
            description: "Visual design theme: minimal (clean Georgia serif), academic (formal Times New Roman), report (Calibri + colors), nature (warm organic greens), or dark (high-contrast Catppuccin).",
          },
        },
      },
      execute: (args: Record<string, unknown>) => {
        if (args.paper_size === "a4" || args.paper_size === "letter") {
          setPaperSize(args.paper_size);
        }
        if (["minimal", "academic", "report", "nature", "dark"].includes(args.theme as string)) {
          setTheme(args.theme as Theme);
        }
        return `PDF export configured: paperSize=${args.paper_size ?? paperSize}, theme=${args.theme ?? theme}`;
      },
    },
    {
      name: "export_pdf",
      description: "Compile the current Markdown into a styled, printable PDF and trigger download.",
      inputSchema: { type: "object" as const },
      execute: async () => {
        if (!source.trim()) return "Error: No Markdown content provided. Call set_markdown_content first.";
        if (isGenerating) return "Error: PDF generation already in progress.";
        await handleGeneratePdf();
        return `Exported ${words} words as a styled PDF (${paperSize.toUpperCase()}, ${theme} theme).`;
      },
    },
    {
      name: "preview_pdf",
      description: "Open or refresh the interactive in-page PDF layout preview.",
      inputSchema: { type: "object" as const },
      execute: async () => {
        if (!source.trim()) return "Error: No Markdown content provided.";
        await handlePreview();
        return "PDF preview generated and displayed.";
      },
    },
  ], [source, paperSize, theme, words, isGenerating, handlePreview, handleGeneratePdf]));

  const toolState = error
    ? "error"
    : isGenerating
    ? "processing"
    : source.trim()
    ? "ready"
    : "idle";

  const statusText = error
    ? error
    : isGenerating
    ? statusMsg || "Generating PDF..."
    : source.trim()
    ? `${words.toLocaleString()} words · ${source.length.toLocaleString()} chars · ${paperSize.toUpperCase()} · ${theme} theme`
    : "Ready for input — enter Markdown or import a .md file";

  return (
    <ToolPageShell
      toolId="markdown-to-pdf"
      title="Markdown to PDF"
      subtitle="Convert Markdown to a styled, vector text-ready PDF — choose your paper size, document theme, and export mode locally in your browser."
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="flex w-full flex-col items-center">
          <div className="w-full max-w-6xl grid gap-6 md:grid-cols-[1fr_310px]">
            {/* Editor */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-black uppercase tracking-widest text-[var(--text-soft)]">
                  Markdown Input
                  <span className="ml-3 font-bold normal-case tracking-normal text-[var(--text-soft)] tabular-nums">
                    {words.toLocaleString()} words · {source.length.toLocaleString()} chars
                  </span>
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest"
                    id="md-pdf-import-btn"
                  >
                    Import .md
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".md,.markdown"
                    className="hidden"
                    onChange={handleImport}
                  />
                  <button
                    onClick={() => setSource("")}
                    className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest"
                    id="md-pdf-clear-btn"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <textarea
                id="md-pdf-textarea"
                className="flex-1 resize-none neo-panel p-4 font-mono text-sm bg-[var(--bg-panel)] text-[var(--text-main)] outline-none leading-relaxed"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                spellCheck={false}
                style={{ minHeight: "540px" }}
              />
            </div>

            {/* Settings sidebar */}
            <div className="flex flex-col gap-4">
              <div className="neo-panel bg-[var(--bg-panel)] p-6 flex flex-col gap-5">
                <h2 className="text-xl font-black uppercase tracking-widest border-b-4 border-[var(--border-main)] pb-3">
                  PDF Settings
                </h2>

                {/* Action Buttons: Preview, Print, Download */}
                <div className="flex flex-col gap-3">
                  {/* Preview PDF button */}
                  <button
                    onClick={handlePreview}
                    disabled={!source.trim()}
                    className={`w-full border-4 border-[var(--border-main)] py-3 px-4 text-base font-black uppercase shadow-[5px_5px_0_0_var(--border-main)] transition-[transform,box-shadow,background-color] flex items-center justify-center gap-2 ${
                      !source.trim()
                        ? "bg-gray-400 text-gray-700 cursor-not-allowed translate-x-[2px] translate-y-[2px] shadow-[3px_3px_0_0_var(--border-main)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[3px_3px_0_0_var(--border-main)]"
                    }`}
                    id="preview-pdf-btn"
                  >
                    <ToolIcon name="Eye" size={18} />
                    <span>Preview PDF</span>
                  </button>

                  {/* Action 1: Print PDF (Recommended) */}
                  <button
                    onClick={handleNativePrint}
                    disabled={isGenerating || !source.trim()}
                    className={`w-full border-4 border-[var(--border-main)] py-3.5 px-4 text-base font-black uppercase shadow-[6px_6px_0_0_var(--border-main)] transition-[transform,box-shadow,background-color] ${
                      isGenerating || !source.trim()
                        ? "bg-gray-400 text-gray-700 cursor-not-allowed translate-x-[2px] translate-y-[2px] shadow-[4px_4px_0_0_var(--border-main)]"
                        : "bg-[var(--accent)] text-black hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[4px_4px_0_0_var(--border-main)]"
                    }`}
                    id="print-pdf-btn"
                  >
                    {isGenerating ? (
                      <span className="flex items-center justify-center gap-2">
                        <span className="inline-block h-5 w-5 animate-spin border-4 border-black border-t-transparent" />
                        {statusMsg || "Processing…"}
                      </span>
                    ) : (
                      <div className="flex flex-col items-center">
                        <span className="inline-flex items-center gap-2">
                          <ToolIcon name="Printer" size={18} />
                          <span>Print PDF (Recommended)</span>
                        </span>
                        <span className="text-[10px] font-bold opacity-80 normal-case tracking-normal">Vector text · Native Save as PDF</span>
                      </div>
                    )}
                  </button>

                  {/* Action 2: 1-click Download */}
                  <button
                    onClick={handleGeneratePdf}
                    disabled={isGenerating || !source.trim()}
                    className={`w-full border-4 border-[var(--border-main)] py-3 px-4 text-sm font-black uppercase shadow-[4px_4px_0_0_var(--border-main)] transition-[transform,box-shadow,background-color] ${
                      isGenerating || !source.trim()
                        ? "bg-gray-400 text-gray-700 cursor-not-allowed translate-x-[2px] translate-y-[2px] shadow-[2px_2px_0_0_var(--border-main)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_var(--border-main)]"
                    }`}
                    id="download-pdf-btn"
                  >
                    <div className="flex flex-col items-center">
                      <span className="inline-flex items-center gap-1.5">
                        <ToolIcon name="Download" size={15} />
                        <span>Download PDF</span>
                      </span>
                      <span className="text-[10px] font-bold opacity-70 normal-case tracking-normal text-[var(--text-soft)]">1-Click File · Embedded Text</span>
                    </div>
                  </button>
                </div>

                {error && (
                  <div className="border-l-8 border-red-500 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-red-700 dark:text-red-400 text-xs font-black uppercase flex items-center gap-1.5">
                    <ToolIcon name="X" size={14} />
                    <span>{error}</span>
                  </div>
                )}

                {/* Paper size */}
                <div className="pt-2 border-t-4 border-[var(--border-main)]">
                  <p className="text-xs font-black uppercase tracking-widest mb-3 text-[var(--text-soft)]">Paper Size</p>
                  <div className="flex flex-col gap-2">
                    {(Object.entries(PAPER_SIZES) as [PaperSize, typeof PAPER_SIZES[PaperSize]][]).map(([key, val]) => (
                      <label
                        key={key}
                        className={`flex items-center gap-3 cursor-pointer border-4 border-[var(--border-main)] px-3 py-2 transition-colors ${
                          paperSize === key
                            ? "bg-[var(--accent)] text-black shadow-[3px_3px_0_0_var(--border-main)]"
                            : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                        }`}
                      >
                        <input
                          type="radio"
                          name="paper-size"
                          value={key}
                          checked={paperSize === key}
                          onChange={() => setPaperSize(key)}
                          className="hidden"
                        />
                        <span className="text-sm font-black uppercase tracking-wide">{val.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Theme */}
                <div>
                  <p className="text-xs font-black uppercase tracking-widest mb-3 text-[var(--text-soft)]">Document Theme</p>
                  <div className="flex flex-col gap-2">
                    {(["minimal", "academic", "report", "nature", "dark"] as Theme[]).map((t) => (
                      <label
                        key={t}
                        className={`flex items-center gap-3 cursor-pointer border-4 border-[var(--border-main)] px-3 py-2 transition-colors ${
                          theme === t
                            ? "bg-[var(--accent)] text-black shadow-[3px_3px_0_0_var(--border-main)]"
                            : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                        }`}
                      >
                        <input
                          type="radio"
                          name="theme"
                          value={t}
                          checked={theme === t}
                          onChange={() => setTheme(t)}
                          className="hidden"
                        />
                        <ToolIcon name={THEME_META[t].icon} size={16} className="shrink-0" />
                        <div>
                          <p className="text-sm font-black uppercase tracking-wide">{t}</p>
                          <p className="text-[10px] font-bold opacity-70">{THEME_META[t].desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ---- Preview Modal ---- */}
          {showPreview && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
              onClick={(e) => { if (e.target === e.currentTarget) setShowPreview(false); }}
            >
              <div className="relative w-full max-w-4xl h-[85vh] flex flex-col neo-panel bg-[var(--bg-panel)] overflow-hidden">
                {/* Modal header */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b-4 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                  <div className="flex items-center gap-3">
                    <h3 className="text-base font-black uppercase tracking-widest">PDF Preview</h3>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[var(--text-soft)]">
                      <ToolIcon name={THEME_META[theme].icon} size={13} />
                      <span>{theme} · {PAPER_SIZES[paperSize].label}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleNativePrint}
                      disabled={isGenerating}
                      className="neo-button px-3.5 py-1.5 text-xs font-black uppercase tracking-widest bg-[var(--accent)] text-black border-4 border-[var(--border-main)] shadow-[3px_3px_0_0_var(--border-main)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_0_var(--border-main)] transition-[transform,box-shadow] inline-flex items-center gap-1.5"
                      id="preview-print-btn"
                      title="Print to Vector PDF"
                    >
                      <ToolIcon name="Printer" size={13} />
                      <span>Print PDF (Recommended)</span>
                    </button>
                    <button
                      onClick={handleGeneratePdf}
                      disabled={isGenerating}
                      className="neo-button neo-button-theme px-3.5 py-1.5 text-xs font-black uppercase tracking-widest inline-flex items-center gap-1.5"
                      id="preview-download-btn"
                      title="Direct Download with Text Layer"
                    >
                      <ToolIcon name="Download" size={13} />
                      <span>Download PDF</span>
                    </button>
                    <button
                      onClick={() => setShowPreview(false)}
                      className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest ml-1 inline-flex items-center gap-1"
                      id="preview-close-btn"
                    >
                      <ToolIcon name="X" size={13} />
                      <span>Close</span>
                    </button>
                  </div>
                </div>
                {/* iframe preview */}
                <iframe
                  ref={previewIframeRef}
                  srcDoc={previewHtml}
                  className="flex-1 w-full border-0"
                  title="PDF Preview"
                  sandbox="allow-same-origin"
                />
              </div>
            </div>
          )}
      </div>
    </ToolPageShell>
  );
}
