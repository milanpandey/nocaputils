"use client";

import { useState, useCallback, useRef, useMemo } from "react";
import { useWebMCP } from "@/hooks/useWebMCP";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useTrackedObjectUrls } from "@/hooks/useTrackedObjectUrls";
import { formatFileSize } from "@/lib/formatters";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import JSZip from "jszip";

const HOW_IT_WORKS = [
  "Drop or select up to 10 files (PDFs, documents, spreadsheets, or images) to add them to the local archive queue.",
  "Set a custom output archive filename and pick STORE (no compression), DEFLATE Standard (Level 6), or MAX Compression (Level 9).",
  "Click Create & Download ZIP to package the files directly inside browser memory with zero server uploads.",
  "Review original vs. compressed size stats and download again with a renamed file if needed.",
];

const FAQS = [
  {
    question: "Are my files uploaded to a server when creating a ZIP?",
    answer:
      "No. File packaging and DEFLATE compression run entirely in your browser using JSZip. Zero bytes leave your device.",
  },
  {
    question: "Which compression level should I choose?",
    answer:
      "DEFLATE Standard (Level 6) gives the best balance of speed and size reduction for mixed documents. Use STORE for already-compressed media like JPEGs, MP4s, or ZIPs, and MAX (Level 9) for text-heavy bundles.",
  },
  {
    question: "Will the ZIP file open on Windows, macOS, and Linux?",
    answer:
      "Yes. It outputs a standard PKZIP-compatible archive that opens natively in File Explorer, macOS Finder, email clients, and command-line unzip tools.",
  },
];

export interface ArchiveFileItem {
  id: string;
  file: File;
  name: string;
  sizeFormatted: string;
  sizeBytes: number;
  type: string;
}

export default function ArchiveFilesClient() {
  const [fileItems, setFileItems] = useState<ArchiveFileItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [compressionPreset, setCompressionPreset] = useState<"STORE" | "DEFLATE_STD" | "DEFLATE_MAX">("DEFLATE_STD");
  const [customArchiveName, setCustomArchiveName] = useState<string>("Workplace_Archive");

  const [resultStats, setResultStats] = useState<{
    originalBytes: number;
    zippedBytes: number;
    downloadUrl: string;
    filename: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { createUrl, revokeUrl } = useTrackedObjectUrls();

  const handleFilesUpload = useCallback((files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    if (fileItems.length + fileArray.length > 10) {
      setError("Maximum batch limit is 10 files per archive.");
    }

    const availableSlots = 10 - fileItems.length;
    const filesToProcess = fileArray.slice(0, availableSlots);

    const newItems: ArchiveFileItem[] = filesToProcess.map(file => ({
      id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      name: file.name,
      sizeFormatted: formatFileSize(file.size),
      sizeBytes: file.size,
      type: file.type || "binary/file",
    }));

    setFileItems(prev => [...prev, ...newItems]);
    setError(null);
    revokeUrl("archive");
    setResultStats(null);
  }, [fileItems, revokeUrl]);

  useHandoffFiles((files) => {
    handleFilesUpload(files);
  });

  const removeItem = (id: string) => {
    setFileItems(prev => prev.filter(item => item.id !== id));
    revokeUrl("archive");
    setResultStats(null);
  };

  const totalInputBytes = fileItems.reduce((sum, item) => sum + item.sizeBytes, 0);

  const estimatedReductionPct = compressionPreset === "DEFLATE_MAX" ? 25 : compressionPreset === "DEFLATE_STD" ? 18 : 0;
  const estimatedArchiveBytes = Math.round(totalInputBytes * (1 - estimatedReductionPct / 100));

  const createZipArchive = useCallback(async () => {
    if (fileItems.length === 0) return;

    setIsProcessing(true);
    setError(null);
    setStatusMsg("Initializing ZIP Archiver Engine...");

    try {
      const zip = new JSZip();

      for (let i = 0; i < fileItems.length; i++) {
        const item = fileItems[i];
        setStatusMsg(`Adding file ${i + 1} of ${fileItems.length}: ${item.name}...`);
        const fileData = await item.file.arrayBuffer();
        zip.file(item.name, fileData);
      }

      setStatusMsg("Compressing files & packaging ZIP stream...");

      const compressionMethod = compressionPreset === "STORE" ? "STORE" : "DEFLATE";
      const compressionOptions = compressionPreset === "DEFLATE_MAX"
        ? { level: 9 }
        : compressionPreset === "DEFLATE_STD"
        ? { level: 6 }
        : undefined;

      const content = await zip.generateAsync(
        {
          type: "blob",
          compression: compressionMethod,
          compressionOptions,
        },
        (metadata) => {
          setStatusMsg(`Archiving progress: ${Math.round(metadata.percent)}%...`);
        }
      );

      revokeUrl("archive");
      const downloadUrl = createUrl("archive", content);
      const filename = `${customArchiveName.trim() || "Workplace_Archive"}.zip`;

      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename;
      link.click();

      setResultStats({
        originalBytes: totalInputBytes,
        zippedBytes: content.size,
        downloadUrl,
        filename,
      });

      setStatusMsg("");
    } catch (err: unknown) {
      console.error("ZIP Archive error:", err);
      setError("Failed to create ZIP archive. Please check file integrity.");
    } finally {
      setIsProcessing(false);
    }
  }, [fileItems, compressionPreset, customArchiveName, totalInputBytes, createUrl, revokeUrl]);

  // ── WebMCP Tool Registration ──────────────────────────────────────────────
  useWebMCP(useMemo(() => [
    {
      name: "add_file_by_content",
      description: "Add a file directly to the archive queue using raw text or base64-encoded content, without needing the native file picker dialog.",
      inputSchema: {
        type: "object" as const,
        properties: {
          filename: { type: "string", description: "Name of the file including extension (e.g. 'notes.txt', 'data.json', 'summary.csv')" },
          content: { type: "string", description: "The raw text or base64-encoded string content of the file" },
          is_base64: { type: "string", enum: ["true", "false"], description: "Set to 'true' if content is base64 encoded, 'false' if plain text. Default: 'false'." },
        },
        required: ["filename", "content"],
      },
      execute: (args: Record<string, unknown>) => {
        const filename = String(args.filename || "file.txt");
        const content = String(args.content || "");
        const isBase64 = args.is_base64 === "true";

        let blob: Blob;
        if (isBase64) {
          try {
            const byteCharacters = atob(content);
            const byteNumbers = new Uint8Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i++) {
              byteNumbers[i] = byteCharacters.charCodeAt(i);
            }
            blob = new Blob([byteNumbers]);
          } catch {
            return "Error: Invalid base64 content.";
          }
        } else {
          blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        }

        const file = new File([blob], filename, { type: blob.type });
        handleFilesUpload([file]);
        return `Added "${filename}" (${formatFileSize(file.size)}) directly to archive queue.`;
      },
    },
    {
      name: "configure_archive",
      description: "Set the archive name and compression level for the ZIP file.",
      inputSchema: {
        type: "object" as const,
        properties: {
          archive_name: { type: "string", description: "Name for the output ZIP file (without .zip extension)" },
          compression: { type: "string", enum: ["store", "standard", "maximum"], description: "Compression level: store (no compression), standard (balanced), or maximum (smallest size)" },
        },
      },
      execute: (args: Record<string, unknown>) => {
        if (typeof args.archive_name === "string") setCustomArchiveName(args.archive_name);
        if (args.compression === "store") setCompressionPreset("STORE");
        else if (args.compression === "standard") setCompressionPreset("DEFLATE_STD");
        else if (args.compression === "maximum") setCompressionPreset("DEFLATE_MAX");
        return `Archive configured: name="${args.archive_name ?? customArchiveName}", compression=${args.compression ?? compressionPreset}`;
      },
    },
    {
      name: "create_archive",
      description: `Create and download a ZIP archive from the ${fileItems.length} currently loaded file(s). Files can be added via add_file_by_content or user upload.`,
      inputSchema: { type: "object" as const },
      execute: async () => {
        if (fileItems.length === 0) return "Error: No files loaded. Add files first via add_file_by_content or user upload.";
        if (isProcessing) return "Error: Archive creation already in progress.";
        await createZipArchive();
        return `ZIP archive created with ${fileItems.length} file(s).`;
      },
    },
  ], [fileItems.length, isProcessing, customArchiveName, compressionPreset, createZipArchive, handleFilesUpload]));

  const toolState = error
    ? "error"
    : isProcessing
    ? "processing"
    : resultStats || fileItems.length > 0
    ? "ready"
    : "idle";

  const statusText = error
    ? error
    : isProcessing
    ? statusMsg || "Packaging ZIP archive..."
    : resultStats
    ? `ZIP ready: ${resultStats.filename} (${formatFileSize(resultStats.zippedBytes)})`
    : fileItems.length > 0
    ? `${fileItems.length}/10 files queued · Raw: ${formatFileSize(totalInputBytes)} · Est. ZIP: ~${formatFileSize(estimatedArchiveBytes)}`
    : "Ready for input — up to 10 files per ZIP archive";

  return (
    <ToolPageShell
      toolId="archive-files"
      title="Archive Files"
      subtitle="Package up to 10 files into a standard portable ZIP archive in browser memory with zero quality loss, compression presets, and real-time size estimates."
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="flex w-full flex-col items-center">
          <div className="w-full max-w-4xl neo-panel bg-[var(--bg-panel)] p-4 sm:p-6 mb-6">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files) handleFilesUpload(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileInputRef.current?.click(); }}
              tabIndex={0}
              role="button"
              aria-label="Upload files to archive into ZIP (Up to 10 files)"
              className={`border-4 border-dashed border-[var(--border-main)] bg-[var(--bg-page)] text-center cursor-pointer hover:bg-[var(--bg-panel-muted)] transition-colors flex flex-col items-center focus:outline-none focus:ring-4 focus:ring-black ${fileItems.length > 0 ? "p-4 sm:p-5" : "p-8"}`}
            >
              <input
                type="file"
                ref={fileInputRef}
                multiple
                onChange={(e) => {
                  if (e.target.files) handleFilesUpload(e.target.files);
                }}
                className="hidden"
                id="archive-files-input"
                aria-label="Select Files to Archive"
              />
              <UploadIconButton
                as="span"
                size={fileItems.length > 0 ? "sm" : "md"}
                className={fileItems.length > 0 ? "mb-2" : "mb-3"}
              />
              <h2 className={fileItems.length > 0 ? "text-base font-black uppercase text-[var(--text-main)] mb-0.5" : "text-xl font-black uppercase tracking-tight text-[var(--text-main)] mb-1"}>
                {fileItems.length > 0 ? `Archive Queue (${fileItems.length}/10 Files Uploaded)` : "Upload Files to Archive (Up to 10 Files)"}
              </h2>
              <p className="text-xs font-bold text-[var(--text-soft)] uppercase tracking-wider mb-3">
                {fileItems.length > 0 ? `Total Raw Size: ${formatFileSize(totalInputBytes)}` : "Drag & drop PDFs, documents, spreadsheets, images, or click to browse"}
              </p>
              <span className="neo-button bg-[#FFB703] text-black font-black uppercase px-5 py-2 text-xs">
                + Add More Files ({fileItems.length}/10)
              </span>
            </div>

            {isProcessing && (
              <div className="mt-3 border-3 border-black bg-[var(--bg-page)] p-3 text-center font-black uppercase text-xs flex items-center justify-center gap-2" role="status">
                <ToolIcon name="Clock" size={14} />
                <span>{statusMsg}</span>
              </div>
            )}

            {error && (
              <div className="mt-3 border-3 border-black bg-[#E63946] text-white p-3 font-bold text-xs flex items-center gap-2" role="alert">
                <ToolIcon name="X" size={14} />
                <span>{error}</span>
              </div>
            )}
          </div>

          {fileItems.length > 0 && (
            <div className="w-full max-w-4xl flex flex-col gap-6 mb-4">
              {/* ── Top CTA Row: Create ZIP Archive ── */}
              <div className="neo-panel bg-[var(--bg-panel)] p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-[var(--text-soft)] block">
                    {fileItems.length} Files Selected · Raw: {formatFileSize(totalInputBytes)}
                  </span>
                  <p className="text-sm font-extrabold text-[var(--text-main)] uppercase mt-0.5">
                    Est. ZIP Size: <strong className="text-[#FFB703]">~{formatFileSize(estimatedArchiveBytes)}</strong> ({compressionPreset === "STORE" ? "STORE / No Compression" : compressionPreset === "DEFLATE_MAX" ? "MAX Level 9" : "DEFLATE Level 6"})
                  </p>
                </div>
                <button
                  onClick={createZipArchive}
                  disabled={isProcessing}
                  aria-label="Download ZIP Archive File"
                  className="neo-button bg-[#FFB703] text-black font-black uppercase px-8 py-3.5 text-base sm:text-lg flex-shrink-0 w-full sm:w-auto inline-flex items-center justify-center gap-2"
                >
                  <ToolIcon name="Archive" size={18} />
                  <span>Create &amp; Download ZIP</span>
                </button>
              </div>

              {resultStats && (
                <div className="neo-panel bg-[var(--bg-panel)] border-4 border-black p-6 animate-fadeIn" role="status">
                  <div className="border-3 border-black bg-[#2A9D8F] text-white p-3 text-center mb-5 flex items-center justify-center gap-2">
                    <ToolIcon name="Check" size={20} />
                    <h4 className="text-lg font-black uppercase tracking-tight text-white">
                      ZIP Archive Created Successfully!
                    </h4>
                  </div>

                  {/* ── Stats Cards ── */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 text-center">
                    <div className="border-2 border-black bg-[var(--bg-page)] p-3">
                      <span className="text-[10px] font-black uppercase text-[var(--text-soft)] block mb-0.5">Original Total Size</span>
                      <span className="text-base font-black text-[var(--text-main)] block">{formatFileSize(resultStats.originalBytes)}</span>
                    </div>

                    <div className="border-2 border-black bg-[var(--bg-page)] p-3">
                      <span className="text-[10px] font-black uppercase text-[var(--text-soft)] block mb-0.5">Compressed ZIP Size</span>
                      <span className="text-base font-black text-[#2A9D8F] block">{formatFileSize(resultStats.zippedBytes)}</span>
                    </div>

                    <div className="border-2 border-black bg-[var(--bg-page)] p-3">
                      <span className="text-[10px] font-black uppercase text-[var(--text-soft)] block mb-0.5">Total Reduction</span>
                      <span className="text-base font-black text-[#E63946] block">
                        -{Math.max(0, Math.round((1 - resultStats.zippedBytes / resultStats.originalBytes) * 100))}% ({formatFileSize(Math.max(0, resultStats.originalBytes - resultStats.zippedBytes))})
                      </span>
                    </div>
                  </div>

                  {/* ── Editable Archive Filename ── */}
                  <div className="mb-5">
                    <label htmlFor="export-zip-filename" className="block text-xs font-black uppercase tracking-wider text-[var(--text-main)] mb-1.5">
                      Export Archive Filename (.zip):
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--text-main)] flex-shrink-0" aria-hidden="true">
                        <ToolIcon name="Archive" size={18} />
                      </span>
                      <input
                        type="text"
                        id="export-zip-filename"
                        value={customArchiveName}
                        onChange={(e) => setCustomArchiveName(e.target.value)}
                        placeholder="Workplace_Archive"
                        aria-label="Editable Export Archive Filename"
                        className="w-full border-3 border-black bg-[var(--bg-page)] text-[var(--text-main)] font-black text-sm px-3.5 py-2.5 focus:outline-none focus:ring-4 focus:ring-black"
                      />
                    </div>
                  </div>

                  <div className="text-center">
                    <a
                      href={resultStats.downloadUrl}
                      download={`${customArchiveName.trim() || "Workplace_Archive"}.zip`}
                      className="neo-button bg-[#FFB703] text-black font-black uppercase px-8 py-3 text-base inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                    >
                      <ToolIcon name="Download" size={18} />
                      <span>Download {customArchiveName.trim() || "Workplace_Archive"}.zip</span>
                    </a>
                  </div>
                </div>
              )}

              {/* ── Archival Options & Files List ── */}
              <div className="neo-panel bg-[var(--bg-panel)] p-5 sm:p-6">
                <div className="border-3 border-black bg-[var(--bg-page)] p-4 sm:p-5 mb-6">
                  <div className="mb-4">
                    <label htmlFor="custom-archive-name-input" className="text-xs font-black uppercase text-[var(--text-main)] block mb-1">
                      Archive File Name (.zip)
                    </label>
                    <input
                      id="custom-archive-name-input"
                      type="text"
                      value={customArchiveName}
                      onChange={(e) => setCustomArchiveName(e.target.value)}
                      className="w-full border-2 border-black p-2.5 font-bold text-sm bg-[var(--bg-panel)] text-[var(--text-main)] focus:ring-2 focus:ring-black"
                      placeholder="e.g. Workplace_Archive"
                    />
                  </div>

                  <label className="text-xs font-black uppercase text-[var(--text-main)] block mb-2">
                    Select Archival &amp; Compression Level Tradeoff:
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div
                      onClick={() => setCompressionPreset("STORE")}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setCompressionPreset("STORE"); }}
                      tabIndex={0}
                      role="button"
                      aria-label="Select STORE compression option"
                      className={`p-3 border-2 border-black cursor-pointer transition-colors ${compressionPreset === "STORE" ? "bg-[#FFB703] text-black" : "bg-[var(--bg-panel)] text-[var(--text-main)]"}`}
                    >
                      <h4 className="font-black text-xs uppercase">STORE (No Compression)</h4>
                      <p className="text-[10px] font-bold mt-1 opacity-90">Instant Packaging · 0% CPU · Binary Preservation</p>
                    </div>

                    <div
                      onClick={() => setCompressionPreset("DEFLATE_STD")}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setCompressionPreset("DEFLATE_STD"); }}
                      tabIndex={0}
                      role="button"
                      aria-label="Select DEFLATE Standard compression option"
                      className={`p-3 border-2 border-black cursor-pointer transition-colors ${compressionPreset === "DEFLATE_STD" ? "bg-[#2A9D8F] text-white" : "bg-[var(--bg-panel)] text-[var(--text-main)]"}`}
                    >
                      <h4 className="font-black text-xs uppercase">DEFLATE Standard (Recommended)</h4>
                      <p className="text-[10px] font-bold mt-1 opacity-90">Level 6 · ~15-25% Reduction · Universal Portability</p>
                    </div>

                    <div
                      onClick={() => setCompressionPreset("DEFLATE_MAX")}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setCompressionPreset("DEFLATE_MAX"); }}
                      tabIndex={0}
                      role="button"
                      aria-label="Select MAX Compression option"
                      className={`p-3 border-2 border-black cursor-pointer transition-colors ${compressionPreset === "DEFLATE_MAX" ? "bg-[#E63946] text-white" : "bg-[var(--bg-panel)] text-[var(--text-main)]"}`}
                    >
                      <h4 className="font-black text-xs uppercase">MAX Compression</h4>
                      <p className="text-[10px] font-bold mt-1 opacity-90">Level 9 · Highest Compression Ratio · Smallest ZIP</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <h4 className="text-xs font-black uppercase text-[var(--text-main)] tracking-wider">
                    Files Included in Archive ({fileItems.length}/10):
                  </h4>

                  {fileItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="border-2 border-black bg-[var(--bg-page)] p-3 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="bg-black text-white px-2 py-0.5 text-[10px] font-black uppercase flex-shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <span className="font-black text-xs sm:text-sm text-[var(--text-main)] truncate block">
                            {item.name}
                          </span>
                          <span className="text-[10px] font-bold text-[var(--text-soft)] uppercase">
                            {item.sizeFormatted} · {item.type}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => removeItem(item.id)}
                        aria-label={`Remove ${item.name} from archive queue`}
                        className="text-xs font-black uppercase bg-[#E63946] text-white px-2.5 py-1 border-2 border-black hover:bg-black flex-shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
      </div>
    </ToolPageShell>
  );
}
