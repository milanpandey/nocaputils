"use client";

import { useMemo, useRef, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import GlobalTopBar from "@/components/GlobalTopBar";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ui/ToolIcon";
import HighlightedTitle from "@/components/ui/HighlightedTitle";
import {
  ALL_TOOLS,
  CATEGORIES,
  getCategoryMeta,
  searchTools,
  type FileFormatTag,
  type ToolCategory,
  type ToolEntry,
} from "@/lib/toolRegistry";
import { useLocalToolkitState } from "@/hooks/useLocalToolkitState";
import { useFlipList } from "@/lib/motion/useFlipList";

const ALL_FORMATS: FileFormatTag[] = [
  "Image",
  "PDF",
  "Video",
  "Audio",
  "JSON",
  "CSV / Excel",
  "Text / Markdown",
  "SVG",
  "Archive / Binary",
];

type SortMode = "recommended" | "popular" | "favorites" | "recent" | "az";

function ToolsPageContent() {
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [activeCategory, setActiveCategory] = useState<ToolCategory | "all">(
    (searchParams.get("category") as ToolCategory) || "all"
  );
  const [activeFormat, setActiveFormat] = useState<FileFormatTag | "all">("all");
  const [sortMode, setSortMode] = useState<SortMode>(
    (searchParams.get("sort") as SortMode) || "recommended"
  );

  const listRef = useRef<HTMLDivElement>(null);
  const { favorites, recents, isFavorite, toggleFavorite } = useLocalToolkitState();

  const filtered = useMemo(() => {
    let results: ToolEntry[] = searchTools(query).filter((t) => t.status === "Live");
    if (activeCategory !== "all") {
      results = results.filter(
        (t) =>
          t.category === activeCategory ||
          t.secondaryCategories?.includes(activeCategory)
      );
    }
    if (activeFormat !== "all") {
      results = results.filter((t) => t.acceptsFormats?.includes(activeFormat));
    }
    if (sortMode === "favorites") {
      results = results.filter((t) => favorites.includes(t.id));
    }

    const sorted = [...results];
    if (sortMode === "popular") {
      sorted.sort(
        (a, b) =>
          (b.isPopular ? 1 : 0) - (a.isPopular ? 1 : 0) ||
          (a.popularRank ?? 999) - (b.popularRank ?? 999) ||
          a.name.localeCompare(b.name)
      );
    } else if (sortMode === "recent") {
      const recentMap = new Map(recents.map((r) => [r.id, r.lastOpenedAt]));
      sorted.sort((a, b) => (recentMap.get(b.id) ?? 0) - (recentMap.get(a.id) ?? 0));
    } else if (sortMode === "az") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    }
    return sorted;
  }, [query, activeCategory, activeFormat, sortMode, favorites, recents]);

  const flipKey = `${activeCategory}|${activeFormat}|${sortMode}|${query}|${filtered.length}`;
  const captureFlip = useFlipList(listRef, flipKey);

  const updateFilter = (fn: () => void) => {
    captureFlip();
    fn();
  };

  const liveCount = ALL_TOOLS.filter((t) => t.status === "Live").length;

  return (
    <div className="subtle-pattern min-h-screen flex flex-col">
      <GlobalTopBar />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 pb-16 pt-8 md:px-8 md:pt-12">
        <section className="mb-8 border-b-[3px] border-[var(--border-main)] pb-6">
          <h1 className="text-4xl font-black uppercase leading-[1.15] tracking-[-0.04em] sm:text-6xl">
            <HighlightedTitle text="All local tools" highlight="local" />
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--text-soft)] sm:text-base">
            {liveCount} privacy-first utilities across {CATEGORIES.length} categories. Every tool runs directly in your browser with zero uploads.
          </p>
        </section>

        {/* Search + Sort Bar */}
        <section className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-lg">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-soft)]">
              <ToolIcon name="Search" size={16} />
            </span>
            <input
              type="search"
              className="neo-search w-full max-w-none"
              placeholder="Search tools, formats, or Web API engines..."
              value={query}
              onChange={(e) => updateFilter(() => setQuery(e.target.value))}
              id="tools-search"
              aria-label="Search tools"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="tools-sort" className="text-xs font-bold text-[var(--text-soft)]">
              Sort
            </label>
            <select
              id="tools-sort"
              value={sortMode}
              onChange={(e) => updateFilter(() => setSortMode(e.target.value as SortMode))}
              className="border-2 border-[var(--border-main)] bg-[var(--bg-panel)] px-3 py-2 text-sm font-bold text-[var(--text-main)]"
            >
              <option value="recommended">Recommended</option>
              <option value="popular">Popular</option>
              <option value="recent">Recently used</option>
              <option value="favorites">Pinned favorites</option>
              <option value="az">A to Z</option>
            </select>
          </div>
        </section>

        {/* Category Filter Pills */}
        <section className="mb-4" aria-label="Filter by category">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={activeCategory === "all"}
              className={`filter-pill ${activeCategory === "all" ? "filter-pill--active" : ""}`}
              onClick={() => updateFilter(() => setActiveCategory("all"))}
            >
              All ({liveCount})
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                aria-pressed={activeCategory === cat.key}
                className={`filter-pill inline-flex items-center gap-1.5 ${
                  activeCategory === cat.key ? "filter-pill--active" : ""
                }`}
                onClick={() => updateFilter(() => setActiveCategory(cat.key))}
              >
                <span
                  className="inline-block h-2 w-2"
                  style={{ background: cat.color }}
                  aria-hidden="true"
                />
                <span>{cat.shortLabel}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Works With Format Chips */}
        <section className="mb-8" aria-label="Filter by accepted file format">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[var(--text-soft)]">Works with:</span>
            <button
              type="button"
              aria-pressed={activeFormat === "all"}
              onClick={() => updateFilter(() => setActiveFormat("all"))}
              className={`border border-[var(--border-main)] px-2.5 py-1 text-xs font-semibold ${
                activeFormat === "all"
                  ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                  : "bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)]"
              }`}
            >
              Any
            </button>
            {ALL_FORMATS.map((fmt) => (
              <button
                key={fmt}
                type="button"
                aria-pressed={activeFormat === fmt}
                onClick={() => updateFilter(() => setActiveFormat(fmt))}
                className={`border border-[var(--border-main)] px-2.5 py-1 text-xs font-semibold ${
                  activeFormat === fmt
                    ? "bg-[var(--color-accent)] text-[var(--color-accent-ink)]"
                    : "bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)]"
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </section>

        <p role="status" className="mb-4 text-xs font-bold text-[var(--text-soft)] tabular-nums">
          {filtered.length} tool{filtered.length !== 1 ? "s" : ""} shown
        </p>

        {/* Fluid Flip Grid */}
        {filtered.length === 0 ? (
          <div className="neo-panel p-10 text-center">
            <p className="text-base font-bold text-[var(--text-main)]">No matching tools found.</p>
            <button
              type="button"
              onClick={() =>
                updateFilter(() => {
                  setQuery("");
                  setActiveCategory("all");
                  setActiveFormat("all");
                  setSortMode("recommended");
                })
              }
              className="neo-button mt-4 bg-[var(--color-accent)] px-5 py-2 text-sm font-bold text-[var(--color-accent-ink)]"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div ref={listRef} className="compact-grid">
            {filtered.map((tool) => {
              const catMeta = getCategoryMeta(tool.category);
              const fav = isFavorite(tool.id);
              const showPlayEmoji = tool.category === "games" || tool.category === "personality";
              return (
                <div
                  key={tool.id}
                  data-flip-id={tool.id}
                  className="compact-card group relative"
                  style={{ borderLeftWidth: 5, borderLeftColor: catMeta?.color ?? "var(--color-accent)" }}
                >
                  <div className="compact-card-emoji">
                    {showPlayEmoji ? (
                      <span className="text-lg" aria-hidden="true">{tool.emoji}</span>
                    ) : (
                      <ToolIcon name={tool.icon} size={17} />
                    )}
                  </div>
                  <div className="compact-card-body">
                    <div className="compact-card-header">
                      <Link
                        href={tool.href}
                        className="compact-card-name text-[var(--text-main)] after:absolute after:inset-0 after:content-['']"
                      >
                        {tool.name}
                      </Link>
                    </div>
                    <p className="compact-card-desc mt-1">{tool.description}</p>
                    <div className="compact-card-meta mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-soft)]">
                      <div className="flex flex-wrap gap-1.5">
                        <span>{catMeta?.shortLabel}</span>
                        {tool.localEngine && <span>· {tool.localEngine}</span>}
                      </div>
                      <span
                        className="compact-card-open inline-flex items-center gap-1 border border-[var(--border-main)] bg-[var(--bg-panel-muted)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-main)]"
                        aria-hidden="true"
                      >
                        <span>Open</span>
                        <ToolIcon name="ArrowUpRight" size={11} />
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(tool.id);
                    }}
                    aria-pressed={fav}
                    aria-label={fav ? `Unpin ${tool.name}` : `Pin ${tool.name}`}
                    className="relative z-10 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border border-transparent hover:border-[var(--border-main)] hover:bg-[var(--bg-panel)]"
                  >
                    <ToolIcon name="Star" size={15} className={fav ? "fill-current" : "opacity-50"} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}

export default function ToolsPage() {
  return (
    <Suspense>
      <ToolsPageContent />
    </Suspense>
  );
}
