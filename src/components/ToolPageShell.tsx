"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import GlobalTopBar from "@/components/GlobalTopBar";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ui/ToolIcon";
import HighlightedTitle from "@/components/ui/HighlightedTitle";
import TrustLedger from "@/components/ui/TrustLedger";
import {
  getCategoryMeta,
  getRelatedTools,
  getToolById,
} from "@/lib/toolRegistry";
import { buildToolJsonLd, type FaqEntry } from "@/lib/toolSeo";
import { useLocalToolkitState } from "@/hooks/useLocalToolkitState";
import { BLOG_POSTS } from "@/lib/blogPosts";

export interface ToolPageShellProps {
  toolId: string;
  title?: string;
  highlightWord?: string;
  subtitle?: string;
  caveat?: string;
  statusText?: string;
  toolState?: "idle" | "processing" | "ready" | "error";
  actions?: React.ReactNode;
  howItWorks: string[];
  faqs: FaqEntry[];
  children: React.ReactNode;
}

export default function ToolPageShell({
  toolId,
  title,
  highlightWord,
  subtitle,
  caveat,
  statusText = "Ready for input",
  toolState = "idle",
  actions,
  howItWorks,
  faqs,
  children,
}: ToolPageShellProps) {
  const tool = getToolById(toolId);
  const category = tool ? getCategoryMeta(tool.category) : undefined;
  const related = useMemo(() => getRelatedTools(toolId, 6), [toolId]);
  const [caveatDismissed, setCaveatDismissed] = useState(false);

  const { isFavorite, toggleFavorite, recordVisit } = useLocalToolkitState();
  const fav = isFavorite(toolId);

  useEffect(() => {
    recordVisit(toolId);
  }, [toolId, recordVisit]);

  const jsonLd = useMemo(
    () => buildToolJsonLd(toolId, faqs, howItWorks),
    [toolId, faqs, howItWorks]
  );

  const toolSpec = useMemo(
    () => ({
      id: tool?.id ?? toolId,
      name: tool?.name ?? title ?? toolId,
      href: tool?.href ?? "",
      category: tool?.category ?? "",
      acceptsFormats: tool?.acceptsFormats ?? [],
      localEngine: tool?.localEngine ?? "Browser Web APIs",
      queryPresets: tool?.queryPresets ?? [],
      webMcpSupported: true,
      privacy: "100% client-side, zero uploads, no backend server",
    }),
    [tool, toolId, title]
  );

  const companionPost = useMemo(
    () =>
      tool
        ? BLOG_POSTS.find(
            (p) =>
              p.toolPath === tool.href ||
              (tool.category === "images" && p.slug.includes("image-toolkit")) ||
              (tool.category === "security" && p.slug.includes("aes-256")) ||
              (tool.category === "design" && p.slug.includes("oklch"))
          )
        : undefined,
    [tool]
  );

  return (
    <div className="subtle-pattern min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        id="nocap-tool-spec"
        type="application/json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(toolSpec) }}
      />

      <GlobalTopBar />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 pb-16 pt-6 md:px-8 md:pt-8">
        {/* Breadcrumb + App-Screen Header */}
        <header className="mb-6 border-b-[3px] border-[var(--border-main)] pb-5">
          <nav
            aria-label="Breadcrumb"
            className="mb-3 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--text-soft)]"
          >
            <Link href="/" className="hover:text-[var(--text-main)] hover:underline">
              Home
            </Link>
            <ToolIcon name="ChevronRight" size={13} />
            {category && (
              <>
                <Link
                  href={category.href}
                  className="hover:text-[var(--text-main)] hover:underline"
                >
                  {category.shortLabel}
                </Link>
                <ToolIcon name="ChevronRight" size={13} />
              </>
            )}
            <span className="text-[var(--text-main)]">{title ?? tool?.name ?? toolId}</span>
          </nav>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-3">
                {tool && (
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel)]"
                    style={{ borderLeftWidth: 5, borderLeftColor: category?.color ?? "var(--color-accent)" }}
                  >
                    <ToolIcon name={tool.icon} size={19} />
                  </span>
                )}
                <h1 className="text-2xl font-black tracking-[-0.03em] leading-[1.28] text-[var(--text-main)] sm:text-3xl lg:text-4xl">
                  <HighlightedTitle
                    text={title ?? tool?.name ?? toolId}
                    highlight={highlightWord ?? tool?.highlightWord}
                  />
                </h1>
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--text-soft)] sm:text-base">
                {subtitle ?? tool?.description}
              </p>
              <TrustLedger
                align="start"
                className="mt-3"
                items={
                  toolId === "screen-recorder"
                    ? ["100% Free", "No Watermark", "No Time Limit", "No Sign-In", "Zero Uploads"]
                    : ["100% Free", "No Watermark", "No Sign-In", "100% Private · Zero Uploads"]
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
              {actions}
              <button
                type="button"
                onClick={() => toggleFavorite(toolId)}
                aria-pressed={fav}
                aria-label={fav ? "Remove from favorites" : "Add to favorites"}
                className={`inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] px-3 text-xs font-bold ${
                  fav
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] text-[var(--text-main)] hover:bg-[var(--bg-panel-muted)]"
                }`}
              >
                <ToolIcon name="Star" size={14} className={fav ? "fill-current" : undefined} />
                <span>{fav ? "Pinned" : "Pin"}</span>
              </button>
              <span className="inline-flex h-10 items-center gap-1.5 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 text-xs font-bold text-[var(--text-main)]">
                <ToolIcon name="ShieldCheck" size={14} />
                <span>Local · {tool?.localEngine ?? "Browser API"}</span>
              </span>
            </div>
          </div>
        </header>

        {/* Optional Honest Technical Disclosure */}
        {caveat && !caveatDismissed && (
          <div className="mb-5 flex items-start justify-between gap-3 border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-4 py-3 text-sm text-[var(--text-main)]">
            <p className="leading-5">{caveat}</p>
            <button
              type="button"
              onClick={() => setCaveatDismissed(true)}
              aria-label="Dismiss notice"
              className="shrink-0 p-1 hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
            >
              <ToolIcon name="X" size={15} />
            </button>
          </div>
        )}

        {/* Interactive Workspace */}
        <section
          data-tool-id={toolId}
          data-tool-state={toolState}
          className="flex flex-col gap-4"
        >
          <Suspense
            fallback={
              <div className="neo-panel p-8 text-sm font-semibold text-[var(--text-soft)]">
                Loading local workspace...
              </div>
            }
          >
            {children}
          </Suspense>

          {/* Unified Telemetry Status Bar */}
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-4 py-2 text-xs font-semibold text-[var(--text-soft)] tabular-nums"
          >
            <span className="text-[var(--text-main)]">{statusText}</span>
            <span>Processed locally in your browser · 0 bytes uploaded</span>
          </div>
        </section>

        {/* Crawlable SEO, AI & User Reference Section */}
        <section className="mt-14 grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="neo-panel p-6 md:p-8">
            <h2 className="text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
              How it works
            </h2>
            <ol className="mt-4 list-inside list-decimal space-y-2.5 text-sm leading-6 text-[var(--text-soft)]">
              {howItWorks.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
            {tool?.acceptsFormats && tool.acceptsFormats.length > 0 && (
              <p className="mt-5 border-t border-black/15 pt-4 text-xs font-semibold text-[var(--text-soft)]">
                Supported inputs: <span className="text-[var(--text-main)]">{tool.acceptsFormats.join(", ")}</span>
              </p>
            )}
            {companionPost && (
              <div className="mt-4 border-t border-black/15 pt-4">
                <Link
                  href={`/blog/${companionPost.slug}`}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-main)] underline hover:bg-[var(--color-accent)] hover:text-[var(--color-accent-ink)]"
                >
                  <ToolIcon name="BookOpen" size={14} />
                  <span>Guide: {companionPost.title}</span>
                </Link>
              </div>
            )}
          </div>

          <div className="neo-panel p-6 md:p-8">
            <h2 className="text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
              Frequently asked questions
            </h2>
            <div className="mt-4 divide-y divide-black/15">
              {faqs.map((faq, idx) => (
                <details key={idx} className="group py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-[var(--text-main)]">
                    <span>{faq.question}</span>
                    <ToolIcon name="ChevronDown" size={15} className="shrink-0 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-sm leading-6 text-[var(--text-soft)]">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Related Tools Shared-Rule Index */}
        {related.length > 0 && (
          <section className="mt-12">
            <h2 className="mb-4 text-xl font-black uppercase tracking-[-0.03em] text-[var(--text-main)]">
              Related local tools
            </h2>
            <div className="brutal-index">
              {related.map((item, idx) => {
                const itemCat = getCategoryMeta(item.category);
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="brutal-index-row"
                  >
                    <span className="brutal-index-num text-sm font-black tabular-nums opacity-60">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span
                      className="flex h-8 w-8 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)]"
                      style={{ borderLeftWidth: 4, borderLeftColor: itemCat?.color ?? "var(--color-accent)" }}
                    >
                      <ToolIcon name={item.icon} size={15} />
                    </span>
                    <span className="text-sm font-bold truncate">{item.name}</span>
                    <span className="brutal-index-desc text-xs text-[var(--text-soft)] truncate">
                      {item.description}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold">
                      <span>{itemCat?.shortLabel}</span>
                      <ToolIcon name="ArrowUpRight" size={14} />
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
