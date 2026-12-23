"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { formatFileSize } from "@/lib/formatters";
import {
  CopyButton,
  PanelHeader,
  useCopyFeedback,
} from "@/components/developer/_shared/DeveloperUI";
import {
  MAGIC_SIGNATURES,
  bytesToHexRow,
  createSamplePngFile,
  detectMagicSignature,
  type DetectionResult,
} from "./magicBytes";

const HOW_IT_WORKS = [
  "Drop any local file (even multi-gigabyte archives or disk images) or click Try sample to load a real PNG header binary.",
  "Magic bytes in the header are matched against 44 binary file signatures (PDF, PNG, JPEG, WebP, AVIF, HEIC, ZIP/Office/APK, WASM, ELF, Mach-O, PE, SQLite, MP4, WebM, audio, fonts) and flagged if the filename extension disagrees.",
  "Page through raw Hex + ASCII rows using Blob.slice() — only 256 or 512 bytes are loaded into memory per page, preventing out-of-memory crashes.",
  "Search for hex byte sequences (e.g. 49 48 44 52) or ASCII text (e.g. IHDR) and optionally compare two files byte-for-byte.",
];

const FAQS = [
  {
    question: "Can this safely inspect multi-gigabyte files?",
    answer:
      "Yes. Only the header (first 512 bytes) and the active page (256 or 512 bytes) are read via Blob.slice(), so the full file is never loaded into RAM.",
  },
  {
    question: "What does an extension mismatch warning mean?",
    answer:
      "It means the file's real magic-byte signature does not match its filename extension (for example, an executable renamed to .pdf or a WebP image saved as .jpg).",
  },
  {
    question: "How does the byte-for-byte file comparison work?",
    answer:
      "It reads both files in 64 KB chunks using Blob.slice() to report whether they are identical, total differing bytes in the overlapping region, and the exact offset of the first difference.",
  },
];

interface CompareSummary {
  fileAName: string;
  fileBName: string;
  sizeA: number;
  sizeB: number;
  identical: boolean;
  firstDiffOffset: number | null;
  diffCount: number;
  truncated: boolean;
}

function FileHexInspectorInner() {
  const [file, setFile] = useState<File | null>(() => createSamplePngFile());
  const [pageSize, setPageSize] = useState<256 | 512>(256);
  const [page, setPage] = useState(0);
  const [headerBytes, setHeaderBytes] = useState<Uint8Array>(new Uint8Array());
  const [pageBytes, setPageBytes] = useState<Uint8Array>(new Uint8Array());
  const [dragActive, setDragActive] = useState(false);

  // Search state
  const [searchMode, setSearchMode] = useState<"hex" | "ascii">("ascii");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<string>("");
  const [searching, setSearching] = useState(false);

  // Compare state
  const [compareFile, setCompareFile] = useState<File | null>(null);
  const [compareSummary, setCompareSummary] = useState<CompareSummary | null>(null);
  const [comparing, setComparing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const compareInputRef = useRef<HTMLInputElement>(null);
  const { copiedKey, copy } = useCopyFeedback();

  const loadFiles = useCallback((files: File[]) => {
    const next = files[0];
    if (!next) return;
    setFile(next);
    setPage(0);
    setSearchResult("");
    setCompareSummary(null);
  }, []);

  useHandoffFiles((handoff) => {
    loadFiles(handoff);
  });

  // Read header bytes for magic signature detection
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    file
      .slice(0, 512)
      .arrayBuffer()
      .then((buf) => {
        if (!cancelled) setHeaderBytes(new Uint8Array(buf));
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  // Read active page bytes via Blob.slice
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    const start = page * pageSize;
    const end = Math.min(file.size, start + pageSize);
    file
      .slice(start, end)
      .arrayBuffer()
      .then((buf) => {
        if (!cancelled) setPageBytes(new Uint8Array(buf));
      });
    return () => {
      cancelled = true;
    };
  }, [file, page, pageSize]);

  const detection: DetectionResult | null = useMemo(() => {
    if (!file || headerBytes.length === 0) return null;
    return detectMagicSignature(headerBytes, file.name);
  }, [file, headerBytes]);

  const totalPages = file ? Math.max(1, Math.ceil(file.size / pageSize)) : 1;
  const pageStartOffset = page * pageSize;

  const rows = useMemo(() => {
    const result = [];
    for (let i = 0; i < pageBytes.length; i += 16) {
      result.push(bytesToHexRow(pageBytes.slice(i, i + 16), pageStartOffset + i, 16));
    }
    return result;
  }, [pageBytes, pageStartOffset]);

  const hexDumpText = useMemo(
    () => rows.map((r) => `${r.offsetHex}  ${r.hexCols.join(" ")}  |${r.ascii}|`).join("\n"),
    [rows]
  );

  const runSearch = useCallback(async () => {
    if (!file || !searchQuery.trim()) return;
    let needle: Uint8Array;
    if (searchMode === "hex") {
      const tokens = searchQuery.trim().replace(/[^0-9a-fA-F]/g, "");
      if (tokens.length === 0 || tokens.length % 2 !== 0) {
        setSearchResult("Enter an even number of hex digits (e.g. 89 50 4E 47).");
        return;
      }
      needle = new Uint8Array(tokens.length / 2);
      for (let i = 0; i < needle.length; i++) {
        needle[i] = parseInt(tokens.slice(i * 2, i * 2 + 2), 16);
      }
    } else {
      needle = new TextEncoder().encode(searchQuery);
    }

    setSearching(true);
    setSearchResult("Searching...");
    try {
      const maxScan = Math.min(file.size, 32 * 1024 * 1024); // cap scan at 32 MB for speed
      const chunkSize = 256 * 1024;
      const overlap = Math.max(0, needle.length - 1);
      let foundAt = -1;

      for (let offset = 0; offset < maxScan; offset += chunkSize - overlap) {
        const end = Math.min(maxScan, offset + chunkSize);
        const buf = new Uint8Array(await file.slice(offset, end).arrayBuffer());
        for (let i = 0; i <= buf.length - needle.length; i++) {
          let match = true;
          for (let j = 0; j < needle.length; j++) {
            if (buf[i + j] !== needle[j]) {
              match = false;
              break;
            }
          }
          if (match) {
            foundAt = offset + i;
            break;
          }
        }
        if (foundAt !== -1) break;
        if (end >= maxScan) break;
      }

      if (foundAt !== -1) {
        setPage(Math.floor(foundAt / pageSize));
        setSearchResult(
          `Found at offset 0x${foundAt.toString(16).toUpperCase().padStart(8, "0")} (${foundAt} bytes)`
        );
      } else {
        setSearchResult(
          `Not found${file.size > maxScan ? " within first 32 MB" : ""}.`
        );
      }
    } finally {
      setSearching(false);
    }
  }, [file, searchQuery, searchMode, pageSize]);

  const runCompare = useCallback(
    async (other: File) => {
      if (!file) return;
      setCompareFile(other);
      setComparing(true);
      try {
        const maxBytes = Math.min(Math.max(file.size, other.size), 64 * 1024 * 1024);
        const overlapLen = Math.min(file.size, other.size, maxBytes);
        const chunkSize = 64 * 1024;
        let firstDiffOffset: number | null = null;
        let diffCount = 0;

        for (let offset = 0; offset < overlapLen; offset += chunkSize) {
          const end = Math.min(overlapLen, offset + chunkSize);
          const [bufA, bufB] = await Promise.all([
            file.slice(offset, end).arrayBuffer(),
            other.slice(offset, end).arrayBuffer(),
          ]);
          const a = new Uint8Array(bufA);
          const b = new Uint8Array(bufB);
          for (let i = 0; i < a.length; i++) {
            if (a[i] !== b[i]) {
              if (firstDiffOffset === null) firstDiffOffset = offset + i;
              diffCount++;
            }
          }
        }
        if (firstDiffOffset === null && file.size !== other.size) {
          firstDiffOffset = Math.min(file.size, other.size);
        }
        setCompareSummary({
          fileAName: file.name,
          fileBName: other.name,
          sizeA: file.size,
          sizeB: other.size,
          identical: file.size === other.size && diffCount === 0,
          firstDiffOffset,
          diffCount: diffCount + Math.abs(Math.min(file.size, maxBytes) - Math.min(other.size, maxBytes)),
          truncated: Math.max(file.size, other.size) > maxBytes,
        });
      } finally {
        setComparing(false);
      }
    },
    [file]
  );

  const mcpTools = useMemo(
    () => [
      createAgentFileLoadTool(async (files) => loadFiles(files), {
        description: "Load a binary or text file into the Hex & Magic-Byte Inspector.",
      }),
      {
        name: "detect_file_magic_bytes",
        description: "Inspect the currently loaded file's detected magic-byte format and mismatch status.",
        execute: () => {
          if (!file || !detection) return "No file loaded.";
          return JSON.stringify({
            filename: file.name,
            size: file.size,
            detected: detection.matched?.label ?? (detection.isTextLikely ? "Plain text" : "Unknown binary"),
            mime: detection.matched?.mime ?? "application/octet-stream",
            mismatch: detection.mismatch,
            headerHex: Array.from(headerBytes.slice(0, 16))
              .map((b) => b.toString(16).toUpperCase().padStart(2, "0"))
              .join(" "),
          });
        },
      },
    ],
    [loadFiles, file, detection, headerBytes]
  );
  useWebMCP(mcpTools);

  const statusText = file
    ? `${file.name} · ${formatFileSize(file.size)} · ${
        detection?.matched?.label ?? (detection?.isTextLikely ? "Plain text" : "Unknown binary")
      } · Page ${page + 1}/${totalPages}`
    : "Drop a file to inspect magic bytes and raw hex";

  return (
    <ToolPageShell
      toolId="file-hex-inspector"
      statusText={statusText}
      toolState={detection?.mismatch ? "error" : file ? "ready" : "idle"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
      actions={
        <>
          <button
            type="button"
            onClick={() => loadFiles([createSamplePngFile()])}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-3 text-xs font-bold text-[var(--color-accent-ink)]"
          >
            <ToolIcon name="Sparkles" size={14} />
            <span>Try sample</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)]"
          >
            <ToolIcon name="Upload" size={14} />
            <span>Open file</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) loadFiles(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
        </>
      }
    >
      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files.length > 0) loadFiles(Array.from(e.dataTransfer.files));
        }}
        data-drag-active={dragActive}
        className="neo-dropzone flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
      >
        <div className="flex items-center gap-3 font-semibold">
          <UploadIconButton
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            ariaLabel="Open file to inspect"
          />
          <span>
            Drop any file to inspect magic bytes ({MAGIC_SIGNATURES.length} signatures) — streamed via{" "}
            <code className="font-mono">Blob.slice()</code>
          </span>
        </div>
        {file && (
          <span className="font-mono font-bold tabular-nums">
            {file.name} ({formatFileSize(file.size)})
          </span>
        )}
      </div>

      {/* Detection Card */}
      {file && detection && (
        <div
          className={`neo-panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-4 ${
            detection.mismatch ? "border-rose-600 bg-rose-50 dark:bg-rose-950/40" : ""
          }`}
        >
          <div>
            <div className="text-[11px] font-bold text-[var(--text-soft)]">Real format (magic bytes)</div>
            <div className="mt-1 text-sm font-black">
              {detection.matched?.label ?? (detection.isTextLikely ? "Plain text / ASCII" : "Unknown binary format")}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold text-[var(--text-soft)]">Detected MIME / Category</div>
            <div className="mt-1 font-mono text-xs font-bold">
              {detection.matched ? `${detection.matched.mime} (${detection.matched.category})` : "application/octet-stream"}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold text-[var(--text-soft)]">Extension check</div>
            <div className="mt-1 text-xs font-bold">
              {detection.mismatch ? (
                <span className="inline-flex items-center gap-1 border-2 border-rose-700 bg-rose-600 px-2 py-0.5 text-white">
                  Mismatch: .{detection.extension}
                </span>
              ) : detection.matched ? (
                <span className="inline-flex items-center gap-1 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2 py-0.5 text-[var(--color-accent-ink)]">
                  Matches .{detection.extension || "bin"}
                </span>
              ) : (
                <span className="text-[var(--text-soft)]">No binary signature matched</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-bold text-[var(--text-soft)]">First 8 bytes (hex)</div>
            <code className="mt-1 block font-mono text-xs font-bold tabular-nums">
              {Array.from(headerBytes.slice(0, 8))
                .map((b) => b.toString(16).toUpperCase().padStart(2, "0"))
                .join(" ")}
            </code>
          </div>
        </div>
      )}

      {/* Search & Compare toolbar */}
      {file && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
            className="neo-panel flex flex-wrap items-center gap-2 p-3"
          >
            <select
              aria-label="Search mode"
              value={searchMode}
              onChange={(e) => setSearchMode(e.target.value as "hex" | "ascii")}
              className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1.5 text-xs font-bold"
            >
              <option value="ascii">ASCII</option>
              <option value="hex">Hex</option>
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={searchMode === "hex" ? "49 48 44 52" : "IHDR"}
              className="min-w-[10rem] flex-1 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs"
            />
            <button
              type="submit"
              disabled={searching}
              className="neo-button bg-[var(--color-accent)] px-3 py-1.5 text-xs font-bold text-[var(--color-accent-ink)]"
            >
              {searching ? "Scanning..." : "Find offset"}
            </button>
            {searchResult && (
              <span className="w-full font-mono text-[11px] font-semibold text-[var(--text-soft)]">
                {searchResult}
              </span>
            )}
          </form>

          <div className="neo-panel flex flex-wrap items-center justify-between gap-2 p-3">
            <div className="text-xs font-bold">
              Byte-for-byte compare
              {compareFile && (
                <span className="ml-2 font-mono font-medium text-[var(--text-soft)]">
                  vs {compareFile.name}
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={comparing}
              onClick={() => compareInputRef.current?.click()}
              className="neo-button bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-bold"
            >
              {comparing ? "Comparing..." : "Pick 2nd file"}
            </button>
            <input
              ref={compareInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) void runCompare(e.target.files[0]);
                e.target.value = "";
              }}
            />
            {compareSummary && (
              <div className="w-full border-t border-black/15 pt-2 font-mono text-[11px] font-semibold tabular-nums">
                {compareSummary.identical ? (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    IDENTICAL — {compareSummary.sizeA.toLocaleString()} bytes matched exactly.
                  </span>
                ) : (
                  <span className="text-rose-700 dark:text-rose-300">
                    DIFFERENT — {compareSummary.diffCount.toLocaleString()} differing byte(s); first diff at{" "}
                    0x{(compareSummary.firstDiffOffset ?? 0).toString(16).toUpperCase().padStart(8, "0")}.
                    {compareSummary.truncated ? " (Scanned first 64 MB)" : ""}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Hex + ASCII Paginated Viewer */}
      {file && (
        <div className="neo-panel overflow-hidden">
          <PanelHeader
            title="Hex + ASCII dump"
            subtitle={`Bytes 0x${pageStartOffset.toString(16).toUpperCase().padStart(8, "0")}–0x${Math.max(
              0,
              pageStartOffset + pageBytes.length - 1
            )
              .toString(16)
              .toUpperCase()
              .padStart(8, "0")}`}
            actions={
              <>
                <select
                  aria-label="Bytes per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value) as 256 | 512);
                    setPage(0);
                  }}
                  className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-bold tabular-nums"
                >
                  <option value={256}>256 B / page</option>
                  <option value={512}>512 B / page</option>
                </select>
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="neo-button bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold"
                >
                  Prev
                </button>
                <span className="font-mono text-xs font-bold tabular-nums">
                  {page + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="neo-button bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-bold"
                >
                  Next
                </button>
                <CopyButton text={hexDumpText} copiedKey={copiedKey} onCopy={copy} feedbackKey="hex" />
              </>
            }
          />
          <div className="overflow-x-auto bg-[var(--bg-panel)] p-4">
            <table className="w-full border-collapse font-mono text-xs tabular-nums">
              <thead>
                <tr className="border-b-2 border-[var(--border-main)] text-[var(--text-soft)]">
                  <th className="pb-2 pr-4 text-left font-bold">Offset</th>
                  <th className="pb-2 pr-4 text-left font-bold">00 01 02 03 04 05 06 07  08 09 0A 0B 0C 0D 0E 0F</th>
                  <th className="pb-2 text-left font-bold">ASCII</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {rows.map((r) => (
                  <tr key={r.offsetHex} className="hover:bg-[var(--color-accent)]/25">
                    <td className="py-0.5 pr-4 font-bold text-[var(--text-soft)]">{r.offsetHex}</td>
                    <td className="whitespace-pre py-0.5 pr-4">
                      {r.hexCols.slice(0, 8).join(" ")}  {r.hexCols.slice(8).join(" ")}
                    </td>
                    <td className="whitespace-pre py-0.5 font-semibold">{r.ascii}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}

export default function FileHexInspectorClient() {
  return (
    <Suspense fallback={<div className="p-8 text-sm font-semibold">Loading Hex Inspector...</div>}>
      <FileHexInspectorInner />
    </Suspense>
  );
}
