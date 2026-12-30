export interface BlogPostCtaLink {
    label: string;
    href: string;
    primary?: boolean;
}

export interface BlogPostCta {
    heading: string;
    description: string;
    links: BlogPostCtaLink[];
}

export interface BlogPostItem {
    slug: string;
    title: string;
    date: string;
    excerpt: string;
    category: "Release" | "Tech" | "Tutorial";
    tags: string[];
    toolPath?: string;
    cta?: BlogPostCta;
    content: string;
}

export const BLOG_POSTS: BlogPostItem[] = [
    // ─── Dec 29, 2026 ────────────────────────────────────────────────────────
    {
        slug: "triptea-ai-trip-planner-now-available-on-ios",
        title: "TripTea AI Trip Planner Is Now Available on iOS",
        date: "Dec 29, 2026",
        category: "Release",
        tags: ["TripTea", "iOS", "Android", "Travel", "AI", "Release"],
        excerpt: "TripTea, our AI trip planner and itinerary companion, is now live on the Apple App Store alongside Google Play. Plan day-by-day trips in plain language on iPhone and Android.",
        cta: {
            heading: "Download TripTea",
            description: "Plan complete day-by-day itineraries in plain language on iPhone and Android.",
            links: [
                {
                    label: "TripTea on the App Store",
                    href: "https://apps.apple.com/us/app/triptea-ai-trip-planner/id6850587519",
                    primary: true,
                },
                {
                    label: "TripTea on Google Play",
                    href: "https://play.google.com/store/apps/details?id=com.triptea.app&hl=en_IN",
                },
            ],
        },
        content: `We're excited to share that **TripTea — AI Trip Planner** is now officially available on **iOS**! You can download [TripTea on the App Store](https://apps.apple.com/us/app/triptea-ai-trip-planner/id6850587519) today, joining our Android release of [TripTea on Google Play](https://play.google.com/store/apps/details?id=com.triptea.app&hl=en_IN).

Planning a trip usually means juggling scattered browser tabs, restaurant lists, map pins, and confirmation emails. With TripTea now on both iPhone and Android, you can go from a rough travel idea to an organized itinerary in minutes—wherever you are.

### What You Can Do with TripTea
- **Plain-Language AI Trip Planning**: Describe your dream trip in everyday words—a weekend city break, a family beach vacation, or a multi-stop adventure—and let TripTea build a complete, day-by-day itinerary tailored to your preferences.
- **All-in-One Travel Hub**: Keep your itinerary, booking confirmations, tickets, travel documents, and personal notes organized together instead of digging through emails.
- **Personalized Suggestions & Maps**: Discover activities, dining spots, and local highlights suited to your travel style, with map views to see how your stops connect.
- **Draft, Refine & Share**: Save trip drafts, tweak schedules with AI assistance as plans evolve, and share itineraries with friends and family so everyone stays on the same page.
- **Offline-Friendly Access & Travel Tips**: Check essential trip details even without a reliable connection, alongside helpful destination insights.

### Available Now on iOS and Android
Whether you're mapping out your next getaway on iPhone or Android, TripTea is ready to download:
- **iOS**: [TripTea on the App Store](https://apps.apple.com/us/app/triptea-ai-trip-planner/id6850587519)
- **Android**: [TripTea on Google Play](https://play.google.com/store/apps/details?id=com.triptea.app&hl=en_IN)

Give it a try for your next trip, and let us know what you'd love to see next!`
    },
    // ─── Dec 19, 2026 ────────────────────────────────────────────────────────
    {
        slug: "agent-ready-web-tools-webmcp-llms-txt-and-zero-upload-architecture",
        title: "Building Agent-Ready Web Tools: WebMCP, llms.txt & Zero-Upload Architecture",
        date: "Dec 19, 2026",
        category: "Tech",
        tags: ["WebMCP", "AI Agents", "SEO", "Privacy", "Release"],
        toolPath: "/tools",
        excerpt: "How nocaputils exposes structured JSON manifests, llms.txt discovery files, Schema.org graphs, and Chrome WebMCP actions so both humans and AI agents can use local browser tools safely.",
        content: `Modern utility sites face a new kind of visitor alongside human users: AI search crawlers recommending tools in chat answers, and interactive browser agents attempting to operate web interfaces on a user's behalf.

As part of our December 2026 platform overhaul, we upgraded **nocaputils** with a unified discovery and automation layer while keeping every computation strictly inside your browser tab.

### 1. Programmatic File Injection & WebMCP Support
Browser-based AI agents routinely get stuck when a web app hides behind a native operating system file picker. Across our newly built studios, we register structured **WebMCP** actions via \`document.modelContext\`:
- **No-dialog file loading**: Agents can pass raw UTF-8 text, Base64 bytes, or Data URLs directly into file-accepting studios.
- **Deterministic DOM contracts**: Every studio built on \`ToolPageShell\` exposes \`data-tool-id\`, \`data-tool-state\` (\`idle\`, \`processing\`, \`ready\`, \`error\`), \`role="status"\` telemetry bars, and an embedded \`#nocap-tool-spec\` JSON block.
- **Deep-link query presets**: URL parameters such as \`?format=webp&quality=80\`, \`?tab=types\`, or \`?mode=wifi\` let users and assistants share pre-configured local workspaces in a single link.

### 2. Machine-Readable Discovery for AI & Search Crawlers
To help search engines and answer engines verify our zero-upload guarantees accurately, the static build generates:
- **\`/llms.txt\` and \`/llms-full.txt\`**: Clean Markdown references grouping every live utility, its accepted file formats, local Web API engine, and supported query presets.
- **\`/tools.json\`**: Structured JSON manifest ready for automated catalogs and tool registries.
- **Schema.org \`@graph\` JSON-LD**: Each studio emits \`WebApplication\`, \`BreadcrumbList\`, \`FAQPage\`, and \`HowTo\` structured data matching the visible reference guide directly below the workspace.

### 3. Global ⌘K Command Palette & Local File Handoff
For humans, moving across 58 local utilities should feel instantaneous. Press **⌘K** (or **Ctrl+K** / **/**) anywhere on the site to search by task, format, or engine, pin favorites locally in \`localStorage\`, or drop a file on the homepage dropzone to launch any compatible studio with the file already loaded in memory.`
    },
    {
        slug: "private-browser-image-toolkit-exif-scrubber-converter-screenshot-studio",
        title: "7 New Local Image & Screenshot Studios: Lossless EXIF Scrubbing, Mockups & Batch Conversion",
        date: "Dec 19, 2026",
        category: "Release",
        tags: ["Images", "EXIF", "Privacy", "WebP", "Release"],
        toolPath: "/image-tools/image-converter",
        excerpt: "Compress and convert PNG, JPEG, WebP, AVIF, BMP, and ICO in batches, strip EXIF/GPS bytes losslessly, frame screenshots, redact secrets, remove backgrounds, and pack favicons locally.",
        content: `Every day people upload personal photos, product screenshots, and handwritten signatures to ad-heavy converter sites just to resize an image or remove a background. We built a complete **Image & Screenshot Tools** suite that replaces dozens of single-purpose upload sites with 7 fast, local studios.

### What Is Included in the Image Suite
- **Image Converter & Compressor** (\`/image-tools/image-converter\`): Batch convert and resize across PNG, JPEG, WebP, AVIF, BMP, and ICO with a live before/after split slider and one-click ZIP export.
- **Screenshot & Mockup Studio** (\`/image-tools/screenshot-studio\`): Paste a screenshot with **⌘V**, wrap it in macOS, browser, Windows, or phone frames, pick social aspect presets (\`16:9\`, \`1:1\`, \`4:5\`, \`9:16\`, \`OG 1200×630\`), and export 2x PNG/WebP or copy directly to your clipboard.
- **EXIF Inspector & Lossless Metadata Scrubber** (\`/image-tools/exif-scrubber\`): Inspect camera, lens, timestamp, and GPS tags, then remove JPEG \`APP1\`/\`APP13\`/\`COM\`, PNG ancillary text/EXIF, and WebP RIFF metadata segments at the byte level with zero pixel re-encoding.
- **Image Redactor, Blur & Watermark** (\`/image-tools/image-redactor\`): Draw irreversible pixelate, blur, or solid blackout boxes over sensitive details in screenshots, or stamp diagonal text watermarks.
- **Background, Chroma-Key & Signature Extractor** (\`/image-tools/background-extractor\`): Remove solid/white backgrounds, chroma-key green screens, or lift dark ink signatures off paper photos onto transparent PNGs.
- **Favicon & App Icon Generator** (\`/image-tools/favicon-generator\`): Generate true multi-resolution binary \`favicon.ico\` files, Apple Touch icons, Android/PWA manifest packs, and ready-to-paste HTML snippets from a logo or monogram.
- **Image Stitcher, Splitter & GIF Maker** (\`/image-tools/image-stitcher\`): Join screenshots vertically or horizontally, slice panoramas into carousel grids, or encode looping GIF89a animations locally.`
    },
    {
        slug: "local-first-json-csv-sql-data-studios-for-developers",
        title: "Local-First JSON, CSV & Developer Studios: Stop Pasting Production Data into Cloud Tools",
        date: "Dec 19, 2026",
        category: "Release",
        tags: ["Developer", "JSON", "CSV", "SQL", "JWT"],
        toolPath: "/developer-tools/csv-studio",
        excerpt: "Introducing JSON/YAML/XML Studio, CSV/Excel/SQL Data Studio, Code-to-Image, URL Tracker Scrubber, cURL Converter, CIDR/chmod Calculators, Binary Hex Inspector, plus JWT signing & file checksums.",
        content: `Production API payloads, customer CSV exports, JWT tokens, and raw \`curl\` commands with Bearer headers are among the riskiest things engineers paste into random online utilities. Our expanded **Developer & Data Tools** suite processes all of them inside local browser memory.

### New Developer & Data Studios
- **JSON, YAML & XML Studio** (\`/developer-tools/json-studio\`): Beautify, minify, locate exact line/column syntax errors, sort/flatten keys, browse collapsible trees and tables, run JSONPath queries, infer **TypeScript interfaces** and **JSON Schema**, and convert cleanly between JSON, YAML, and XML.
- **CSV, Excel & SQL Data Studio** (\`/developer-tools/csv-studio\`): Load \`.csv\`, \`.tsv\`, \`.xlsx\`, or JSON arrays, profile column stats and missing values, clean and deduplicate rows, plot quick SVG charts, and export CSV, XLSX, Markdown tables, or PostgreSQL/MySQL/SQLite \`CREATE TABLE\` + \`INSERT\` statements.
- **Code to Image Studio** (\`/developer-tools/code-to-image\`): Render syntax-highlighted snippets across 6 themes with line highlights and export crisp 2x PNG or vector SVG.
- **URL Parser, UTM Builder & Tracker Scrubber** (\`/developer-tools/url-studio\`): Bulk-strip \`utm_*\`, \`fbclid\`, \`gclid\`, and 40+ tracking parameters from links or full Markdown blocks.
- **cURL Converter, Code Formatter & .gitignore** (\`/developer-tools/code-formatter\`): Parse \`curl\` commands into \`fetch()\`, Axios, Python, Go, or Rust offline, format/minify SQL/HTML/CSS/JS, and combine stack \`.gitignore\` templates.
- **Timestamp, CIDR Subnet & chmod Studio** (\`/developer-tools/sysadmin-calculators\`): Convert Unix epochs across timezones, calculate and split IPv4/IPv6 CIDR subnets, build Unix \`chmod\` matrices, and convert BigInt bases.
- **Binary File & Hex Inspector** (\`/developer-tools/file-hex-inspector\`): Detect true file formats using 40+ magic byte signatures, inspect paginated Hex + ASCII slices without loading gigabytes into RAM, and compare two files byte-for-byte.

### Upgrades to Existing Developer Utilities
- **JWT Studio**: Now verifies \`HS256/384/512\`, \`RS256\`, and \`ES256\` signatures and signs test HMAC tokens directly via Web Crypto.
- **Hash, Checksum & Encoding Studio**: Adds drag-and-drop file hashing (SHA-1/256/384/512 + checksum match), HMAC, Base32, HTML entities, time-ordered UUID v7, and NanoID.`
    },
    {
        slug: "zero-knowledge-browser-security-aes-256-vault-ssh-keygen-totp",
        title: "Zero-Knowledge Security in the Browser: AES-256-GCM File Vault, SSH Keygen & Offline TOTP",
        date: "Dec 19, 2026",
        category: "Tech",
        tags: ["Security", "Web Crypto", "AES-256", "SSH", "TOTP"],
        toolPath: "/security-tools/encryption-vault",
        excerpt: "A technical guide to encrypting files with PBKDF2-SHA-256 (600,000 iterations) and AES-256-GCM, generating Ed25519/RSA/ECDSA keypairs, and computing offline 2FA codes via SubtleCrypto.",
        content: `Modern browsers include a hardware-accelerated cryptography engine built directly into the runtime: the **Web Crypto API** (\`window.crypto.subtle\`). That means encrypting a backup archive, generating an SSH keypair, or checking a 2FA code never needs a remote server.

### Authenticated File & Text Encryption (\`/security-tools/encryption-vault\`)
Our **AES-256-GCM Vault** uses a versioned binary envelope (\`NCAP\`) for files and a copyable \`NCAP1:\` envelope for secret messages:
- **Key derivation**: \`PBKDF2\` with \`SHA-256\` and **600,000 iterations** plus a cryptographically random 16-byte salt per encryption.
- **Authenticated encryption**: 256-bit \`AES-GCM\` with a random 12-byte IV guarantees that both wrong passwords and single-bit tampering fail cleanly instead of producing silent garbage.
- **Filename preservation**: Encrypted \`.ncap\` files store the UTF-8 filename inside the authenticated header so decryption restores the original file name automatically.

### Passwords, Keypairs & Offline TOTP (\`/security-tools/crypto-keygen\`)
- **CSPRNG Password & Passphrase Generator**: Backed by \`crypto.getRandomValues\`, reporting real Shannon/pool entropy bits for passwords, multi-word passphrases, PINs, and 256-bit API secrets.
- **SSH & Crypto Keypair Generator**: Generate RSA-2048/4096, ECDSA (P-256/P-384), and Ed25519 keypairs (where supported by the browser), exporting PKCS#8 PEM, SPKI PEM, JWK, and OpenSSH \`.pub\` formats.
- **Offline TOTP 2FA Generator**: Compute RFC 6238 HMAC-SHA1/SHA256 6-digit codes locally with a live 30-second countdown and QR setup preview.`
    },
    {
        slug: "offline-ocr-pdf-studio-and-private-invoice-generation",
        title: "Offline OCR, 4-in-1 PDF Studio, Finalized PDF-to-Word & Local Invoice Generation",
        date: "Dec 19, 2026",
        category: "Release",
        tags: ["PDF", "OCR", "Invoice", "QR Code", "Workplace"],
        toolPath: "/workplaceutilities/ocr-scanner",
        excerpt: "Scan receipts and PDFs with local Tesseract.js WASM, convert images to PDF or watermark/Bates-number docs, export editable .docx files, generate invoices, and scan/build QR codes and barcodes.",
        content: `Document workflows are where privacy promises usually break: free PDF sites upload contracts, invoices, tax receipts, and signed forms to third-party servers just to stamp a page number or read scanned text.

Today we are expanding **PDF & Workplace Docs** with four major new studios and promoting **PDF to Word (.docx)** to **Live**:

- **Offline OCR Scanner** (\`/workplaceutilities/ocr-scanner\`): Drop images, paste screenshots (**⌘V**), or upload multi-page scanned PDFs. Local self-hosted Tesseract.js WebAssembly workers extract editable text and Markdown with per-page progress and confidence scores.
- **PDF Studio** (\`/workplaceutilities/pdf-studio\`): Combine photos into A4/Letter/Fit PDFs, render PDF pages to PNG/JPG/WebP at up to 300 DPI, apply text watermarks, \`Page X of Y\` or legal Bates numbering (\`DOC-000001\`), place drawn/typed signatures, and inspect or scrub PDF metadata.
- **PDF to Word Converter** (\`/workplaceutilities/pdf-to-word\`): Now live and integrated with our homepage dropzone handoff and WebMCP agent actions to export editable \`.docx\` documents via \`pdfjs-dist\` and \`docx\`.
- **Invoice, Quote & Receipt PDF Studio** (\`/workplaceutilities/invoice-generator\`): Multi-currency document builder with taxes, discounts, logo/signature upload, local \`localStorage\` drafts, and crisp vector PDF export.
- **QR Code, Scanner & Barcode Studio** (\`/workplaceutilities/qr-barcode-studio\`): Create URL, Wi-Fi auto-join, vCard, and Email QR codes as SVG/PNG, scan QR codes from images or camera locally, and generate Code 128, EAN-13, and UPC-A barcodes.`
    },
    {
        slug: "design-engineering-in-oklch-contrast-svg-optimization-and-fluid-css",
        title: "Design Engineering Locally: OKLCH Contrast, SVG Optimization & Fluid clamp() Scales",
        date: "Dec 19, 2026",
        category: "Tutorial",
        tags: ["Design", "CSS", "OKLCH", "SVG", "Accessibility"],
        toolPath: "/design-tools/color-contrast-studio",
        excerpt: "Use our new Design & SVG suite to build perceptually uniform OKLCH palettes, check WCAG 2.1 + APCA contrast, strip risky SVG payloads, generate 4K CSS wallpapers, and compute fluid clamp() scales.",
        content: `Great interface craft relies on accurate math: perceptual lightness in **OKLCH**, accessible contrast ratios, lean vector paths, and fluid typography that scales smoothly without abrupt breakpoints. Our new **Design, Color & SVG** hub brings those utilities into one ad-free workspace.

### Color, Palette & Accessibility Contrast Studio
Convert seamlessly between **HEX, RGB, HSL, and OKLCH**, validate foreground/background pairs against both **WCAG 2.1 AA/AAA** and **APCA Lc**, auto-suggest the nearest accessible shade, extract dominant palettes from dropped images, and preview screenshots under Protanopia, Deuteranopia, Tritanopia, and Achromatopsia filters.

### CSS Gradient, Shadow & Clamp Studio
Experiment with linear, radial, conic, and multi-point mesh gradients (exportable as **4K PNG wallpapers** with optional SVG grain), tune layered shadows, glassmorphism, and brutalist press-shadow tokens, and generate exact CSS \`clamp()\` fluid typography scales.

### Safe SVG Optimizer & Rasterizer
Every SVG dropped into **SVG Studio** is parsed and audited via **DOMPurify** to flag or remove \`<script>\` tags, inline event handlers, and external references. Strip comments and editor metadata, round path precision to shrink file size, and rasterize cleanly to PNG, WebP, or CSS Data URIs.

Paired with **Text, Case & Unicode Studio** (\`/workplaceutilities/text-studio\`) and **Unit, Aspect Ratio & Finance Calculator** (\`/workplaceutilities/unit-calculator\`), everyday design and engineering math stays one shortcut away.`
    },
    // ─── Nov 15, 2026 ────────────────────────────────────────────────────────
    {
        slug: "online-video-editor-studio-redesign-and-large-video-export",
        title: "Online Video Editor 2.0: Redesigned Studio, Timeline Zoom & Large-Video Exports",
        date: "Nov 15, 2026",
        category: "Release",
        tags: ["Video Editor", "FFmpeg", "Performance", "Release"],
        toolPath: "/online-video-editor",
        excerpt: "A redesigned studio workspace with fullscreen mode, bottom timeline zoom (0.25x–16x), faster scrubbing, zero-copy large-video exports, and custom download filenames.",
        content: `Browser-based video editing gets painful fast when working with real-world recordings: sluggish timeline scrubbing, cramped controls, and crashes when trimming a few minutes out of a long file.

Today we are rolling out a major upgrade to the **nocaputils Online Video Editor**, rebuilt for smoother timeline navigation, faster editing tools, and reliable large-file exports—still 100% locally in your browser with zero uploads.

### Redesigned Studio Workspace & Fullscreen Editing
We reorganized the editor into a focused studio layout with fewer visual jumps and quicker access to everyday cuts:
- **Fullscreen Mode (\`F\`)**: Expand the entire editor workspace—preview, tools, and timeline—to fill your screen.
- **Aspect-Accurate Stage**: Preview \`16:9\`, \`1:1\`, and \`9:16\` aspect ratios cleanly inside a fixed-height stage with a **Crop (Fill)** vs **Letterbox (Fit)** toggle, click-to-play, and a **Frame Snapshot** button.
- **Direct Text Positioning**: Drag text overlays right on the video canvas with center snap guides, color swatches, and an optional background box.
- **One-Click Trim & Effects**: Use quick **Split (\`S\`)**, **Trim In (\`[\` / \`I\`)**, and **Trim Out (\`]\` / \`O\`)** controls, audio fade-in/fade-out and track mixing, and expanded color presets (**Warm**, **Cool**, **Dramatic**, **Vintage**, **Sepia**, **Grayscale**).

### Virtualized Timeline, Fit-Centered Zoom & Faster Scrubbing
Long recordings shouldn't slow down the timeline or overload your GPU:
- **Zoom Controls Built Into the Timeline**: Zooming now lives directly on the bottom timeline dock with a logarithmic slider centered at **Fit (\`1.00x\`)**—zoom out to \`0.25x\` or zoom in up to \`16.00x\` anchored around the playhead.
- **Viewport-Virtualized Canvas**: Instead of allocating massive offscreen canvases for multi-minute timelines, the timeline renders through a viewport-sized sticky canvas so seeking and zooming stay crisp at any duration.
- **Coalesced Seeking & Quick Prep**: Timeline scrubbing coalesces rapid frame seeks to prevent decoder stalls, and loading a video uses a brief bounded preparation step (under 2 seconds, with a **Skip** option) while deferring FFmpeg WebAssembly initialization until you open Export.

### Zero-Copy Large-Video Exports & Custom File Names
Extracting a clip from a long recording (even a 50-minute video) now avoids copying the entire source file into browser RAM and WebAssembly \`MEMFS\`:
- **Direct \`WORKERFS\` Mounting**: FFmpeg mounts your local file handle directly and reads only the slices needed for your trimmed clips.
- **Single-Pass Finalization & Same-Origin Overlay Fonts**: Simple MP4 trims write directly to output without a duplicate copy pass, alongside speed (\`0.25x\`–\`2.0x\`), audio filters, resolution presets (\`Orig\`, \`1080p\`, \`720p\`, \`480p\`), and animated **GIF** export.
- **Custom File Naming**: Once export completes, edit the file name right in the **Export Complete** dialog (defaulting to **Edited Video**) before hitting **Download**.`
    },
    {
        slug: "rewind-time-reverse-video-speed-changer",
        title: "Rewind Time: Reverse Video and Audio with Speed Controller",
        date: "Nov 15, 2026",
        category: "Release",
        tags: ["Video", "Effects", "Speed", "Release"],
        toolPath: "/change-video-speed",
        excerpt: "Play videos backward at any speed directly in your browser with our new chunked WebAssembly reversal engine and synchronized audio reversing.",
        content: `Reversing video has always been one of the most popular effects for comedic reveals, trick-shot replays, action transitions, and creative storytelling. However, most online converters enforce heavy file uploads, watermarks, or artificial video length limits.

Today, we're introducing **Video Reversal** inside our **Video Speed Controller**, bringing seamless forward and backward playback manipulation to your browser—completely offline and private.

### Chunked Client-Side Reversal Engine
Reversing high-definition video in browser memory presents unique WebAssembly challenges: loading an entire long clip's decoded frames into memory at once can crash browser tabs with Out-Of-Memory (OOM) errors.

To solve this, our new engine uses an intelligent chunked processing architecture:
- **Automatic Segmentation**: For videos longer than 20 seconds, the engine splits the video into managed 15-second segments.
- **Individual Segment Inversion**: Each segment is reversed in isolation with hardware-friendly FFmpeg WebAssembly filters.
- **Reverse Concatenation**: Reconnects the processed chunks in inverted chronological order into a seamless, high-framerate MP4.
- **Zero Server Uploads**: Your footage never leaves your machine. Everything runs in your browser's local sandbox.

### Combined Speed and Direction Control
You can combine reversing with any speed modifier:
- **Reverse Slow-Motion (0.25x – 0.75x)**: Perfect for dramatic rewinds, water droplet splashes, and skate stunts.
- **High-Speed Rewind (1.25x – 4.0x)**: Create vintage VHS tape rewind effects and snappy transitions.

### Synchronized Audio Reversing
Don't settle for muted videos. The tool includes backward audio synchronization powered by FFmpeg's \`areverse\` and pitch-preserving tempo filters, letting you keep the reversed audio track or mute it with a single toggle.`
    },
    // ─── Aug 16, 2026 ────────────────────────────────────────────────────────
    {
        slug: "extract-text-pdf-to-markdown",
        title: "Extract Text and Formatting with PDF to Markdown",
        date: "Aug 16, 2026",
        category: "Release",
        tags: ["Workplace", "PDF", "Markdown", "OCR"],
        toolPath: "/workplaceutilities/pdf-to-markdown",
        excerpt: "Reconstruct structured Markdown from PDFs using client-side layout parsing and built-in local OCR for scanned pages.",
        content: `Extracting content from PDF documents has historically meant losing all structural formatting—headings get flattened, tables break into scattered text, and scanned pages fail completely.

Today, we're releasing **PDF to Markdown**, a 100% client-side converter that turns PDF documents into clean, structured Markdown.

### Intelligent Layout Reconstruction
By analyzing font sizes, spatial positioning, and text weights directly with \`pdfjs-dist\`, our engine automatically detects:
- **Heading Levels**: Headings (#, ##, ###) inferred from font scale and line spacing.
- **Text Styles**: Bold, italic, and inline code formatting preserved.
- **Lists & Tables**: Automatically groups items into Markdown bullet lists and GFM tables.

### Client-Side OCR for Scanned Documents
When you upload a scanned PDF or image-only page, our built-in **Tesseract.js OCR engine** activates with a single click. Optical character recognition runs right inside your browser worker threads without sending a single byte to an external server.`
    },
    {
        slug: "export-vector-documents-markdown-to-pdf",
        title: "Export Beautiful Vector Documents with Markdown to PDF",
        date: "Aug 16, 2026",
        category: "Release",
        tags: ["Workplace", "Markdown", "PDF", "Design"],
        toolPath: "/workplaceutilities/markdown-to-pdf",
        excerpt: "Convert Markdown notes and reports into styled vector PDFs with 5 curated themes, print preview, and selectable text.",
        content: `Markdown is the cleanest way to write notes, documentation, and reports, but sharing them as polished documents often requires tedious word processor formatting.

Our new **Markdown to PDF** utility converts any Markdown text into a beautifully styled, print-ready PDF document in seconds.

### 5 Curated Document Themes
Choose from five distinct aesthetic themes tailored for any context:
- **Minimal**: Crisp serif typography inspired by classic editorial design.
- **Academic**: Times-style formatting structured for research papers.
- **Report**: High-contrast modern sans-serif with bold headers and colored callouts.
- **Nature**: Earthy green accents on warm paper tones.
- **Dark**: High-legibility dark theme for digital reading.

### Smart Vector Output & Selectable Text
Unlike basic canvas screenshots that blur when printed or zoomed, our default **Vector PDF engine** utilizes browser-native print rendering. This ensures razor-sharp vector typography, smart page breaks that avoid cutting table rows or headings, and 100% selectable text.`
    },
    {
        slug: "build-clean-markdown-tables",
        title: "Build Clean Markdown Tables with Visual Markdown Table Generator",
        date: "Aug 16, 2026",
        category: "Release",
        tags: ["Workplace", "Markdown", "Tables", "Productivity"],
        toolPath: "/workplaceutilities/markdown-table",
        excerpt: "Easily design, format, align, and generate GitHub Flavored Markdown tables with an intuitive interactive spreadsheet grid.",
        content: `Hand-formatting tables with pipes (\`|\`) and hyphens (\`---\`) in Markdown is slow and error-prone. One misplaced pipe breaks the entire layout.

To solve this, we built the **Markdown Table Generator**—an interactive spreadsheet-like grid that makes creating tables effortless.

### Features That Speed Up Your Workflow
- **Interactive Grid**: Add, delete, and reorder rows and columns with single clicks.
- **Column Alignment**: Visually set text alignment to Left, Center, or Right with live pipe syntax updating.
- **CSV / TSV Import & Export**: Paste data directly from Excel, Google Sheets, or CSV files to generate formatted Markdown tables instantly.
- **One-Click Copy**: Copy generated GitHub Flavored Markdown (GFM) directly to your clipboard or download as a \`.md\` snippet.`
    },
    {
        slug: "streamline-writing-markdown-editor",
        title: "Streamline Writing with the Real-Time Markdown Editor",
        date: "Aug 16, 2026",
        category: "Release",
        tags: ["Workplace", "Markdown", "Writing", "Editor"],
        toolPath: "/workplaceutilities/markdown-editor",
        excerpt: "A distraction-free, side-by-side Markdown editor with instant live preview, word statistics, and HTML/MD export.",
        content: `Whether you are drafting a README, writing blog posts, or taking quick meeting notes, having a distraction-free writing environment makes all the difference.

The **nocaputils Markdown Editor** gives you a fast, privacy-first editor that runs completely in your browser.

### Key Highlights
- **Side-by-Side Live Preview**: See your rendered HTML update in real-time as you type.
- **Formatting Toolbar & Keyboard Shortcuts**: Quickly insert headings, bold, italic, blockquotes, code blocks, and tables.
- **Live Statistics**: Real-time word, character, and line counters keep your writing on target.
- **Export Options**: Export your work as raw \`.md\`, formatted HTML, or copy directly to clipboard.`
    },

    // ─── Aug 2, 2026 ─────────────────────────────────────────────────────────
    {
        slug: "compress-bundle-archive-files",
        title: "Compress and Bundle Files with Archive Files (ZIP/TAR)",
        date: "Aug 2, 2026",
        category: "Release",
        tags: ["Workplace", "Archive", "ZIP", "Security"],
        toolPath: "/workplaceutilities/archive-files",
        excerpt: "Create and unpack ZIP and TAR archives right in the browser with password protection and custom compression levels.",
        content: `Archiving multiple files shouldn't require installing desktop utilities or uploading sensitive client deliverables to cloud zip services.

With **Archive Files**, you can bundle, compress, and extract ZIP and TAR files directly within your browser.

### Complete Client-Side Archiving
- **ZIP & TAR Creation**: Drag and drop multiple files or folders to package them into a single downloadable archive.
- **Compression Controls**: Fine-tune compression ratios for optimal balance between speed and file size.
- **Local Extraction**: Inspect archive contents and extract individual files without saving unwanted temp files to disk.
- **Zero Server Uploads**: Your files never leave your machine.`
    },
    {
        slug: "consolidate-spreadsheets-merge-excel",
        title: "Consolidate Spreadsheets with Merge Excel Files",
        date: "Aug 2, 2026",
        category: "Release",
        tags: ["Workplace", "Excel", "Data", "Spreadsheet"],
        toolPath: "/workplaceutilities/merge-excel",
        excerpt: "Combine multiple XLSX and CSV workbooks into a single master spreadsheet or multi-sheet workbook instantly.",
        content: `Consolidating quarterly reports, monthly sales sheets, or data exports from different departments often means hours of manual copying and pasting.

The **Merge Excel Files** utility automates spreadsheet combination safely in your browser.

### Versatile Merge Modes
- **Combine into One Sheet**: Stack rows from multiple identical sheets into one unified master table with automatic header detection.
- **Multi-Tab Workbook**: Preserve each uploaded file as its own named tab in a single master \`.xlsx\` workbook.
- **CSV & XLSX Support**: Seamlessly mix and match Excel workbooks and comma-separated value files.`
    },
    {
        slug: "combine-documents-pdf-merger",
        title: "Combine Documents Seamlessly with PDF Merger",
        date: "Aug 2, 2026",
        category: "Release",
        tags: ["Workplace", "PDF", "Organization", "Workflow"],
        toolPath: "/workplaceutilities/pdf-merge",
        excerpt: "Reorder, combine, and merge multiple PDF files into a single unified document with intuitive drag-and-drop.",
        content: `Combining separate PDF pages, scanned attachments, and contract agreements into a single file is one of the most common workplace tasks.

Our new **PDF Merger** makes combining documents fast and effortless.

### Effortless Document Assembly
- **Drag-and-Drop Reordering**: Rearrange files and pages in any order before merging.
- **Visual Previews**: See thumbnail previews of your documents to confirm page sequence.
- **Instant Processing**: Merging happens in milliseconds using client-side WebAssembly, ensuring strict data confidentiality.`
    },
    {
        slug: "shrink-heavy-documents-compress-pdf",
        title: "Shrink Heavy Documents with PDF Compressor",
        date: "Aug 2, 2026",
        category: "Release",
        tags: ["Workplace", "PDF", "Compression", "Efficiency"],
        toolPath: "/workplaceutilities/compress-pdf",
        excerpt: "Reduce PDF file sizes for easy email attachments and archiving while maintaining crisp document readability.",
        content: `Large PDF files often hit strict email size caps and take forever to upload.

With the **nocaputils PDF Compressor**, you can significantly reduce document file sizes right in your browser.

### Tailored Compression Profiles
- **Low, Medium, and High Compression**: Choose the right balance between file size savings and visual clarity.
- **Real-Time Size Comparison**: View exact before-and-after byte counts and percentage reductions before downloading.
- **Text & Vector Integrity**: Optimizes heavy embedded images while keeping text and vectors razor sharp.`
    },
    {
        slug: "convert-documents-pdf-to-word",
        title: "Convert Documents Privately with PDF to Word",
        date: "Aug 2, 2026",
        category: "Release",
        tags: ["Workplace", "PDF", "Word", "DOCX"],
        toolPath: "/workplaceutilities/pdf-to-word",
        excerpt: "Turn PDF files into editable Microsoft Word (.docx) documents directly in your browser with zero server uploads.",
        content: `Need to make quick edits to a PDF agreement or proposal without the original source file?

Our **PDF to Word** converter transforms static PDF documents into fully editable Microsoft Word (\`.docx\`) files.

### Clean Document Formatting
- **Preserves Text & Hierarchy**: Accurately reproduces paragraphs, bold/italic text, and heading structures.
- **Table Reconstruction**: Converts document tables into editable Word tables.
- **100% Private**: Ideal for legal, financial, and confidential documents that cannot be uploaded to third-party conversion websites.`
    },
    {
        slug: "organize-receipts-file-bills",
        title: "Organize Receipts and Invoices with File Bills & Expense Ledger",
        date: "Aug 2, 2026",
        category: "Release",
        tags: ["Workplace", "Finance", "Expenses", "Ledger"],
        toolPath: "/workplaceutilities/file-bills",
        excerpt: "Track expenses, categorize receipts, and export clean financial summaries locally without uploading confidential data.",
        content: `Tax season and monthly expense reporting can quickly turn chaotic without an organized tracking system.

We built **File Bills & Expense Ledger** to give freelancers, small businesses, and individuals a private, offline expense tracker.

### Simple, Powerful Bookkeeping
- **Receipt & Invoice Logging**: Log vendor names, dates, amounts, payment methods, and tax categories.
- **Instant Expense Summaries**: View visual spending breakdowns across categories in real time.
- **Export to CSV & PDF**: Generate clean expense ledgers ready to hand off to your accountant or submit for company reimbursement.`
    },

    // ─── Aug 1, 2026 ─────────────────────────────────────────────────────────
    {
        slug: "uncover-inner-archetype-color-quest",
        title: "Uncover Your Inner Archetype with Color Quest Personality Test",
        date: "Aug 1, 2026",
        category: "Release",
        tags: ["Personality", "Colors", "Psychology", "Self-Discovery"],
        toolPath: "/personality/color-quest",
        excerpt: "Take a Lüscher-inspired color psychology assessment to reveal insights about your emotional state and personality traits.",
        content: `Color choices reveal much more about human psychology than simple aesthetic preferences.

The **Color Quest Personality Test** is an interactive chromatic assessment inspired by Max Lüscher's classic psychological research on color perception and emotion.

### How It Works
1. **Intuitive Selection**: Choose the colors you are most naturally drawn to across progressive test rounds.
2. **Chromodynamic Analysis**: Our engine evaluates your color preferences, pairings, and rejected hues.
3. **In-Depth Personality Profile**: Receive a personalized breakdown of your dominant archetype, current emotional drivers, stress resilience, and interpersonal strengths.`
    },
    {
        slug: "explore-subconscious-rorschach-test",
        title: "Explore Your Subconscious with the Rorschach Inkblot Test",
        date: "Aug 1, 2026",
        category: "Release",
        tags: ["Personality", "Psychology", "Explorer", "Mind"],
        toolPath: "/personality/rorschach-test",
        excerpt: "Discover classic projective psychological inkblots and explore your perceptual interpretations privately.",
        content: `First introduced by Swiss psychiatrist Hermann Rorschach in 1921, the inkblot test remains one of the most famous projective psychological tools in history.

The **Rorschach Inkblot Explorer** brings this classic assessment into an interactive digital experience.

### What You'll Discover
- **10 Classic Inkblot Plates**: Examine full-resolution plates and record what forms, figures, and patterns you perceive.
- **Perceptual Archetypes**: Explore common popular interpretations and the psychological theories behind form and color responses.
- **Private & Reflective**: Designed for self-discovery and curious minds with zero data storage or external tracking.`
    },

    // ─── Jun 14, 2026 ────────────────────────────────────────────────────────
    {
        slug: "master-numbers-count-along",
        title: "Master Numbers with Count Along",
        date: "Jun 14, 2026",
        category: "Release",
        tags: ["Games", "Math", "Counting", "Kids"],
        toolPath: "/games/count-along",
        excerpt: "A delightful interactive counting game that reinforces early math concepts with engaging animations.",
        content: `Early numeracy is the foundation for all future math learning, and hands-on visual counting is the best way to build confidence.

**Count Along** is an engaging interactive game designed to make learning numbers fun and rewarding for young learners.

### Playful Learning Features
- **Voice-Guided Counting**: Uses the Web Speech API to clearly pronounce numbers as objects are counted.
- **Vibrant Interactive Objects**: Count colorful stars, balloons, animals, and toys across progressive difficulty tiers.
- **Positive Reinforcement**: Celebrate milestones with encouraging sound effects and animations.`
    },
    {
        slug: "construct-create-shape-builder",
        title: "Construct and Create with Shape Builder",
        date: "Jun 14, 2026",
        category: "Release",
        tags: ["Games", "Shapes", "Puzzle", "Kids"],
        toolPath: "/games/shape-builder",
        excerpt: "Assemble geometric shapes and build colorful objects in a hands-on spatial reasoning game.",
        content: `Developing spatial awareness and geometric recognition early in life sets kids up for creative problem-solving and engineering thinking.

With **Shape Builder**, children explore how simple geometric shapes combine to form complex, recognizable objects.

### Interactive Puzzle Play
- **Tangram-Style Building**: Drag, snap, and assemble triangles, squares, circles, and polygons to build houses, animals, cars, and rockets.
- **Multi-Level Challenges**: Progressive stages guide learners from basic silhouette matching to creative freeform construction.
- **Tactile Audio & Haptic Feedback**: Satisfying snap-to-grid mechanics keep kids engaged and focused.`
    },
    {
        slug: "audio-adventure-sound-safari",
        title: "Go on an Audio Adventure with Sound Safari",
        date: "Jun 14, 2026",
        category: "Release",
        tags: ["Games", "Audio", "Animals", "Kids"],
        toolPath: "/games/sound-safari",
        excerpt: "Listen to animal sounds and instrument notes to guess the right match in this auditory game.",
        content: `Children learn about the world through sound just as much as through sight.

**Sound Safari** takes kids on an auditory exploration game that trains active listening and sound-to-image association.

### Explore the Sounds of the World
- **Animal Habitats**: Listen to lions roaring in the savanna, dolphins whistling in the ocean, and birds chirping in the jungle.
- **Musical Instruments**: Recognize the distinct tones of pianos, violins, trumpets, and drums.
- **Auditory Memory Challenges**: Fun interactive quizzes encourage children to listen carefully before choosing their answer.`
    },
    {
        slug: "explore-hues-color-quest-game",
        title: "Explore Hues and Shades with Color Quest Game",
        date: "Jun 14, 2026",
        category: "Release",
        tags: ["Games", "Colors", "Learning", "Kids"],
        toolPath: "/games/color-quest",
        excerpt: "Help kids discover and identify colors through fun, voice-guided interactive challenges.",
        content: `Learning colors is one of childhood's most magical developmental milestones.

The **Color Quest Game** transforms color learning into an interactive quest filled with bright animations and audio guidance.

### Color Learning in Action
- **Voice-Assisted Recognition**: Prompts encourage children to identify primary, secondary, and tertiary colors.
- **Color Mixing Lab**: Interactive experiments show what happens when colors combine (e.g. blue + yellow = green!).
- **Accessible & Kid-Friendly**: Large buttons, high-contrast visuals, and friendly audio narration make it easy for little hands to play independently.`
    },
    {
        slug: "boost-brain-power-memory-match",
        title: "Boost Brain Power with Memory Match",
        date: "Jun 14, 2026",
        category: "Release",
        tags: ["Games", "Memory", "Focus", "Brain"],
        toolPath: "/games/memory-match",
        excerpt: "Test your focus and visual recall with our playful, interactive card-matching game.",
        content: `Memory matching games are proven exercises for sharpening short-term visual recall, concentration, and pattern recognition.

**Memory Match** brings the classic card-flipping game to your browser with smooth animations and responsive controls.

### Game Features
- **Multiple Themed Decks**: Play with charming animal icons, expressive emojis, delicious fruits, and geometric shapes.
- **Adjustable Difficulty**: From beginner 2x2 grids for toddlers up to complex 6x6 memory challenges for adults.
- **Speed & Streak Tracking**: Track your move counts, fastest times, and try to beat your personal best.`
    },

    // ─── May 21, 2026 ────────────────────────────────────────────────────────
    {
        slug: "learn-alphabet-wheres-the-letter",
        title: "Learn the Alphabet with Where's the Letter",
        date: "May 21, 2026",
        category: "Release",
        tags: ["Games", "Alphabet", "Education", "Kids"],
        toolPath: "/games/wheres-the-letter",
        excerpt: "An interactive, speech-powered educational game designed to help children master alphabet recognition.",
        content: `Recognizing letter shapes and matching them with phonics is the first big step in learning to read.

**Where's the Letter?** is an educational game designed to make letter recognition engaging, voice-prompted, and rewarding.

### How It Works
- **Phonics & Audio Prompts**: The game clearly announces letters using native browser speech synthesis ("Can you find the letter B?").
- **Uppercase & Lowercase**: Practice identifying uppercase capitals and lowercase forms.
- **Timer & Score Modes**: Choose relaxed exploration or a friendly countdown timer to test quick recognition.`
    },

    // ─── May 4, 2026 ─────────────────────────────────────────────────────────
    {
        slug: "convert-audio-to-video-audio-to-mp4",
        title: "Convert Audio to Video with Audio to MP4",
        date: "May 4, 2026",
        category: "Release",
        tags: ["Audio", "Video", "Social Media", "YouTube"],
        toolPath: "/audio-to-mp4",
        excerpt: "Turn any audio track and image into a shareable MP4 video ready for YouTube, Instagram, and TikTok.",
        content: `Major platforms like YouTube, Instagram, and TikTok are video-first—they don't accept raw MP3 or WAV uploads.

With **Audio to MP4**, you can turn any song, podcast episode, or voice memo into an HD video with custom cover artwork in seconds.

### Fast, Offline Video Generation
- **Custom Artwork**: Upload your album art, podcast cover, or photograph as the background image.
- **Aspect Ratio Options**: Export in 16:9 for YouTube and desktop, or 9:16 for Shorts, Reels, and TikTok.
- **100% Client-Side FFmpeg**: Encoded directly on your device using WebAssembly for instant processing without upload wait times.`
    },

    // ─── Existing Video & Audio Posts (Apr – Mar 2026) ───────────────────────
    {
        slug: "studio-quality-audio-effects",
        title: "Studio Quality Audio Effects in the Browser",
        date: "Apr 29, 2026",
        category: "Tech",
        tags: ["Audio", "Effects", "Release"],
        toolPath: "/audio-effects",
        excerpt: "Apply professional filters, delays, and EQs to your audio files without leaving the browser.",
        content: `We are expanding our toolkit beyond video with the release of the Audio Effects engine! 

### Granular Audio Processing
You can now apply granular audio processing—including lowpass/highpass filters, delays, pitch shifting, and gain control—directly within your browser. By utilizing the Web Audio API for playback and custom buffer processing for offline export, we ensure zero latency and studio-quality output in a downloadable WAV format. Try it out today!`
    },
    {
        slug: "audio-reactive-music-visualizer",
        title: "Create Audio-Reactive Videos with the Music Visualizer",
        date: "Apr 18, 2026",
        category: "Release",
        tags: ["Music", "Visualizer", "YouTube"],
        toolPath: "/music-visualizer",
        excerpt: "Turn your audio tracks into stunning, audio-reactive visualizers perfect for YouTube.",
        content: `Musicians and podcasters, this one is for you. We've launched a high-performance, NCS-style Music Visualizer. 

### Render Stunning Visuals
Upload your audio track and an image background, and watch our engine generate dynamic, audio-reactive visual particles that pulse to the beat. Best of all, it features deterministic offline rendering to export perfectly smooth MP4 videos. Customize your frequency bands, colors, and particle counts to match your brand.`
    },
    {
        slug: "master-time-with-video-speed-control",
        title: "Master Time with Video Speed Control",
        date: "Apr 1, 2026",
        category: "Release",
        tags: ["Speed", "Effects", "Video"],
        toolPath: "/change-video-speed",
        excerpt: "Speed up or slow down your videos to create dramatic slow-motion or fast-paced timelapses.",
        content: `Time manipulation is a powerful storytelling tool. Our new Video Speed Control utility lets you adjust the playback speed of your videos seamlessly.

### Cinematic Slow-Mo and Timelapses
Want to highlight a split-second action? Slow it down to create a dramatic slow-motion effect. Need to condense a long process? Speed it up into a snappy timelapse. Our browser-based engine re-encodes the video locally, ensuring smooth playback at any speed.`
    },
    {
        slug: "extract-pure-audio-video-to-mp3",
        title: "Extract Pure Audio with Video to MP3",
        date: "Mar 28, 2026",
        category: "Tutorial",
        tags: ["Audio", "MP3", "Workflow"],
        toolPath: "/video-to-mp3",
        excerpt: "Need just the audio from a video? Our new extractor gets the job done securely.",
        content: `Sometimes the best part of a video is the soundtrack. With the new Video to MP3 tool, you can instantly strip the audio track from any video file and save it as a high-quality MP3.

### Workflow Optimization
Whether you're grabbing a soundbite for a podcast, saving a lecture, or extracting a music track, our tool handles it locally. No need to upload your heavy video files to a random converter website—nocaputils does it all offline.`
    },
    {
        slug: "create-looping-gifs-instantly",
        title: "Create Looping GIFs Instantly with Video to GIF",
        date: "Mar 24, 2026",
        category: "Release",
        tags: ["GIF", "Social Media", "Release"],
        toolPath: "/video-to-gif",
        excerpt: "Turn your favorite video clips into high-quality, looping GIFs in seconds.",
        content: `GIFs are the language of the internet, but creating them shouldn't require complex software. Today, we're introducing the Video to GIF converter.

### Fast and Secure
Simply load your video, select the start and end points, and hit convert. The entire process happens in your browser memory, ensuring your original clips remain private. You can customize the framerate and resolution to get the perfect balance between smooth animation and file size.`
    },
    {
        slug: "video-compressor-shrink-files-keep-quality",
        title: "Video Compressor: Shrink Files, Keep Quality",
        date: "Mar 24, 2026",
        category: "Tech",
        tags: ["Compression", "Performance", "Video"],
        toolPath: "/compress-video",
        excerpt: "Learn how our new Video Compressor reduces file sizes significantly while maintaining crisp visuals.",
        content: `Large video files can be a nightmare to share, upload, or store. That's why we added the Video Compressor to the nocaputils suite.

### Advanced Local Encoding
By leveraging advanced encoding algorithms directly in your browser, you can dramatically reduce the file size of your videos without noticeably degrading the quality. Choose your target bitrate, see real-time estimated file sizes, and compress securely on your own device. Say goodbye to upload limits!`
    },
    {
        slug: "extract-cinematic-stills-frame-grab",
        title: "Extract High-Res Cinematic Stills with Frame Grab",
        date: "Mar 23, 2026",
        category: "Tutorial",
        tags: ["Frame Grab", "Images", "Tutorial"],
        toolPath: "/video-frame-extractor",
        excerpt: "Stop taking blurry screenshots of your videos. Use Frame Grab for perfect, full-resolution stills.",
        content: `Have you ever tried to pause a video and take a screenshot, only to end up with a blurry, low-resolution image? We felt that pain, which is why we built the Frame Grab tool.

### Precision Control
Now you can upload your video, scrub through frame by frame, and extract the exact moment you want in its original, uncompressed resolution. Whether you are creating thumbnails for YouTube, capturing a beautiful cinematic still, or just saving a memory, Frame Grab makes it effortless and precise.`
    },
    {
        slug: "introducing-browser-video-editor",
        title: "Introducing the Online Video Editor: Trim, Crop, and Filter in Your Browser",
        date: "Mar 18, 2026",
        category: "Release",
        tags: ["Video Editor", "Release", "Privacy"],
        toolPath: "/online-video-editor",
        content: `We are thrilled to launch the nocaputils Online Video Editor. Our goal has always been to make professional video editing accessible and secure. With our new browser-based editor, you can trim clips, crop dimensions, and apply filters instantly.

### The Power of Client-Side Processing
Because it runs entirely on your device using WebAssembly and FFmpeg, your videos are never uploaded to a server. This guarantees 100% privacy and blazing fast performance, regardless of your internet connection speed.

### Keyboard Shortcuts
To speed up your editing workflow, we've added the following keyboard shortcuts:
- **Space**: Play / Pause
- **Backspace / Delete**: Delete selected clip
- **← / →**: Move playhead by 1 second (Hold **Shift** for precise frame-by-frame scrubbing)`,
        excerpt: "A fast, privacy-first way to edit your videos without leaving your browser."
    }
];

export const getPostBySlug = (slug: string): BlogPostItem | undefined => {
    return BLOG_POSTS.find((p) => p.slug === slug);
};
