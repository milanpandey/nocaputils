"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import GlobalTopBar from "@/components/GlobalTopBar";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ui/ToolIcon";
import {
  getPiiShieldStoreLink,
  PII_SHIELD_CAMPAIGN_PAGE,
  PII_SHIELD_DOCS_URL,
  PII_SHIELD_PRIVACY_URL,
  PII_SHIELD_SUPPORT_URL,
  PII_SHIELD_SUPPORT_EMAIL,
  PII_SHIELD_TERMS_URL,
  PII_SHIELD_EULA_URL,
  PII_SHIELD_THIRD_PARTY_LICENSES_URL,
} from "@/lib/constants";

const emptySubscribe = () => () => {};

function getClientCampaign(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get("cid") || params.get("ref") || PII_SHIELD_CAMPAIGN_PAGE;
}

function getClientOs(): "windows" | "mac" | "other" {
  const nav = window.navigator as {
    userAgent?: string;
    platform?: string;
    userAgentData?: { platform?: string };
  };
  const ua = nav.userAgent || "";
  const platform = nav.userAgentData?.platform || nav.platform || "";
  if (
    /Macintosh|MacIntel|MacPPC|Mac68K|Mac OS X|macOS/i.test(platform) ||
    /Macintosh|Mac OS X|macOS/i.test(ua)
  ) {
    return "mac";
  }
  if (/Win32|Win64|Windows|WinCE/i.test(platform) || /Windows/i.test(ua)) {
    return "windows";
  }
  return "other";
}

function MicrosoftStoreGlyph({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.901-1.799" />
    </svg>
  );
}

function AppleGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.61-.75 1.04-1.8 0.92-2.85-.9.04-2 .6-2.65 1.35-.58.67-1.09 1.74-.96 2.77 1 .08 2.08-.52 2.69-1.27z" />
    </svg>
  );
}

export default function PiiShieldClient() {
  const [activeTab, setActiveTab] = useState<number>(0);
  const [demoMode, setDemoMode] = useState<"raw" | "pseudonymized">("pseudonymized");
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [selectedScreenshot, setSelectedScreenshot] = useState<string | null>(null);
  const campaign = useSyncExternalStore(
    emptySubscribe,
    getClientCampaign,
    () => PII_SHIELD_CAMPAIGN_PAGE
  );
  const detectedOs = useSyncExternalStore(emptySubscribe, getClientOs, () => null);

  const storeWebUrl = getPiiShieldStoreLink(campaign, false);
  const storeProtocolUrl = getPiiShieldStoreLink(campaign, true);

  const screenshots = [
    {
      title: "PDF Document Redaction",
      desc: "Permanent black-bar redaction that strips underlying text and metadata layers with pixel precision.",
      src: "/images/pii-shield/screenshot1.png",
      tag: "PDF Editor",
    },
    {
      title: "AI Entity Review & Detection",
      desc: "Inspect auto-detected names, emails, phones, SSNs, and custom entities with 1-click approve or edit.",
      src: "/images/pii-shield/screenshot2.png",
      tag: "GLiNER NER",
    },
    {
      title: "Scanned Paperwork & Image OCR",
      desc: "Built-in local OCR engine with zoom, pan, and manual rectangle drawing for IDs, receipts, and scans.",
      src: "/images/pii-shield/screenshot3.png",
      tag: "EasyOCR Engine",
    },
  ];

  const faqs = [
    {
      q: "Why do I need PII Shield when working with ChatGPT, Claude, Gemini, and other LLMs?",
      a: "When you paste customer support tickets, financial records, medical summaries, or legal briefs into LLMs, your sensitive data leaves your organization and enters third-party cloud servers. PII Shield enables you to sanitize and pseudonymize this data 100% offline first. Placeholders like [PERSON_1] or realistic synthetic names preserve grammar, sentence logic, and context so the AI model generates accurate answers without ever seeing real private data.",
    },
    {
      q: "Does PII Shield require an internet connection?",
      a: "No. PII Shield is 100% offline and air-gapped. The Named Entity Recognition model (GLiNER), OCR engine (EasyOCR), and redaction routines execute directly on your local CPU or GPU. No documents, tokens, or telemetry data are ever transmitted to external servers.",
    },
    {
      q: "Can redacted data be recovered or un-hidden from exported files?",
      a: "No. Unlike simple PDF annotation tools that merely place a black box on top of text, PII Shield completely removes underlying text vectors, strips metadata streams, and burns redaction blocks directly into the document layout. The original text no longer exists in the exported file.",
    },
    {
      q: "What file formats does PII Shield support?",
      a: "Native and scanned PDFs (.pdf), Microsoft Word documents (.docx), spreadsheets (.xlsx, .csv, .tsv), and images (.png, .jpg, .jpeg, .tiff, .bmp).",
    },
    {
      q: "How does licensing and the Microsoft Store purchase work?",
      a: "PII Shield is distributed securely via the Microsoft Store as a one-time purchase (no recurring monthly subscriptions). A free trial is also available directly in the Microsoft Store so you can evaluate it on your Windows PC before purchasing. Check the Microsoft Store listing for current regional pricing.",
    },
    {
      q: "Is PII Shield available for macOS or Linux?",
      a: "PII Shield is currently available natively for Windows 10 & 11 via the Microsoft Store. A native macOS build is currently in active development to bring the same 100% offline, air-gapped document redaction and local NER engine to Mac users.",
    },
  ];

  const formats = [
    {
      icon: "FileText" as const,
      title: "PDF documents",
      ext: ".pdf (native & scanned)",
      desc: "Permanent black-bar redaction. Automatically strips vector layers and hidden metadata so text cannot be copied or selected.",
      footer: "Poppler engine export",
    },
    {
      icon: "FileCheck" as const,
      title: "Word documents",
      ext: ".docx documents",
      desc: "Run-level XML redaction. Preserves full document formatting, bullet points, headers, footers, and table geometries.",
      footer: "Native layout preservation",
    },
    {
      icon: "FileSpreadsheet" as const,
      title: "Spreadsheets",
      ext: ".xlsx, .csv, .tsv",
      desc: "Column-hint heuristic detection and cell-level de-identification for thousands of customer rows in seconds.",
      footer: "Bulk row & column processing",
    },
    {
      icon: "FileImage" as const,
      title: "Scanned images",
      ext: ".png, .jpg, .tiff, .bmp",
      desc: "Built-in EasyOCR engine with automated deskew, rotation correction, and interactive canvas rectangle drawing.",
      footer: "Precision OCR box redaction",
    },
  ];

  const docs = [
    { label: "Technical overview", href: PII_SHIELD_DOCS_URL, external: true },
    { label: "Privacy policy", href: PII_SHIELD_PRIVACY_URL, external: false },
    { label: "Support & help", href: PII_SHIELD_SUPPORT_URL, external: false },
    { label: "Terms of service", href: PII_SHIELD_TERMS_URL, external: true },
    { label: "EULA / license", href: PII_SHIELD_EULA_URL, external: true },
    { label: "Third-party licenses", href: PII_SHIELD_THIRD_PARTY_LICENSES_URL, external: true },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-main)]">
      <GlobalTopBar />

      <div className="mx-auto flex w-full max-w-6xl flex-col px-4 pb-16 pt-6 md:px-8">
        {/* ── Breadcrumb ── */}
        <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--text-soft)]">
          <Link href="/" className="hover:text-[var(--text-main)] hover:underline">
            Home
          </Link>
          <ToolIcon name="ChevronRight" size={13} />
          <Link href="/workplaceutilities" className="hover:text-[var(--text-main)] hover:underline">
            Workplace utilities
          </Link>
          <ToolIcon name="ChevronRight" size={13} />
          <span className="text-[var(--text-main)]" aria-current="page">
            PII Shield
          </span>
        </nav>

        <main className="flex flex-1 flex-col">
          {/* ── Hero Section ── */}
          <section className="neo-panel mb-16 grid grid-cols-1 gap-8 p-6 md:p-10 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="flex flex-col justify-center">
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <span className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
                  Windows desktop app
                </span>
                <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-main)]">
                  100% offline · Air-gapped
                </span>
                <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-main)]">
                  Safe for LLM workflows
                </span>
              </div>

              <div className="mb-5 flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center border-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-1.5">
                  <Image
                    src="/images/pii-shield/icon.png"
                    alt="PII Shield Logo"
                    width={64}
                    height={64}
                    className="h-full w-full object-contain"
                    priority
                  />
                </div>
                <h1 className="text-4xl font-black uppercase leading-[0.95] tracking-[-0.05em] text-[var(--text-main)] sm:text-5xl lg:text-6xl">
                  PII Shield
                </h1>
              </div>

              <p className="mb-3 max-w-2xl text-xl font-bold leading-snug text-[var(--text-main)] sm:text-2xl">
                Sanitize before you prompt. Permanent document redaction for your PC.
              </p>

              <p className="mb-6 max-w-2xl text-sm leading-6 text-[var(--text-soft)] sm:text-base">
                Permanently redact PDFs, Word documents, Excel sheets, and scanned images 100% offline before sharing with ChatGPT, Claude, Copilot, Gemini, and other LLMs. Zero cloud uploads. Zero telemetry. No subscription lock-in.
              </p>

              {/* ── CTA Buttons ── */}
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={storeWebUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="neo-button inline-flex items-center justify-center gap-2.5 bg-[var(--color-accent)] px-6 py-3.5 text-sm font-extrabold text-[var(--color-accent-ink)]"
                >
                  <MicrosoftStoreGlyph className="h-4 w-4" />
                  <span>Get on Microsoft Store</span>
                </a>

                {detectedOs === "mac" ? (
                  <div
                    className="inline-flex cursor-not-allowed select-none items-center justify-center gap-2 border-[3px] border-dashed border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-5 py-3.5 text-sm font-bold text-[var(--text-soft)]"
                    title="PII Shield is currently available for Windows 10 & 11. macOS version is coming soon."
                  >
                    <AppleGlyph className="h-4 w-4 opacity-75" />
                    <span>Coming soon to macOS</span>
                    <span className="border border-[var(--border-main)] bg-[var(--bg-panel)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--text-main)]">
                      In dev
                    </span>
                  </div>
                ) : (
                  <a
                    href={storeProtocolUrl}
                    className="neo-button neo-button-theme inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm font-extrabold"
                    title="Launch directly inside the Windows Store app"
                  >
                    <span>Launch in Windows Store app</span>
                    <ToolIcon name="ArrowUpRight" size={16} />
                  </a>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[var(--text-soft)]">
                <span>One-time purchase</span>
                <span aria-hidden="true">·</span>
                <span>Free trial available</span>
                <span aria-hidden="true">·</span>
                <span>
                  {detectedOs === "mac" ? "Windows 10 & 11 (macOS coming soon)" : "Windows 10 & 11 (x64)"}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => setSelectedScreenshot(screenshots[0].src)}
                className="block w-full border-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-2 text-left transition-colors hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
              >
                <div className="overflow-hidden border-2 border-[var(--border-main)] bg-[var(--bg-panel)]">
                  <Image
                    src="/images/pii-shield/screenshot1.png"
                    alt="PII Shield Windows desktop application interface"
                    width={1190}
                    height={826}
                    className="h-auto w-full object-cover"
                    priority
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs font-bold">
                  <span>Native Windows redaction</span>
                  <span className="inline-flex items-center gap-1">
                    <span>Zoom</span>
                    <ToolIcon name="ArrowUpRight" size={13} />
                  </span>
                </div>
              </button>
            </div>
          </section>

          {/* ── LLM Safety Deep Dive Section (Interactive) ── */}
          <section className="mb-16">
            <div className="neo-panel p-6 md:p-8">
              <div className="mb-6 flex flex-col items-start justify-between gap-4 border-b-[3px] border-[var(--border-main)] pb-5 md:flex-row md:items-center">
                <div>
                  <span className="mb-2 inline-block border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
                    AI &amp; LLM safety
                  </span>
                  <h2 className="text-2xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-3xl">
                    Why sanitize data before AI prompts?
                  </h2>
                </div>
                <div className="flex border-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-1" role="group" aria-label="Prompt preview mode">
                  <button
                    type="button"
                    aria-pressed={demoMode === "raw"}
                    onClick={() => setDemoMode("raw")}
                    className={`px-3 py-1.5 text-xs font-bold transition-colors ${
                      demoMode === "raw"
                        ? "bg-[var(--color-danger)] text-white"
                        : "text-[var(--text-soft)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    Raw data (unsafe)
                  </button>
                  <button
                    type="button"
                    aria-pressed={demoMode === "pseudonymized"}
                    onClick={() => setDemoMode("pseudonymized")}
                    className={`px-3 py-1.5 text-xs font-bold transition-colors ${
                      demoMode === "pseudonymized"
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "text-[var(--text-soft)] hover:text-[var(--text-main)]"
                    }`}
                  >
                    Sanitized (safe AI)
                  </button>
                </div>
              </div>

              <div className="mb-6 border-[3px] border-[var(--border-main)] bg-[#11151d] p-5 font-mono text-sm leading-relaxed text-gray-200">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2 text-xs font-semibold">
                  <span className={`inline-flex items-center gap-1.5 ${demoMode === "raw" ? "text-red-300" : "text-emerald-300"}`}>
                    <ToolIcon name={demoMode === "raw" ? "Eye" : "ShieldCheck"} size={14} />
                    {demoMode === "raw"
                      ? "Confidential prompt (leaking PII)"
                      : "Sanitized prompt (safe for ChatGPT, Claude & Gemini)"}
                  </span>
                  <span className="text-gray-400">Prompt preview</span>
                </div>

                {demoMode === "raw" ? (
                  <div className="space-y-3">
                    <p className="text-xs text-gray-400">{"// Prompt submitted to ChatGPT / Claude / Gemini / LLM:"}</p>
                    <p>
                      &quot;Please summarize this legal settlement dispute for client{" "}
                      <span className="border border-red-400 bg-red-950 px-1.5 py-0.5 font-bold text-red-200">
                        Dr. Evelyn Vance
                      </span>{" "}
                      (SSN:{" "}
                      <span className="border border-red-400 bg-red-950 px-1.5 py-0.5 font-bold text-red-200">
                        984-21-6540
                      </span>
                      , email:{" "}
                      <span className="border border-red-400 bg-red-950 px-1.5 py-0.5 font-bold text-red-200">
                        evelyn.vance@vancemedical.com
                      </span>
                      ). The settlement agreement of{" "}
                      <span className="border border-red-400 bg-red-950 px-1.5 py-0.5 font-bold text-red-200">
                        $1,250,000
                      </span>{" "}
                      with{" "}
                      <span className="border border-red-400 bg-red-950 px-1.5 py-0.5 font-bold text-red-200">
                        Apex Biometrics Corp
                      </span>{" "}
                      covers clinic license #VA-99201.&quot;
                    </p>
                    <div className="border border-red-500/70 bg-red-950/60 p-3 text-xs text-red-200">
                      <strong>Risk:</strong> Patient name, national ID, business email, and confidential settlement amounts exposed to third-party AI training servers and logs.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-gray-400">{"// Sanitized with PII Shield (pseudonymized & zero leakage):"}</p>
                    <p>
                      &quot;Please summarize this legal settlement dispute for client{" "}
                      <span className="border border-emerald-400 bg-emerald-950 px-1.5 py-0.5 font-bold text-emerald-200">
                        [PERSON_1]
                      </span>{" "}
                      (SSN:{" "}
                      <span className="border border-emerald-400 bg-emerald-950 px-1.5 py-0.5 font-bold text-emerald-200">
                        [GOV_ID_1]
                      </span>
                      , email:{" "}
                      <span className="border border-emerald-400 bg-emerald-950 px-1.5 py-0.5 font-bold text-emerald-200">
                        [EMAIL_1]
                      </span>
                      ). The settlement agreement of{" "}
                      <span className="border border-emerald-400 bg-emerald-950 px-1.5 py-0.5 font-bold text-emerald-200">
                        [SETTLEMENT_AMOUNT_1]
                      </span>{" "}
                      with{" "}
                      <span className="border border-emerald-400 bg-emerald-950 px-1.5 py-0.5 font-bold text-emerald-200">
                        [ORG_1]
                      </span>{" "}
                      covers clinic license [LICENSE_1].&quot;
                    </p>
                    <div className="border border-emerald-500/70 bg-emerald-950/60 p-3 text-xs text-emerald-200">
                      <strong>Safe:</strong> Sentence syntax and contextual relationships remain 100% intact. The AI provides full analysis while real confidential identities never leave your device.
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel)]">
                    <ToolIcon name="Brain" size={18} />
                  </div>
                  <h3 className="text-sm font-extrabold text-[var(--text-main)]">Context preservation</h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-soft)]">
                    Synthetic labels maintain grammatical structure so AI models retain full reasoning accuracy.
                  </p>
                </div>
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel)]">
                    <ToolIcon name="Cpu" size={18} />
                  </div>
                  <h3 className="text-sm font-extrabold text-[var(--text-main)]">Local GLiNER NER</h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-soft)]">
                    State-of-the-art zero-shot Named Entity Recognition detects names, IDs, dates, and organizations offline.
                  </p>
                </div>
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-4">
                  <div className="mb-2 flex h-9 w-9 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel)]">
                    <ToolIcon name="ShieldCheck" size={18} />
                  </div>
                  <h3 className="text-sm font-extrabold text-[var(--text-main)]">Regulatory shield</h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-soft)]">
                    Comply with HIPAA Safe Harbor, GDPR, CCPA, and DPDP rules without slowing down AI adoption.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* ── AI Search & Overview Key Facts ── */}
          <section className="mb-16" aria-label="PII Redaction Executive Summary">
            <div className="neo-panel p-6 md:p-8" style={{ borderLeftWidth: 6, borderLeftColor: "var(--cat-workplace)" }}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
                  Overview &amp; key facts
                </span>
                <span className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-0.5 text-xs font-bold text-[var(--text-main)]">
                  Zero cloud · Air-gapped
                </span>
              </div>

              <h2 className="text-2xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-3xl">
                What is PII Shield and how does offline redaction work?
              </h2>

              <p className="mt-3 max-w-3xl text-sm leading-6 text-[var(--text-soft)] sm:text-base">
                <strong className="text-[var(--text-main)]">PII Shield</strong> is a native desktop security tool for Windows 10 &amp; 11 designed to detect, redact, and pseudonymize Personally Identifiable Information (PII) 100% offline before sharing text, PDFs, spreadsheets, or documents with AI models such as <strong className="text-[var(--text-main)]">ChatGPT, Claude, Copilot, Gemini, and other LLMs</strong>.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-4">
                  <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                    <span className="mr-1.5 tabular-nums">1.</span>Permanent vector redaction
                  </h3>
                  <p className="mt-1.5 text-xs leading-5 text-[var(--text-soft)]">
                    Unlike visual overlay boxes, PII Shield permanently strips text vectors, fonts, and metadata streams from PDFs, preventing data recovery through copy-paste or extraction scripts.
                  </p>
                </div>
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-4">
                  <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                    <span className="mr-1.5 tabular-nums">2.</span>LLM context preservation
                  </h3>
                  <p className="mt-1.5 text-xs leading-5 text-[var(--text-soft)]">
                    Uses context-preserving pseudonymization (e.g. <code className="font-mono font-bold text-[var(--text-main)]">[PERSON_1]</code>, <code className="font-mono font-bold text-[var(--text-main)]">[ORG_1]</code>) so AI reasoning models maintain full syntactic understanding without seeing raw private identities.
                  </p>
                </div>
                <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-4">
                  <h3 className="text-sm font-extrabold text-[var(--text-main)]">
                    <span className="mr-1.5 tabular-nums">3.</span>Local machine learning
                  </h3>
                  <p className="mt-1.5 text-xs leading-5 text-[var(--text-soft)]">
                    Powered by local GLiNER zero-shot entity extraction and EasyOCR with zero cloud roundtrips, zero telemetry, and full air-gap compliance (HIPAA, GDPR, CCPA).
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* ── Built for Enterprise Compliance & Legal ── */}
          <section className="mb-16 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="neo-panel overflow-hidden">
              <div className="relative aspect-[16/9] w-full border-b-[3px] border-[var(--border-main)] bg-[#11151d]">
                <Image
                  src="/images/pii-shield/social-preview-v2.jpg"
                  alt="Enterprise Compliance Professional using PII Shield"
                  width={640}
                  height={360}
                  className="h-full w-full object-cover"
                />
                <div className="absolute bottom-3 left-3 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
                  Active privacy shield
                </div>
              </div>
              <div className="p-6">
                <h3 className="text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
                  Built for those who cannot afford a leak
                </h3>
                <p className="mt-2 text-sm leading-6 text-[var(--text-soft)]">
                  From solo law practices and independent accounting firms to enterprise data protection officers, PII Shield gives professionals the confidence to redact documents locally without trusting third-party cloud uploaders.
                </p>
              </div>
            </div>

            <div className="brutal-index">
              <div className="flex flex-1 items-start gap-4 border-b border-[var(--border-main)]/20 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                  <ToolIcon name="FileText" size={18} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-main)]">Attorneys &amp; law firms</h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-soft)]">
                    Sanitize pleadings, discovery disclosures, evidentiary exhibits, and settlement agreements. Permanently destroy metadata and underlying text before filing.
                  </p>
                </div>
              </div>

              <div className="flex flex-1 items-start gap-4 border-b border-[var(--border-main)]/20 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                  <ToolIcon name="Shield" size={18} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-main)]">Healthcare &amp; researchers</h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-soft)]">
                    De-identify clinical trials, case studies, patient notes, and diagnostic records in accordance with HIPAA Safe Harbor and ethical review guidelines.
                  </p>
                </div>
              </div>

              <div className="flex flex-1 items-start gap-4 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                  <ToolIcon name="FolderKanban" size={18} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-main)]">HR, finance &amp; operations</h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-soft)]">
                    Anonymize resumes, employee background checks, payroll spreadsheets, invoices, and bank statements before circulating with external stakeholders.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* ── Interactive Screenshot Showcase ── */}
          <section className="mb-16">
            <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="text-3xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-4xl">
                  See PII Shield in action
                </h2>
                <p className="mt-1 text-sm font-medium text-[var(--text-soft)]">
                  Inspect the native Windows desktop interface
                </p>
              </div>
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Application screenshots">
                {screenshots.map((s, idx) => (
                  <button
                    key={s.title}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === idx}
                    onClick={() => setActiveTab(idx)}
                    className={`neo-button px-3.5 py-2 text-xs font-bold ${
                      activeTab === idx
                        ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                        : "bg-[var(--bg-panel)] text-[var(--text-main)]"
                    }`}
                  >
                    {s.tag}
                  </button>
                ))}
              </div>
            </div>

            <div className="neo-panel p-4 sm:p-6">
              <button
                type="button"
                onClick={() => setSelectedScreenshot(screenshots[activeTab].src)}
                className="group relative block w-full cursor-pointer overflow-hidden border-[3px] border-[var(--border-main)] bg-[#11151d]"
                aria-label={`Zoom ${screenshots[activeTab].title}`}
              >
                <Image
                  src={screenshots[activeTab].src}
                  alt={screenshots[activeTab].title}
                  width={1190}
                  height={826}
                  className="h-auto w-full object-contain"
                />
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-3 py-1.5 text-xs font-bold text-[var(--color-accent-ink)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <ToolIcon name="Search" size={14} />
                  <span>Zoom fullscreen</span>
                </span>
              </button>

              <div className="mt-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-lg font-extrabold text-[var(--text-main)]">
                    {screenshots[activeTab].title}
                  </h3>
                  <p className="text-xs leading-5 text-[var(--text-soft)]">
                    {screenshots[activeTab].desc}
                  </p>
                </div>
                <span className="self-start border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2.5 py-1 text-xs font-bold text-[var(--text-main)]">
                  {screenshots[activeTab].tag}
                </span>
              </div>
            </div>
          </section>

          {/* ── Supported Formats & Workflows ── */}
          <section className="mb-16">
            <div className="mb-6">
              <h2 className="text-3xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-4xl">
                Multi-format workflows
              </h2>
              <p className="mt-1 text-sm font-medium text-[var(--text-soft)]">
                Permanent, format-preserving redaction across everyday file types
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {formats.map((f) => (
                <div
                  key={f.title}
                  className="neo-panel flex flex-col justify-between p-5"
                  style={{ borderTopWidth: 4, borderTopColor: "var(--cat-workplace)" }}
                >
                  <div>
                    <div className="mb-3 flex h-10 w-10 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                      <ToolIcon name={f.icon} size={20} />
                    </div>
                    <h3 className="text-base font-extrabold text-[var(--text-main)]">{f.title}</h3>
                    <div className="mt-0.5 font-mono text-xs font-semibold text-[var(--text-soft)]">{f.ext}</div>
                    <p className="mt-3 text-xs leading-5 text-[var(--text-soft)]">{f.desc}</p>
                  </div>
                  <div className="mt-4 border-t border-[var(--border-main)]/20 pt-3 text-xs font-semibold text-[var(--text-main)]">
                    {f.footer}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ── Architecture & Security Guarantee ── */}
          <section className="mb-16">
            <div className="neo-panel p-6 md:p-10" style={{ borderLeftWidth: 6, borderLeftColor: "var(--cat-security)" }}>
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                <div>
                  <span className="mb-3 inline-block border-2 border-[var(--border-main)] bg-[var(--color-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-accent-ink)]">
                    Air-gapped architecture
                  </span>
                  <h2 className="text-2xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-4xl">
                    100% local &amp; private by design
                  </h2>
                  <p className="mt-3 text-sm leading-6 text-[var(--text-soft)]">
                    PII Shield is built with <strong className="text-[var(--text-main)]">Tauri v2</strong> and a dedicated local Python sidecar. All machine learning inference (GLiNER for zero-shot entity extraction, EasyOCR, ONNX Runtime) runs in your physical system memory.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs font-bold text-[var(--text-main)] sm:text-sm">
                    <li className="flex items-center gap-2">
                      <ToolIcon name="Check" size={16} className="shrink-0" />
                      <span>Zero cloud endpoints · Zero network requests</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <ToolIcon name="Check" size={16} className="shrink-0" />
                      <span>No telemetry or analytics trackers embedded</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <ToolIcon name="Check" size={16} className="shrink-0" />
                      <span>No account registration or login required</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <ToolIcon name="Check" size={16} className="shrink-0" />
                      <span>Permissive, clean architecture (no AGPL obligations)</span>
                    </li>
                  </ul>
                </div>

                <div className="flex flex-col justify-center border-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)] p-5">
                  <h3 className="text-base font-extrabold text-[var(--text-main)]">
                    Regulatory compliance standards
                  </h3>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-3">
                      <div className="text-sm font-extrabold text-[var(--text-main)]">HIPAA</div>
                      <div className="mt-0.5 text-xs text-[var(--text-soft)]">Safe Harbor de-identification</div>
                    </div>
                    <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-3">
                      <div className="text-sm font-extrabold text-[var(--text-main)]">GDPR / UK GDPR</div>
                      <div className="mt-0.5 text-xs text-[var(--text-soft)]">Article 32 technical safeguards</div>
                    </div>
                    <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-3">
                      <div className="text-sm font-extrabold text-[var(--text-main)]">CCPA / CPRA</div>
                      <div className="mt-0.5 text-xs text-[var(--text-soft)]">Consumer data de-identification</div>
                    </div>
                    <div className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] p-3">
                      <div className="text-sm font-extrabold text-[var(--text-main)]">FOIA &amp; FERPA</div>
                      <div className="mt-0.5 text-xs text-[var(--text-soft)]">Government &amp; student privacy</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── Comparison Table (Brutal Shared-Rule Index) ── */}
          <section className="mb-16">
            <div className="mb-6">
              <h2 className="text-3xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-4xl">
                PII Shield vs. cloud services
              </h2>
              <p className="mt-1 text-sm font-medium text-[var(--text-soft)]">
                Why a native desktop app beats cloud redaction web tools
              </p>
            </div>

            <div className="neo-panel overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b-[3px] border-[var(--border-main)] bg-[var(--bg-panel-muted)]">
                    <th className="px-4 py-3 font-bold text-[var(--text-main)]">Feature</th>
                    <th className="bg-[var(--color-accent)] px-4 py-3 font-extrabold text-[var(--color-accent-ink)]">PII Shield (Windows)</th>
                    <th className="px-4 py-3 font-bold text-[var(--text-soft)]">Standard cloud redactors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-main)]/20">
                  <tr>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">Document processing</td>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">100% offline (local CPU/GPU)</td>
                    <td className="px-4 py-3 text-[var(--text-soft)]">Uploaded to remote cloud servers</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">Data breach risk</td>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">Zero (never leaves device)</td>
                    <td className="px-4 py-3 text-[var(--text-soft)]">High (third-party data storage)</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">Pricing model</td>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">One-time purchase (no subscription)</td>
                    <td className="px-4 py-3 text-[var(--text-soft)]">$20–$50 / month subscription</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">AI/LLM pseudonymization</td>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">Yes (context-preserving labels)</td>
                    <td className="px-4 py-3 text-[var(--text-soft)]">Rarely supported (black bars only)</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">Batch folder redaction</td>
                    <td className="px-4 py-3 font-bold text-[var(--text-main)]">Yes (unlimited files locally)</td>
                    <td className="px-4 py-3 text-[var(--text-soft)]">Metered per-page credits</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* ── FAQ Section ── */}
          <section className="mb-16">
            <div className="mb-6">
              <h2 className="text-3xl font-black uppercase tracking-[-0.04em] text-[var(--text-main)] sm:text-4xl">
                Frequently asked questions
              </h2>
            </div>

            <div className="brutal-index">
              {faqs.map((faq, idx) => {
                const isOpen = activeFaq === idx;
                const panelId = `pii-faq-panel-${idx}`;
                return (
                  <div
                    key={faq.q}
                    className="border-b border-[var(--border-main)]/20 last:border-b-0"
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setActiveFaq(isOpen ? null : idx)}
                      className={`flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold transition-colors sm:text-base ${
                        isOpen
                          ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                          : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                      }`}
                    >
                      <span>{faq.q}</span>
                      <ToolIcon
                        name="ChevronDown"
                        size={18}
                        className={`shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                    {isOpen && (
                      <div
                        id={panelId}
                        className="border-t border-[var(--border-main)]/20 bg-[var(--bg-panel)] px-5 py-4 text-xs leading-6 text-[var(--text-soft)] sm:text-sm"
                      >
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── Legal & Technical Documentation ── */}
          <section className="mb-16">
            <div className="neo-panel p-6 sm:p-8">
              <h2 className="text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
                Technical specifications &amp; declarations
              </h2>
              <p className="mt-1 text-xs text-[var(--text-soft)] sm:text-sm">
                Transparent software declarations, licenses, and architecture docs.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {docs.map((doc) =>
                  doc.external ? (
                    <a
                      key={doc.label}
                      href={doc.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="neo-button neo-button-theme flex items-center justify-between bg-[var(--bg-panel)] px-4 py-3 text-xs font-bold"
                    >
                      <span>{doc.label}</span>
                      <ToolIcon name="ArrowUpRight" size={15} />
                    </a>
                  ) : (
                    <Link
                      key={doc.label}
                      href={doc.href}
                      className="neo-button neo-button-theme flex items-center justify-between bg-[var(--bg-panel)] px-4 py-3 text-xs font-bold"
                    >
                      <span>{doc.label}</span>
                      <ToolIcon name="ArrowRight" size={15} />
                    </Link>
                  )
                )}
              </div>
              <p className="mt-5 text-xs text-[var(--text-soft)]">
                Need help? Contact{" "}
                <a
                  href={`mailto:${PII_SHIELD_SUPPORT_EMAIL}`}
                  className="font-bold text-[var(--text-main)] underline"
                >
                  {PII_SHIELD_SUPPORT_EMAIL}
                </a>
              </p>
            </div>
          </section>

          {/* ── Final Call to Action ── */}
          <section className="mb-8">
            <div className="border-[3px] border-[var(--border-main)] bg-[var(--color-accent)] p-8 text-center text-[var(--color-accent-ink)] sm:p-12">
              <h2 className="text-3xl font-black uppercase leading-tight tracking-[-0.04em] sm:text-5xl">
                Ready to secure your documents &amp; AI prompts?
              </h2>
              <p className="mx-auto mt-3 max-w-2xl text-sm font-semibold leading-6 text-[var(--color-accent-ink)]/85 sm:text-base">
                Download PII Shield from the Microsoft Store today. Instant offline processing for PDFs, Word, Excel, and images.
              </p>

              <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <a
                  href={storeWebUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="neo-button inline-flex items-center justify-center gap-2.5 bg-[#111111] px-7 py-3.5 text-sm font-extrabold text-white"
                >
                  <MicrosoftStoreGlyph className="h-4 w-4" />
                  <span>Download on Microsoft Store</span>
                </a>
                {detectedOs === "mac" ? (
                  <div
                    className="inline-flex cursor-not-allowed select-none items-center justify-center gap-2 border-[3px] border-dashed border-[var(--color-accent-ink)]/50 bg-black/10 px-5 py-3.5 text-sm font-bold text-[var(--color-accent-ink)]/80"
                    title="PII Shield is currently available for Windows 10 & 11. macOS version is coming soon."
                  >
                    <AppleGlyph className="h-4 w-4 opacity-80" />
                    <span>Coming soon to macOS</span>
                    <span className="border border-black/40 bg-black/80 px-1.5 py-0.5 text-[11px] font-bold text-white">
                      In dev
                    </span>
                  </div>
                ) : (
                  <a
                    href={storeProtocolUrl}
                    className="neo-button inline-flex items-center justify-center gap-2 bg-white px-6 py-3.5 text-sm font-extrabold text-[#111111]"
                  >
                    <span>Open in Windows Store app</span>
                    <ToolIcon name="ArrowUpRight" size={16} />
                  </a>
                )}
              </div>

              <div className="mt-4 text-xs font-bold text-[var(--color-accent-ink)]/80">
                One-time purchase · Free trial available · Check Microsoft Store for pricing
              </div>
            </div>
          </section>
        </main>

        <Footer />
      </div>

      {/* ── Lightbox Zoom Modal ── */}
      {selectedScreenshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setSelectedScreenshot(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Screenshot full view"
        >
          <div
            className="relative max-h-[90vh] max-w-[95vw] border-[3px] border-white bg-black p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedScreenshot(null)}
              className="neo-button absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
              aria-label="Close image preview"
            >
              <ToolIcon name="X" size={18} />
            </button>
            <Image
              src={selectedScreenshot}
              alt="Screenshot full view"
              width={1366}
              height={826}
              className="max-h-[85vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
