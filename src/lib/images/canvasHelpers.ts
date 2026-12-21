/**
 * Shared client-side Canvas 2D image helpers for Wave 1 Image & Screenshot Studios.
 * 100% local in-browser processing — zero external network requests.
 */

export function sanitizeFilenameBase(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, "");
  const cleaned = withoutExt
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "image";
}

export function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image file."));
    img.src = url;
  });
}

export async function loadImageFromFile(file: File): Promise<{
  image: HTMLImageElement;
  width: number;
  height: number;
  url: string;
}> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImageFromUrl(url);
    return {
      image,
      width: image.naturalWidth || image.width || 512,
      height: image.naturalHeight || image.height || 512,
      url,
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode image as ${mimeType}.`));
      },
      mimeType,
      quality
    );
  });
}

const mimeSupportCache = new Map<string, boolean>();

/**
 * Feature-detect whether the current browser can genuinely encode a given image MIME type.
 */
export function supportsCanvasMimeType(mimeType: string): boolean {
  if (typeof document === "undefined") return mimeType !== "image/avif";
  if (mimeSupportCache.has(mimeType)) return mimeSupportCache.get(mimeType)!;
  if (mimeType === "image/png" || mimeType === "image/jpeg") {
    mimeSupportCache.set(mimeType, true);
    return true;
  }
  try {
    const c = document.createElement("canvas");
    c.width = 2;
    c.height = 2;
    const dataUrl = c.toDataURL(mimeType);
    const ok = dataUrl.startsWith(`data:${mimeType}`);
    mimeSupportCache.set(mimeType, ok);
    return ok;
  } catch {
    mimeSupportCache.set(mimeType, false);
    return false;
  }
}

/**
 * Pure TypeScript 24-bit uncompressed BMP encoder (guarantees BMP output across all browsers).
 */
export function encodeBmpFromCanvas(canvas: HTMLCanvasElement): Blob {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelArraySize = rowStride * height;
  const fileSize = 54 + pixelArraySize;
  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // BITMAPFILEHEADER (14 bytes)
  bytes[0] = 0x42; // 'B'
  bytes[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true); // Offset to pixel array

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true); // Bottom-up rows
  view.setUint16(26, 1, true); // Planes
  view.setUint16(28, 24, true); // Bits per pixel
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true); // ~72 DPI
  view.setInt32(42, 2835, true);

  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4;
    const dstRow = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const si = srcRow + x * 4;
      const a = imgData[si + 3] / 255;
      // Composite alpha onto white
      const r = Math.round(imgData[si] * a + 255 * (1 - a));
      const g = Math.round(imgData[si + 1] * a + 255 * (1 - a));
      const b = Math.round(imgData[si + 2] * a + 255 * (1 - a));
      const di = dstRow + x * 3;
      bytes[di] = b;
      bytes[di + 1] = g;
      bytes[di + 2] = r;
    }
  }

  return new Blob([buf], { type: "image/bmp" });
}

export function extractImagesFromClipboard(e: ClipboardEvent): File[] {
  const items = e.clipboardData?.items;
  if (!items) return [];
  const files: File[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const f = item.getAsFile();
      if (f) files.push(f);
    }
  }
  return files;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

export type SampleKind = "photo" | "screenshot" | "signature" | "chroma" | "badge" | "slide";

/**
 * Synthesize high-quality in-memory sample PNG files strictly on Canvas 2D (zero network).
 */
export async function generateSampleImageFile(
  kind: SampleKind,
  variant = 0
): Promise<File> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable.");

  if (kind === "photo") {
    canvas.width = 1280;
    canvas.height = 800;
    const sky = ctx.createLinearGradient(0, 0, 0, 520);
    sky.addColorStop(0, "#1d3557");
    sky.addColorStop(0.55, "#457b9d");
    sky.addColorStop(1, "#f4a261");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1280, 800);

    // Sun disc
    ctx.fillStyle = "#f2ef13";
    ctx.beginPath();
    ctx.arc(920, 260, 86, 0, Math.PI * 2);
    ctx.fill();

    // Layered mountains
    ctx.fillStyle = "#264653";
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.lineTo(240, 350);
    ctx.lineTo(480, 510);
    ctx.lineTo(740, 320);
    ctx.lineTo(1040, 490);
    ctx.lineTo(1280, 380);
    ctx.lineTo(1280, 800);
    ctx.lineTo(0, 800);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#162933";
    ctx.beginPath();
    ctx.moveTo(0, 630);
    ctx.lineTo(310, 460);
    ctx.lineTo(620, 610);
    ctx.lineTo(960, 440);
    ctx.lineTo(1280, 590);
    ctx.lineTo(1280, 800);
    ctx.lineTo(0, 800);
    ctx.closePath();
    ctx.fill();

    // Subtle film texture
    for (let i = 0; i < 650; i++) {
      const x = (i * 197) % 1280;
      const y = (i * 353) % 800;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
      ctx.fillRect(x, y, 2, 2);
    }

    ctx.fillStyle = "#f5f3ed";
    ctx.font = "700 28px system-ui, sans-serif";
    ctx.fillText("nocaputils · Local Sample Graphic", 56, 742);
  } else if (kind === "screenshot") {
    canvas.width = 1200;
    canvas.height = 750;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, 1200, 750);

    // Mock dashboard header
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 1200, 68);
    ctx.fillStyle = "#f2ef13";
    ctx.fillRect(32, 20, 28, 28);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillText("Local Analytics", 76, 42);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 16px system-ui, sans-serif";
    ctx.fillText("Overview     Endpoints     Privacy Log", 830, 40);

    // Cards
    const cards = [
      { label: "Processed Locally", val: "14,280", accent: "#54d88d" },
      { label: "Bytes Uploaded", val: "0 B", accent: "#f2ef13" },
      { label: "Median Latency", val: "18 ms", accent: "#38bdf8" },
    ];
    cards.forEach((c, i) => {
      const x = 44 + i * 380;
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(x, 108, 352, 160);
      ctx.fillStyle = c.accent;
      ctx.fillRect(x, 108, 352, 6);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 16px system-ui, sans-serif";
      ctx.fillText(c.label, x + 28, 156);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 52px system-ui, sans-serif";
      ctx.fillText(c.val, x + 28, 224);
    });

    // Bar chart panel
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(44, 304, 1112, 398);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.fillText("API Secret (Demo): sk_live_demo_99482_redacted_test", 78, 354);
    const bars = [140, 210, 175, 250, 220, 290, 260, 310, 240, 275];
    bars.forEach((h, i) => {
      const x = 80 + i * 102;
      ctx.fillStyle = i === 7 ? "#f2ef13" : "#38bdf8";
      ctx.fillRect(x, 650 - h * 0.85, 68, h * 0.85);
    });
  } else if (kind === "signature") {
    canvas.width = 960;
    canvas.height = 420;
    // Warm paper background with subtle shadow gradient
    const bg = ctx.createLinearGradient(0, 0, 960, 420);
    bg.addColorStop(0, "#f7f5f0");
    bg.addColorStop(1, "#e7e2d5");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 960, 420);

    // Subtle paper grain
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = "rgba(80,70,50,0.035)";
      ctx.fillRect((i * 131) % 960, (i * 211) % 420, 3, 2);
    }

    // Crisp handwritten signature stroke
    ctx.strokeStyle = "#182848";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(110, 285);
    ctx.bezierCurveTo(170, 95, 240, 95, 195, 280);
    ctx.bezierCurveTo(160, 340, 295, 190, 330, 240);
    ctx.bezierCurveTo(355, 285, 420, 175, 445, 235);
    ctx.bezierCurveTo(465, 280, 520, 200, 555, 240);
    ctx.bezierCurveTo(585, 275, 650, 145, 685, 215);
    ctx.bezierCurveTo(710, 265, 760, 220, 845, 230);
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(140, 315);
    ctx.quadraticCurveTo(490, 290, 810, 310);
    ctx.stroke();
  } else if (kind === "chroma") {
    canvas.width = 960;
    canvas.height = 640;
    ctx.fillStyle = "#00c853";
    ctx.fillRect(0, 0, 960, 640);

    // Subject silhouette / product card
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.roundRect(300, 110, 360, 420, 28);
    ctx.fill();

    ctx.fillStyle = "#f2ef13";
    ctx.beginPath();
    ctx.arc(480, 265, 84, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "800 38px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CUTOUT", 480, 435);
    ctx.font = "600 20px system-ui, sans-serif";
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("Green Screen Demo", 480, 474);
  } else if (kind === "badge") {
    canvas.width = 512;
    canvas.height = 512;
    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = "#f2ef13";
    ctx.fillRect(48, 48, 416, 416);
    ctx.fillStyle = "#111111";
    ctx.fillRect(108, 108, 130, 130);
    ctx.fillRect(274, 274, 130, 130);
    ctx.fillStyle = "#111111";
    ctx.font = "900 120px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", 340, 178);
    ctx.fillText("C", 174, 344);
  } else {
    // slide
    const palettes = [
      { bg: "#111827", accent: "#f2ef13", ink: "#f8fafc", title: "Step 01 · Capture" },
      { bg: "#1d4ed8", accent: "#54d88d", ink: "#f8fafc", title: "Step 02 · Edit" },
      { bg: "#f2ef13", accent: "#111111", ink: "#111111", title: "Step 03 · Export" },
    ];
    const p = palettes[variant % palettes.length];
    canvas.width = 800;
    canvas.height = 500;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, 800, 500);
    ctx.fillStyle = p.accent;
    ctx.fillRect(48, 48, 704, 18);
    ctx.fillRect(48, 434, 704, 18);
    ctx.fillStyle = p.ink;
    ctx.font = "900 58px system-ui, sans-serif";
    ctx.fillText(p.title, 56, 235);
    ctx.font = "600 26px system-ui, sans-serif";
    ctx.fillText(`Local Frame #${variant + 1} · nocaputils`, 56, 295);
  }

  const blob = await canvasToBlob(canvas, "image/png");
  const filename =
    kind === "slide" ? `sample-slide-${variant + 1}.png` : `sample-${kind}.png`;
  return new File([blob], filename, { type: "image/png" });
}

/**
 * Create a sample JPEG with real synthetic EXIF/IFD0 + GPS metadata bytes
 * so users can test the EXIF Inspector & Lossless Scrubber immediately without uploading photos.
 */
export async function generateSampleJpegWithExif(): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 640;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 960, 640);
  grad.addColorStop(0, "#264653");
  grad.addColorStop(1, "#2a9d8f");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 640);
  ctx.fillStyle = "#f2ef13";
  ctx.fillRect(70, 70, 110, 110);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 44px system-ui, sans-serif";
  ctx.fillText("Sample Photo with EXIF + GPS", 70, 320);
  ctx.font = "600 24px system-ui, sans-serif";
  ctx.fillText("Click 'Strip metadata losslessly' to verify removal", 70, 372);

  const jpegBlob = await canvasToBlob(canvas, "image/jpeg", 0.9);
  const rawJpeg = new Uint8Array(await jpegBlob.arrayBuffer());

  // Construct minimal valid TIFF/EXIF APP1 segment (little-endian "II")
  const tiff: number[] = [];
  const pushU16 = (v: number) => tiff.push(v & 0xff, (v >> 8) & 0xff);
  const pushU32 = (v: number) =>
    tiff.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);
  const pushAscii = (s: string) => {
    for (let i = 0; i < s.length; i++) tiff.push(s.charCodeAt(i));
    tiff.push(0);
  };

  // Header
  tiff.push(0x49, 0x49); // "II"
  pushU16(42);
  pushU32(8); // IFD0 offset

  // Reserve space for IFD0 (5 entries + nextIFD = 2 + 5*12 + 4 = 66 bytes -> starts at 8, ends at 74)
  const makeStr = "DemoCam Labs";
  const modelStr = "Pocket Pro X";
  const softStr = "nocaputils Sample v1";
  const dateStr = "2026:12:19 10:15:30";

  const makeOff = 74;
  const modelOff = makeOff + makeStr.length + 1;
  const softOff = modelOff + modelStr.length + 1;
  const dateOff = softOff + softStr.length + 1;
  const gpsIfdOff = dateOff + dateStr.length + 1;

  // GPS IFD (4 entries: LatRef, Lat, LonRef, Lon = 2 + 4*12 + 4 = 54 bytes)
  const latOff = gpsIfdOff + 54;
  const lonOff = latOff + 24;

  // IFD0
  pushU16(5);
  // Make
  pushU16(0x010f); pushU16(2); pushU32(makeStr.length + 1); pushU32(makeOff);
  // Model
  pushU16(0x0110); pushU16(2); pushU32(modelStr.length + 1); pushU32(modelOff);
  // Software
  pushU16(0x0131); pushU16(2); pushU32(softStr.length + 1); pushU32(softOff);
  // DateTime
  pushU16(0x0132); pushU16(2); pushU32(dateStr.length + 1); pushU32(dateOff);
  // GPSInfoIFDPointer
  pushU16(0x8825); pushU16(4); pushU32(1); pushU32(gpsIfdOff);
  pushU32(0); // Next IFD

  pushAscii(makeStr);
  pushAscii(modelStr);
  pushAscii(softStr);
  pushAscii(dateStr);

  // GPS IFD: 37.7749° N, 122.4194° W
  pushU16(4);
  // LatRef = "N\0"
  pushU16(0x0001); pushU16(2); pushU32(2); tiff.push(0x4e, 0, 0, 0);
  // Lat (3 rationals)
  pushU16(0x0002); pushU16(5); pushU32(3); pushU32(latOff);
  // LonRef = "W\0"
  pushU16(0x0003); pushU16(2); pushU32(2); tiff.push(0x57, 0, 0, 0);
  // Lon (3 rationals)
  pushU16(0x0004); pushU16(5); pushU32(3); pushU32(lonOff);
  pushU32(0);

  // Lat: 37/1, 46/1, 2964/100
  pushU32(37); pushU32(1); pushU32(46); pushU32(1); pushU32(2964); pushU32(100);
  // Lon: 122/1, 25/1, 984/100
  pushU32(122); pushU32(1); pushU32(25); pushU32(1); pushU32(984); pushU32(100);

  const exifPayload = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff]);
  const app1Len = exifPayload.byteLength + 2;
  const app1Segment = new Uint8Array(2 + app1Len);
  app1Segment[0] = 0xff;
  app1Segment[1] = 0xe1;
  app1Segment[2] = (app1Len >> 8) & 0xff;
  app1Segment[3] = app1Len & 0xff;
  app1Segment.set(exifPayload, 4);

  // Also append a JPEG comment segment (COM)
  const commentText = "Captured with demo privacy sample — strip before sharing.";
  const comLen = commentText.length + 2;
  const comSegment = new Uint8Array(2 + comLen);
  comSegment[0] = 0xff;
  comSegment[1] = 0xfe;
  comSegment[2] = (comLen >> 8) & 0xff;
  comSegment[3] = comLen & 0xff;
  for (let i = 0; i < commentText.length; i++) comSegment[4 + i] = commentText.charCodeAt(i);

  const combined = new Uint8Array(rawJpeg.byteLength + app1Segment.byteLength + comSegment.byteLength);
  combined.set(rawJpeg.subarray(0, 2), 0); // SOI
  combined.set(app1Segment, 2);
  combined.set(comSegment, 2 + app1Segment.byteLength);
  combined.set(rawJpeg.subarray(2), 2 + app1Segment.byteLength + comSegment.byteLength);

  return new File([combined], "sample-with-exif-gps.jpg", { type: "image/jpeg" });
}
