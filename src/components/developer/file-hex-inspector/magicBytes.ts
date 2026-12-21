export interface MagicSignature {
  id: string;
  label: string;
  mime: string;
  category: string;
  exts: string[];
  offset: number;
  bytes: (number | null)[]; // null acts as wildcard
  asciiCheck?: { offset: number; values: string[] };
}

function hex(str: string): (number | null)[] {
  return str
    .trim()
    .split(/\s+/)
    .map((t) => (t === "??" ? null : parseInt(t, 16)));
}

// 44 magic byte signatures
export const MAGIC_SIGNATURES: MagicSignature[] = [
  { id: "png", label: "PNG Image", mime: "image/png", category: "Image", exts: ["png"], offset: 0, bytes: hex("89 50 4E 47 0D 0A 1A 0A") },
  { id: "jpeg", label: "JPEG Image", mime: "image/jpeg", category: "Image", exts: ["jpg", "jpeg", "jpe", "jfif"], offset: 0, bytes: hex("FF D8 FF") },
  { id: "gif89a", label: "GIF89a Image", mime: "image/gif", category: "Image", exts: ["gif"], offset: 0, bytes: hex("47 49 46 38 39 61") },
  { id: "gif87a", label: "GIF87a Image", mime: "image/gif", category: "Image", exts: ["gif"], offset: 0, bytes: hex("47 49 46 38 37 61") },
  { id: "webp", label: "WebP Image", mime: "image/webp", category: "Image", exts: ["webp"], offset: 0, bytes: hex("52 49 46 46 ?? ?? ?? ?? 57 45 42 50") },
  { id: "avif", label: "AVIF Image", mime: "image/avif", category: "Image", exts: ["avif"], offset: 4, bytes: hex("66 74 79 70 61 76 69 66") },
  { id: "heic", label: "HEIC / HEIF Image", mime: "image/heic", category: "Image", exts: ["heic", "heif"], offset: 4, bytes: hex("66 74 79 70"), asciiCheck: { offset: 8, values: ["heic", "heix", "hevc", "mif1", "msf1"] } },
  { id: "bmp", label: "BMP Bitmap", mime: "image/bmp", category: "Image", exts: ["bmp", "dib"], offset: 0, bytes: hex("42 4D") },
  { id: "ico", label: "ICO Icon", mime: "image/x-icon", category: "Image", exts: ["ico"], offset: 0, bytes: hex("00 00 01 00") },
  { id: "tiff-le", label: "TIFF Image (LE)", mime: "image/tiff", category: "Image", exts: ["tif", "tiff"], offset: 0, bytes: hex("49 49 2A 00") },
  { id: "tiff-be", label: "TIFF Image (BE)", mime: "image/tiff", category: "Image", exts: ["tif", "tiff"], offset: 0, bytes: hex("4D 4D 00 2A") },
  { id: "psd", label: "Adobe Photoshop PSD", mime: "image/vnd.adobe.photoshop", category: "Image", exts: ["psd"], offset: 0, bytes: hex("38 42 50 53") },
  { id: "pdf", label: "PDF Document", mime: "application/pdf", category: "Document", exts: ["pdf"], offset: 0, bytes: hex("25 50 44 46 2D") },
  { id: "rtf", label: "RTF Document", mime: "application/rtf", category: "Document", exts: ["rtf"], offset: 0, bytes: hex("7B 5C 72 74 66") },
  { id: "ole", label: "Legacy Office (DOC/XLS/PPT)", mime: "application/x-ole-storage", category: "Document", exts: ["doc", "xls", "ppt", "msi", "msg"], offset: 0, bytes: hex("D0 CF 11 E0 A1 B1 1A E1") },
  { id: "zip", label: "ZIP Archive (or DOCX/XLSX/APK/JAR)", mime: "application/zip", category: "Archive", exts: ["zip", "docx", "xlsx", "pptx", "apk", "jar", "epub", "odt", "ods", "xpi", "whl"], offset: 0, bytes: hex("50 4B 03 04") },
  { id: "zip-empty", label: "ZIP Archive (Empty)", mime: "application/zip", category: "Archive", exts: ["zip"], offset: 0, bytes: hex("50 4B 05 06") },
  { id: "gzip", label: "GZIP Compressed Stream", mime: "application/gzip", category: "Archive", exts: ["gz", "tgz"], offset: 0, bytes: hex("1F 8B 08") },
  { id: "bzip2", label: "BZIP2 Archive", mime: "application/x-bzip2", category: "Archive", exts: ["bz2"], offset: 0, bytes: hex("42 5A 68") },
  { id: "xz", label: "XZ Compressed Stream", mime: "application/x-xz", category: "Archive", exts: ["xz"], offset: 0, bytes: hex("FD 37 7A 58 5A 00") },
  { id: "zstd", label: "Zstandard (zstd) Stream", mime: "application/zstd", category: "Archive", exts: ["zst", "zstd"], offset: 0, bytes: hex("28 B5 2F FD") },
  { id: "tar", label: "POSIX TAR Archive", mime: "application/x-tar", category: "Archive", exts: ["tar"], offset: 257, bytes: hex("75 73 74 61 72") },
  { id: "7z", label: "7-Zip Archive", mime: "application/x-7z-compressed", category: "Archive", exts: ["7z"], offset: 0, bytes: hex("37 7A BC AF 27 1C") },
  { id: "rar5", label: "RAR5 Archive", mime: "application/vnd.rar", category: "Archive", exts: ["rar"], offset: 0, bytes: hex("52 61 72 21 1A 07 01 00") },
  { id: "rar4", label: "RAR4 Archive", mime: "application/vnd.rar", category: "Archive", exts: ["rar"], offset: 0, bytes: hex("52 61 72 21 1A 07 00") },
  { id: "wasm", label: "WebAssembly Binary", mime: "application/wasm", category: "Executable", exts: ["wasm"], offset: 0, bytes: hex("00 61 73 6D") },
  { id: "elf", label: "ELF Executable / Shared Object", mime: "application/x-elf", category: "Executable", exts: ["elf", "so", "o", "bin", ""], offset: 0, bytes: hex("7F 45 4C 46") },
  { id: "macho-64", label: "Mach-O 64-bit (LE)", mime: "application/x-mach-binary", category: "Executable", exts: ["dylib", "bin", ""], offset: 0, bytes: hex("CF FA ED FE") },
  { id: "macho-32", label: "Mach-O 32-bit (LE)", mime: "application/x-mach-binary", category: "Executable", exts: ["dylib", "bin", ""], offset: 0, bytes: hex("CE FA ED FE") },
  { id: "macho-fat", label: "Mach-O Universal (Fat) Binary", mime: "application/x-mach-binary", category: "Executable", exts: ["dylib", "bin", ""], offset: 0, bytes: hex("CA FE BA BE") },
  { id: "pe", label: "PE / DOS Executable (EXE/DLL)", mime: "application/vnd.microsoft.portable-executable", category: "Executable", exts: ["exe", "dll", "sys", "efi"], offset: 0, bytes: hex("4D 5A") },
  { id: "sqlite", label: "SQLite 3 Database", mime: "application/vnd.sqlite3", category: "Database", exts: ["sqlite", "sqlite3", "db"], offset: 0, bytes: hex("53 51 4C 69 74 65 20 66 6F 72 6D 61 74 20 33 00") },
  { id: "mp4", label: "MP4 / QuickTime Media", mime: "video/mp4", category: "Media", exts: ["mp4", "m4v", "m4a", "mov"], offset: 4, bytes: hex("66 74 79 70"), asciiCheck: { offset: 8, values: ["isom", "iso2", "mp41", "mp42", "M4A ", "M4V ", "qt  ", "avc1", "dash"] } },
  { id: "webm-mkv", label: "WebM / Matroska (MKV)", mime: "video/webm", category: "Media", exts: ["webm", "mkv", "mka"], offset: 0, bytes: hex("1A 45 DF A3") },
  { id: "avi", label: "AVI Video", mime: "video/x-msvideo", category: "Media", exts: ["avi"], offset: 0, bytes: hex("52 49 46 46 ?? ?? ?? ?? 41 56 49 20") },
  { id: "mp3-id3", label: "MP3 Audio (ID3v2)", mime: "audio/mpeg", category: "Media", exts: ["mp3"], offset: 0, bytes: hex("49 44 33") },
  { id: "mp3-sync", label: "MP3 Audio (MPEG Frame)", mime: "audio/mpeg", category: "Media", exts: ["mp3"], offset: 0, bytes: hex("FF FB") },
  { id: "wav", label: "WAV Audio", mime: "audio/wav", category: "Media", exts: ["wav"], offset: 0, bytes: hex("52 49 46 46 ?? ?? ?? ?? 57 41 56 45") },
  { id: "flac", label: "FLAC Lossless Audio", mime: "audio/flac", category: "Media", exts: ["flac"], offset: 0, bytes: hex("66 4C 61 43") },
  { id: "ogg", label: "OGG Media Container", mime: "audio/ogg", category: "Media", exts: ["ogg", "oga", "ogv", "opus"], offset: 0, bytes: hex("4F 67 67 53") },
  { id: "woff2", label: "WOFF2 Web Font", mime: "font/woff2", category: "Font", exts: ["woff2"], offset: 0, bytes: hex("77 4F 46 32") },
  { id: "woff", label: "WOFF Web Font", mime: "font/woff", category: "Font", exts: ["woff"], offset: 0, bytes: hex("77 4F 46 46") },
  { id: "ttf", label: "TrueType Font (TTF)", mime: "font/ttf", category: "Font", exts: ["ttf"], offset: 0, bytes: hex("00 01 00 00") },
  { id: "otf", label: "OpenType Font (OTF)", mime: "font/otf", category: "Font", exts: ["otf"], offset: 0, bytes: hex("4F 54 54 4F") },
];

export interface DetectionResult {
  matched: MagicSignature | null;
  extension: string;
  mismatch: boolean;
  isTextLikely: boolean;
}

export function detectMagicSignature(headerBytes: Uint8Array, filename: string): DetectionResult {
  const parts = filename.split(".");
  const extension = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : "";

  for (const sig of MAGIC_SIGNATURES) {
    if (headerBytes.length < sig.offset + sig.bytes.length) continue;
    let ok = true;
    for (let i = 0; i < sig.bytes.length; i++) {
      const expected = sig.bytes[i];
      if (expected !== null && headerBytes[sig.offset + i] !== expected) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    if (sig.asciiCheck) {
      const slice = headerBytes.slice(sig.asciiCheck.offset, sig.asciiCheck.offset + 4);
      const text = String.fromCharCode(...slice);
      if (!sig.asciiCheck.values.includes(text)) continue;
    }
    const mismatch =
      Boolean(extension) && sig.exts.length > 0 && !sig.exts.includes(extension);
    return { matched: sig, extension, mismatch, isTextLikely: false };
  }

  // Quick printable UTF-8/ASCII heuristic
  const sampleLen = Math.min(headerBytes.length, 256);
  let printable = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = headerBytes[i];
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b <= 126)) printable++;
  }
  const isTextLikely = sampleLen > 0 && printable / sampleLen > 0.9;
  return { matched: null, extension, mismatch: false, isTextLikely };
}

export function bytesToHexRow(bytes: Uint8Array, offset: number, width = 16): {
  offsetHex: string;
  hexCols: string[];
  ascii: string;
} {
  const hexCols: string[] = [];
  let ascii = "";
  for (let i = 0; i < width; i++) {
    if (i < bytes.length) {
      const b = bytes[i];
      hexCols.push(b.toString(16).toUpperCase().padStart(2, "0"));
      ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : ".";
    } else {
      hexCols.push("  ");
      ascii += " ";
    }
  }
  return {
    offsetHex: offset.toString(16).toUpperCase().padStart(8, "0"),
    hexCols,
    ascii,
  };
}

export function createSamplePngFile(): File {
  // Minimal valid 1x1 PNG binary with recognizable magic header and chunks
  const sampleHex =
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082";
  const bytes = new Uint8Array(sampleHex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(sampleHex.slice(i * 2, i * 2 + 2), 16);
  }
  return new File([bytes], "sample-1x1.png", { type: "image/png" });
}
