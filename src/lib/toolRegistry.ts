// ─── Tool Registry ─────────────────────────────────────────────────────────
// Single source of truth for every tool on nocaputils.
// Powers navigation, Command Palette (⌘K), Universal Dropzone, Category Hubs,
// Related Tools, sitemap.xml, /llms.txt, /llms-full.txt, /tools.json & feedback links.

import type { IconName } from "@/components/ui/ToolIcon";

export type ToolCategory =
  | "images"
  | "creator"
  | "workplace"
  | "developer"
  | "security"
  | "design"
  | "games"
  | "personality";

export type FileFormatTag =
  | "Image"
  | "PDF"
  | "Video"
  | "Audio"
  | "JSON"
  | "CSV / Excel"
  | "Text / Markdown"
  | "SVG"
  | "Archive / Binary";

export interface QueryPresetSpec {
  param: string;
  example: string;
  description: string;
}

export interface ToolEntry {
  id: string;
  name: string;
  /** Single defining keyword in the tool title to render with the signature tilted yellow accent */
  highlightWord?: string;
  description: string;
  category: ToolCategory;
  secondaryCategories?: ToolCategory[];
  href: string;
  icon: IconName;
  /** Kept strictly for playful content inside /games and /personality */
  emoji: string;
  keywords: string[];
  acceptsFormats?: FileFormatTag[];
  /** Concise disclosure of client-side execution engine */
  localEngine?: string;
  /** URL query parameter presets for deep-linking by humans & AI agents */
  queryPresets?: QueryPresetSpec[];
  status: "Live" | "Coming Soon";
  color: string;
  isPopular?: boolean;
  /** Explicit display order in Popular Tools (lower ranks higher) */
  popularRank?: number;
  /** SEO metadata overrides for <title> and <meta name="description"> */
  seoTitle?: string;
  seoDescription?: string;
  /** Optional concise badge text */
  badge?: string;
  /** Legacy art class for video/audio cards */
  artClass?: string;
}

export interface CategoryMeta {
  key: ToolCategory;
  label: string;
  shortLabel: string;
  tagline: string;
  color: string;
  icon: IconName;
  emoji: string;
  href: string;
  group: "utility" | "play";
}

export const CATEGORIES: CategoryMeta[] = [
  {
    key: "images",
    label: "Image & Screenshot Tools",
    shortLabel: "Images",
    tagline: "Compress, convert, frame, scrub EXIF, redact, extract backgrounds, and pack favicons locally.",
    color: "var(--cat-images)",
    icon: "ImageIcon",
    emoji: "🖼️",
    href: "/image-tools",
    group: "utility",
  },
  {
    key: "creator",
    label: "Creator Video & Audio",
    shortLabel: "Video & Audio",
    tagline: "Browser-based video editing, FFmpeg compression, GIFs, visualizers, and screen recording.",
    color: "var(--cat-creator)",
    icon: "Film",
    emoji: "🎬",
    href: "/creator-tools",
    group: "utility",
  },
  {
    key: "workplace",
    label: "PDF & Workplace Docs",
    shortLabel: "PDF & Docs",
    tagline: "Merge, stamp, OCR, convert PDFs, generate invoices, QR codes, Markdown, and spreadsheets.",
    color: "var(--cat-workplace)",
    icon: "FileStack",
    emoji: "💼",
    href: "/workplaceutilities",
    group: "utility",
  },
  {
    key: "developer",
    label: "Developer & Data Tools",
    shortLabel: "Developer",
    tagline: "JSON/YAML/XML, CSV/SQL, JWT signing, cURL converters, CIDR, hex inspection, and diffs.",
    color: "var(--cat-developer)",
    icon: "Code2",
    emoji: "🛠️",
    href: "/developer-tools",
    group: "utility",
  },
  {
    key: "security",
    label: "Privacy & Security",
    shortLabel: "Security",
    tagline: "AES-256-GCM encryption, SSH/RSA keypairs, TOTP 2FA, EXIF scrubbing, and redaction.",
    color: "var(--cat-security)",
    icon: "ShieldCheck",
    emoji: "🔐",
    href: "/security-tools",
    group: "utility",
  },
  {
    key: "design",
    label: "Design, Color & SVG",
    shortLabel: "Design & SVG",
    tagline: "OKLCH palettes, WCAG & APCA contrast, gradients, clamp() type scales, and SVG optimization.",
    color: "var(--cat-design)",
    icon: "Palette",
    emoji: "🎨",
    href: "/design-tools",
    group: "utility",
  },
  {
    key: "games",
    label: "Kids' Games",
    shortLabel: "Kids' Games",
    tagline: "Free voice-guided learning games for kids with zero ads or tracking.",
    color: "var(--cat-games)",
    icon: "Gamepad2",
    emoji: "🎮",
    href: "/games",
    group: "play",
  },
  {
    key: "personality",
    label: "Personality Tests",
    shortLabel: "Personality",
    tagline: "Private, browser-only perceptual quizzes and millisecond reflex benchmarks.",
    color: "var(--cat-personality)",
    icon: "Brain",
    emoji: "🦋",
    href: "/personality",
    group: "play",
  },
];

export const ALL_TOOLS: ToolEntry[] = [
  // ── Image & Screenshot Tools (Wave 1) ──
  {
    id: "image-converter",
    name: "Image Converter & Compressor",
    highlightWord: "Converter",
    description: "Batch convert, resize, and compress PNG, JPEG, WebP, AVIF, BMP, and ICO with live split preview.",
    category: "images",
    secondaryCategories: ["developer", "design"],
    href: "/image-tools/image-converter",
    icon: "RefreshCw",
    emoji: "🖼️",
    keywords: ["image", "compress", "convert", "resize", "webp", "avif", "png", "jpg", "jpeg", "bmp", "ico", "batch", "zip", "optimizer", "free image converter", "image compressor online", "png to webp", "webp to jpg", "avif converter", "compress image without losing quality", "batch image resizer", "no watermark"],
    acceptsFormats: ["Image"],
    localEngine: "Canvas 2D + JSZip",
    queryPresets: [
      { param: "format", example: "?format=webp", description: "Target output format: webp, png, jpeg, avif, ico" },
      { param: "quality", example: "?quality=80", description: "Lossy compression quality (10-100)" },
    ],
    status: "Live",
    color: "var(--cat-images)",
    badge: "Batch + ZIP",
    isPopular: true,
    popularRank: 3,
    seoTitle: "Free Image Converter & Compressor — WebP, PNG, JPG, AVIF, ICO (No Watermark)",
  },
  {
    id: "screenshot-studio",
    name: "Screenshot & Mockup Studio",
    highlightWord: "Studio",
    description: "Frame pasted screenshots inside macOS, browser, Windows, or phone mockups with social presets.",
    category: "images",
    secondaryCategories: ["design", "creator"],
    href: "/image-tools/screenshot-studio",
    icon: "AppWindow",
    emoji: "🖥️",
    keywords: ["screenshot", "mockup", "browser", "macos", "windows", "phone", "frame", "social", "og image", "twitter", "instagram", "youtube", "screenshot mockup generator", "macos window frame", "browser mockup online free", "og image maker", "social media screenshot frame", "no watermark"],
    acceptsFormats: ["Image"],
    localEngine: "Canvas 2D",
    queryPresets: [
      { param: "frame", example: "?frame=macos", description: "Frame style: macos, browser, windows, phone, none" },
      { param: "ratio", example: "?ratio=16:9", description: "Aspect preset: auto, 16:9, 1:1, 4:5, 9:16, og" },
    ],
    status: "Live",
    color: "var(--cat-images)",
    badge: "Frames + OG",
    isPopular: true,
    popularRank: 6,
    seoTitle: "Free Screenshot Beautifier & Browser Mockup Studio — No Watermark",
  },
  {
    id: "exif-scrubber",
    name: "EXIF Inspector & Metadata Scrubber",
    highlightWord: "Scrubber",
    description: "Inspect camera, lens, and GPS metadata, then losslessly strip EXIF, XMP, and IPTC bytes.",
    category: "images",
    secondaryCategories: ["security"],
    href: "/image-tools/exif-scrubber",
    icon: "EyeOff",
    emoji: "🕵️",
    keywords: ["exif", "metadata", "gps", "camera", "strip", "remove", "privacy", "jpeg", "png", "webp", "lossless", "xmp", "exif viewer online", "remove exif data from photo", "strip gps metadata jpeg png webp", "lossless exif remover", "photo privacy scrubber"],
    acceptsFormats: ["Image"],
    localEngine: "Binary DataView Parser",
    status: "Live",
    color: "var(--cat-images)",
    badge: "Lossless Strip",
    isPopular: true,
    popularRank: 7,
    seoTitle: "Free EXIF Viewer & Metadata Scrubber — Remove Photo GPS Losslessly",
  },
  {
    id: "image-redactor",
    name: "Image Redactor, Blur & Watermark",
    highlightWord: "Redactor",
    description: "Permanently pixelate, blur, or blackout faces and secrets, or stamp diagonal text watermarks.",
    category: "images",
    secondaryCategories: ["security"],
    href: "/image-tools/image-redactor",
    icon: "Shield",
    emoji: "⬛",
    keywords: ["redact", "blur", "pixelate", "censor", "hide", "face", "watermark", "stamp", "privacy", "screenshot", "blur sensitive info in screenshot", "pixelate face online free", "redact image online", "add watermark to image free", "censor photo in browser"],
    acceptsFormats: ["Image"],
    localEngine: "Canvas 2D Flattening",
    queryPresets: [
      { param: "tab", example: "?tab=watermark", description: "Active mode: redact or watermark" },
    ],
    status: "Live",
    color: "var(--cat-images)",
    badge: "Redact + Stamp",
    seoTitle: "Free Image Redactor, Blur & Watermark Tool — Censor Photos Locally",
  },
  {
    id: "background-extractor",
    name: "Background, Chroma-Key & Signature Extractor",
    highlightWord: "Extractor",
    description: "Remove solid/white backgrounds, chroma-key green screens, or lift paper signatures to transparent PNG.",
    category: "images",
    secondaryCategories: ["design"],
    href: "/image-tools/background-extractor",
    icon: "Eraser",
    emoji: "✂️",
    keywords: ["background", "remove", "transparent", "white", "chroma key", "green screen", "signature", "cutout", "png", "remove white background online free", "transparent signature png maker", "green screen chroma key image", "logo background remover no watermark"],
    acceptsFormats: ["Image"],
    localEngine: "Canvas Pixel Processor",
    queryPresets: [
      { param: "mode", example: "?mode=signature", description: "Mode: solid, chroma, signature" },
    ],
    status: "Live",
    color: "var(--cat-images)",
    badge: "Transparent PNG",
    seoTitle: "Free Background Remover, Chroma-Key & Signature Extractor — Transparent PNG",
  },
  {
    id: "favicon-generator",
    name: "Favicon & App Icon Generator",
    highlightWord: "Generator",
    description: "Build multi-size favicon.ico, Apple Touch, Android PWA icons, manifest, and HTML snippets.",
    category: "images",
    secondaryCategories: ["developer", "design"],
    href: "/image-tools/favicon-generator",
    icon: "Sparkles",
    emoji: "⭐",
    keywords: ["favicon", "ico", "icon", "pwa", "apple touch", "android", "manifest", "logo", "monogram", "favicon generator online", "png to ico converter", "svg to favicon", "pwa app icon generator", "apple touch icon maker"],
    acceptsFormats: ["Image", "SVG"],
    localEngine: "Canvas 2D + Binary ICO",
    status: "Live",
    color: "var(--cat-images)",
    badge: "ICO + PWA ZIP",
    seoTitle: "Free Favicon & App Icon Generator — ICO, Apple Touch & PWA Manifest",
  },
  {
    id: "image-stitcher",
    name: "Image Stitcher, Splitter & GIF Maker",
    highlightWord: "Stitcher",
    description: "Stitch screenshots vertically/horizontally, split images into carousel grids, or create looping GIFs.",
    category: "images",
    secondaryCategories: ["creator"],
    href: "/image-tools/image-stitcher",
    icon: "Grid2x2",
    emoji: "🧩",
    keywords: ["stitch", "combine", "join", "contact sheet", "split", "grid", "carousel", "gif", "maker", "animated", "combine images vertically horizontally", "instagram carousel image splitter", "gif maker from images no watermark", "stitch screenshots online free"],
    acceptsFormats: ["Image"],
    localEngine: "Canvas 2D + GIF89a LZW",
    queryPresets: [
      { param: "tab", example: "?tab=gif", description: "Mode: stitch, split, gif" },
    ],
    status: "Live",
    color: "var(--cat-images)",
    badge: "Stitch · GIF",
    seoTitle: "Free Image Stitcher, Grid Splitter & Animated GIF Maker — No Watermark",
  },

  // ── Creator Tools (Video & Audio) ──
  {
    id: "online-video-editor",
    name: "Video Editor",
    highlightWord: "Editor",
    description: "Trim, split, crop, filter, overlay text, and export videos in-browser with zero uploads.",
    category: "creator",
    href: "/online-video-editor",
    icon: "Film",
    emoji: "🎬",
    keywords: ["video", "editor", "trim", "crop", "filter", "cut", "edit", "timeline", "mp4"],
    acceptsFormats: ["Video"],
    localEngine: "FFmpeg WASM + WORKERFS",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-edit",
    isPopular: true,
    popularRank: 2,
  },
  {
    id: "video-frame-extractor",
    name: "Frame Grab",
    highlightWord: "Grab",
    description: "Scrub frame by frame and extract full-resolution cinematic still images.",
    category: "creator",
    secondaryCategories: ["images"],
    href: "/video-frame-extractor",
    icon: "FileImage",
    emoji: "🖼️",
    keywords: ["frame", "grab", "extract", "screenshot", "still", "image", "capture", "video"],
    acceptsFormats: ["Video"],
    localEngine: "HTMLVideoElement + Canvas",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-grab",
  },
  {
    id: "video-to-gif",
    name: "Video to GIF",
    highlightWord: "GIF",
    description: "Convert video clips into crisp, looping animated GIFs with custom FPS and dimensions.",
    category: "creator",
    secondaryCategories: ["images"],
    href: "/video-to-gif",
    icon: "Layers",
    emoji: "🔄",
    keywords: ["gif", "video", "convert", "loop", "animation", "meme"],
    acceptsFormats: ["Video"],
    localEngine: "FFmpeg WASM",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-gif",
  },
  {
    id: "compress-video",
    name: "Video Compressor",
    highlightWord: "Compressor",
    description: "Shrink MP4, WebM, and MOV file sizes offline while keeping clean playback quality.",
    category: "creator",
    href: "/compress-video",
    icon: "Gauge",
    emoji: "🗜️",
    keywords: ["compress", "video", "shrink", "reduce", "size", "smaller", "mp4"],
    acceptsFormats: ["Video"],
    localEngine: "FFmpeg WASM",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-shrink",
  },
  {
    id: "video-to-mp3",
    name: "Video to MP3",
    highlightWord: "MP3",
    description: "Extract clean MP3 audio tracks from any video file directly in your browser.",
    category: "creator",
    href: "/video-to-mp3",
    icon: "Music",
    emoji: "🎵",
    keywords: ["mp3", "audio", "extract", "video", "sound", "convert"],
    acceptsFormats: ["Video"],
    localEngine: "FFmpeg WASM",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-mp3",
  },
  {
    id: "audio-to-mp4",
    name: "Audio to MP4",
    highlightWord: "MP4",
    description: "Combine audio tracks with cover artwork to produce upload-ready MP4 videos.",
    category: "creator",
    href: "/audio-to-mp4",
    icon: "Video",
    emoji: "🎞️",
    keywords: ["audio", "mp4", "video", "convert", "music", "podcast"],
    acceptsFormats: ["Audio", "Image"],
    localEngine: "FFmpeg WASM",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-mp4",
  },
  {
    id: "change-video-speed",
    name: "Video Speed & Reverse",
    highlightWord: "Reverse",
    description: "Speed up, slow down, or reverse video and audio using chunked browser processing.",
    category: "creator",
    href: "/change-video-speed",
    icon: "Zap",
    emoji: "⏩",
    keywords: ["speed", "slow", "fast", "video", "tempo", "playback", "reverse", "rewind", "backwards"],
    acceptsFormats: ["Video"],
    localEngine: "FFmpeg WASM",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-speed",
  },
  {
    id: "music-visualizer",
    name: "Music Visualizer",
    highlightWord: "Visualizer",
    description: "Create audio-reactive spectrum videos for YouTube and social feeds.",
    category: "creator",
    href: "/music-visualizer",
    icon: "Radio",
    emoji: "📊",
    keywords: ["music", "visualizer", "audio", "reactive", "youtube", "waveform"],
    acceptsFormats: ["Audio"],
    localEngine: "Web Audio API + Canvas",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-visualizer",
  },
  {
    id: "audio-effects",
    name: "Audio Effects",
    highlightWord: "Effects",
    description: "Apply real-time EQ, reverb, delay, pitch, and filter chains to audio files locally.",
    category: "creator",
    href: "/audio-effects",
    icon: "Sliders",
    emoji: "🎛️",
    keywords: ["audio", "effects", "filter", "delay", "eq", "reverb", "sound", "voice"],
    acceptsFormats: ["Audio"],
    localEngine: "Web Audio API",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-audio",
  },
  {
    id: "screen-recorder",
    name: "Screen Recorder",
    highlightWord: "Recorder",
    description: "Capture your screen, window, or browser tab with microphone audio and zero watermarks.",
    category: "creator",
    href: "/screen-recorder",
    icon: "MonitorDot",
    emoji: "🖥️",
    keywords: ["screen", "recorder", "capture", "microphone", "video", "record", "webm"],
    localEngine: "MediaRecorder API",
    status: "Live",
    color: "var(--cat-creator)",
    artClass: "tool-art-recorder",
    isPopular: true,
    popularRank: 1,
  },

  // ── Workplace & Document Utilities ──
  {
    id: "pii-shield",
    name: "PII Shield",
    highlightWord: "Shield",
    description: "100% offline document redaction and LLM privacy guard desktop app for Windows.",
    category: "workplace",
    secondaryCategories: ["security"],
    href: "/pii-shield",
    icon: "ShieldCheck",
    emoji: "🛡️",
    keywords: ["pii", "shield", "redact", "redaction", "anonymizer", "llm", "chatgpt", "claude", "copilot", "gemini", "offline", "privacy", "pdf", "word", "excel", "ocr", "gdpr", "hipaa", "windows"],
    acceptsFormats: ["PDF", "CSV / Excel"],
    localEngine: "Tauri v2 + Local GLiNER",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "Windows App",
    isPopular: true,
    popularRank: 13,
  },
  {
    id: "pdf-studio",
    name: "PDF Studio (Images, Stamp, Sign & Metadata)",
    highlightWord: "Studio",
    description: "Convert images to PDF, export PDF pages to PNG/JPG/WebP, watermark, Bates-number, sign, and strip metadata.",
    category: "workplace",
    secondaryCategories: ["images", "security"],
    href: "/workplaceutilities/pdf-studio",
    icon: "FileStack",
    emoji: "📄",
    keywords: ["pdf", "images to pdf", "pdf to images", "watermark", "bates", "page numbers", "sign", "signature", "metadata", "strip", "xmp", "images to pdf converter free", "pdf to png high dpi", "add watermark to pdf no sign in", "sign pdf in browser", "remove pdf metadata", "no watermark"],
    acceptsFormats: ["PDF", "Image"],
    localEngine: "pdf-lib + pdfjs-dist",
    queryPresets: [
      { param: "tab", example: "?tab=images-to-pdf", description: "Mode: images-to-pdf, pdf-to-images, stamp, metadata" },
    ],
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "4-in-1 PDF",
    isPopular: true,
    popularRank: 4,
    seoTitle: "Free PDF Studio — Images to PDF, PDF to PNG/JPG, Watermark, Sign & Metadata",
  },
  {
    id: "ocr-scanner",
    name: "Offline OCR Scanner (Image & PDF)",
    highlightWord: "Scanner",
    description: "Extract editable text and Markdown from screenshots, receipts, and scanned PDFs locally.",
    category: "workplace",
    secondaryCategories: ["images"],
    href: "/workplaceutilities/ocr-scanner",
    icon: "ScanText",
    emoji: "🔎",
    keywords: ["ocr", "scan", "text", "image to text", "pdf ocr", "receipt", "tesseract", "offline", "image to text converter free", "pdf ocr online free", "extract text from screenshot", "receipt ocr scanner", "private browser ocr"],
    acceptsFormats: ["Image", "PDF"],
    localEngine: "Tesseract.js WASM + pdfjs",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "Local WASM OCR",
    isPopular: true,
    popularRank: 5,
    seoTitle: "Free Offline OCR Scanner — Extract Text from Image & Scanned PDF Locally",
  },
  {
    id: "pdf-page-manager",
    name: "PDF Page Manager",
    highlightWord: "Manager",
    description: "Reorder, rotate, delete, and split PDF pages with visual thumbnail previews.",
    category: "workplace",
    href: "/workplaceutilities/pdf-page-manager",
    icon: "FolderKanban",
    emoji: "📑",
    keywords: ["pdf", "page", "manager", "split", "rotate", "reorder", "delete", "organize"],
    acceptsFormats: ["PDF"],
    localEngine: "pdf-lib + pdfjs-dist",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "Split · Rotate",
  },
  {
    id: "pdf-merge",
    name: "PDF Merger",
    highlightWord: "Merger",
    description: "Combine multiple PDF documents into a single consolidated file offline.",
    category: "workplace",
    href: "/workplaceutilities/pdf-merge",
    icon: "Layers",
    emoji: "📚",
    keywords: ["pdf", "merge", "combine", "join", "document"],
    acceptsFormats: ["PDF"],
    localEngine: "pdf-lib",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "Fast & Private",
  },
  {
    id: "compress-pdf",
    name: "PDF Compressor",
    highlightWord: "Compressor",
    description: "Compress and reduce PDF file size directly in your browser.",
    category: "workplace",
    href: "/workplaceutilities/compress-pdf",
    icon: "Gauge",
    emoji: "🗜️",
    keywords: ["pdf", "compress", "reduce", "size", "shrink"],
    acceptsFormats: ["PDF"],
    localEngine: "pdf-lib + Canvas",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "Zero Uploads",
  },
  {
    id: "pdf-to-word",
    name: "PDF to Word Converter",
    highlightWord: "Converter",
    description: "Convert PDF documents to editable Microsoft Word (.docx) files completely offline.",
    category: "workplace",
    href: "/workplaceutilities/pdf-to-word",
    icon: "FileText",
    emoji: "📄",
    keywords: ["pdf", "word", "docx", "convert", "document", "editable", "pdf to word", "pdf converter", "pdf to docx free", "browser pdf converter", "private pdf tool", "convert pdf to word without uploading"],
    acceptsFormats: ["PDF"],
    localEngine: "pdfjs-dist + docx",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "DOCX Export",
    seoTitle: "Free PDF to Word Converter (.DOCX) — Private, Offline & No Sign-In",
    seoDescription: "Convert PDF documents to editable Microsoft Word (.docx) files completely offline in your browser. 100% free, no watermark, no sign-in, zero server uploads.",
  },
  {
    id: "pdf-to-markdown",
    name: "PDF to Markdown",
    highlightWord: "Markdown",
    description: "Extract structured Markdown from text-based and scanned PDFs with headings, lists, and tables.",
    category: "workplace",
    href: "/workplaceutilities/pdf-to-markdown",
    icon: "FileCheck",
    emoji: "📄",
    keywords: ["pdf", "markdown", "convert", "extract", "text", "md", "ocr"],
    acceptsFormats: ["PDF"],
    localEngine: "pdfjs-dist + Tesseract.js",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "WASM · Private",
  },
  {
    id: "invoice-generator",
    name: "Invoice, Quote & Receipt PDF Studio",
    highlightWord: "Studio",
    description: "Build multi-currency invoices, quotes, receipts, and purchase orders with local drafts and PDF export.",
    category: "workplace",
    href: "/workplaceutilities/invoice-generator",
    icon: "Receipt",
    emoji: "🧾",
    keywords: ["invoice", "quote", "estimate", "receipt", "bill", "purchase order", "gst", "vat", "pdf", "freelance", "free invoice generator pdf", "invoice maker no sign in", "no watermark invoice template", "freelance quote receipt generator"],
    localEngine: "jsPDF + localStorage",
    queryPresets: [
      { param: "type", example: "?type=quote", description: "Document type: invoice, quote, receipt, po" },
    ],
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "PDF + Drafts",
    seoTitle: "Free Invoice, Quote & Receipt PDF Generator — No Sign-In, No Watermark",
  },
  {
    id: "qr-barcode-studio",
    name: "QR Code, Scanner & Barcode Studio",
    highlightWord: "Studio",
    description: "Generate URL, Wi-Fi, and vCard QR codes, scan images/camera, and create Code 128/EAN-13/UPC-A barcodes.",
    category: "workplace",
    secondaryCategories: ["developer", "images"],
    href: "/workplaceutilities/qr-barcode-studio",
    icon: "QrCode",
    emoji: "📱",
    keywords: ["qr", "qrcode", "wifi", "vcard", "scanner", "barcode", "ean-13", "upc", "code 128", "svg", "free qr code generator no sign in", "wifi qr code maker", "vcard qr generator", "scan qr code from image", "code 128 ean 13 barcode generator", "no watermark"],
    acceptsFormats: ["Image"],
    localEngine: "qrcode + jsQR + BarcodeDetector",
    queryPresets: [
      { param: "tab", example: "?tab=scan", description: "Mode: generate, scan, barcode" },
      { param: "mode", example: "?mode=wifi", description: "QR template: url, wifi, vcard, email" },
    ],
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "SVG + Scan",
    seoTitle: "Free QR Code Generator, QR Scanner & Barcode Maker (SVG/PNG, No Watermark)",
  },
  {
    id: "file-bills",
    name: "File Bills & Expense Ledger",
    highlightWord: "Bills",
    description: "Organize receipt photos into a compiled printable PDF and Excel summary ledger.",
    category: "workplace",
    href: "/workplaceutilities/file-bills",
    icon: "FileSpreadsheet",
    emoji: "🧾",
    keywords: ["bills", "expense", "receipt", "ledger", "invoice", "pdf", "excel"],
    acceptsFormats: ["Image", "PDF"],
    localEngine: "pdf-lib + xlsx",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "PDF + Excel",
  },
  {
    id: "merge-excel",
    name: "Merge Excel Files",
    highlightWord: "Merge",
    description: "Combine multiple Excel spreadsheets (.xlsx, .xls, .csv) into one workbook locally.",
    category: "workplace",
    href: "/workplaceutilities/merge-excel",
    icon: "Table2",
    emoji: "📊",
    keywords: ["excel", "merge", "spreadsheet", "xlsx", "csv", "combine"],
    acceptsFormats: ["CSV / Excel"],
    localEngine: "SheetJS (xlsx)",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "XLSX + CSV",
  },
  {
    id: "archive-files",
    name: "Archive Files (ZIP/TAR)",
    highlightWord: "Archive",
    description: "Compress multiple files into ZIP or extract archives offline without server uploads.",
    category: "workplace",
    secondaryCategories: ["developer"],
    href: "/workplaceutilities/archive-files",
    icon: "Archive",
    emoji: "📦",
    keywords: ["zip", "tar", "archive", "compress", "extract", "unzip"],
    acceptsFormats: ["Archive / Binary"],
    localEngine: "JSZip",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "ZIP / Extract",
  },
  {
    id: "markdown-editor",
    name: "Markdown Editor",
    highlightWord: "Editor",
    description: "Write and preview Markdown live in a split-pane editor with toolbar shortcuts and export.",
    category: "workplace",
    href: "/workplaceutilities/markdown-editor",
    icon: "FileText",
    emoji: "✍️",
    keywords: ["markdown", "editor", "write", "preview", "md", "text"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "marked + DOMPurify",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "Live Preview",
  },
  {
    id: "markdown-to-pdf",
    name: "Markdown to PDF",
    highlightWord: "PDF",
    description: "Convert Markdown to a styled, print-ready vector PDF in A4 or Letter size.",
    category: "workplace",
    href: "/workplaceutilities/markdown-to-pdf",
    icon: "Printer",
    emoji: "✍️",
    keywords: ["markdown", "pdf", "convert", "export", "print", "a4", "letter"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "marked + Print Vector",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "A4 · Letter",
  },
  {
    id: "markdown-table",
    name: "Markdown Table Generator",
    highlightWord: "Generator",
    description: "Build GitHub-Flavored Markdown tables visually with CSV import and column alignment.",
    category: "workplace",
    href: "/workplaceutilities/markdown-table",
    icon: "Table2",
    emoji: "📊",
    keywords: ["markdown", "table", "generator", "csv", "github", "gfm"],
    acceptsFormats: ["CSV / Excel", "Text / Markdown"],
    localEngine: "Pure JS",
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "CSV Import",
  },
  {
    id: "text-studio",
    name: "Text, Case & Unicode Studio",
    highlightWord: "Studio",
    description: "Analyze word/reading stats, convert 12 code cases, clean lines, extract entities, inspect invisible Unicode, and convert HTML/MD.",
    category: "workplace",
    secondaryCategories: ["developer"],
    href: "/workplaceutilities/text-studio",
    icon: "Type",
    emoji: "🔤",
    keywords: ["text", "case converter", "camelCase", "snake_case", "slug", "word counter", "dedupe", "sort lines", "unicode", "whitespace", "html to markdown", "extract emails", "word and character counter", "camelcase snake_case converter", "remove duplicate lines online", "invisible unicode character detector", "html to markdown converter"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "Intl.Segmenter + DOMPurify",
    queryPresets: [
      { param: "tab", example: "?tab=case", description: "Mode: case, clean, extract, unicode" },
    ],
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "12 Cases + Unicode",
    seoTitle: "Free Word Counter, Case Converter, Line Cleaner & Invisible Unicode Inspector",
  },
  {
    id: "unit-calculator",
    name: "Unit, Aspect Ratio & Finance Calculator",
    highlightWord: "Calculator",
    description: "Convert length/weight/temp/data units, calculate DPI and aspect ratios, compound interest, EMI, and working days.",
    category: "workplace",
    secondaryCategories: ["design"],
    href: "/workplaceutilities/unit-calculator",
    icon: "Calculator",
    emoji: "🧮",
    keywords: ["unit converter", "bytes", "dpi", "aspect ratio", "compound interest", "emi", "loan", "vat", "gst", "percentage", "working days", "date difference", "aspect ratio calculator", "dpi ppi calculator", "compound interest emi calculator", "business working days calculator", "data size unit converter"],
    localEngine: "Pure Math JS",
    queryPresets: [
      { param: "tab", example: "?tab=finance", description: "Mode: units, aspect, finance, dates" },
    ],
    status: "Live",
    color: "var(--cat-workplace)",
    badge: "Units · EMI · DPI",
    seoTitle: "Free Unit Converter, Aspect Ratio / DPI Calculator & Loan EMI / Finance Tool",
  },

  // ── Developer & Data Tools (Wave 2 + Existing) ──
  {
    id: "json-studio",
    name: "JSON, YAML & XML Studio",
    highlightWord: "Studio",
    description: "Format, validate with line/col errors, explore trees/tables, query JSONPath, infer TypeScript/Schema, and convert YAML/XML.",
    category: "developer",
    href: "/developer-tools/json-studio",
    icon: "Braces",
    emoji: "{}",
    keywords: ["json", "yaml", "xml", "formatter", "validator", "typescript", "schema", "jsonpath", "minify", "flatten", "tree", "json formatter online", "json validator", "json to yaml", "yaml to json", "xml to json", "json to typescript interface", "json schema generator", "jsonpath tester"],
    acceptsFormats: ["JSON", "Text / Markdown"],
    localEngine: "js-yaml + DOMParser",
    queryPresets: [
      { param: "tab", example: "?tab=types", description: "Mode: format, tree, query, types, convert" },
    ],
    status: "Live",
    color: "var(--cat-developer)",
    badge: "JSON · YAML · TS",
    isPopular: true,
    popularRank: 8,
    seoTitle: "Free JSON Formatter, Validator, YAML/XML Converter & TypeScript Studio",
  },
  {
    id: "csv-studio",
    name: "CSV, Excel & SQL Data Studio",
    highlightWord: "Studio",
    description: "Profile columns, clean & deduplicate rows, plot SVG charts, and export CSV, XLSX, JSON, Markdown, or SQL INSERTs.",
    category: "developer",
    secondaryCategories: ["workplace"],
    href: "/developer-tools/csv-studio",
    icon: "FileSpreadsheet",
    emoji: "📈",
    keywords: ["csv", "excel", "xlsx", "tsv", "sql", "insert", "chart", "profiler", "cleaner", "dedupe", "data", "json", "csv viewer online", "excel to sql insert", "csv to json converter", "csv to markdown table", "deduplicate csv online", "offline spreadsheet profiler"],
    acceptsFormats: ["CSV / Excel", "JSON"],
    localEngine: "SheetJS (xlsx) + SVG",
    queryPresets: [
      { param: "tab", example: "?tab=export", description: "Mode: table, profile, chart, export" },
    ],
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Profile · SQL · Chart",
    isPopular: true,
    popularRank: 9,
    seoTitle: "Free CSV & Excel Viewer, Data Profiler, Chart Maker & SQL Converter",
  },
  {
    id: "jwt-decoder",
    name: "JWT Studio (Decode, Verify & Sign)",
    highlightWord: "Studio",
    description: "Decode JWT headers/claims, check expiry, verify HMAC/RSA/ECDSA signatures, and sign test tokens via Web Crypto.",
    category: "developer",
    secondaryCategories: ["security"],
    href: "/developer-tools/jwt-decoder",
    icon: "KeyRound",
    emoji: "🔐",
    keywords: ["jwt", "token", "decode", "verify", "sign", "hs256", "rs256", "es256", "auth", "bearer", "jwk", "jwt decoder", "jwt token inspector", "verify jwt signature online", "jwt debugger", "generate jwt token"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "Web Crypto SubtleCrypto",
    queryPresets: [
      { param: "tab", example: "?tab=sign", description: "Mode: decode or sign" },
    ],
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Verify + Sign",
    isPopular: true,
    popularRank: 10,
    seoTitle: "JWT Decoder, Verifier & Token Inspector — Free, Private, In-Browser",
    seoDescription: "Decode, inspect, verify, and sign JWT tokens (HS256, RS256, ES256) entirely in your browser. View header, payload claims, and expiration — zero server uploads, 100% private.",
  },
  {
    id: "hash-base64",
    name: "Hash, Checksum, Encoding & UUID Studio",
    highlightWord: "Studio",
    description: "Hash text or large files (SHA-1/256/384/512 + HMAC), encode Base64/Base32/URL/Hex/HTML, and generate UUID v4/v7 & NanoID.",
    category: "developer",
    secondaryCategories: ["security"],
    href: "/developer-tools/hash-base64",
    icon: "Hash",
    emoji: "🔒",
    keywords: ["hash", "checksum", "sha256", "sha512", "hmac", "base64", "base32", "html entities", "hex", "url encode", "uuid", "uuidv7", "nanoid", "hash generator", "sha256 hash online", "file checksum calculator", "base64 encoder decoder", "uuid v4 v7 generator", "hmac sha256 generator"],
    acceptsFormats: ["Text / Markdown", "Archive / Binary"],
    localEngine: "Web Crypto API",
    queryPresets: [
      { param: "tab", example: "?tab=file", description: "Mode: hash, file, encode, ids" },
    ],
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Web Crypto",
    seoTitle: "Hash Generator, File Checksum & Base64 Encoder/Decoder — SHA-256, UUID, Hex",
    seoDescription: "Generate SHA-1/256/384/512 & HMAC hashes, verify file checksums, Base64/Base32/URL/Hex/HTML encode & decode, and generate UUID v4/v7 & NanoID via Web Crypto API — 100% private, zero uploads.",
  },
  {
    id: "code-to-image",
    name: "Code to Image Studio",
    highlightWord: "Studio",
    description: "Render syntax-highlighted code snippets inside crisp window frames and export 2x PNG or vector SVG.",
    category: "developer",
    secondaryCategories: ["images", "creator"],
    href: "/developer-tools/code-to-image",
    icon: "Code2",
    emoji: "📸",
    keywords: ["code to image", "carbon", "syntax highlight", "screenshot", "snippet", "svg", "png", "slides", "code screenshot generator", "code snippet to png svg", "carbon alternative free", "code image maker no watermark"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "Canvas 2D + Vector SVG",
    status: "Live",
    color: "var(--cat-developer)",
    badge: "PNG + SVG",
    seoTitle: "Free Code to Image Generator — Syntax-Highlighted PNG & SVG Snippets",
  },
  {
    id: "url-studio",
    name: "URL Parser, UTM Builder & Tracker Scrubber",
    highlightWord: "Scrubber",
    description: "Inspect and edit URL query params, bulk-strip utm_*/fbclid/gclid trackers, and build clean campaign URLs.",
    category: "developer",
    secondaryCategories: ["security"],
    href: "/developer-tools/url-studio",
    icon: "Link2",
    emoji: "🔗",
    keywords: ["url", "parser", "utm", "cleaner", "scrubber", "fbclid", "gclid", "tracking", "query string", "remove tracking parameters from url", "utm builder online free", "url query string parser", "strip fbclid gclid utm", "clean url link"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "Native URL API",
    queryPresets: [
      { param: "tab", example: "?tab=clean", description: "Mode: clean, parse, utm" },
    ],
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Strip Trackers",
    seoTitle: "Free URL Parser, UTM Link Builder & Tracking Parameter Scrubber",
  },
  {
    id: "code-formatter",
    name: "cURL Converter, Code Formatter & .gitignore",
    highlightWord: "Formatter",
    description: "Convert cURL to fetch/Axios/Python/Go/Rust offline, format/minify SQL/HTML/CSS/JS, and combine .gitignore templates.",
    category: "developer",
    href: "/developer-tools/code-formatter",
    icon: "Terminal",
    emoji: "⌨️",
    keywords: ["curl", "fetch", "axios", "python", "go", "rust", "sql formatter", "html minifier", "css formatter", "gitignore", "curl to fetch converter", "curl to python requests", "sql formatter online", "javascript html css minifier", "gitignore generator"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "Pure Offline Parsers",
    queryPresets: [
      { param: "tab", example: "?tab=curl", description: "Mode: curl, format, gitignore" },
    ],
    status: "Live",
    color: "var(--cat-developer)",
    badge: "cURL · SQL · Git",
    seoTitle: "Free cURL Converter, SQL/HTML/CSS/JS Formatter & .gitignore Generator",
  },
  {
    id: "sysadmin-calculators",
    name: "Timestamp, CIDR Subnet & chmod Studio",
    highlightWord: "Studio",
    description: "Convert Unix epochs across timezones, calculate/split IPv4 & IPv6 CIDR subnets, Unix chmod, and BigInt number bases.",
    category: "developer",
    href: "/developer-tools/sysadmin-calculators",
    icon: "Cpu",
    emoji: "🧮",
    keywords: ["timestamp", "epoch", "timezone", "cidr", "subnet", "ipv4", "ipv6", "chmod", "umask", "binary", "hex", "base converter", "epoch timestamp converter", "cidr subnet calculator", "ipv4 ipv6 subnet splitter", "chmod calculator", "binary hex decimal converter"],
    localEngine: "Intl + BigInt Math",
    queryPresets: [
      { param: "tab", example: "?tab=cidr", description: "Mode: timestamp, cidr, chmod, base" },
    ],
    status: "Live",
    color: "var(--cat-developer)",
    badge: "CIDR · chmod",
    seoTitle: "Unix Timestamp Converter, IPv4/IPv6 CIDR Subnet & chmod Calculator",
  },
  {
    id: "file-hex-inspector",
    name: "Binary File, Magic-Byte & Hex Inspector",
    highlightWord: "Inspector",
    description: "Detect real file types via magic byte signatures, inspect raw hex/ASCII pages, and byte-compare two files.",
    category: "developer",
    secondaryCategories: ["security", "workplace"],
    href: "/developer-tools/file-hex-inspector",
    icon: "Binary",
    emoji: "🔬",
    keywords: ["hex", "viewer", "binary", "file signature", "magic bytes", "mime", "compare", "diff", "inspector", "online hex viewer", "detect file type magic bytes", "binary file diff compare", "inspect file header hex"],
    acceptsFormats: ["Archive / Binary"],
    localEngine: "Blob.slice + Uint8Array",
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Hex + Magic Bytes",
    seoTitle: "Free Online Hex Viewer, Binary Diff & File Magic-Byte Inspector",
  },
  {
    id: "cron-visualizer",
    name: "Cron Visualizer",
    highlightWord: "Visualizer",
    description: "Build, visualize, and validate cron expressions with plain-English translations.",
    category: "developer",
    href: "/developer-tools/cron-visualizer",
    icon: "Clock",
    emoji: "⏰",
    keywords: ["cron", "schedule", "crontab", "visualizer", "generator", "timer", "job"],
    localEngine: "cronstrue",
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Interactive",
  },
  {
    id: "regex-tester",
    name: "Regex Tester",
    highlightWord: "Tester",
    description: "Test regular expressions in real time with match highlighting, capture groups, and cheat sheet.",
    category: "developer",
    href: "/developer-tools/regex-tester",
    icon: "Regex",
    emoji: "🔍",
    keywords: ["regex", "regular", "expression", "test", "pattern", "match", "capture", "group"],
    acceptsFormats: ["Text / Markdown"],
    localEngine: "Native RegExp",
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Cheat Sheet",
  },
  {
    id: "diff-comparator",
    name: "Diff Comparator",
    highlightWord: "Comparator",
    description: "Compare two texts side by side with line-level and character-level diff highlights.",
    category: "developer",
    href: "/developer-tools/diff-comparator",
    icon: "GitCompare",
    emoji: "📝",
    keywords: ["diff", "compare", "text", "difference", "merge", "side", "unified"],
    acceptsFormats: ["Text / Markdown", "JSON"],
    localEngine: "Pure JS LCS Diff",
    status: "Live",
    color: "var(--cat-developer)",
    badge: "Split + Unified",
  },

  // ── Privacy & Security Tools (Wave 3) ──
  {
    id: "encryption-vault",
    name: "AES-256-GCM File & Text Vault",
    highlightWord: "Vault",
    description: "Encrypt and decrypt any file or secret message locally using PBKDF2-SHA-256 (600k iterations) + AES-256-GCM.",
    category: "security",
    secondaryCategories: ["workplace", "developer"],
    href: "/security-tools/encryption-vault",
    icon: "Lock",
    emoji: "🔒",
    keywords: ["encrypt", "decrypt", "aes", "aes-256", "gcm", "pbkdf2", "vault", "password", "file encryption", "privacy", "encrypt file online aes 256", "client side file encryption", "password protect file in browser", "decrypt text aes gcm", "zero knowledge encryption tool"],
    acceptsFormats: ["Archive / Binary", "Text / Markdown", "PDF", "Image"],
    localEngine: "Web Crypto AES-256-GCM",
    queryPresets: [
      { param: "mode", example: "?mode=text", description: "Vault mode: file or text" },
      { param: "action", example: "?action=decrypt", description: "Action: encrypt or decrypt" },
    ],
    status: "Live",
    color: "var(--cat-security)",
    badge: "Zero-Knowledge",
    isPopular: true,
    popularRank: 11,
    seoTitle: "Free AES-256-GCM File & Text Encryption Vault — Zero-Knowledge, In-Browser",
  },
  {
    id: "crypto-keygen",
    name: "Password, SSH/Crypto Keygen & TOTP Studio",
    highlightWord: "Studio",
    description: "Generate high-entropy passwords, passphrases, Ed25519/RSA/ECDSA keypairs (PEM/OpenSSH/JWK), and offline 2FA TOTP codes.",
    category: "security",
    secondaryCategories: ["developer"],
    href: "/security-tools/crypto-keygen",
    icon: "KeyRound",
    emoji: "🗝️",
    keywords: ["password", "passphrase", "entropy", "ssh", "ed25519", "rsa", "ecdsa", "pem", "jwk", "totp", "2fa", "authenticator", "secret key", "strong password generator", "ssh key generator online ed25519", "rsa keypair generator pem jwk", "offline totp authenticator", "diceware passphrase generator"],
    localEngine: "Web Crypto API + qrcode",
    queryPresets: [
      { param: "tab", example: "?tab=ssh", description: "Mode: password, ssh, totp" },
    ],
    status: "Live",
    color: "var(--cat-security)",
    badge: "Ed25519 · TOTP",
    isPopular: true,
    popularRank: 12,
    seoTitle: "Free Password Generator, SSH/RSA/Ed25519 Keygen & Offline 2FA TOTP Studio",
  },

  // ── Design, Color & SVG Tools (Wave 4) ──
  {
    id: "color-contrast-studio",
    name: "Color, Palette & Contrast Studio",
    highlightWord: "Studio",
    description: "Convert HEX/RGB/HSL/OKLCH, check WCAG 2.1 + APCA contrast with auto-fix, extract image palettes, and simulate color blindness.",
    category: "design",
    secondaryCategories: ["developer", "images"],
    href: "/design-tools/color-contrast-studio",
    icon: "Pipette",
    emoji: "🎨",
    keywords: ["color", "oklch", "hex", "hsl", "rgb", "contrast", "wcag", "apca", "palette", "color blindness", "extract palette", "a11y", "oklch to hex converter", "wcag contrast checker", "apca contrast calculator", "extract color palette from image", "color blindness simulator"],
    acceptsFormats: ["Image"],
    localEngine: "Pure Color Math + Canvas",
    queryPresets: [
      { param: "tab", example: "?tab=contrast", description: "Mode: picker, contrast, palette, simulator" },
    ],
    status: "Live",
    color: "var(--cat-design)",
    badge: "OKLCH + WCAG",
    seoTitle: "Free OKLCH Color Picker, WCAG 2.1 / APCA Contrast Checker & Palette Extractor",
  },
  {
    id: "css-visual-studio",
    name: "CSS Gradient, Shadow & Clamp Studio",
    highlightWord: "Studio",
    description: "Build linear/radial/conic/mesh gradients, export 4K PNG wallpapers, layered shadows, glass/brutal cards, and fluid clamp() scales.",
    category: "design",
    secondaryCategories: ["developer"],
    href: "/design-tools/css-visual-studio",
    icon: "Palette",
    emoji: "🌈",
    keywords: ["css", "gradient", "mesh gradient", "noise", "wallpaper", "shadow", "glassmorphism", "neo-brutalism", "clamp", "rem", "type scale", "css mesh gradient generator", "4k gradient wallpaper maker", "css box shadow generator", "fluid typography clamp calculator"],
    localEngine: "CSS + Canvas 4K Export",
    queryPresets: [
      { param: "tab", example: "?tab=clamp", description: "Mode: gradient, surface, clamp" },
    ],
    status: "Live",
    color: "var(--cat-design)",
    badge: "4K + clamp()",
    seoTitle: "Free CSS Gradient Generator, Box Shadow Studio & Fluid clamp() Calculator",
  },
  {
    id: "svg-studio",
    name: "SVG Optimizer, Inspector & Rasterizer",
    highlightWord: "Optimizer",
    description: "Safely preview SVGs, audit security risks, strip editor metadata and optimize paths, and export multi-scale PNG/WebP/Data URIs.",
    category: "design",
    secondaryCategories: ["images", "developer", "security"],
    href: "/design-tools/svg-studio",
    icon: "Shapes",
    emoji: "📐",
    keywords: ["svg", "optimize", "minify", "svgo", "inspector", "security", "sanitize", "svg to png", "webp", "data uri", "svg optimizer online", "minify svg code", "svg to png converter high resolution", "sanitize svg xss", "svg data uri encoder"],
    acceptsFormats: ["SVG"],
    localEngine: "DOMPurify + DOMParser + Canvas",
    status: "Live",
    color: "var(--cat-design)",
    badge: "Minify + Audit",
    seoTitle: "Free SVG Optimizer, Security Sanitizer & SVG to PNG/WebP Converter",
  },

  // ── Kids' Games (Play — Emoji kept as content) ──
  {
    id: "wheres-the-letter",
    name: "Where's the Letter?",
    highlightWord: "Letter",
    description: "A voice-driven game teaching letter and number recognition through keyboard play.",
    category: "games",
    href: "/games/wheres-the-letter",
    icon: "Gamepad2",
    emoji: "🔤",
    keywords: ["letter", "alphabet", "keyboard", "voice", "learn", "kids"],
    localEngine: "Web Speech API",
    status: "Live",
    color: "var(--cat-games)",
    badge: "Ages 2–6",
  },
  {
    id: "memory-match",
    name: "Memory Match",
    highlightWord: "Match",
    description: "Classic memory card game with animal, food, and vehicle themes.",
    category: "games",
    href: "/games/memory-match",
    icon: "Gamepad2",
    emoji: "🧠",
    keywords: ["memory", "match", "card", "game", "brain", "kids"],
    localEngine: "Pure React",
    status: "Live",
    color: "var(--cat-games)",
    badge: "Ages 2–6",
  },
  {
    id: "color-quest-game",
    name: "Color Quest",
    highlightWord: "Color",
    description: "Learn colors through interactive voice-guided puzzles.",
    category: "games",
    href: "/games/color-quest",
    icon: "Gamepad2",
    emoji: "🎨",
    keywords: ["color", "quest", "puzzle", "learn", "kids", "voice"],
    localEngine: "Web Speech API",
    status: "Live",
    color: "var(--cat-games)",
    badge: "Ages 2–5",
  },
  {
    id: "count-along",
    name: "Count Along",
    highlightWord: "Count",
    description: "Count the objects and tap the right number with progressive difficulty.",
    category: "games",
    href: "/games/count-along",
    icon: "Gamepad2",
    emoji: "🔢",
    keywords: ["count", "number", "math", "kids", "learn"],
    localEngine: "Pure React",
    status: "Live",
    color: "var(--cat-games)",
    badge: "Ages 2–6",
  },
  {
    id: "sound-safari",
    name: "Sound Safari",
    highlightWord: "Safari",
    description: "Listen to animal sounds and pick the matching animal.",
    category: "games",
    href: "/games/sound-safari",
    icon: "Gamepad2",
    emoji: "🎵",
    keywords: ["sound", "animal", "safari", "listen", "kids", "music"],
    localEngine: "Web Audio API",
    status: "Live",
    color: "var(--cat-games)",
    badge: "Ages 2–5",
  },
  {
    id: "shape-builder",
    name: "Shape Builder",
    highlightWord: "Builder",
    description: "Match geometric shapes like circles, triangles, and stars.",
    category: "games",
    href: "/games/shape-builder",
    icon: "Gamepad2",
    emoji: "🔺",
    keywords: ["shape", "geometry", "match", "triangle", "circle", "kids"],
    localEngine: "Pure React",
    status: "Live",
    color: "var(--cat-games)",
    badge: "Ages 2–5",
  },
  {
    id: "reaction-timer-game",
    name: "Reaction Time Reflex",
    highlightWord: "Reflex",
    description: "Tap as fast as you can when the screen turns green.",
    category: "games",
    href: "/games/reaction-timer",
    icon: "Zap",
    emoji: "⚡",
    keywords: ["reaction", "time", "reflex", "speed", "fast", "game", "kids", "family"],
    localEngine: "performance.now()",
    status: "Live",
    color: "var(--cat-games)",
    badge: "All Ages",
  },

  // ── Personality Tests (Play — Emoji kept as content) ──
  {
    id: "rorschach-test",
    name: "Rorschach Test",
    highlightWord: "Test",
    description: "Explore 10 interactive inkblots, choose what you see, and discover your perceptual archetype.",
    category: "personality",
    href: "/personality/rorschach-test",
    icon: "Brain",
    emoji: "🦋",
    keywords: ["rorschach", "inkblot", "psychology", "personality", "test", "perception"],
    localEngine: "Pure React",
    status: "Live",
    color: "var(--cat-personality)",
    badge: "All Ages",
  },
  {
    id: "archetype-quiz",
    name: "Archetype Personality Profile",
    highlightWord: "Profile",
    description: "Discover your primary archetype balance (Strategist, Creator, Empath, Visionary, Realist, Catalyst).",
    category: "personality",
    href: "/personality/archetype-quiz",
    icon: "Brain",
    emoji: "🎯",
    keywords: ["archetype", "personality", "quiz", "psychology", "radar", "profile", "traits"],
    localEngine: "Pure React + SVG",
    status: "Live",
    color: "var(--cat-personality)",
    badge: "Radar Chart",
  },
  {
    id: "reaction-timer",
    name: "Reaction Time Tester",
    highlightWord: "Tester",
    description: "Benchmark visual, auditory, and selective reflexes with millisecond precision.",
    category: "personality",
    href: "/personality/reaction-timer",
    icon: "Activity",
    emoji: "⚡",
    keywords: ["reaction", "time", "reflex", "timer", "speed", "esports", "gaming", "benchmark"],
    localEngine: "performance.now()",
    status: "Live",
    color: "var(--cat-personality)",
    badge: "Millisecond",
  },
  {
    id: "color-quest-personality",
    name: "Color Quest Personality",
    highlightWord: "Color",
    description: "Discover your personality color through a quick, private interactive quiz.",
    category: "personality",
    href: "/personality/color-quest",
    icon: "Brain",
    emoji: "🎨",
    keywords: ["color", "quest", "personality", "test", "fun"],
    localEngine: "Pure React",
    status: "Live",
    color: "var(--cat-personality)",
    badge: "4–12 Years",
  },
];

// ─── Derived Subsets & Helpers ──────────────────────────────────────────────

export const LIVE_TOOLS = ALL_TOOLS.filter((t) => t.status === "Live");
export const POPULAR_TOOLS = LIVE_TOOLS.filter((t) => t.isPopular).sort(
  (a, b) => (a.popularRank ?? 999) - (b.popularRank ?? 999)
);

export function getToolById(id: string): ToolEntry | undefined {
  return ALL_TOOLS.find((t) => t.id === id);
}

export function getCategoryMeta(key: ToolCategory): CategoryMeta | undefined {
  return CATEGORIES.find((c) => c.key === key);
}

export function getToolsByCategory(category: ToolCategory): ToolEntry[] {
  return ALL_TOOLS.filter((t) => t.category === category);
}

export function getToolsForCategoryHub(category: ToolCategory): ToolEntry[] {
  const primary = ALL_TOOLS.filter((t) => t.category === category);
  const secondary = ALL_TOOLS.filter(
    (t) => t.category !== category && t.secondaryCategories?.includes(category)
  );
  return [...primary, ...secondary];
}

export function getRelatedTools(toolId: string, limit = 6): ToolEntry[] {
  const source = getToolById(toolId);
  if (!source) return POPULAR_TOOLS.slice(0, limit);

  const sourceCats = new Set<ToolCategory>([
    source.category,
    ...(source.secondaryCategories ?? []),
  ]);
  const sourceFormats = new Set<FileFormatTag>(source.acceptsFormats ?? []);
  const sourceKeywords = new Set(source.keywords.map((k) => k.toLowerCase()));

  return LIVE_TOOLS.filter((t) => t.id !== toolId)
    .map((candidate) => {
      let score = 0;
      if (candidate.category === source.category) score += 5;
      if (candidate.secondaryCategories?.some((c) => sourceCats.has(c))) score += 2;
      if (sourceCats.has(candidate.category)) score += 2;
      for (const fmt of candidate.acceptsFormats ?? []) {
        if (sourceFormats.has(fmt)) score += 3;
      }
      for (const kw of candidate.keywords) {
        if (sourceKeywords.has(kw.toLowerCase())) score += 1;
      }
      return { tool: candidate, score };
    })
    .sort((a, b) => b.score - a.score || (b.tool.isPopular ? 1 : 0) - (a.tool.isPopular ? 1 : 0))
    .slice(0, limit)
    .map((x) => x.tool);
}

export function detectFileFormat(filename: string, mimeType = ""): FileFormatTag | null {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const mime = mimeType.toLowerCase();

  if (ext === "svg" || mime === "image/svg+xml") return "SVG";
  if (ext === "pdf" || mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "avif", "gif", "bmp", "ico", "heic", "heif", "tif", "tiff"].includes(ext)) {
    return "Image";
  }
  if (mime.startsWith("video/") || ["mp4", "webm", "mov", "mkv", "avi", "m4v"].includes(ext)) {
    return "Video";
  }
  if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "flac", "aac"].includes(ext)) {
    return "Audio";
  }
  if (ext === "json" || mime === "application/json") return "JSON";
  if (["csv", "tsv", "xlsx", "xls"].includes(ext) || mime.includes("spreadsheet") || mime === "text/csv") {
    return "CSV / Excel";
  }
  if (["zip", "tar", "gz", "7z", "rar", "enc", "ncap", "bin", "wasm"].includes(ext)) {
    return "Archive / Binary";
  }
  if (["txt", "md", "markdown", "yaml", "yml", "xml", "html", "css", "js", "ts", "sql", "log", "env"].includes(ext) || mime.startsWith("text/")) {
    return "Text / Markdown";
  }
  return "Archive / Binary";
}

export function getToolsForFile(filename: string, mimeType = ""): {
  format: FileFormatTag;
  tools: ToolEntry[];
} {
  const format = detectFileFormat(filename, mimeType) ?? "Archive / Binary";

  const preferredCategories: Partial<Record<FileFormatTag, ToolCategory[]>> = {
    Image: ["images", "design", "workplace", "developer"],
    SVG: ["design", "images", "developer"],
    Video: ["creator"],
    Audio: ["creator"],
    PDF: ["workplace"],
    JSON: ["developer"],
    "CSV / Excel": ["developer", "workplace"],
    "Text / Markdown": ["workplace", "developer"],
    "Archive / Binary": ["workplace", "developer", "security"],
  };

  const preferredIds: Partial<Record<FileFormatTag, string[]>> = {
    SVG: ["svg-studio", "favicon-generator", "image-converter"],
    JSON: ["json-studio", "csv-studio", "diff-comparator", "hash-base64"],
    "CSV / Excel": ["csv-studio", "merge-excel", "markdown-table", "json-studio"],
    PDF: ["pdf-studio", "pdf-page-manager", "pdf-merge", "compress-pdf", "pdf-to-word", "pdf-to-markdown", "ocr-scanner"],
    Video: ["online-video-editor", "compress-video", "video-to-gif", "video-frame-extractor", "video-to-mp3", "change-video-speed"],
    Audio: ["audio-effects", "music-visualizer", "audio-to-mp4"],
    Image: ["image-converter", "screenshot-studio", "exif-scrubber", "image-redactor", "background-extractor", "favicon-generator", "image-stitcher", "ocr-scanner"],
  };

  const matched = LIVE_TOOLS.filter((t) => {
    // Exclude desktop app promo pages that cannot accept browser-dropped files
    if (t.id === "pii-shield" || t.badge === "Windows App") return false;
    if (format === "Image") return t.acceptsFormats?.includes("Image");
    if (format === "SVG") return t.acceptsFormats?.includes("SVG") || t.acceptsFormats?.includes("Image");
    return t.acceptsFormats?.includes(format);
  });

  const idOrder = preferredIds[format] ?? [];
  const catOrder = preferredCategories[format] ?? [];

  const rank = (t: ToolEntry): number => {
    const idIdx = idOrder.indexOf(t.id);
    if (idIdx !== -1) return idIdx;
    const catIdx = catOrder.indexOf(t.category);
    if (catIdx !== -1) return 100 + catIdx * 10;
    return 500;
  };

  matched.sort((a, b) => rank(a) - rank(b));

  // Always offer AES-256 Encryption Vault, Hex Inspector, and Archive Files for any file
  const fallbackIds = ["encryption-vault", "file-hex-inspector", "archive-files"];
  for (const id of fallbackIds) {
    const tool = getToolById(id);
    if (tool && tool.status === "Live" && !matched.some((m) => m.id === tool.id)) {
      matched.push(tool);
    }
  }

  return { format, tools: matched.slice(0, 10) };
}

export function searchTools(query: string): ToolEntry[] {
  const q = query.toLowerCase().trim();
  if (!q) return ALL_TOOLS;

  const tokens = q.split(/\s+/);

  return ALL_TOOLS.filter((tool) => {
    const cat = getCategoryMeta(tool.category);
    const haystack = [
      tool.name,
      tool.description,
      cat?.label ?? "",
      ...(tool.secondaryCategories?.map((c) => getCategoryMeta(c)?.label ?? c) ?? []),
      ...(tool.acceptsFormats ?? []),
      tool.localEngine ?? "",
      ...tool.keywords,
      tool.badge ?? "",
    ]
      .join(" ")
      .toLowerCase();

    return tokens.every((token) => haystack.includes(token));
  });
}
