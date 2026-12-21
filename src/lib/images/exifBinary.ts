/**
 * Pure binary DataView metadata parser & lossless byte-level stripper.
 * Supports:
 * - JPEG: parses TIFF/EXIF IFD0, ExifIFD, GPSIFD; strips APP1 (0xFFE1), APP13 (0xFFED), COM (0xFFFE).
 * - PNG: lists metadata chunks; strips eXIf, tEXt, zTXt, iTXt, tIME losslessly.
 * - WebP: parses RIFF chunks; strips EXIF and XMP  chunks, clears VP8X flags, updates RIFF size.
 */

export type ImageContainerFormat = "jpeg" | "png" | "webp" | "unknown";

export interface MetadataTag {
  group: "IFD0" | "EXIF" | "GPS" | "PNG" | "WebP" | "XMP" | "IPTC" | "Comment";
  name: string;
  value: string;
  sensitive?: boolean;
}

export interface MetadataSegment {
  label: string;
  offset: number;
  length: number;
  removable: boolean;
  reason?: string;
}

export interface ExifInspectionResult {
  format: ImageContainerFormat;
  byteLength: number;
  tags: MetadataTag[];
  segments: MetadataSegment[];
  hasGps: boolean;
  gpsCoords?: { latitude: number; longitude: number; altitude?: number };
  removableCount: number;
  removableBytes: number;
  warning?: string;
}

export interface StripResult {
  format: ImageContainerFormat;
  bytes: Uint8Array;
  originalBytes: number;
  strippedBytes: number;
  removedSegments: string[];
  changed: boolean;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_STRIP_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);
const WEBP_STRIP_CHUNKS = new Set(["EXIF", "XMP "]);

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  let out = "";
  const end = Math.min(bytes.length, start + length);
  for (let i = start; i < end; i++) {
    const c = bytes[i];
    if (c === 0) break;
    out += c >= 32 && c <= 126 ? String.fromCharCode(c) : " ";
  }
  return out.trim();
}

function bytesMatch(bytes: Uint8Array, offset: number, target: number[]): boolean {
  if (offset + target.length > bytes.length) return false;
  for (let i = 0; i < target.length; i++) {
    if (bytes[offset + i] !== target[i]) return false;
  }
  return true;
}

export function detectImageFormat(bytes: Uint8Array): ImageContainerFormat {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return "jpeg";
  }
  if (bytesMatch(bytes, 0, PNG_SIGNATURE)) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === "RIFF" &&
    readAscii(bytes, 8, 4) === "WEBP"
  ) {
    return "webp";
  }
  return "unknown";
}

const ORIENTATION_LABELS: Record<number, string> = {
  1: "1 (Normal)",
  2: "2 (Flipped horizontal)",
  3: "3 (Rotated 180°)",
  4: "4 (Flipped vertical)",
  5: "5 (Transposed)",
  6: "6 (Rotated 90° CW)",
  7: "7 (Transversed)",
  8: "8 (Rotated 270° CW)",
};

const IFD0_TAGS: Record<number, string> = {
  0x010e: "ImageDescription",
  0x010f: "Make",
  0x0110: "Model",
  0x0112: "Orientation",
  0x0131: "Software",
  0x0132: "DateTime",
  0x013b: "Artist",
  0x8298: "Copyright",
};

const EXIF_TAGS: Record<number, string> = {
  0x829a: "ExposureTime",
  0x829d: "FNumber",
  0x8827: "ISO",
  0x9003: "DateTimeOriginal",
  0x9004: "DateTimeDigitized",
  0x920a: "FocalLength",
  0xa001: "ColorSpace",
  0xa002: "PixelXDimension",
  0xa003: "PixelYDimension",
  0xa434: "LensModel",
};

const TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  7: 1, // UNDEFINED
  9: 4, // SLONG
  10: 8, // SRATIONAL
};

interface ParsedIfdEntry {
  tag: number;
  type: number;
  count: number;
  valueOffset: number;
  inlineOffset: number;
}

function readIfdEntries(
  view: DataView,
  tiffStart: number,
  ifdOffset: number,
  littleEndian: boolean
): ParsedIfdEntry[] {
  const absOffset = tiffStart + ifdOffset;
  if (absOffset < tiffStart || absOffset + 2 > view.byteLength) return [];
  const count = view.getUint16(absOffset, littleEndian);
  const entries: ParsedIfdEntry[] = [];
  for (let i = 0; i < count; i++) {
    const pos = absOffset + 2 + i * 12;
    if (pos + 12 > view.byteLength) break;
    entries.push({
      tag: view.getUint16(pos, littleEndian),
      type: view.getUint16(pos + 2, littleEndian),
      count: view.getUint32(pos + 4, littleEndian),
      valueOffset: view.getUint32(pos + 8, littleEndian),
      inlineOffset: pos + 8,
    });
  }
  return entries;
}

function readEntryDataOffset(entry: ParsedIfdEntry, tiffStart: number): number {
  const unit = TYPE_SIZES[entry.type] ?? 1;
  const totalBytes = unit * entry.count;
  return totalBytes <= 4 ? entry.inlineOffset : tiffStart + entry.valueOffset;
}

function readRational(
  view: DataView,
  offset: number,
  littleEndian: boolean,
  signed = false
): number | null {
  if (offset < 0 || offset + 8 > view.byteLength) return null;
  const num = signed ? view.getInt32(offset, littleEndian) : view.getUint32(offset, littleEndian);
  const den = signed
    ? view.getInt32(offset + 4, littleEndian)
    : view.getUint32(offset + 4, littleEndian);
  if (den === 0) return null;
  return num / den;
}

function readNumericValue(
  view: DataView,
  bytes: Uint8Array,
  entry: ParsedIfdEntry,
  tiffStart: number,
  littleEndian: boolean
): number | null {
  const offset = readEntryDataOffset(entry, tiffStart);
  if (entry.type === 1 && offset < bytes.length) return bytes[offset];
  if (entry.type === 3 && offset + 2 <= view.byteLength) return view.getUint16(offset, littleEndian);
  if (entry.type === 4 && offset + 4 <= view.byteLength) return view.getUint32(offset, littleEndian);
  if (entry.type === 5) return readRational(view, offset, littleEndian, false);
  if (entry.type === 9 && offset + 4 <= view.byteLength) return view.getInt32(offset, littleEndian);
  if (entry.type === 10) return readRational(view, offset, littleEndian, true);
  return null;
}

function readStringValue(
  bytes: Uint8Array,
  entry: ParsedIfdEntry,
  tiffStart: number
): string {
  const offset = readEntryDataOffset(entry, tiffStart);
  if (offset < 0 || offset >= bytes.length) return "";
  return readAscii(bytes, offset, Math.min(entry.count, bytes.length - offset));
}

function readGpsCoord(
  view: DataView,
  entry: ParsedIfdEntry,
  tiffStart: number,
  littleEndian: boolean
): number | null {
  if (entry.count < 3 || (entry.type !== 5 && entry.type !== 10)) return null;
  const offset = readEntryDataOffset(entry, tiffStart);
  const deg = readRational(view, offset, littleEndian, entry.type === 10);
  const min = readRational(view, offset + 8, littleEndian, entry.type === 10);
  const sec = readRational(view, offset + 16, littleEndian, entry.type === 10);
  if (deg === null || min === null || sec === null) return null;
  return deg + min / 60 + sec / 3600;
}

function parseTiffBlock(
  bytes: Uint8Array,
  tiffStart: number,
  tiffLength: number
): { tags: MetadataTag[]; gpsCoords?: { latitude: number; longitude: number; altitude?: number } } {
  const tags: MetadataTag[] = [];
  if (tiffStart + 8 > bytes.length || tiffLength < 8) return { tags };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const byteOrder = readAscii(bytes, tiffStart, 2);
  let littleEndian: boolean;
  if (byteOrder === "II") littleEndian = true;
  else if (byteOrder === "MM") littleEndian = false;
  else return { tags };

  const magic = view.getUint16(tiffStart + 2, littleEndian);
  if (magic !== 42) return { tags };

  const ifd0Offset = view.getUint32(tiffStart + 4, littleEndian);
  const ifd0Entries = readIfdEntries(view, tiffStart, ifd0Offset, littleEndian);

  let exifIfdOffset: number | null = null;
  let gpsIfdOffset: number | null = null;

  for (const entry of ifd0Entries) {
    if (entry.tag === 0x8769) {
      exifIfdOffset = entry.valueOffset;
      continue;
    }
    if (entry.tag === 0x8825) {
      gpsIfdOffset = entry.valueOffset;
      continue;
    }
    const name = IFD0_TAGS[entry.tag];
    if (!name) continue;
    if (entry.tag === 0x0112) {
      const n = readNumericValue(view, bytes, entry, tiffStart, littleEndian);
      if (n !== null) {
        tags.push({
          group: "IFD0",
          name,
          value: ORIENTATION_LABELS[n] ?? String(n),
        });
      }
    } else if (entry.type === 2) {
      const str = readStringValue(bytes, entry, tiffStart);
      if (str) {
        tags.push({
          group: "IFD0",
          name,
          value: str,
          sensitive: name === "Artist" || name === "Copyright",
        });
      }
    }
  }

  if (exifIfdOffset !== null) {
    const exifEntries = readIfdEntries(view, tiffStart, exifIfdOffset, littleEndian);
    for (const entry of exifEntries) {
      const name = EXIF_TAGS[entry.tag];
      if (!name) continue;
      if (entry.tag === 0x829a) {
        const offset = readEntryDataOffset(entry, tiffStart);
        const val = readRational(view, offset, littleEndian, false);
        if (val !== null) {
          const text = val > 0 && val < 1 ? `1/${Math.round(1 / val)} s` : `${val.toFixed(2)} s`;
          tags.push({ group: "EXIF", name, value: text });
        }
      } else if (entry.tag === 0x829d) {
        const val = readNumericValue(view, bytes, entry, tiffStart, littleEndian);
        if (val !== null) tags.push({ group: "EXIF", name, value: `f/${Number(val.toFixed(1))}` });
      } else if (entry.tag === 0x920a) {
        const val = readNumericValue(view, bytes, entry, tiffStart, littleEndian);
        if (val !== null) tags.push({ group: "EXIF", name, value: `${Number(val.toFixed(1))} mm` });
      } else if (entry.tag === 0xa001) {
        const val = readNumericValue(view, bytes, entry, tiffStart, littleEndian);
        if (val !== null) {
          tags.push({ group: "EXIF", name, value: val === 1 ? "sRGB" : `Uncalibrated (${val})` });
        }
      } else if (entry.type === 2) {
        const str = readStringValue(bytes, entry, tiffStart);
        if (str) tags.push({ group: "EXIF", name, value: str });
      } else {
        const val = readNumericValue(view, bytes, entry, tiffStart, littleEndian);
        if (val !== null) tags.push({ group: "EXIF", name, value: String(val) });
      }
    }
  }

  let gpsCoords: { latitude: number; longitude: number; altitude?: number } | undefined;

  if (gpsIfdOffset !== null) {
    const gpsEntries = readIfdEntries(view, tiffStart, gpsIfdOffset, littleEndian);
    let latRef = "N";
    let lonRef = "E";
    let altRef = 0;
    let lat: number | null = null;
    let lon: number | null = null;
    let alt: number | null = null;

    for (const entry of gpsEntries) {
      if (entry.tag === 0x0001) {
        const s = readStringValue(bytes, entry, tiffStart).toUpperCase();
        if (s === "N" || s === "S") latRef = s;
      } else if (entry.tag === 0x0002) {
        lat = readGpsCoord(view, entry, tiffStart, littleEndian);
      } else if (entry.tag === 0x0003) {
        const s = readStringValue(bytes, entry, tiffStart).toUpperCase();
        if (s === "E" || s === "W") lonRef = s;
      } else if (entry.tag === 0x0004) {
        lon = readGpsCoord(view, entry, tiffStart, littleEndian);
      } else if (entry.tag === 0x0005) {
        const ref = readNumericValue(view, bytes, entry, tiffStart, littleEndian);
        if (ref !== null) altRef = ref;
      } else if (entry.tag === 0x0006) {
        alt = readNumericValue(view, bytes, entry, tiffStart, littleEndian);
      } else if (entry.tag === 0x001d) {
        const dateStr = readStringValue(bytes, entry, tiffStart);
        if (dateStr) tags.push({ group: "GPS", name: "GPSDateStamp", value: dateStr, sensitive: true });
      }
    }

    if (lat !== null && lon !== null) {
      const signedLat = latRef === "S" ? -lat : lat;
      const signedLon = lonRef === "W" ? -lon : lon;
      const signedAlt = alt !== null ? (altRef === 1 ? -alt : alt) : undefined;
      gpsCoords = { latitude: signedLat, longitude: signedLon, altitude: signedAlt };
      tags.push({
        group: "GPS",
        name: "GPSLatitude",
        value: `${Math.abs(signedLat).toFixed(6)}° ${latRef} (${signedLat.toFixed(6)})`,
        sensitive: true,
      });
      tags.push({
        group: "GPS",
        name: "GPSLongitude",
        value: `${Math.abs(signedLon).toFixed(6)}° ${lonRef} (${signedLon.toFixed(6)})`,
        sensitive: true,
      });
      if (signedAlt !== undefined) {
        tags.push({
          group: "GPS",
          name: "GPSAltitude",
          value: `${signedAlt.toFixed(1)} m`,
          sensitive: true,
        });
      }
    }
  }

  return { tags, gpsCoords };
}

function inspectJpeg(bytes: Uint8Array): ExifInspectionResult {
  const tags: MetadataTag[] = [];
  const segments: MetadataSegment[] = [];
  let gpsCoords: { latitude: number; longitude: number; altitude?: number } | undefined;
  let offset = 2; // Skip FF D8

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    // Skip fill bytes
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    const segStart = offset - 1;
    offset++;

    // Start of scan (image data begins) or End of image
    if (marker === 0xda || marker === 0xd9) break;
    // Standalone markers without length
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > bytes.length) break;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    const dataStart = offset + 2;
    const nextOffset = offset + segLen;
    if (segLen < 2 || nextOffset > bytes.length) break;

    const totalLen = nextOffset - segStart;

    if (marker === 0xe1) {
      const exifHeader = readAscii(bytes, dataStart, 4);
      const isExif = exifHeader === "Exif" && bytes[dataStart + 4] === 0 && bytes[dataStart + 5] === 0;
      const isXmp = readAscii(bytes, dataStart, 29).startsWith("http://ns.adobe.com/xap");
      if (isExif) {
        segments.push({
          label: "APP1 (EXIF)",
          offset: segStart,
          length: totalLen,
          removable: true,
          reason: "Camera, date, software, and GPS metadata",
        });
        const parsed = parseTiffBlock(bytes, dataStart + 6, segLen - 8);
        tags.push(...parsed.tags);
        if (parsed.gpsCoords) gpsCoords = parsed.gpsCoords;
      } else if (isXmp) {
        segments.push({
          label: "APP1 (XMP)",
          offset: segStart,
          length: totalLen,
          removable: true,
          reason: "Adobe XMP / editing history XML packet",
        });
        tags.push({
          group: "XMP",
          name: "XMP Packet",
          value: `${segLen - 2} bytes of embedded XML metadata`,
          sensitive: true,
        });
      } else {
        segments.push({
          label: "APP1 (Unknown)",
          offset: segStart,
          length: totalLen,
          removable: true,
          reason: "Application metadata segment",
        });
      }
    } else if (marker === 0xed) {
      segments.push({
        label: "APP13 (IPTC/Photoshop)",
        offset: segStart,
        length: totalLen,
        removable: true,
        reason: "IPTC captions, credits, and Photoshop resources",
      });
      tags.push({
        group: "IPTC",
        name: "APP13 Segment",
        value: `${segLen - 2} bytes of IPTC/Photoshop metadata`,
        sensitive: true,
      });
    } else if (marker === 0xfe) {
      const comment = readAscii(bytes, dataStart, Math.min(segLen - 2, 160));
      segments.push({
        label: "COM (Comment)",
        offset: segStart,
        length: totalLen,
        removable: true,
        reason: "Embedded JPEG text comment",
      });
      tags.push({
        group: "Comment",
        name: "JPEG Comment",
        value: comment || "(binary comment)",
        sensitive: true,
      });
    } else if (marker >= 0xe0 && marker <= 0xef) {
      segments.push({
        label: `APP${marker - 0xe0}`,
        offset: segStart,
        length: totalLen,
        removable: false,
        reason: marker === 0xe0 ? "JFIF header" : marker === 0xe2 ? "Color profile (preserved)" : "Non-EXIF app segment",
      });
    }

    offset = nextOffset;
  }

  const removable = segments.filter((s) => s.removable);
  return {
    format: "jpeg",
    byteLength: bytes.byteLength,
    tags,
    segments,
    hasGps: Boolean(gpsCoords),
    gpsCoords,
    removableCount: removable.length,
    removableBytes: removable.reduce((sum, s) => sum + s.length, 0),
  };
}

function inspectPng(bytes: Uint8Array): ExifInspectionResult {
  const tags: MetadataTag[] = [];
  const segments: MetadataSegment[] = [];
  let gpsCoords: { latitude: number; longitude: number; altitude?: number } | undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const totalLen = 12 + length;
    if (offset + totalLen > bytes.length) break;

    const removable = PNG_STRIP_CHUNKS.has(type);
    segments.push({
      label: type,
      offset,
      length: totalLen,
      removable,
      reason: removable ? "Ancillary metadata chunk" : undefined,
    });

    if (type === "eXIf" && length >= 8) {
      const parsed = parseTiffBlock(bytes, dataStart, length);
      tags.push(...parsed.tags);
      if (parsed.gpsCoords) gpsCoords = parsed.gpsCoords;
    } else if (type === "tEXt" && length > 0) {
      const chunkData = bytes.subarray(dataStart, dataStart + length);
      const nul = chunkData.indexOf(0);
      if (nul > 0) {
        const key = readAscii(chunkData, 0, nul);
        const val = readAscii(chunkData, nul + 1, Math.min(200, chunkData.length - nul - 1));
        tags.push({ group: "PNG", name: key, value: val || "(empty)", sensitive: true });
      }
    } else if (type === "iTXt" && length > 0) {
      const chunkData = bytes.subarray(dataStart, dataStart + length);
      const nul = chunkData.indexOf(0);
      const key = nul > 0 ? readAscii(chunkData, 0, nul) : "iTXt";
      tags.push({
        group: key.toLowerCase().includes("xmp") ? "XMP" : "PNG",
        name: key,
        value: `${length} bytes international text chunk`,
        sensitive: true,
      });
    } else if (type === "zTXt" && length > 0) {
      const chunkData = bytes.subarray(dataStart, dataStart + length);
      const nul = chunkData.indexOf(0);
      const key = nul > 0 ? readAscii(chunkData, 0, nul) : "zTXt";
      tags.push({
        group: "PNG",
        name: key,
        value: `${length} bytes compressed text chunk`,
        sensitive: true,
      });
    } else if (type === "tIME" && length === 7) {
      const year = view.getUint16(dataStart, false);
      const month = String(bytes[dataStart + 2]).padStart(2, "0");
      const day = String(bytes[dataStart + 3]).padStart(2, "0");
      const hour = String(bytes[dataStart + 4]).padStart(2, "0");
      const min = String(bytes[dataStart + 5]).padStart(2, "0");
      const sec = String(bytes[dataStart + 6]).padStart(2, "0");
      tags.push({
        group: "PNG",
        name: "LastModified (tIME)",
        value: `${year}-${month}-${day} ${hour}:${min}:${sec} UTC`,
        sensitive: true,
      });
    }

    offset += totalLen;
    if (type === "IEND") break;
  }

  const removable = segments.filter((s) => s.removable);
  return {
    format: "png",
    byteLength: bytes.byteLength,
    tags,
    segments,
    hasGps: Boolean(gpsCoords),
    gpsCoords,
    removableCount: removable.length,
    removableBytes: removable.reduce((sum, s) => sum + s.length, 0),
  };
}

function inspectWebp(bytes: Uint8Array): ExifInspectionResult {
  const tags: MetadataTag[] = [];
  const segments: MetadataSegment[] = [];
  let gpsCoords: { latitude: number; longitude: number; altitude?: number } | undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let offset = 12; // Skip RIFF + size + WEBP
  while (offset + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const paddedSize = size + (size % 2);
    const totalLen = 8 + paddedSize;
    if (offset + 8 + size > bytes.length) break;

    const removable = WEBP_STRIP_CHUNKS.has(fourcc);
    segments.push({
      label: fourcc.trim() || fourcc,
      offset,
      length: totalLen,
      removable,
      reason: removable ? "Embedded metadata chunk" : undefined,
    });

    if (fourcc === "EXIF" && size >= 8) {
      const dataStart = offset + 8;
      const hasPrefix =
        readAscii(bytes, dataStart, 4) === "Exif" &&
        bytes[dataStart + 4] === 0 &&
        bytes[dataStart + 5] === 0;
      const parsed = parseTiffBlock(bytes, hasPrefix ? dataStart + 6 : dataStart, hasPrefix ? size - 6 : size);
      tags.push(...parsed.tags);
      if (parsed.gpsCoords) gpsCoords = parsed.gpsCoords;
      if (parsed.tags.length === 0) {
        tags.push({
          group: "WebP",
          name: "EXIF Chunk",
          value: `${size} bytes`,
          sensitive: true,
        });
      }
    } else if (fourcc === "XMP ") {
      tags.push({
        group: "XMP",
        name: "XMP Chunk",
        value: `${size} bytes of embedded XML metadata`,
        sensitive: true,
      });
    }

    offset += totalLen;
  }

  const removable = segments.filter((s) => s.removable);
  return {
    format: "webp",
    byteLength: bytes.byteLength,
    tags,
    segments,
    hasGps: Boolean(gpsCoords),
    gpsCoords,
    removableCount: removable.length,
    removableBytes: removable.reduce((sum, s) => sum + s.length, 0),
  };
}

/**
 * Inspect metadata tags and container segments without modifying the file bytes.
 */
export function inspectImageMetadata(bytes: Uint8Array): ExifInspectionResult {
  const format = detectImageFormat(bytes);
  if (format === "jpeg") return inspectJpeg(bytes);
  if (format === "png") return inspectPng(bytes);
  if (format === "webp") return inspectWebp(bytes);
  return {
    format: "unknown",
    byteLength: bytes.byteLength,
    tags: [],
    segments: [],
    hasGps: false,
    removableCount: 0,
    removableBytes: 0,
    warning: "Lossless byte stripping supports JPEG, PNG, and WebP containers.",
  };
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

function stripJpeg(bytes: Uint8Array): StripResult {
  const kept: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  const removed: string[] = [];
  let offset = 2;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      kept.push(bytes.subarray(offset));
      break;
    }
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) {
      kept.push(bytes.subarray(markerStart));
      break;
    }
    const marker = bytes[offset];
    offset++;

    // Start of scan: copy rest of image verbatim (zero re-encoding!)
    if (marker === 0xda || marker === 0xd9) {
      kept.push(bytes.subarray(markerStart));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(markerStart, offset));
      continue;
    }
    if (offset + 2 > bytes.length) {
      kept.push(bytes.subarray(markerStart));
      break;
    }
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    const nextOffset = offset + segLen;
    if (segLen < 2 || nextOffset > bytes.length) {
      kept.push(bytes.subarray(markerStart));
      break;
    }

    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) {
      const label =
        marker === 0xe1 ? "APP1 (EXIF/XMP)" : marker === 0xed ? "APP13 (IPTC)" : "COM (Comment)";
      removed.push(`${label} (${nextOffset - markerStart} B)`);
    } else {
      kept.push(bytes.subarray(markerStart, nextOffset));
    }

    offset = nextOffset;
  }

  const out = concatUint8Arrays(kept);
  return {
    format: "jpeg",
    bytes: out,
    originalBytes: bytes.byteLength,
    strippedBytes: out.byteLength,
    removedSegments: removed,
    changed: removed.length > 0,
  };
}

function stripPng(bytes: Uint8Array): StripResult {
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  const removed: string[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = readAscii(bytes, offset + 4, 4);
    const totalLen = 12 + length;
    if (offset + totalLen > bytes.length) {
      kept.push(bytes.subarray(offset));
      break;
    }

    if (PNG_STRIP_CHUNKS.has(type)) {
      removed.push(`${type} (${totalLen} B)`);
    } else {
      kept.push(bytes.subarray(offset, offset + totalLen));
    }

    offset += totalLen;
    if (type === "IEND") {
      if (offset < bytes.length) kept.push(bytes.subarray(offset));
      break;
    }
  }

  const out = concatUint8Arrays(kept);
  return {
    format: "png",
    bytes: out,
    originalBytes: bytes.byteLength,
    strippedBytes: out.byteLength,
    removedSegments: removed,
    changed: removed.length > 0,
  };
}

function stripWebp(bytes: Uint8Array): StripResult {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerCopy = bytes.slice(0, 12);
  const kept: Uint8Array[] = [headerCopy];
  const removed: string[] = [];
  let vp8xChunk: Uint8Array | null = null;
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourcc = readAscii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const paddedSize = size + (size % 2);
    const totalLen = 8 + paddedSize;
    if (offset + 8 + size > bytes.length) {
      kept.push(bytes.subarray(offset));
      break;
    }

    if (WEBP_STRIP_CHUNKS.has(fourcc)) {
      removed.push(`${fourcc.trim()} (${totalLen} B)`);
    } else if (fourcc === "VP8X" && size >= 10) {
      const copy = bytes.slice(offset, Math.min(bytes.length, offset + totalLen));
      vp8xChunk = copy;
      kept.push(copy);
    } else {
      kept.push(bytes.subarray(offset, Math.min(bytes.length, offset + totalLen)));
    }

    offset += totalLen;
  }

  // Clear EXIF (0x08) and XMP (0x04) feature flags in VP8X if present
  if (vp8xChunk && removed.length > 0) {
    vp8xChunk[8] = vp8xChunk[8] & ~(0x08 | 0x04);
  }

  const out = concatUint8Arrays(kept);
  const outView = new DataView(out.buffer, out.byteOffset, out.byteLength);
  outView.setUint32(4, Math.max(0, out.byteLength - 8), true);

  return {
    format: "webp",
    bytes: out,
    originalBytes: bytes.byteLength,
    strippedBytes: out.byteLength,
    removedSegments: removed,
    changed: removed.length > 0,
  };
}

/**
 * Losslessly strip metadata segments/chunks from JPEG, PNG, or WebP without re-encoding pixels.
 */
export function stripImageMetadata(bytes: Uint8Array): StripResult {
  const format = detectImageFormat(bytes);
  if (format === "jpeg") return stripJpeg(bytes);
  if (format === "png") return stripPng(bytes);
  if (format === "webp") return stripWebp(bytes);
  return {
    format: "unknown",
    bytes,
    originalBytes: bytes.byteLength,
    strippedBytes: bytes.byteLength,
    removedSegments: [],
    changed: false,
  };
}
