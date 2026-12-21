"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ToolIcon from "@/components/ui/ToolIcon";
import { getToolsForFile, type FileFormatTag, type ToolEntry } from "@/lib/toolRegistry";
import { stageHandoffFiles } from "@/lib/fileHandoff";
import { formatFileSize } from "@/lib/formatters";
import { useMotion } from "@/lib/motion/useMotion";
import { gsap, MOTION } from "@/lib/motion/gsap";

function makeSamplePng(): File {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f2ef13";
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = "#111827";
    ctx.fillRect(36, 36, 568, 288);
    ctx.fillStyle = "#f5f3ed";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("nocaputils sample", 76, 170);
    ctx.font = "20px sans-serif";
    ctx.fillStyle = "#f2ef13";
    ctx.fillText("100% local in-browser image", 76, 212);
  }
  const dataUrl = canvas.toDataURL("image/png");
  const binary = atob(dataUrl.split(",")[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], "nocap-sample.png", { type: "image/png" });
}

function makeSampleJson(): File {
  const sample = JSON.stringify(
    {
      service: "nocaputils",
      localProcessing: true,
      uploads: 0,
      tools: [
        { name: "JSON Studio", engine: "js-yaml + DOMParser" },
        { name: "AES-256 Vault", engine: "Web Crypto API" },
      ],
    },
    null,
    2
  );
  return new File([sample], "sample-config.json", { type: "application/json" });
}

export default function UniversalDropzone() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);

  const [dragActive, setDragActive] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [detectedFormat, setDetectedFormat] = useState<FileFormatTag | null>(null);
  const [suggestedTools, setSuggestedTools] = useState<ToolEntry[]>([]);

  const handleFiles = useCallback((incoming: File[]) => {
    if (!incoming.length) return;
    setFiles(incoming);
    const { format, tools } = getToolsForFile(incoming[0].name, incoming[0].type);
    setDetectedFormat(format);
    setSuggestedTools(tools);
  }, []);

  // Global Cmd+V / Ctrl+V paste support on homepage (when not inside text fields)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || target?.isContentEditable) return;
      const pastedFiles = Array.from(e.clipboardData?.files ?? []);
      if (pastedFiles.length > 0) {
        e.preventDefault();
        handleFiles(pastedFiles);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFiles]);

  // Budgeted GSAP stagger when suggested tool actions appear
  useMotion(
    ({ reduce }) => {
      if (reduce || suggestedTools.length === 0) return;
      gsap.fromTo(
        "[data-dz-action]",
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: MOTION.short,
          ease: MOTION.out,
          stagger: { each: MOTION.stagger.rows, from: "start" },
          clearProps: "transform",
        }
      );
    },
    [suggestedTools],
    scopeRef
  );

  const openWithTool = (tool: ToolEntry) => {
    stageHandoffFiles(files);
    router.push(tool.href);
  };

  return (
    <div ref={scopeRef} className="w-full max-w-4xl">
      <div
        className="neo-dropzone p-6 md:p-8"
        data-drag-active={dragActive ? "true" : "false"}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handleFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFiles(Array.from(e.target.files));
          }}
          id="universal-dropzone-input"
          aria-label="Choose files to open locally"
        />

        {files.length === 0 ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="flex h-12 w-12 items-center justify-center border-[3px] border-[var(--border-main)] bg-[var(--color-accent)] text-[var(--color-accent-ink)]">
              <ToolIcon name="Upload" size={22} />
            </div>
            <div>
              <p className="text-lg font-extrabold tracking-[-0.02em] text-[var(--text-main)]">
                Drop any file, click to pick, or press Ctrl/⌘+V to paste
              </p>
              <p className="mt-1 text-sm text-[var(--text-soft)]">
                Images, PDFs, videos, audio, CSV, Excel, JSON, SVG, or ZIP archives are detected locally.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="neo-button bg-[var(--color-accent)] px-6 py-2.5 text-sm font-extrabold text-[var(--color-accent-ink)]"
                id="universal-dropzone-pick"
              >
                Choose file
              </button>
              <button
                type="button"
                onClick={() => handleFiles([makeSamplePng()])}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 py-2 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              >
                Try sample image
              </button>
              <button
                type="button"
                onClick={() => handleFiles([makeSampleJson()])}
                className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 py-2 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
              >
                Try sample JSON
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--border-main)] pb-4">
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold text-[var(--text-main)]">
                  {files.length === 1
                    ? files[0].name
                    : `${files.length} files selected (${files[0].name}...)`}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--text-soft)] tabular-nums">
                  Detected: {detectedFormat} · {formatFileSize(files.reduce((sum, f) => sum + f.size, 0))} · Ready in memory
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                >
                  Change file
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFiles([]);
                    setSuggestedTools([]);
                    setDetectedFormat(null);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                  aria-label="Clear selected files"
                >
                  Clear
                </button>
              </div>
            </div>

            <div>
              <p className="mb-3 text-xs font-bold text-[var(--text-soft)]">
                Open directly in a compatible local tool (file stays in memory):
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                {suggestedTools.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    data-dz-action=""
                    onClick={() => openWithTool(tool)}
                    className="flex items-center gap-2.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3.5 py-2.5 text-left text-sm font-bold text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                  >
                    <ToolIcon name={tool.icon} size={16} className="shrink-0" />
                    <span className="truncate">{tool.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
