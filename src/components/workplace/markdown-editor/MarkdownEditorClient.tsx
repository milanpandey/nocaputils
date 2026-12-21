"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { triggerBlobDownload } from "@/lib/download";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon, { type IconName } from "@/components/ui/ToolIcon";

const HOW_IT_WORKS = [
  "Write or paste Markdown in the left editor pane, or import an existing .md / .markdown file from your computer.",
  "Use the toolbar shortcuts to wrap selected text in bold, italic, headings, inline code, code blocks, links, lists, or blockquotes.",
  "Switch between Editor, Split, and Preview modes to inspect the sanitized HTML rendering live as you type.",
  "Copy raw Markdown or compiled HTML to your clipboard, or export directly as .md or .html.",
];

const FAQS = [
  {
    question: "Is my Markdown document sent to a server for rendering?",
    answer:
      "No. Parsing runs locally via marked and the rendered HTML is sanitized with DOMPurify inside your browser before display.",
  },
  {
    question: "Does the editor support GitHub-Flavored Markdown tables and code blocks?",
    answer:
      "Yes. Tables, fenced code blocks, blockquotes, lists, dividers, and inline formatting render live in the preview pane.",
  },
  {
    question: "Does the Tab key insert indentation instead of leaving the editor?",
    answer:
      "Yes. Pressing Tab inserts two spaces at the cursor position so you can indent nested lists and code snippets smoothly.",
  },
];

const INITIAL_MD = `# Hello, Markdown!

Write on the **left**, see the result on the **right**.

## Features
- Live preview as you type
- Toolbar shortcuts for common formatting
- Import **.md** files, export as Markdown or HTML
- Word count, reading time, and line count in the footer

## Code Example
\`\`\`js
const greet = (name) => \`Hello, \${name}!\`;
console.log(greet("World"));
\`\`\`

## Table
| Column A | Column B | Column C |
|----------|----------|----------|
| Row 1    | Data     | More     |
| Row 2    | Data     | More     |

> **Tip:** Use the toolbar buttons above to apply formatting, or type Markdown directly.
`;

type FormatAction = {
  label: string;
  icon?: IconName;
  title: string;
  before: string;
  after: string;
  placeholder?: string;
};

const FORMAT_ACTIONS: FormatAction[] = [
  { label: "B",   title: "Bold",        before: "**", after: "**",  placeholder: "bold text"  },
  { label: "I",   title: "Italic",      before: "_",  after: "_",   placeholder: "italic text" },
  { label: "H1",  title: "Heading 1",   before: "# ", after: "",    placeholder: "Heading"    },
  { label: "H2",  title: "Heading 2",   before: "## ", after: "",   placeholder: "Heading"    },
  { label: "H3",  title: "Heading 3",   before: "### ", after: "",  placeholder: "Heading"    },
  { label: "`",   title: "Inline Code", before: "`",  after: "`",   placeholder: "code"       },
  { label: "```", title: "Code Block",  before: "```\n", after: "\n```", placeholder: "code block" },
  { label: "—",   title: "Divider",     before: "\n---\n", after: "", placeholder: "" },
  { label: "Link", icon: "Link2", title: "Link", before: "[", after: "](url)", placeholder: "link text" },
  { label: "•",   title: "List item",   before: "- ", after: "",    placeholder: "item"       },
  { label: ">",   title: "Blockquote",  before: "> ", after: "",    placeholder: "quote"      },
];

function countWords(text: string) {
  return text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
}
function readingTime(words: number) {
  return Math.max(1, Math.round(words / 200));
}

export default function MarkdownEditorClient() {
  const [source, setSource] = useState(INITIAL_MD);
  const [html, setHtml] = useState("");
  const [viewMode, setViewMode] = useState<"split" | "editor" | "preview">("split");
  const [copied, setCopied] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Render sanitized markdown HTML whenever source changes (debounced 150ms)
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      const { marked } = await import("marked");
      const result = sanitizeHtml(await marked(source));
      if (active) setHtml(result);
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [source]);

  // Apply toolbar format
  const applyFormat = useCallback((action: FormatAction) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = source.slice(start, end) || action.placeholder || "";
    const newText =
      source.slice(0, start) +
      action.before + selected + action.after +
      source.slice(end);
    setSource(newText);
    // Restore focus + selection
    requestAnimationFrame(() => {
      ta.focus();
      const newCursor = start + action.before.length + selected.length + action.after.length;
      ta.setSelectionRange(newCursor, newCursor);
    });
  }, [source]);

  // Tab key support
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const ta = e.currentTarget;
      const s = ta.selectionStart;
      const updated = source.slice(0, s) + "  " + source.slice(s);
      setSource(updated);
      requestAnimationFrame(() => ta.setSelectionRange(s + 2, s + 2));
    }
  };

  useHandoffFiles((files) => {
    const f = files[0];
    if (!f) return;
    void f.text().then((text) => setSource(text));
  });

  // Import .md file
  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setSource(reader.result as string);
    reader.readAsText(f);
    e.target.value = "";
  };

  // Export .md
  const handleExportMd = () => {
    const blob = new Blob([source], { type: "text/markdown" });
    triggerBlobDownload(blob, "document.md");
  };

  // Export .html
  const handleExportHtml = () => {
    const full = `<!DOCTYPE html>\n<html>\n<head><meta charset="utf-8"><title>Document</title></head>\n<body>\n${html}\n</body>\n</html>`;
    const blob = new Blob([full], { type: "text/html" });
    triggerBlobDownload(blob, "document.html");
  };

  const handleCopyMd = async () => {
    await navigator.clipboard.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyHtml = async () => {
    await navigator.clipboard.writeText(html);
    setCopiedHtml(true);
    setTimeout(() => setCopiedHtml(false), 2000);
  };

  const words = countWords(source);
  const lines = source.split("\n").length;
  const mins = readingTime(words);

  const statusText = `${words.toLocaleString()} words · ${lines.toLocaleString()} lines · ~${mins} min read · ${viewMode} view`;

  return (
    <ToolPageShell
      toolId="markdown-editor"
      title="Markdown Editor"
      subtitle="Write, preview, and export Markdown in a live split-pane editor with toolbar shortcuts and sanitized HTML preview — fully offline."
      statusText={statusText}
      toolState={source.trim() ? "ready" : "idle"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <div className="flex flex-wrap gap-2 items-center">
          <span className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold tabular-nums">
            <ToolIcon name="FileText" size={14} />
            <span>{words.toLocaleString()} words</span>
          </span>
          <span className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold tabular-nums">
            <span>{lines.toLocaleString()} lines</span>
          </span>
          <span className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold tabular-nums">
            <ToolIcon name="Clock" size={14} />
            <span>~{mins} min</span>
          </span>
        </div>
      }
    >
      <div className="flex flex-1 flex-col">
        {/* Toolbar */}
        <div className="mb-4 neo-panel bg-[var(--bg-panel)] flex flex-wrap items-center gap-2 px-4 py-3">
          {/* Format buttons */}
          <div className="flex flex-wrap gap-1">
            {FORMAT_ACTIONS.map((a) => (
              <button
                key={a.title}
                title={a.title}
                aria-label={a.title}
                onClick={() => applyFormat(a)}
                className="neo-button neo-button-theme px-3 py-1 text-sm font-mono font-black inline-flex items-center justify-center"
                id={`md-fmt-${a.title.toLowerCase().replace(/\s/g, "-")}`}
              >
                {a.icon ? <ToolIcon name={a.icon} size={14} /> : a.label}
              </button>
            ))}
          </div>

          <div className="h-8 w-[4px] bg-[var(--border-main)] mx-2" />

          {/* File actions */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest"
            id="md-import-btn"
          >
            Import .md
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,text/markdown"
            className="hidden"
            onChange={handleImport}
          />
          <button onClick={handleExportMd} className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest" id="md-export-md-btn">
            Export .md
          </button>
          <button onClick={handleExportHtml} className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest" id="md-export-html-btn">
            Export .html
          </button>
          <button onClick={handleCopyMd} className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest inline-flex items-center gap-1" id="md-copy-md-btn">
            {copied ? (
              <>
                <ToolIcon name="Check" size={13} />
                <span>Copied!</span>
              </>
            ) : (
              "Copy MD"
            )}
          </button>
          <button onClick={handleCopyHtml} className="neo-button neo-button-theme px-3 py-1.5 text-xs font-black uppercase tracking-widest inline-flex items-center gap-1" id="md-copy-html-btn">
            {copiedHtml ? (
              <>
                <ToolIcon name="Check" size={13} />
                <span>Copied!</span>
              </>
            ) : (
              "Copy HTML"
            )}
          </button>

          {/* View mode */}
          <div className="ml-auto flex border-4 border-[var(--border-main)] overflow-hidden shadow-[4px_4px_0_0_var(--border-main)]">
            {(["editor", "split", "preview"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`px-4 py-1.5 text-xs font-black uppercase tracking-widest transition-colors border-r-4 border-[var(--border-main)] last:border-r-0 ${
                  viewMode === m
                    ? "bg-[var(--accent)] text-black"
                    : "bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)]"
                }`}
                id={`md-view-${m}`}
              >
                {m === "split" ? "Split" : m === "editor" ? "Editor" : "Preview"}
              </button>
            ))}
          </div>
        </div>

        {/* Editor / Preview panes */}
        <div
          className={`flex-1 grid gap-4 ${viewMode === "split" ? "md:grid-cols-2" : "grid-cols-1"}`}
          style={{ minHeight: "calc(100vh - 380px)" }}
        >
          {(viewMode === "editor" || viewMode === "split") && (
            <div className="flex flex-col neo-panel overflow-hidden">
              <div className="px-4 py-2 text-xs font-black uppercase tracking-widest text-[var(--text-soft)] border-b-4 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                Editor
              </div>
              <textarea
                ref={textareaRef}
                id="markdown-textarea"
                className="flex-1 resize-none p-4 font-mono text-sm bg-transparent text-[var(--text-main)] outline-none leading-relaxed"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                onKeyDown={handleKeyDown}
                spellCheck={false}
                style={{ minHeight: "500px" }}
              />
            </div>
          )}

          {(viewMode === "preview" || viewMode === "split") && (
            <div className="flex flex-col neo-panel overflow-hidden">
              <div className="px-4 py-2 text-xs font-black uppercase tracking-widest text-[var(--text-soft)] border-b-4 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                Preview
              </div>
              <div
                className="flex-1 overflow-auto p-5 md-preview"
                style={{ minHeight: "500px" }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
          )}
        </div>
      </div>
    </ToolPageShell>
  );
}
