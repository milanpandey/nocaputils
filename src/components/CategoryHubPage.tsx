"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import GlobalTopBar from "@/components/GlobalTopBar";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ui/ToolIcon";
import HighlightedTitle from "@/components/ui/HighlightedTitle";
import { getCategoryMeta, type FileFormatTag, type ToolCategory, type ToolEntry } from "@/lib/toolRegistry";
import { useLocalToolkitState } from "@/hooks/useLocalToolkitState";
import { useFlipList } from "@/lib/motion/useFlipList";

export interface CategoryHubShapeConfig {
  circleColor?: string;
  rectColor?: string;
  triColor?: string;
  showLines?: boolean;
  rectFirst?: boolean;
}

export interface CategoryHubPageProps {
  title: string;
  highlightWord?: string;
  titleFontSize?: string;
  taglineLead: string;
  taglineSub: string;
  sectionTitle: string;
  sectionDotColor: string;
  tools: ToolEntry[];
  actionLabel?: string;
  cardIdPrefix: string;
  useToolColorForAction?: boolean;
  centerHero?: boolean;
  shapes?: CategoryHubShapeConfig;
  categoryKey?: ToolCategory;
}

export default function CategoryHubPage({
  title,
  highlightWord,
  titleFontSize,
  taglineLead,
  taglineSub,
  sectionTitle,
  sectionDotColor,
  tools,
  actionLabel = "Open tool",
  cardIdPrefix,
  categoryKey,
}: CategoryHubPageProps) {
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<FileFormatTag | "all">("all");
  const gridRef = useRef<HTMLDivElement>(null);
  const { isFavorite, toggleFavorite } = useLocalToolkitState();

  const availableFormats = useMemo(() => {
    const set = new Set<FileFormatTag>();
    for (const t of tools) {
      for (const f of t.acceptsFormats ?? []) set.add(f);
    }
    return Array.from(set);
  }, [tools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tools.filter((t) => {
      if (format !== "all" && !t.acceptsFormats?.includes(format)) return false;
      if (!q) return true;
      return [t.name, t.description, ...t.keywords].join(" ").toLowerCase().includes(q);
    });
  }, [tools, format, query]);

  const captureFlip = useFlipList(gridRef, `${format}|${query}|${filtered.length}`);
  const isPlayCategory = categoryKey === "games" || categoryKey === "personality";
  const meta = categoryKey ? getCategoryMeta(categoryKey) : undefined;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${title} | nocaputils`,
    description: `${taglineLead} ${taglineSub}`,
    url: meta ? `https://nocaputils.com${meta.href}` : "https://nocaputils.com/tools",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: tools.length,
      itemListElement: tools.map((t, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: t.name,
        url: `https://nocaputils.com${t.href}`,
      })),
    },
  };

  return (
    <div className="subtle-pattern min-h-screen flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <GlobalTopBar />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <header className="mb-8 border-b-[3px] border-[var(--border-main)] pb-6">
          <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-soft)]">
            <Link href="/" className="hover:underline hover:text-[var(--text-main)]">Home</Link>
            <ToolIcon name="ChevronRight" size={13} />
            <span className="text-[var(--text-main)]">{sectionTitle}</span>
          </nav>
          <div className="flex items-center gap-3">
            <span
              className="inline-block h-6 w-2 shrink-0 border border-[var(--border-main)]"
              style={{ background: sectionDotColor }}
              aria-hidden="true"
            />
            <h1
              className="font-black uppercase leading-[1.12] tracking-[-0.04em] text-[var(--text-main)]"
              style={{ fontSize: titleFontSize ?? "clamp(2.25rem, 6vw, 4rem)" }}
            >
              <HighlightedTitle text={title} highlight={highlightWord} />
            </h1>
          </div>
          <p className="mt-3 max-w-3xl text-base font-semibold text-[var(--text-main)]">
            {taglineLead}
          </p>
          <p className="mt-1 max-w-3xl text-sm text-[var(--text-soft)]">{taglineSub}</p>
        </header>

        {/* Filter Bar */}
        <section className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-md">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-soft)]">
              <ToolIcon name="Search" size={15} />
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                captureFlip();
                setQuery(e.target.value);
              }}
              placeholder={`Filter ${tools.length} tools...`}
              aria-label={`Filter ${sectionTitle}`}
              className="neo-search w-full max-w-none py-2 text-sm"
            />
          </div>

          {availableFormats.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={format === "all"}
                onClick={() => {
                  captureFlip();
                  setFormat("all");
                }}
                className={`border border-[var(--border-main)] px-2.5 py-1 text-xs font-semibold ${
                  format === "all"
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)]"
                }`}
              >
                All formats
              </button>
              {availableFormats.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={format === f}
                  onClick={() => {
                    captureFlip();
                    setFormat(f);
                  }}
                  className={`border border-[var(--border-main)] px-2.5 py-1 text-xs font-semibold ${
                    format === f
                      ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                      : "bg-[var(--bg-panel)]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </section>

        <section aria-label={sectionTitle}>
          <div ref={gridRef} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((tool) => {
              const isAvailable = tool.status === "Live";
              const isCrossListed = categoryKey && tool.category !== categoryKey;
              const fav = isFavorite(tool.id);

              return (
                <article
                  key={tool.id}
                  id={`${cardIdPrefix}-${tool.id}`}
                  className="nc-tool-card group relative flex flex-col justify-between p-5"
                  style={{ borderTopWidth: 6, borderTopColor: tool.color }}
                >
                  <div>
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <span className="flex h-10 w-10 items-center justify-center border-2 border-[var(--border-main)] bg-[var(--bg-panel-muted)] text-[var(--text-main)]">
                        {isPlayCategory ? (
                          <span className="text-xl" aria-hidden="true">{tool.emoji}</span>
                        ) : (
                          <ToolIcon name={tool.icon} size={18} />
                        )}
                      </span>
                      <div className="relative z-10 flex items-center gap-1.5">
                        {isCrossListed && (
                          <span className="border border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-main)]">
                            {getCategoryMeta(tool.category)?.shortLabel}
                          </span>
                        )}
                        {tool.badge && (
                          <span className="border border-[var(--border-main)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-main)]">
                            {tool.badge}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(tool.id);
                          }}
                          aria-pressed={fav}
                          aria-label={fav ? `Unpin ${tool.name}` : `Pin ${tool.name}`}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center border border-transparent hover:border-[var(--border-main)] hover:bg-[var(--bg-panel)]"
                        >
                          <ToolIcon name="Star" size={14} className={fav ? "fill-current" : "opacity-50"} />
                        </button>
                      </div>
                    </div>

                    <h2 className="text-lg font-extrabold tracking-[-0.02em] leading-snug text-[var(--text-main)]">
                      {tool.name}
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-[var(--text-soft)]">
                      {tool.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-black/15 pt-3 dark:border-white/15">
                    {isAvailable ? (
                      <Link
                        href={tool.href}
                        className="nc-tool-card-action after:absolute after:inset-0 after:content-['']"
                      >
                        <span>{actionLabel}</span>
                        <ToolIcon name="ArrowUpRight" size={14} />
                      </Link>
                    ) : (
                      <span className="text-xs font-bold opacity-60">Coming soon</span>
                    )}
                    {tool.localEngine && (
                      <span className="truncate text-[11px] font-semibold text-[var(--text-soft)]">
                        {tool.localEngine}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
