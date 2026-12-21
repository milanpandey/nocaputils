"use client";

import { useRef, useState } from "react";
import ToolIcon from "@/components/ui/ToolIcon";

interface ImageDropzoneProps {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  label?: string;
  hint?: string;
  sampleLabel?: string;
  onTrySample?: () => void;
  compact?: boolean;
  id?: string;
}

export const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: "#ffffff",
  backgroundImage:
    "linear-gradient(45deg, #d8d5cc 25%, transparent 25%), linear-gradient(-45deg, #d8d5cc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #d8d5cc 75%), linear-gradient(-45deg, transparent 75%, #d8d5cc 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
};

export default function ImageDropzone({
  onFiles,
  accept = "image/*",
  multiple = false,
  label = "Drop image here or click to browse",
  hint = "Paste with Cmd/Ctrl+V · 100% local in browser",
  sampleLabel = "Try sample",
  onTrySample,
  compact = false,
  id = "image-file-input",
}: ImageDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFileList = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const arr = Array.from(list);
    onFiles(multiple ? arr : [arr[0]]);
  };

  return (
    <div
      data-drag-active={dragActive ? "true" : "false"}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        handleFileList(e.dataTransfer.files);
      }}
      className={`neo-dropzone flex flex-col items-center justify-center gap-3 text-center ${
        compact ? "px-4 py-5" : "px-6 py-10"
      }`}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          handleFileList(e.target.files);
          e.target.value = "";
        }}
        className="sr-only"
      />
      <div className="flex h-12 w-12 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)]">
        <ToolIcon name="Upload" size={22} />
      </div>
      <div>
        <p className="text-sm font-bold text-[var(--text-main)] sm:text-base">{label}</p>
        <p className="mt-1 text-xs font-medium text-[var(--text-soft)]">{hint}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="neo-button inline-flex h-10 items-center gap-2 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
        >
          <ToolIcon name="FileImage" size={15} />
          <span>{multiple ? "Select images" : "Select image"}</span>
        </button>
        {onTrySample && (
          <button
            type="button"
            onClick={onTrySample}
            className="neo-button inline-flex h-10 items-center gap-2 bg-[var(--bg-panel)] px-4 text-xs font-bold text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
          >
            <ToolIcon name="Sparkles" size={15} />
            <span>{sampleLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
