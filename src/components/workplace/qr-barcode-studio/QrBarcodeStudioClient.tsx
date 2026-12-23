"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import jsQR from "jsqr";
import ToolPageShell from "@/components/ToolPageShell";
import ToolIcon from "@/components/ui/ToolIcon";
import UploadIconButton from "@/components/ui/UploadIconButton";
import { triggerBlobDownload } from "@/lib/download";
import { useHandoffFiles } from "@/hooks/useHandoffFiles";
import { useWebMCP } from "@/hooks/useWebMCP";
import { createAgentFileLoadTool } from "@/lib/agentFileHelper";
import { type BarcodeFormat, generateBarcodeSvg } from "./barcodes";

type StudioTab = "generate" | "scan" | "barcode";
type QrMode = "url" | "wifi" | "vcard" | "email";
type EccLevel = "L" | "M" | "Q" | "H";

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string; format?: string }>>;
}

function getNativeBarcodeDetector(): (new (opts?: { formats?: string[] }) => BarcodeDetectorLike) | null {
  if (typeof window === "undefined") return null;
  const ctor = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

async function decodeImageSource(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap
): Promise<{ text: string; engine: string } | null> {
  // Prefer native BarcodeDetector when available
  const Detector = getNativeBarcodeDetector();
  if (Detector) {
    try {
      const detector = new Detector({ formats: ["qr_code", "ean_13", "upc_a", "code_128"] });
      const results = await detector.detect(source);
      if (results.length > 0 && results[0].rawValue) {
        return { text: results[0].rawValue, engine: "BarcodeDetector API" };
      }
    } catch {
      // Fall back to jsQR
    }
  }

  // Fallback to jsQR via Canvas ImageData
  const w =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const h =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;
  if (w === 0 || h === 0) return null;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  canvas.width = 0;
  canvas.height = 0;

  const decoded = jsQR(imgData.data, imgData.width, imgData.height);
  if (decoded?.data) {
    return { text: decoded.data, engine: "jsQR (local Canvas fallback)" };
  }
  return null;
}

function QueryParamSync({
  onInit,
}: {
  onInit: (tab: StudioTab | null, mode: QrMode | null) => void;
}) {
  const searchParams = useSearchParams();
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const t = searchParams.get("tab");
    const m = searchParams.get("mode");
    const tab: StudioTab | null = t === "generate" || t === "scan" || t === "barcode" ? t : null;
    const mode: QrMode | null = m === "url" || m === "wifi" || m === "vcard" || m === "email" ? m : null;
    if (tab || mode) onInit(tab, mode);
  }, [searchParams, onInit]);
  return null;
}

const HOW_IT_WORKS = [
  "Generate QR codes from URL/Text, Wi-Fi network credentials, vCard contacts, or Email templates with selectable error correction (L/M/Q/H), custom colors, and SVG/PNG exports.",
  "Scan QR codes by dropping an image, pressing Cmd/Ctrl+V to paste a screenshot, or activating your live webcam feed using native BarcodeDetector with an automatic jsQR fallback.",
  "Create crisp vector SVG and PNG barcodes locally for Code 128, EAN-13, and UPC-A — check digits for EAN-13 and UPC-A are computed automatically.",
  "Every QR matrix, barcode vector, and camera frame stays strictly in browser memory with zero server calls.",
];

const FAQS = [
  {
    question: "Which error correction level should I choose for QR codes?",
    answer:
      "M (15%) is ideal for screens and standard prints. Use Q (25%) or H (30%) for outdoor signage, stickers, or printed codes that may get scratched or partially covered.",
  },
  {
    question: "Do EAN-13 and UPC-A validate check digits automatically?",
    answer:
      "Yes. Enter 12 digits for EAN-13 or 11 digits for UPC-A and the studio appends the standard modulo-10 check digit automatically.",
  },
  {
    question: "How does the offline QR scanner work across browsers?",
    answer:
      "Where available, it uses the browser's hardware-accelerated BarcodeDetector API; otherwise it seamlessly falls back to the locally bundled jsQR decoder reading Canvas ImageData.",
  },
];

export default function QrBarcodeStudioClient() {
  const [tab, setTab] = useState<StudioTab>("generate");
  const [statusText, setStatusText] = useState("Ready · Local QR generator, scanner & vector barcodes");
  const [copied, setCopied] = useState(false);

  // QR generator state
  const [qrMode, setQrMode] = useState<QrMode>("url");
  const [qrText, setQrText] = useState("https://nocaputils.com");
  const [wifiSsid, setWifiSsid] = useState("Studio-WiFi");
  const [wifiPass, setWifiPass] = useState("correct-horse-2026");
  const [wifiEnc, setWifiEnc] = useState<"WPA" | "WEP" | "nopass">("WPA");
  const [vcardName, setVcardName] = useState("Alex Mercer");
  const [vcardPhone, setVcardPhone] = useState("+1-555-0100");
  const [vcardEmail, setVcardEmail] = useState("alex@example.com");
  const [vcardOrg, setVcardOrg] = useState("Northside Studio");
  const [emailTo, setEmailTo] = useState("hello@example.com");
  const [emailSubject, setEmailSubject] = useState("Quick question");
  const [emailBody, setEmailBody] = useState("Hi team,");
  const [qrEcc, setQrEcc] = useState<EccLevel>("M");
  const [qrSize, setQrSize] = useState(320);
  const [qrFg, setQrFg] = useState("#111111");
  const [qrBg, setQrBg] = useState("#FFFFFF");
  const [qrSvg, setQrSvg] = useState("");
  const [qrPngUrl, setQrPngUrl] = useState("");
  const [qrError, setQrError] = useState<string | null>(null);

  // Scanner state
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [scanEngine, setScanEngine] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const scanFileRef = useRef<HTMLInputElement>(null);

  // Barcode state
  const [bcFormat, setBcFormat] = useState<BarcodeFormat>("code128");
  const [bcInput, setBcInput] = useState("NOCAP-2026");
  const [bcFg, setBcFg] = useState("#111111");
  const [bcBg, setBcBg] = useState("#FFFFFF");

  const handleQueryInit = useCallback((t: StudioTab | null, m: QrMode | null) => {
    if (t) setTab(t);
    if (m) setQrMode(m);
  }, []);

  // Build QR payload string
  const qrPayload = useMemo(() => {
    if (qrMode === "wifi") {
      return `WIFI:T:${wifiEnc};S:${wifiSsid};P:${wifiEnc === "nopass" ? "" : wifiPass};;`;
    }
    if (qrMode === "vcard") {
      return [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `FN:${vcardName}`,
        vcardOrg ? `ORG:${vcardOrg}` : "",
        vcardPhone ? `TEL:${vcardPhone}` : "",
        vcardEmail ? `EMAIL:${vcardEmail}` : "",
        "END:VCARD",
      ]
        .filter(Boolean)
        .join("\n");
    }
    if (qrMode === "email") {
      const q = new URLSearchParams({ subject: emailSubject, body: emailBody }).toString();
      return `mailto:${emailTo}?${q}`;
    }
    return qrText;
  }, [emailBody, emailSubject, emailTo, qrMode, qrText, vcardEmail, vcardName, vcardOrg, vcardPhone, wifiEnc, wifiPass, wifiSsid]);

  // Render QR SVG & PNG live
  useEffect(() => {
    if (!qrPayload.trim()) {
      return;
    }
    let cancelled = false;
    const opts = {
      errorCorrectionLevel: qrEcc,
      width: qrSize,
      margin: 2,
      color: { dark: qrFg, light: qrBg },
    };
    Promise.all([QRCode.toString(qrPayload, { ...opts, type: "svg" }), QRCode.toDataURL(qrPayload, opts)])
      .then(([svg, dataUrl]) => {
        if (!cancelled) {
          setQrSvg(svg);
          setQrPngUrl(dataUrl);
          setQrError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrError(err instanceof Error ? err.message : "Failed to encode QR code.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [qrBg, qrEcc, qrFg, qrPayload, qrSize]);

  // Stop webcam helper
  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (scanPreviewUrl) URL.revokeObjectURL(scanPreviewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopCamera]);

  const scanFile = useCallback(async (file: File) => {
    setScanError(null);
    setScanResult(null);
    setScanEngine(null);
    try {
      const url = URL.createObjectURL(file);
      setScanPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      const bmp = await createImageBitmap(file);
      const found = await decodeImageSource(bmp);
      bmp.close();
      if (found) {
        setScanResult(found.text);
        setScanEngine(found.engine);
        setStatusText(`Decoded code using ${found.engine}`);
      } else {
        setScanError("No readable QR code detected in that image. Try cropping closer or increasing contrast.");
        setStatusText("No QR code found.");
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Could not read image.");
    }
  }, []);

  const handleLoadFiles = useCallback(
    (files: File[]) => {
      if (files[0]) {
        setTab("scan");
        void scanFile(files[0]);
      }
    },
    [scanFile]
  );

  useHandoffFiles((handed) => {
    handleLoadFiles(handed);
  });

  // Paste image to scan
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            handleLoadFiles([new File([blob], "pasted-qr.png", { type: blob.type })]);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleLoadFiles]);

  const startCamera = useCallback(async () => {
    setScanError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);

      scanTimerRef.current = window.setInterval(async () => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        const found = await decodeImageSource(video);
        if (found) {
          setScanResult(found.text);
          setScanEngine(found.engine);
          setStatusText(`Webcam decoded code via ${found.engine}`);
          stopCamera();
        }
      }, 450);
    } catch {
      setScanError("Camera access was denied or unavailable. Drop or paste an image instead.");
      stopCamera();
    }
  }, [stopCamera]);

  // Barcode output (derived synchronously with safe error catch)
  const barcodeResult = useMemo(() => {
    try {
      const res = generateBarcodeSvg(bcFormat, bcInput, bcFg, bcBg);
      return { svg: res.svg, value: res.value, error: null as string | null };
    } catch (err) {
      return {
        svg: "",
        value: "",
        error: err instanceof Error ? err.message : "Invalid barcode value.",
      };
    }
  }, [bcBg, bcFg, bcFormat, bcInput]);

  const downloadBarcodePng = useCallback(() => {
    if (!barcodeResult.svg) return;
    const svgBlob = new Blob([barcodeResult.svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          canvas.width = 0;
          canvas.height = 0;
          URL.revokeObjectURL(url);
          if (blob) triggerBlobDownload(blob, `barcode-${bcFormat}-${barcodeResult.value}.png`);
        }, "image/png");
      }
    };
    img.src = url;
  }, [barcodeResult.svg, barcodeResult.value, bcFormat]);

  const downloadQrPng = useCallback(() => {
    if (!qrPngUrl) return;
    const a = document.createElement("a");
    a.href = qrPngUrl;
    a.download = `qrcode-${qrMode}.png`;
    a.click();
  }, [qrMode, qrPngUrl]);

  const handleCopy = useCallback(async (val: string) => {
    if (!val) return;
    await navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, []);

  const webMcpTools = useMemo(
    () => [
      createAgentFileLoadTool(handleLoadFiles, {
        description: "Load an image into the QR Code Scanner to decode locally.",
      }),
      {
        name: "generate_qr_code",
        description: "Switch to the QR generator and encode a URL or text value.",
        inputSchema: {
          type: "object",
          properties: { text: { type: "string" } },
          required: ["text"],
        },
        execute: (args: Record<string, unknown>) => {
          setTab("generate");
          setQrMode("url");
          setQrText(String(args.text ?? ""));
          return `Generated QR code for "${String(args.text ?? "")}".`;
        },
      },
      {
        name: "generate_barcode",
        description: "Generate a Code 128, EAN-13, or UPC-A barcode SVG.",
        inputSchema: {
          type: "object",
          properties: {
            format: { type: "string", enum: ["code128", "ean13", "upca"] },
            value: { type: "string" },
          },
          required: ["format", "value"],
        },
        execute: (args: Record<string, unknown>) => {
          const fmt = args.format === "ean13" || args.format === "upca" ? args.format : "code128";
          setTab("barcode");
          setBcFormat(fmt);
          setBcInput(String(args.value ?? ""));
          return `Generated ${fmt} barcode.`;
        },
      },
    ],
    [handleLoadFiles]
  );

  useWebMCP(webMcpTools);

  return (
    <ToolPageShell
      toolId="qr-barcode-studio"
      statusText={statusText}
      toolState={qrError || scanError || (tab === "barcode" && barcodeResult.error) ? "error" : "ready"}
      howItWorks={HOW_IT_WORKS}
      faqs={FAQS}
    >
      <QueryParamSync onInit={handleQueryInit} />

      {/* Tabs */}
      <div className="inline-flex w-fit flex-wrap border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)]" role="tablist" aria-label="QR and Barcode modes">
        {(
          [
            { id: "generate", label: "QR generator", icon: "QrCode" },
            { id: "scan", label: "Scan image / camera", icon: "ScanText" },
            { id: "barcode", label: "Vector barcodes", icon: "Binary" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              if (item.id !== "scan") stopCamera();
              setTab(item.id);
            }}
            className={`inline-flex h-11 items-center gap-2 px-4 text-sm font-bold ${
              tab === item.id
                ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                : "text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
            }`}
          >
            <ToolIcon name={item.icon} size={15} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: QR Generator */}
      {tab === "generate" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="neo-panel flex flex-col gap-4 p-5 lg:col-span-7">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: "url", label: "URL / Text" },
                  { id: "wifi", label: "Wi-Fi" },
                  { id: "vcard", label: "vCard" },
                  { id: "email", label: "Email" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={qrMode === m.id}
                  onClick={() => setQrMode(m.id)}
                  className={`h-9 border-2 border-[var(--border-main)] text-xs font-bold ${
                    qrMode === m.id
                      ? "bg-[var(--text-main)] text-[var(--bg-panel)]"
                      : "bg-[var(--bg-page)] hover:bg-[var(--bg-panel-muted)]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {qrMode === "url" && (
              <div>
                <label htmlFor="qr-text" className="mb-1 block text-xs font-bold">URL or text content</label>
                <textarea id="qr-text" rows={4} value={qrText} onChange={(e) => setQrText(e.target.value)} className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-3 text-sm" />
              </div>
            )}

            {qrMode === "wifi" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="wifi-ssid" className="mb-1 block text-xs font-bold">Network name (SSID)</label>
                  <input id="wifi-ssid" type="text" value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="wifi-enc" className="mb-1 block text-xs font-bold">Security</label>
                  <select id="wifi-enc" value={wifiEnc} onChange={(e) => setWifiEnc(e.target.value as "WPA" | "WEP" | "nopass")} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm">
                    <option value="WPA">WPA / WPA2 / WPA3</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">Open (no password)</option>
                  </select>
                </div>
                {wifiEnc !== "nopass" && (
                  <div className="sm:col-span-2">
                    <label htmlFor="wifi-pass" className="mb-1 block text-xs font-bold">Password</label>
                    <input id="wifi-pass" type="text" value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                  </div>
                )}
              </div>
            )}

            {qrMode === "vcard" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="vc-name" className="mb-1 block text-xs font-bold">Full name</label>
                  <input id="vc-name" type="text" value={vcardName} onChange={(e) => setVcardName(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="vc-org" className="mb-1 block text-xs font-bold">Organization</label>
                  <input id="vc-org" type="text" value={vcardOrg} onChange={(e) => setVcardOrg(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="vc-phone" className="mb-1 block text-xs font-bold">Phone</label>
                  <input id="vc-phone" type="text" value={vcardPhone} onChange={(e) => setVcardPhone(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="vc-email" className="mb-1 block text-xs font-bold">Email</label>
                  <input id="vc-email" type="email" value={vcardEmail} onChange={(e) => setVcardEmail(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                </div>
              </div>
            )}

            {qrMode === "email" && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="em-to" className="mb-1 block text-xs font-bold">Recipient</label>
                  <input id="em-to" type="email" value={emailTo} onChange={(e) => setEmailTo(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="em-sub" className="mb-1 block text-xs font-bold">Subject</label>
                  <input id="em-sub" type="text" value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm" />
                </div>
                <div>
                  <label htmlFor="em-body" className="mb-1 block text-xs font-bold">Body</label>
                  <textarea id="em-body" rows={2} value={emailBody} onChange={(e) => setEmailBody(e.target.value)} className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-2 text-sm" />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 border-t border-black/15 pt-4 sm:grid-cols-4">
              <div>
                <label htmlFor="qr-ecc" className="mb-1 block text-xs font-bold">Error correction</label>
                <select id="qr-ecc" value={qrEcc} onChange={(e) => setQrEcc(e.target.value as EccLevel)} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs font-bold">
                  <option value="L">L (7%)</option>
                  <option value="M">M (15%)</option>
                  <option value="Q">Q (25%)</option>
                  <option value="H">H (30%)</option>
                </select>
              </div>
              <div>
                <label htmlFor="qr-size" className="mb-1 block text-xs font-bold">PNG size</label>
                <select id="qr-size" value={qrSize} onChange={(e) => setQrSize(Number(e.target.value))} className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-2 text-xs font-bold tabular-nums">
                  <option value={256}>256 px</option>
                  <option value={320}>320 px</option>
                  <option value={512}>512 px</option>
                  <option value={1024}>1024 px</option>
                </select>
              </div>
              <div>
                <label htmlFor="qr-fg" className="mb-1 block text-xs font-bold">Foreground</label>
                <input id="qr-fg" type="color" value={qrFg} onChange={(e) => setQrFg(e.target.value)} className="h-10 w-full cursor-pointer border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-1" />
              </div>
              <div>
                <label htmlFor="qr-bg" className="mb-1 block text-xs font-bold">Background</label>
                <input id="qr-bg" type="color" value={qrBg} onChange={(e) => setQrBg(e.target.value)} className="h-10 w-full cursor-pointer border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-1" />
              </div>
            </div>
          </div>

          <div className="neo-panel flex flex-col items-center justify-between gap-4 p-6 lg:col-span-5">
            {qrError ? (
              <div role="alert" className="w-full border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-3 text-sm font-semibold">
                {qrError}
              </div>
            ) : (
              <div
                className="flex h-64 w-64 items-center justify-center border-2 border-[var(--border-main)] p-3"
                style={{ backgroundColor: qrBg }}
                aria-label="Live QR code preview"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            )}

            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => triggerBlobDownload(new Blob([qrSvg], { type: "image/svg+xml;charset=utf-8" }), `qrcode-${qrMode}.svg`)}
                disabled={!qrSvg}
                className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-black text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Download" size={14} />
                <span>Download SVG</span>
              </button>
              <button
                type="button"
                onClick={downloadQrPng}
                disabled={!qrPngUrl}
                className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="FileImage" size={14} />
                <span>Download PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Scanner */}
      {tab === "scan" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-6">
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files[0]) void scanFile(e.dataTransfer.files[0]);
              }}
              onClick={() => scanFileRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  scanFileRef.current?.click();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label="Drop or select image containing QR code"
              className="neo-dropzone flex min-h-[200px] cursor-pointer flex-col items-center justify-center p-6 text-center"
            >
              <input ref={scanFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && void scanFile(e.target.files[0])} />
              <UploadIconButton as="span" className="mb-3" />
              <p className="text-sm font-bold">Drop a QR image or press Cmd/Ctrl+V to paste</p>
              <p className="mt-1 text-xs text-[var(--text-soft)]">Uses native BarcodeDetector + jsQR fallback</p>
            </div>

            <div className="flex gap-2">
              {!cameraActive ? (
                <button type="button" onClick={startCamera} className="neo-button inline-flex h-11 items-center gap-2 bg-[var(--color-accent)] px-5 text-sm font-black text-[var(--color-accent-ink)]">
                  <ToolIcon name="Video" size={16} />
                  <span>Start live webcam scan</span>
                </button>
              ) : (
                <button type="button" onClick={stopCamera} className="inline-flex h-11 items-center gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-5 text-sm font-bold">
                  <ToolIcon name="X" size={16} />
                  <span>Stop camera</span>
                </button>
              )}
            </div>

            {cameraActive && (
              <video ref={videoRef} muted playsInline className="w-full border-2 border-[var(--border-main)] bg-black" />
            )}

            {scanPreviewUrl && !cameraActive && (
              <img src={scanPreviewUrl} alt="Scanned QR source" className="max-h-64 w-full border-2 border-[var(--border-main)] bg-white object-contain" />
            )}
          </div>

          <div className="neo-panel flex flex-col gap-3 p-5 lg:col-span-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold">Decoded result</h2>
              {scanEngine && (
                <span className="border border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2 py-0.5 text-xs font-semibold">
                  {scanEngine}
                </span>
              )}
            </div>
            {scanError && (
              <div role="alert" className="border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-3 text-sm font-semibold">
                {scanError}
              </div>
            )}
            <textarea
              readOnly
              rows={8}
              value={scanResult ?? ""}
              placeholder="Decoded QR or barcode contents will appear here."
              className="w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-3 font-mono text-sm"
            />
            <button
              type="button"
              disabled={!scanResult}
              onClick={() => scanResult && handleCopy(scanResult)}
              className="neo-button inline-flex h-10 w-fit items-center gap-2 bg-[var(--color-accent)] px-4 text-xs font-bold text-[var(--color-accent-ink)]"
            >
              <ToolIcon name={copied ? "Check" : "Copy"} size={14} />
              <span>{copied ? "Copied" : "Copy decoded text"}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: Vector Barcodes */}
      {tab === "barcode" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="neo-panel flex flex-col gap-4 p-5 lg:col-span-5">
            <div>
              <label htmlFor="bc-format" className="mb-1 block text-xs font-bold">Symbology</label>
              <select
                id="bc-format"
                value={bcFormat}
                onChange={(e) => {
                  const fmt = e.target.value as BarcodeFormat;
                  setBcFormat(fmt);
                  if (fmt === "ean13") setBcInput("590123412345");
                  else if (fmt === "upca") setBcInput("03600029145");
                  else setBcInput("NOCAP-2026");
                }}
                className="h-10 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 text-sm font-semibold"
              >
                <option value="code128">Code 128 (ASCII text)</option>
                <option value="ean13">EAN-13 (12 digits + auto check digit)</option>
                <option value="upca">UPC-A (11 digits + auto check digit)</option>
              </select>
            </div>
            <div>
              <label htmlFor="bc-val" className="mb-1 block text-xs font-bold">Value</label>
              <input
                id="bc-val"
                type="text"
                value={bcInput}
                onChange={(e) => setBcInput(e.target.value)}
                className="h-11 w-full border-2 border-[var(--border-main)] bg-[var(--bg-page)] px-3 font-mono text-sm"
              />
              {barcodeResult.value && (bcFormat === "ean13" || bcFormat === "upca") && (
                <p className="mt-1 text-xs text-[var(--text-soft)] tabular-nums">
                  Full code with check digit: <strong>{barcodeResult.value}</strong>
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="bc-fg" className="mb-1 block text-xs font-bold">Bar color</label>
                <input id="bc-fg" type="color" value={bcFg} onChange={(e) => setBcFg(e.target.value)} className="h-10 w-full cursor-pointer border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-1" />
              </div>
              <div>
                <label htmlFor="bc-bg" className="mb-1 block text-xs font-bold">Background</label>
                <input id="bc-bg" type="color" value={bcBg} onChange={(e) => setBcBg(e.target.value)} className="h-10 w-full cursor-pointer border-2 border-[var(--border-main)] bg-[var(--bg-page)] p-1" />
              </div>
            </div>
          </div>

          <div className="neo-panel flex flex-col items-center justify-center gap-4 p-6 lg:col-span-7">
            {barcodeResult.error ? (
              <div role="alert" className="w-full border-2 border-[var(--border-main)] bg-[var(--color-danger)]/15 p-3 text-sm font-semibold">
                {barcodeResult.error}
              </div>
            ) : (
              <div
                className="max-w-full overflow-x-auto border-2 border-[var(--border-main)] p-4"
                style={{ backgroundColor: bcBg }}
                dangerouslySetInnerHTML={{ __html: barcodeResult.svg }}
              />
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!barcodeResult.svg}
                onClick={() =>
                  triggerBlobDownload(
                    new Blob([barcodeResult.svg], { type: "image/svg+xml;charset=utf-8" }),
                    `barcode-${bcFormat}-${barcodeResult.value}.svg`
                  )
                }
                className="neo-button inline-flex h-10 items-center gap-1.5 bg-[var(--color-accent)] px-4 text-xs font-black text-[var(--color-accent-ink)]"
              >
                <ToolIcon name="Download" size={14} />
                <span>Download SVG</span>
              </button>
              <button
                type="button"
                disabled={!barcodeResult.svg}
                onClick={downloadBarcodePng}
                className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 text-xs font-bold hover:bg-[var(--bg-panel-muted)]"
              >
                <ToolIcon name="FileImage" size={14} />
                <span>Download PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
