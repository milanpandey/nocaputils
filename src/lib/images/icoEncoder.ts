/**
 * Pure TypeScript multi-resolution ICO binary encoder.
 * Packs PNG byte arrays (e.g. 16×16, 32×32, 48×48, 256×256) into a valid
 * Windows/browser `.ico` container using ICONDIR + ICONDIRENTRY headers.
 */

export interface IcoPngEntry {
  width: number;
  height: number;
  data: Uint8Array;
}

/**
 * Pack one or more PNG-encoded square icons into a valid `.ico` Uint8Array.
 * Per the ICO specification, dimensions of 256 are encoded as 0 in the header byte.
 */
export function encodeIcoFromPngBuffers(entries: IcoPngEntry[]): Uint8Array {
  if (entries.length === 0) {
    throw new Error("At least one PNG entry is required to encode an ICO file.");
  }

  const headerSize = 6;
  const dirEntrySize = 16;
  const dirTotalSize = headerSize + entries.length * dirEntrySize;

  let payloadSize = 0;
  for (const entry of entries) {
    if (entry.width < 1 || entry.width > 256 || entry.height < 1 || entry.height > 256) {
      throw new Error(`ICO entry dimensions must be between 1 and 256 (got ${entry.width}x${entry.height}).`);
    }
    payloadSize += entry.data.byteLength;
  }

  const output = new Uint8Array(dirTotalSize + payloadSize);
  const view = new DataView(output.buffer);

  // ICONDIR (6 bytes, little-endian)
  view.setUint16(0, 0, true); // Reserved, must be 0
  view.setUint16(2, 1, true); // Image type: 1 = ICO
  view.setUint16(4, entries.length, true); // Number of images

  let dataOffset = dirTotalSize;

  entries.forEach((entry, index) => {
    const entryOffset = headerSize + index * dirEntrySize;
    output[entryOffset + 0] = entry.width >= 256 ? 0 : entry.width;
    output[entryOffset + 1] = entry.height >= 256 ? 0 : entry.height;
    output[entryOffset + 2] = 0; // Color palette count (0 for PNG / truecolor)
    output[entryOffset + 3] = 0; // Reserved
    view.setUint16(entryOffset + 4, 1, true); // Color planes
    view.setUint16(entryOffset + 6, 32, true); // Bits per pixel
    view.setUint32(entryOffset + 8, entry.data.byteLength, true); // Image data size
    view.setUint32(entryOffset + 12, dataOffset, true); // Offset to PNG data

    output.set(entry.data, dataOffset);
    dataOffset += entry.data.byteLength;
  });

  return output;
}

/**
 * Render an image source onto a square canvas of `size`×`size` and return PNG bytes.
 */
export async function renderSourceToPngBytes(
  source: CanvasImageSource,
  size: number,
  options?: { background?: string; paddingRatio?: number; radiusRatio?: number }
): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const radius = Math.max(0, Math.min(0.5, options?.radiusRatio ?? 0)) * size;
  if (radius > 0) {
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, radius);
    ctx.clip();
  }

  if (options?.background && options.background !== "transparent") {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, size, size);
  }

  const padding = Math.max(0, Math.min(0.4, options?.paddingRatio ?? 0)) * size;
  const inner = size - padding * 2;
  ctx.drawImage(source, padding, padding, inner, inner);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("Failed to encode PNG frame for ICO."));
    }, "image/png");
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Encode an image source (canvas, img, bitmap) into a multi-resolution `.ico` Blob.
 */
export async function encodeIcoFromSource(
  source: CanvasImageSource,
  sizes: number[] = [16, 32, 48]
): Promise<Blob> {
  const uniqueSizes = Array.from(new Set(sizes.map((s) => Math.max(1, Math.min(256, Math.round(s)))))).sort(
    (a, b) => a - b
  );
  const entries: IcoPngEntry[] = [];
  for (const size of uniqueSizes) {
    const data = await renderSourceToPngBytes(source, size);
    entries.push({ width: size, height: size, data });
  }
  const icoBytes = encodeIcoFromPngBuffers(entries);
  return new Blob([icoBytes.buffer as ArrayBuffer], { type: "image/x-icon" });
}
