import type { Metadata } from "next";
import Link from "next/link";
import GlobalTopBar from "@/components/GlobalTopBar";
import Footer from "@/components/Footer";
import HeroHeadline from "@/components/HeroHeadline";
import UniversalDropzone from "@/components/UniversalDropzone";
import PinnedRecentStrip from "@/components/PinnedRecentStrip";
import ToolIcon from "@/components/ui/ToolIcon";
import HighlightedTitle from "@/components/ui/HighlightedTitle";
import TrustLedger from "@/components/ui/TrustLedger";
import {
  getTripTeaLink,
  SHOW_TRIPTEA,
  getPiiShieldStoreLink,
  PII_SHIELD_CAMPAIGN_HOMEPAGE,
} from "@/lib/constants";
import {
  CATEGORIES,
  getToolsForCategoryHub,
  LIVE_TOOLS,
  POPULAR_TOOLS,
} from "@/lib/toolRegistry";

export const metadata: Metadata = {
  title: {
    absolute: "nocaputils — Free Privacy-First Browser Tools (No Watermark, No Sign-In)",
  },
  description:
    "63 100% free, no watermark, no sign-in browser tools with zero uploads and zero servers. Screen recorder, video editor, image converter, PDF & OCR, JSON/CSV/SQL, AES-256 encryption, design studios, and games.",
  keywords: [
    "100% free",
    "no watermark",
    "no sign-in",
    "no sign-in required",
    "zero uploads",
    "zero servers",
    "100% private in-browser",
    "free online tools",
    "privacy-first utility tools",
    "free screen recorder no watermark",
    "online video editor no watermark",
    "image converter compressor",
    "pdf studio offline ocr",
    "json yaml xml formatter",
    "csv excel sql studio",
    "aes-256 encryption vault",
    "oklch wcag contrast checker",
    "svg optimizer",
    "nocaputils",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    title: "nocaputils — Free Privacy-First Browser Tools (No Watermark, No Sign-In)",
    description:
      "63 100% free browser tools with no watermark, no sign-in, and zero uploads. Convert, edit, compress, redact, encrypt, and inspect files locally.",
    url: "https://nocaputils.com/",
    siteName: "nocaputils",
    type: "website",
    images: [
      {
        url: "/og-image.jpg",
        width: 1024,
        height: 689,
        alt: "nocaputils — 100% free, no watermark, zero-upload browser toolkit",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "nocaputils — Free Privacy-First Browser Tools (No Watermark, No Sign-In)",
    description:
      "63 100% free browser tools with no watermark, no sign-in, and zero uploads.",
    images: ["/og-image.jpg"],
  },
};

export default function Home() {
  const utilityCategories = CATEGORIES.filter((c) => c.group === "utility");
  const playCategories = CATEGORIES.filter((c) => c.group === "play");

  const homeJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": "https://nocaputils.com/#website",
        name: "nocaputils",
        url: "https://nocaputils.com",
        description:
          "Free, 100% local in-browser toolkit for images, video, audio, PDFs, OCR, JSON/CSV data, security encryption, design, and learning games. Zero server uploads.",
        potentialAction: {
          "@type": "SearchAction",
          target: "https://nocaputils.com/tools?q={search_term_string}",
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "ItemList",
        name: "Popular local tools on nocaputils",
        numberOfItems: POPULAR_TOOLS.length,
        itemListElement: POPULAR_TOOLS.map((t, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: t.name,
          url: `https://nocaputils.com${t.href}`,
        })),
      },
    ],
  };

  return (
    <div className="subtle-pattern min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }}
      />

      <GlobalTopBar />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center px-4 pb-12 pt-10 md:px-8 md:pt-14">
        {/* ── Workbench Hero (Fits cleanly inside 1280×800) ── */}
        <section className="mb-14 flex w-full max-w-4xl flex-col items-center text-center">
          <HeroHeadline />
          <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--text-soft)] sm:text-lg">
            Convert, compress, redact, encrypt, and inspect files locally in your browser. Zero uploads, no sign-in, and zero watermarks across {LIVE_TOOLS.length} tools.
          </p>
          <TrustLedger
            align="center"
            className="mt-4"
            items={[
              "100% Free",
              "No Watermark",
              "No Sign-In Required",
              "100% Private",
              "Zero Servers",
            ]}
          />
          <div className="mt-6 w-full flex justify-center">
            <UniversalDropzone />
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-sm font-bold">
            <Link
              href="/tools"
              className="border-b-2 border-[var(--border-main)] pb-0.5 text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
            >
              Browse all {LIVE_TOOLS.length} tools
            </Link>
            <Link
              href="/blog"
              className="border-b-2 border-[var(--border-main)] pb-0.5 text-[var(--text-main)] hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
            >
              Read release notes and guides
            </Link>
          </div>
        </section>

        {/* ── User Pinned & Recent Workspace (Client Island) ── */}
        <PinnedRecentStrip />

        {/* ── Utility Categories Grid ── */}
        <section id="categories" className="mb-16 w-full max-w-6xl">
          <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <h2 className="text-3xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-4xl">
              Utility suites
            </h2>
            <p className="text-sm text-[var(--text-soft)]">
              {utilityCategories.length} categories powered by Canvas, Web Crypto, and WebAssembly.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {utilityCategories.map((cat) => {
              const count = getToolsForCategoryHub(cat.key).filter((t) => t.status === "Live").length;
              return (
                <Link
                  key={cat.key}
                  href={cat.href}
                  className="category-card"
                  id={`category-${cat.key}`}
                >
                  <span
                    className="absolute bottom-0 left-0 top-0 w-1.5"
                    style={{ background: cat.color }}
                    aria-hidden="true"
                  />
                  <span className="category-card-emoji border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)]">
                    <ToolIcon name={cat.icon} size={20} />
                  </span>
                  <div className="category-card-body">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="category-card-title">{cat.label}</h3>
                      <span className="text-xs font-bold tabular-nums text-[var(--text-soft)]">
                        {count}
                      </span>
                    </div>
                    <p className="category-card-desc">{cat.tagline}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ── Popular Tools (Brutal Shared-Rule Index Table) ── */}
        <section id="popular" className="mb-16 w-full max-w-6xl">
          <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <h2 className="text-3xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-4xl">
              Popular tools
            </h2>
            <Link
              href="/tools"
              className="inline-flex items-center gap-1 text-sm font-bold underline hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
            >
              <span>Full catalog</span>
              <ToolIcon name="ArrowUpRight" size={14} />
            </Link>
          </div>

          <div className="brutal-index">
            {POPULAR_TOOLS.map((tool, index) => {
              const catMeta = CATEGORIES.find((c) => c.key === tool.category);
              return (
                <Link
                  key={tool.id}
                  href={tool.href}
                  className="brutal-index-row"
                  id={`popular-${tool.id}`}
                >
                  <span className="brutal-index-num text-sm font-black tabular-nums opacity-60">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className="flex h-9 w-9 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)]"
                    style={{ borderLeftWidth: 4, borderLeftColor: catMeta?.color ?? "var(--color-accent)" }}
                  >
                    <ToolIcon name={tool.icon} size={16} />
                  </span>
                  <span className="truncate text-sm font-bold sm:text-base">
                    {tool.name}
                  </span>
                  <span className="brutal-index-desc truncate text-sm text-[var(--text-soft)]">
                    {tool.description}
                  </span>
                  <span className="inline-flex items-center gap-2 text-xs font-bold whitespace-nowrap">
                    <span className="hidden sm:inline brutal-index-muted text-[var(--text-soft)]">
                      {catMeta?.shortLabel}
                    </span>
                    <ToolIcon name="ArrowUpRight" size={15} />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ── Featured Desktop App: PII Shield ── */}
        <section className="neo-panel mb-16 grid w-full max-w-6xl grid-cols-1 gap-8 p-6 md:p-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="flex flex-col justify-center">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
                Featured Windows app
              </span>
              <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-main)]">
                100% offline · Zero cloud
              </span>
            </div>
            <h2 className="mb-3 text-3xl font-black uppercase leading-none tracking-[-0.04em] sm:text-5xl">
              PII Shield
            </h2>
            <p className="mb-4 max-w-xl text-lg font-bold leading-snug text-[var(--text-main)]">
              Permanent document redaction and LLM privacy guard for your PC.
            </p>
            <p className="mb-7 max-w-xl text-sm leading-6 text-[var(--text-soft)] sm:text-base">
              Sanitize PDFs, Word documents, Excel spreadsheets, and scanned paperwork before sharing with ChatGPT, Claude, Copilot, or Gemini. Runs locally with GLiNER Named Entity Recognition and OCR.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/pii-shield?cid=homepage"
                className="neo-button neo-button-theme inline-flex items-center gap-2 px-5 py-3 text-sm font-extrabold"
              >
                <span>Explore PII Shield</span>
                <ToolIcon name="ArrowUpRight" size={16} />
              </Link>
              <a
                href={getPiiShieldStoreLink(PII_SHIELD_CAMPAIGN_HOMEPAGE, false)}
                target="_blank"
                rel="noopener noreferrer"
                className="neo-button inline-flex items-center gap-2 bg-[var(--color-accent)] px-5 py-3 text-sm font-extrabold text-[var(--color-accent-ink)]"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.902-1.799" />
                </svg>
                <span>Get on Microsoft Store</span>
              </a>
            </div>
          </div>

          <div className="flex items-center justify-center">
            <Link
              href="/pii-shield?cid=homepage"
              className="block w-full max-w-md border-[3px] border-[var(--border-main)] bg-[var(--bg-panel)] p-2.5 hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
            >
              <div className="overflow-hidden border-2 border-[var(--border-main)]">
                <img
                  src="/images/pii-shield/screenshot1.png"
                  alt="PII Shield Windows desktop application interface"
                  className="h-auto w-full object-cover"
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs font-bold">
                <span>Native Windows redaction</span>
                <span>Tauri v2 + local AI</span>
              </div>
            </Link>
          </div>
        </section>

        {/* ── Play & Explore ── */}
        <section className="mb-16 w-full max-w-6xl">
          <div className="mb-5">
            <h2 className="text-2xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-3xl">
              Play and explore
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {playCategories.map((cat) => {
              const count = getToolsForCategoryHub(cat.key).filter((t) => t.status === "Live").length;
              return (
                <Link
                  key={cat.key}
                  href={cat.href}
                  className="category-card"
                  id={`category-${cat.key}`}
                >
                  <span
                    className="absolute bottom-0 left-0 top-0 w-1.5"
                    style={{ background: cat.color }}
                    aria-hidden="true"
                  />
                  <span className="category-card-emoji border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)]">
                    <ToolIcon name={cat.icon} size={20} />
                  </span>
                  <div className="category-card-body">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="category-card-title">{cat.label}</h3>
                      <span className="text-xs font-bold tabular-nums text-[var(--text-soft)]">
                        {count}
                      </span>
                    </div>
                    <p className="category-card-desc">{cat.tagline}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {SHOW_TRIPTEA && (
          <section className="neo-panel mb-16 grid w-full max-w-6xl grid-cols-1 gap-10 p-8 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col justify-center">
              <h2 className="mb-4 text-4xl font-black uppercase tracking-[-0.05em]">Meet TripTea</h2>
              <p className="mb-6 max-w-xl text-base leading-7 text-[var(--text-soft)]">
                Describe your dream vacation in plain language and get a day-by-day itinerary.
              </p>
              <a
                href={getTripTeaLink("homepage")}
                target="_blank"
                rel="noreferrer"
                className="neo-button neo-button-theme inline-flex self-start px-6 py-3 text-sm font-extrabold"
              >
                Download on Google Play
              </a>
            </div>
          </section>
        )}

        {/* ── Final Directory CTA ── */}
        <section className="neo-panel w-full max-w-6xl px-6 py-12 text-center md:px-10">
          <h2 className="text-3xl font-black uppercase leading-[1.18] tracking-[-0.04em] sm:text-5xl">
            <HighlightedTitle text="Every tool runs on your device" highlight="device" />
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[var(--text-soft)] sm:text-base">
            Explore all {LIVE_TOOLS.length} free utilities across {CATEGORIES.length} categories with instant search and zero tracking.
          </p>
          <div className="mt-8">
            <Link
              href="/tools"
              className="neo-button inline-flex items-center gap-2 bg-[var(--color-accent)] px-8 py-3.5 text-base font-black text-[var(--color-accent-ink)]"
            >
              <span>Explore all tools</span>
              <ToolIcon name="ArrowRight" size={18} />
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
