"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import ImageDropzone from "@/components/images/ImageDropzone";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { useWebMCP } from "@/hooks/useWebMCP";
import { triggerBlobDownload } from "@/lib/download";
import { formatFileSize } from "@/lib/formatters";
import {
  extractImagesFromClipboard,
  generateSampleJpegWithExif,
} from "@/lib/images/canvasHelpers";
import {
  inspectImageMetadata,
  stripImageMetadata,
  type ExifInspectionResult,
  type StripResult,
} from "@/lib/images/exifBinary";

interface ScrubberItem {
  id: string;
  file: File;
  name: string;
  mime: string;
  bytes: Uint8Array;
  previewUrl: string;
  inspection: ExifInspectionResult;
  stripped: StripResult | null;
}

const HOW_IT_WORKS = [
  "Drop JPEG, PNG, or WebP files (or click Try sample to inspect a synthetic photo containing IFD0, GPS, and comment metadata).",
  "Review every detected tag and binary container segment — GPS coordinates are displayed strictly as plain text with zero external map embeds.",
  "Click Strip metadata losslessly to delete APP1/EXIF/XMP, APP13/IPTC, COM, and PNG/WebP metadata chunks at the byte level without re-encoding pixels.",
  "Download clean files individually or export the entire scrubbed batch as a ZIP archive.",
];

const FAQS = [
  {
    question: "Does stripping EXIF reduce image quality?",
    answer:
      "No. Unlike tools that redraw your image onto a canvas, this scrubber removes metadata segments directly from the binary byte stream and copies compressed pixel scan bytes untouched.",
  },
  {
    question: "Why don't you show a map pin for GPS coordinates?",
    answer:
      "Showing an embedded map would send your private coordinates to an external tile server. We display latitude and longitude strictly in plain text inside your browser.",
  },
  {
    question: "Which metadata segments are removed?",
    answer:
      "For JPEG: APP1 (EXIF & XMP), APP13 (IPTC/Photoshop), and COM comments. For PNG: eXIf, tEXt, zTXt, iTXt, and tIME chunks. For WebP: EXIF and XMP chunks, while clearing VP8X flags and updating the RIFF size header.",
  },
];

function mimeFromFormat(format: string, fallback: string): string {
  if (format === "jpeg") return "image/jpeg";
  if (format === "png") return "image/png";
  if (format === "webp") return "image/webp";
  return fallback || "application/octet-stream";
}

function cleanFilename(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return `${name}-clean`;
  return `${name.slice(0, dot)}-clean${name.slice(dot)}`;
}

export default function ExifScrubberClient() {
  const [toolState, setToolState] = useState<"idle" | "processing" | "ready" | "error">("idle");
  const [statusText, setStatusText] = useState<string>("Ready for input");
  const [items, setItems] = useState<ScrubberItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const itemsRef = useRef<ScrubberItem[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const addFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;
    setToolState("processing");
    setStatusText(`Parsing binary metadata for ${files.length} file(s)...`);

    const added: ScrubberItem[] = [];
    for (const file of files) {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const inspection = inspectImageMetadata(bytes);
      const previewUrl = URL.createObjectURL(file);
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        name: file.name,
        mime: mimeFromFormat(inspection.format, file.type),
        bytes,
        previewUrl,
        inspection,
        stripped: null,
      });
    }

    setItems((prev) => {
      const next = [...prev, ...added];
      const gpsCount = next.filter((i) => i.inspection.hasGps).length;
      const totalRemovable = next.reduce((s, i) => s + i.inspection.removableCount, 0);
      setToolState("ready");
      setStatusText(
        `Inspected ${next.length} file(s) · ${totalRemovable} removable segment(s)` +
          (gpsCount > 0 ? ` · GPS detected in ${gpsCount} file(s)` : "")
      );
      return next;
    });
    setSelectedId((prev) => prev ?? added[0]?.id ?? null);
  }, []);

  useHandoffFiles((handed) => {
    void addFiles(handed);
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const imgs = extractImagesFromClipboard(e);
      if (imgs.length > 0) {
        e.preventDefault();
        void addFiles(imgs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const handleStripAll = useCallback(() => {
    if (itemsRef.current.length === 0) return;
    const updated = itemsRef.current.map((item) => {
      const result = stripImageMetadata(item.bytes);
      return { ...item, stripped: result };
    });
    setItems(updated);

    const removedTotal = updated.reduce(
      (sum, i) => sum + ((i.stripped?.originalBytes ?? 0) - (i.stripped?.strippedBytes ?? 0)),
      0
    );
    const segCount = updated.reduce((sum, i) => sum + (i.stripped?.removedSegments.length ?? 0), 0);
    setToolState("ready");
    setStatusText(
      `Losslessly stripped ${segCount} metadata segment(s) · saved ${formatFileSize(Math.max(0, removedTotal))} without re-encoding`
    );
  }, []);

  const handleDownloadOne = useCallback((item: ScrubberItem) => {
    const data = item.stripped ? item.stripped.bytes : stripImageMetadata(item.bytes).bytes;
    const blob = new Blob([data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer], {
      type: item.mime,
    });
    triggerBlobDownload(blob, cleanFilename(item.name));
  }, []);

  const handleDownloadZip = useCallback(async () => {
    if (itemsRef.current.length === 0) return;
    setToolState("processing");
    setStatusText("Creating scrubbed ZIP archive...");
    const zip = new JSZip();
    const used = new Map<string, number>();

    for (const item of itemsRef.current) {
      const result = item.stripped ?? stripImageMetadata(item.bytes);
      const base = cleanFilename(item.name);
      const count = used.get(base) ?? 0;
      used.set(base, count + 1);
      const finalName = count === 0 ? base : base.replace(/(\.[^.]+)$/, `-${count + 1}$1`);
      zip.file(finalName, result.bytes);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    triggerBlobDownload(blob, "nocaputils-clean-images.zip");
    setToolState("ready");
    setStatusText(`Downloaded ${itemsRef.current.length} clean image(s) as ZIP (${formatFileSize(blob.size)})`);
  }, []);

  const handleTrySample = useCallback(async () => {
    const sample = await generateSampleJpegWithExif();
    await addFiles([sample]);
  }, [addFiles]);

  const handleClear = useCallback(() => {
    for (const item of itemsRef.current) URL.revokeObjectURL(item.previewUrl);
    setItems([]);
    setSelectedId(null);
    setToolState("idle");
    setStatusText("Ready for input");
  }, []);

  useWebMCP(
    useMemo(
      () => [
        createAgentFileLoadTool(addFiles, {
          name: "load_image_for_exif",
          description: "Inject JPEG, PNG, or WebP bytes (base64/data_url) to inspect and strip EXIF/GPS/XMP metadata.",
        }),
        {
          name: "strip_all_metadata",
          description: "Losslessly strip EXIF, XMP, IPTC, COM, and PNG/WebP metadata chunks from all loaded images.",
          execute: () => {
            handleStripAll();
            return `Stripped metadata across ${itemsRef.current.length} file(s).`;
          },
        },
        {
          name: "get_detected_metadata_json",
          description: "Return detected metadata tags and GPS coordinates as JSON.",
          annotations: { readOnlyHint: true },
          execute: () =>
            JSON.stringify(
              itemsRef.current.map((i) => ({
                name: i.name,
                format: i.inspection.format,
                hasGps: i.inspection.hasGps,
                gpsCoords: i.inspection.gpsCoords ?? null,
                tags: i.inspection.tags,
                removableSegments: i.inspection.removableCount,
              })),
              null,
              2
            ),
        },
      ],
      [addFiles, handleStripAll]
    )
  );

  const activeItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null;
  const totalSavedBytes = items.reduce(
    (sum, i) => sum + (i.stripped ? Math.max(0, i.stripped.originalBytes - i.stripped.strippedBytes) : 0),
    0
  );
  const anyStripped = items.some((i) => i.stripped !== null);

  return (
    <ToolPageShell
      toolId="exif-scrubber"
      statusText={statusText}
      toolState={toolState}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <div className="flex flex-col gap-5">
        <ImageDropzone
          multiple
          compact={items.length > 0}
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onFiles={addFiles}
          onTrySample={() => void handleTrySample()}
          label={items.length > 0 ? "Drop more JPEG, PNG, or WebP files" : "Drop photos to inspect & strip metadata losslessly"}
          hint="Reads IFD0/EXIF/GPS, PNG chunks & WebP RIFF · Zero re-encoding"
          sampleLabel="Try sample JPEG with GPS"
        />

        {items.length > 0 && (
          <>
            {/* Action Bar */}
            <div className="neo-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="text-xs font-bold text-[var(--text-main)] tabular-nums">
                {items.length} file(s) loaded
                {anyStripped && (
                  <span className="ml-2 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2 py-0.5 text-[var(--color-accent-ink)]">
                    Removed {formatFileSize(totalSavedBytes)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleStripAll}
                  className="neo-button inline-flex h-9 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="ShieldCheck" size={14} />
                  <span>Strip metadata losslessly</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadZip()}
                  className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                >
                  <ToolIcon name="Archive" size={14} />
                  <span>Download clean ZIP</span>
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
                >
                  <ToolIcon name="Trash2" size={14} />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* File List */}
              <div className="neo-panel overflow-hidden lg:col-span-4">
                <div className="border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2.5 text-xs font-bold">
                  Files
                </div>
                <ul className="divide-y divide-black/15">
                  {items.map((item) => {
                    const selected = item.id === activeItem?.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                            selected
                              ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                              : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                          }`}
                        >
                          <img
                            src={item.previewUrl}
                            alt=""
                            className="h-10 w-10 shrink-0 border-2 border-[var(--border-main)] object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold">{item.name}</p>
                            <p className="text-[11px] font-medium opacity-80 tabular-nums">
                              {item.inspection.format.toUpperCase()} · {formatFileSize(item.file.size)}
                              {item.stripped
                                ? ` → ${formatFileSize(item.stripped.strippedBytes)}`
                                : ` · ${item.inspection.removableCount} removable`}
                            </p>
                          </div>
                          {item.inspection.hasGps && !item.stripped && (
                            <span className="shrink-0 border border-[var(--border-main)] bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              GPS
                            </span>
                          )}
                          {item.stripped && (
                            <ToolIcon name="Check" size={14} className="shrink-0" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Inspector Detail Panel */}
              {activeItem && (
                <div className="flex flex-col gap-4 lg:col-span-8">
                  {/* Privacy Alert Banner for GPS */}
                  {activeItem.inspection.hasGps && activeItem.inspection.gpsCoords && (
                    <div className="border-[3px] border-[var(--border-main)] bg-red-50 px-4 py-3 text-sm text-red-950 dark:bg-red-950/50 dark:text-red-100">
                      <p className="flex items-center gap-2 font-black">
                        <ToolIcon name="EyeOff" size={16} />
                        <span>
                          {activeItem.stripped
                            ? "GPS coordinates were present and have been losslessly stripped"
                            : "Warning: Exact GPS coordinates embedded in this file"}
                        </span>
                      </p>
                      <p className="mt-1 font-mono text-xs tabular-nums">
                        Latitude: {activeItem.inspection.gpsCoords.latitude.toFixed(6)} · Longitude:{" "}
                        {activeItem.inspection.gpsCoords.longitude.toFixed(6)}
                        {activeItem.inspection.gpsCoords.altitude !== undefined
                          ? ` · Altitude: ${activeItem.inspection.gpsCoords.altitude.toFixed(1)} m`
                          : ""}
                      </p>
                      <p className="mt-1 text-[11px] opacity-80">
                        Shown strictly as local text — no external map tiles are loaded.
                      </p>
                    </div>
                  )}

                  {/* Summary Stats */}
                  <div className="neo-panel p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-black uppercase tracking-[-0.02em]">
                          {activeItem.name}
                        </h2>
                        <p className="text-xs font-semibold text-[var(--text-soft)] tabular-nums">
                          Container: {activeItem.inspection.format.toUpperCase()} ·{" "}
                          {formatFileSize(activeItem.bytes.byteLength)}
                          {activeItem.stripped && (
                            <>
                              {" → "}
                              <strong className="text-[var(--text-main)]">
                                {formatFileSize(activeItem.stripped.strippedBytes)}
                              </strong>{" "}
                              ({activeItem.stripped.removedSegments.length} segment(s) deleted)
                            </>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadOne(activeItem)}
                        className="inline-flex h-9 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                      >
                        <ToolIcon name="Download" size={14} />
                        <span>Download clean copy</span>
                      </button>
                    </div>

                    {activeItem.inspection.warning && (
                      <p className="mt-3 border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-3 py-2 text-xs font-medium">
                        {activeItem.inspection.warning}
                      </p>
                    )}

                    {activeItem.stripped && (
                      <div className="mt-3 border-t border-black/15 pt-3">
                        <p className="text-xs font-bold text-[var(--text-main)]">
                          Removed byte segments:
                        </p>
                        {activeItem.stripped.removedSegments.length === 0 ? (
                          <p className="mt-1 text-xs text-[var(--text-soft)]">
                            No removable metadata segments were present — file is already clean.
                          </p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {activeItem.stripped.removedSegments.map((seg, i) => (
                              <span
                                key={i}
                                className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2 py-0.5 text-[11px] font-bold text-[var(--color-accent-ink)] tabular-nums"
                              >
                                {seg}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Detected Metadata Tags Table */}
                  <div className="neo-panel overflow-hidden">
                    <div className="border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2.5 text-xs font-bold">
                      Detected metadata tags ({activeItem.inspection.tags.length})
                    </div>
                    {activeItem.inspection.tags.length === 0 ? (
                      <p className="px-4 py-6 text-xs font-medium text-[var(--text-soft)]">
                        No EXIF, GPS, XMP, IPTC, or comment tags detected in this file.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-black/15 text-[var(--text-soft)]">
                              <th className="px-4 py-2 font-bold">Group</th>
                              <th className="px-3 py-2 font-bold">Tag</th>
                              <th className="px-4 py-2 font-bold">Value</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/10">
                            {activeItem.inspection.tags.map((tag, idx) => (
                              <tr
                                key={`${tag.group}-${tag.name}-${idx}`}
                                className={
                                  tag.group === "GPS"
                                    ? "bg-red-50/70 dark:bg-red-950/30"
                                    : "bg-[var(--bg-panel)]"
                                }
                              >
                                <td className="px-4 py-2 font-bold tabular-nums">{tag.group}</td>
                                <td className="px-3 py-2 font-semibold">{tag.name}</td>
                                <td className="px-4 py-2 font-mono text-[11px] break-all">
                                  {tag.value}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Container Segment Map */}
                  {activeItem.inspection.segments.length > 0 && (
                    <div className="neo-panel overflow-hidden">
                      <div className="border-b-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-2.5 text-xs font-bold">
                        Binary segments / chunks ({activeItem.inspection.segments.length})
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-black/15 text-[var(--text-soft)]">
                              <th className="px-4 py-2 font-bold">Segment</th>
                              <th className="px-3 py-2 font-bold text-right">Offset</th>
                              <th className="px-3 py-2 font-bold text-right">Size</th>
                              <th className="px-4 py-2 font-bold">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/10">
                            {activeItem.inspection.segments.map((seg, i) => (
                              <tr key={`${seg.label}-${seg.offset}-${i}`}>
                                <td className="px-4 py-2 font-bold">{seg.label}</td>
                                <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-soft)]">
                                  0x{seg.offset.toString(16).toUpperCase()}
                                </td>
                                <td className="px-3 py-2 text-right tabular-nums">
                                  {formatFileSize(seg.length)}
                                </td>
                                <td className="px-4 py-2">
                                  {seg.removable ? (
                                    <span className="inline-block border border-[var(--border-main)] bg-[var(--color-accent)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-accent-ink)]">
                                      {activeItem.stripped ? "Removed" : "Strip"}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-[var(--text-soft)]">Keep</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </ToolPageShell>
  );
}
