/**
 * Compact, pure TypeScript animated GIF89a encoder.
 * Features:
 * - Fast median-cut 256-color palette quantization per frame (with 5-5-5 lookup cache)
 * - Variable-code-width LZW compression (minCodeSize = 8)
 * - NETSCAPE2.0 looping application extension
 * - Per-frame centisecond delay via Graphic Control Extension
 */

export interface GifFrameInput {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  delayMs: number;
}

export interface GifEncodeOptions {
  /** Number of loops (0 = loop forever). Defaults to 0. */
  loop?: number;
  /** Maximum palette size (power of two up to 256). Defaults to 256. */
  maxColors?: number;
}

type RgbTuple = [number, number, number];

class ByteWriter {
  private chunks: number[] = [];

  writeByte(b: number): void {
    this.chunks.push(b & 0xff);
  }

  writeBytes(arr: ArrayLike<number>): void {
    for (let i = 0; i < arr.length; i++) {
      this.chunks.push(arr[i] & 0xff);
    }
  }

  writeAscii(str: string): void {
    for (let i = 0; i < str.length; i++) {
      this.chunks.push(str.charCodeAt(i) & 0xff);
    }
  }

  writeUint16LE(v: number): void {
    this.chunks.push(v & 0xff, (v >> 8) & 0xff);
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

/**
 * Fast median-cut quantization returning up to `maxColors` RGB tuples.
 */
function buildMedianCutPalette(rgba: Uint8ClampedArray, maxColors: number): RgbTuple[] {
  const pixelCount = Math.floor(rgba.length / 4);
  const stride = Math.max(1, Math.floor(pixelCount / 16000));
  const samples: RgbTuple[] = [];

  for (let i = 0; i < pixelCount; i += stride) {
    const idx = i * 4;
    const a = rgba[idx + 3];
    if (a < 16) {
      samples.push([255, 255, 255]);
    } else {
      samples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
    }
  }

  if (samples.length === 0) return [[0, 0, 0]];

  const buckets: RgbTuple[][] = [samples];

  while (buckets.length < maxColors) {
    let splitIdx = -1;
    let bestRange = -1;
    let splitChannel = 0;

    for (let b = 0; b < buckets.length; b++) {
      const bucket = buckets[b];
      if (bucket.length < 2) continue;

      let rMin = 255, rMax = 0;
      let gMin = 255, gMax = 0;
      let bMin = 255, bMax = 0;
      for (let i = 0; i < bucket.length; i++) {
        const [r, g, bl] = bucket[i];
        if (r < rMin) rMin = r;
        if (r > rMax) rMax = r;
        if (g < gMin) gMin = g;
        if (g > gMax) gMax = g;
        if (bl < bMin) bMin = bl;
        if (bl > bMax) bMax = bl;
      }

      const rRange = rMax - rMin;
      const gRange = gMax - gMin;
      const bRange = bMax - bMin;
      const maxR = Math.max(rRange, gRange, bRange);
      if (maxR > bestRange) {
        bestRange = maxR;
        splitIdx = b;
        splitChannel = maxR === gRange ? 1 : maxR === rRange ? 0 : 2;
      }
    }

    if (splitIdx === -1 || bestRange === 0) break;

    const bucket = buckets[splitIdx];
    bucket.sort((p1, p2) => p1[splitChannel] - p2[splitChannel]);
    const mid = bucket.length >> 1;
    buckets.splice(splitIdx, 1, bucket.slice(0, mid), bucket.slice(mid));
  }

  const palette: RgbTuple[] = buckets.map((bucket) => {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let i = 0; i < bucket.length; i++) {
      rSum += bucket[i][0];
      gSum += bucket[i][1];
      bSum += bucket[i][2];
    }
    const len = Math.max(1, bucket.length);
    return [Math.round(rSum / len), Math.round(gSum / len), Math.round(bSum / len)];
  });

  while (palette.length < 256) {
    palette.push([0, 0, 0]);
  }
  return palette;
}

/**
 * Map RGBA pixels to palette indices using a 15-bit RGB lookup cache.
 */
function quantizePixels(rgba: Uint8ClampedArray, palette: RgbTuple[]): Uint8Array {
  const pixelCount = Math.floor(rgba.length / 4);
  const indices = new Uint8Array(pixelCount);
  const cache = new Int16Array(32768);
  cache.fill(-1);

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx + 3] < 16 ? 255 : rgba[idx];
    const g = rgba[idx + 3] < 16 ? 255 : rgba[idx + 1];
    const b = rgba[idx + 3] < 16 ? 255 : rgba[idx + 2];

    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let best = cache[key];
    if (best === -1) {
      let bestDist = Infinity;
      best = 0;
      for (let p = 0; p < palette.length; p++) {
        const pr = palette[p][0];
        const pg = palette[p][1];
        const pb = palette[p][2];
        const dr = r - pr;
        const dg = g - pg;
        const db = b - pb;
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          best = p;
          if (dist === 0) break;
        }
      }
      cache[key] = best;
    }
    indices[i] = best;
  }

  return indices;
}

/**
 * LZW compress palette indices into GIF sub-blocks (minCodeSize = 8).
 */
function writeLzwData(writer: ByteWriter, indices: Uint8Array, minCodeSize = 8): void {
  writer.writeByte(minCodeSize);

  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const maxCodeLimit = 4096;

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  // Dictionary: hash map from (prefix << 8) | suffix -> code
  let dict = new Map<number, number>();

  const subBlock: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;

  const flushSubBlock = () => {
    if (subBlock.length === 0) return;
    writer.writeByte(subBlock.length);
    writer.writeBytes(subBlock);
    subBlock.length = 0;
  };

  const emitCode = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      subBlock.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
      if (subBlock.length === 255) flushSubBlock();
    }
  };

  emitCode(clearCode);

  if (indices.length > 0) {
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const existing = dict.get(key);
      if (existing !== undefined) {
        prefix = existing;
      } else {
        emitCode(prefix);
        if (nextCode < maxCodeLimit) {
          dict.set(key, nextCode++);
          if (nextCode > 1 << codeSize && codeSize < 12) {
            codeSize++;
          }
        } else {
          emitCode(clearCode);
          dict = new Map<number, number>();
          codeSize = minCodeSize + 1;
          nextCode = eoiCode + 1;
        }
        prefix = k;
      }
    }
    emitCode(prefix);
  }

  emitCode(eoiCode);

  if (bitCount > 0) {
    subBlock.push(bitBuffer & 0xff);
  }
  flushSubBlock();
  writer.writeByte(0); // Block terminator
}

/**
 * Encode ordered RGBA frames into a looping animated GIF89a Blob.
 */
export function encodeAnimatedGif(
  frames: GifFrameInput[],
  options?: GifEncodeOptions
): Blob {
  if (frames.length === 0) {
    throw new Error("At least one frame is required to encode a GIF.");
  }

  const width = frames[0].width;
  const height = frames[0].height;
  const loop = Math.max(0, options?.loop ?? 0);
  const maxColors = Math.max(16, Math.min(256, options?.maxColors ?? 256));

  const writer = new ByteWriter();

  // Header
  writer.writeAscii("GIF89a");

  // Logical Screen Descriptor (no global color table; each frame carries a local palette)
  writer.writeUint16LE(width);
  writer.writeUint16LE(height);
  writer.writeByte(0x70); // Color resolution = 8 bits (no GCT)
  writer.writeByte(0); // Background color index
  writer.writeByte(0); // Pixel aspect ratio

  // NETSCAPE2.0 looping extension (if animated)
  if (frames.length > 1) {
    writer.writeByte(0x21); // Extension introducer
    writer.writeByte(0xff); // Application extension label
    writer.writeByte(11); // Block size
    writer.writeAscii("NETSCAPE2.0");
    writer.writeByte(3); // Sub-block size
    writer.writeByte(1); // Sub-block ID
    writer.writeUint16LE(loop); // 0 = loop forever
    writer.writeByte(0); // Terminator
  }

  for (const frame of frames) {
    const palette = buildMedianCutPalette(frame.data, maxColors);
    const indices = quantizePixels(frame.data, palette);
    const delayCs = Math.max(2, Math.round(frame.delayMs / 10));

    // Graphic Control Extension
    writer.writeByte(0x21); // Extension introducer
    writer.writeByte(0xf9); // Graphic control label
    writer.writeByte(4); // Byte size
    writer.writeByte(0x08); // Disposal: restore to background (2 << 2)
    writer.writeUint16LE(delayCs);
    writer.writeByte(0); // Transparent index (unused)
    writer.writeByte(0); // Terminator

    // Image Descriptor
    writer.writeByte(0x2c); // Image separator
    writer.writeUint16LE(0); // Left
    writer.writeUint16LE(0); // Top
    writer.writeUint16LE(frame.width);
    writer.writeUint16LE(frame.height);
    writer.writeByte(0x87); // Local color table flag = 1, size = 256 (7 => 2^(7+1))

    // Local Color Table (256 × 3 RGB bytes)
    for (let i = 0; i < 256; i++) {
      writer.writeByte(palette[i][0]);
      writer.writeByte(palette[i][1]);
      writer.writeByte(palette[i][2]);
    }

    // LZW Image Data
    writeLzwData(writer, indices, 8);
  }

  // GIF Trailer
  writer.writeByte(0x3b);

  const bytes = writer.toUint8Array();
  return new Blob([bytes.buffer as ArrayBuffer], { type: "image/gif" });
}
